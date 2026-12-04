import OpenAI from 'openai'
import { prisma } from '@/lib/prisma'
import { downloadMediaBuffer, sendTextMessage } from './meta-client'
import { SEM_RESPOSTA, SYSTEM_PROMPT, contextoDoDia, ehSoConfirmacao, formatarParaWhatsApp } from './ai-prompt'
import { carregarMarcacoesIA } from '@/lib/loja/marcacoes-ia'
import { carregarContextoAliancas } from '@/lib/aliancas/cotacao'
import { MENU_RESPONSE_TEMPLATES } from './menu-templates'
import { transcricaoDoAudio } from './transcricao'

// ─── Validação antecipada da OpenAI key (fix #9) ────────────────────────────
// Erro imediato se ausente — evita queries Prisma rodarem antes de descobrir
const OPENAI_API_KEY = process.env.OPENAI_API_KEY
if (!OPENAI_API_KEY) {
  throw new Error(
    '[ai-responder] OPENAI_API_KEY não configurada. ' +
    'Defina a variável de ambiente para habilitar respostas com IA.'
  )
}

// Singleton OpenAI client — reutilizado em todas as chamadas
const openaiClient = new OpenAI({ apiKey: OPENAI_API_KEY })

// ─── Constantes ─────────────────────────────────────────────────────────────
const WINDOW_MS = 36 * 60 * 60 * 1000
const MAX_CONTEXT_MESSAGES = 20
const MAX_CATCH_UP_SEGMENTS = 3
const CATCH_UP_REPLY_GAP_MIN_MS = 1800
const CATCH_UP_REPLY_GAP_JITTER_MS = 1200
// Modelo leve: gpt-6-luna sem raciocínio extra. No teste de 28/11/2026 (40 perguntas reais e situações
// críticas) acertou 40/40, ~R$0,002 por resposta. Substituiu o gpt-5-mini, que a OpenAI desliga em 11/12/2026.
// Não usa temperature; o limite de saída inclui o raciocínio, por isso é maior que a resposta real.
const AI_MODEL = 'gpt-6-luna'
const AI_REASONING_EFFORT = 'none' as const
const AI_MAX_COMPLETION_TOKENS = 2000
const WELCOME_MENU_WINDOW_MS = 48 * 60 * 60 * 1000 // 48h para resposta de menu
// Fotos: a IA vê só as últimas do cliente (depois da última resposta humana), em resolução baixa.
const MAX_AI_IMAGES = 2
const MAX_IMAGE_BYTES = 8 * 1024 * 1024
const ESTIMATED_TOKENS_PER_IMAGE = 600
// Cliente costuma mandar "foto + quanto fica?" em sequência: espera e só responde a mais nova.
const REPLY_DEBOUNCE_MS = 6000

// ─── Budget de tokens (fix #3) ──────────────────────────────────────────────
// Evita gasto ilimitado: cada conversa tem um teto de tokens por hora
const TOKEN_BUDGET_PER_CONVERSATION = 40000 // tokens estimados por conversa/hora (o prompt com a base já usa ~3 mil por resposta)
const TOKEN_BUDGET_WINDOW_MS = 60 * 60 * 1000 // 1 hora
const ESTIMATED_TOKENS_PER_CHAR = 0.25 // ~4 chars por token em pt-BR

// In-memory: aceitável para serverless (instâncias têm vida curta)
// Se precisar de persistência cross-instance, migrar para Redis/DB
const budgetMap = new Map<string, { tokens: number; windowStart: number }>()

function estimateTokens(text: string): number {
  return Math.ceil(text.length * ESTIMATED_TOKENS_PER_CHAR)
}

function checkAndTrackBudget(
  conversationId: string,
  inputTokens: number,
  outputTokens: number,
): boolean {
  const now = Date.now()
  const budget = budgetMap.get(conversationId)

  // Expirou a janela — reseta
  if (!budget || (now - budget.windowStart) > TOKEN_BUDGET_WINDOW_MS) {
    budgetMap.set(conversationId, { tokens: inputTokens + outputTokens, windowStart: now })
    return true
  }

  // Dentro da janela — verifica se estoura
  const total = budget.tokens + inputTokens + outputTokens
  if (total > TOKEN_BUDGET_PER_CONVERSATION) {
    console.warn(
      `[ai-responder] Budget excedido para conversa ${conversationId}: ` +
      `${budget.tokens} + ${inputTokens + outputTokens} > ${TOKEN_BUDGET_PER_CONVERSATION} tokens/hora`
    )
    return false
  }

  budget.tokens = total
  return true
}

// Mapeamento de opções do menu de boas-vindas
const WELCOME_MENU_OPTIONS: Record<string, string> = {
  '0': '/0',
  '1': '/1',
  '2': '/2',
  '3': '/3',
  '4': '/4',
  '5': '/5',
}

const CATCH_UP_STYLE_PROMPT = `Quando estiver respondendo mensagens pendentes ao ativar a IA:
- Mantenha o mesmo tom humano e acolhedor do sistema
- Prefira dividir a resposta em 2 ou 3 mensagens curtas e naturais
- Use no maximo 1-2 emojis no total, com preferencia por 💚
- Nao envie um bloco unico longo
- Responda TODAS as perguntas pendentes do cliente (nao so a ultima), sem repetir conteudo`

const CATCH_UP_JSON_PROMPT = `Retorne apenas JSON valido no formato:
{"messages":["mensagem 1","mensagem 2"]}

Regras:
- Use 2 ou 3 mensagens quando fizer sentido
- Se nada precisar de resposta, retorne {"messages":[]}
- Cada mensagem deve estar pronta para enviar no WhatsApp
- Nao use markdown, lista, ou texto fora do JSON`

type TextMessageRow = {
  id: string
  direction: string
  content: string | null
  timestamp: Date
  sent_by: string | null
  /** data URL da foto do cliente, quando a IA deve vê-la */
  imageDataUrl?: string
}

type ContextRow = TextMessageRow & { type: string; mediaId: string | null; mimeType: string | null }

type CatchUpPreview = {
  pendingCount: number
  windowStart: Date
  lastOutboundAt: Date | null
  snippets: Array<Pick<TextMessageRow, 'id' | 'content' | 'timestamp'>>
}

function buildWindowStart() {
  return new Date(Date.now() - WINDOW_MS)
}

// Mídia no contexto: foto do cliente vai como imagem (as últimas); o resto vira aviso, para não pedir de novo.
const MEDIA_LABEL: Record<string, string> = {
  image: 'uma foto',
  audio: 'um áudio',
  video: 'um vídeo',
  document: 'um documento',
  sticker: 'uma figurinha',
}

function legendaDe(content: string | null) {
  return content && !/^\[.*\]$/.test(content.trim()) ? ` com a legenda "${content}"` : ''
}

function describeForAi(message: ContextRow, imagemVisivel = false): string | null {
  if (message.type === 'text') return message.content
  const label = MEDIA_LABEL[message.type]
  if (!label) return null
  const inbound = message.direction === 'inbound'
  if (message.type === 'audio') {
    const texto = transcricaoDoAudio(message.content)
    if (texto) return inbound ? `[Áudio do cliente, transcrito: "${texto}"]` : `[Nós enviamos um áudio: "${texto}"]`
  }
  if (imagemVisivel) return `[Foto do cliente${legendaDe(message.content)}]`
  const who = inbound ? 'Cliente enviou' : 'Nós enviamos'
  return `[${who} ${label}${legendaDe(message.content)}. Você não consegue ver; a equipe avalia.]`
}

async function baixarImagem(mediaId: string, mimeType: string | null): Promise<string | null> {
  try {
    const buffer = await downloadMediaBuffer(mediaId)
    if (buffer.length === 0 || buffer.length > MAX_IMAGE_BYTES) return null
    const mime = (mimeType || 'image/jpeg').split(';')[0].trim()
    return `data:${mime};base64,${buffer.toString('base64')}`
  } catch (err) {
    console.warn(`[ai-responder] não baixou a foto ${mediaId}:`, err)
    return null
  }
}

/** Histórico para a IA em ordem cronológica: texto, áudio transcrito, últimas fotos do cliente e aviso das outras mídias. */
async function fetchAiContext(conversationId: string, since?: Date): Promise<TextMessageRow[]> {
  const rows: ContextRow[] = await prisma.waMessage.findMany({
    where: {
      conversation_id: conversationId,
      type: { in: ['text', ...Object.keys(MEDIA_LABEL)] },
      ...(since ? { timestamp: { gte: since } } : {}),
    },
    orderBy: { timestamp: 'desc' },
    take: MAX_CONTEXT_MESSAGES,
    select: {
      id: true, direction: true, content: true, timestamp: true, sent_by: true, type: true, mediaId: true, mimeType: true,
    },
  })
  rows.reverse()

  // Fotos que a IA vai ver: só do cliente, depois da última resposta humana, as mais recentes
  const lastHumanAt = pickLastHumanOutboundAt(rows)
  const fotos = rows
    .filter((r) => r.type === 'image' && r.direction === 'inbound' && r.mediaId && (!lastHumanAt || r.timestamp > lastHumanAt))
    .slice(-MAX_AI_IMAGES)
  const imagens = new Map(
    await Promise.all(fotos.map(async (r) => [r.id, await baixarImagem(r.mediaId!, r.mimeType)] as const))
  )

  return rows
    .map((row) => {
      const imageDataUrl = imagens.get(row.id) ?? undefined
      return { ...row, content: describeForAi(row, Boolean(imageDataUrl)), imageDataUrl }
    })
    .filter((row) => row.content)
}

function toChatMessages(history: TextMessageRow[]): OpenAI.Chat.ChatCompletionMessageParam[] {
  return history
    .filter((message) => message.content)
    .map((message): OpenAI.Chat.ChatCompletionMessageParam => {
      if (message.direction !== 'inbound') return { role: 'assistant', content: message.content! }
      if (!message.imageDataUrl) return { role: 'user', content: message.content! }
      return {
        role: 'user',
        content: [
          { type: 'text', text: message.content! },
          { type: 'image_url', image_url: { url: message.imageDataUrl, detail: 'low' } },
        ],
      }
    })
}

function estimateHistoryTokens(history: TextMessageRow[]) {
  return history.reduce(
    (sum, m) => sum + estimateTokens(m.content ?? '') + (m.imageDataUrl ? ESTIMATED_TOKENS_PER_IMAGE : 0),
    0
  )
}

function pickLastHumanOutboundAt(history: TextMessageRow[]) {
  return [...history]
    .reverse()
    .find((message) => message.direction === 'outbound' && message.sent_by && message.sent_by !== 'ai')
    ?.timestamp ?? null
}

function pickPendingMessages(history: TextMessageRow[], cutoffAt: Date | null) {
  return history.filter((message) => {
    if (message.direction !== 'inbound' || !message.content) return false
    if (!cutoffAt) return true
    return message.timestamp > cutoffAt
  })
}

function normalizeSegment(text: string) {
  return formatarParaWhatsApp(text).replace(/\s+/g, ' ').trim()
}

function splitLongSegment(text: string) {
  const normalized = normalizeSegment(text)
  if (normalized.length <= 180) return [normalized]

  const midpoint = Math.floor(normalized.length / 2)
  const candidates = ['. ', '! ', '? ', '\n']
  let splitAt = -1

  for (const candidate of candidates) {
    const idx = normalized.lastIndexOf(candidate, midpoint)
    if (idx > 60) {
      splitAt = idx + candidate.length
      break
    }
  }

  if (splitAt === -1) {
    splitAt = midpoint
  }

  const first = normalizeSegment(normalized.slice(0, splitAt))
  const second = normalizeSegment(normalized.slice(splitAt))

  return [first, second].filter(Boolean)
}

/** Histórico para contar pendências ao ativar a IA: texto e mídia (quem só mandou foto/áudio também conta). */
async function fetchRecentTextHistory(conversationId: string, windowStart: Date) {
  return prisma.waMessage.findMany({
    where: {
      conversation_id: conversationId,
      type: { in: ['text', ...Object.keys(MEDIA_LABEL)] },
      timestamp: { gte: windowStart },
    },
    orderBy: { timestamp: 'asc' },
    select: {
      id: true,
      direction: true,
      content: true,
      timestamp: true,
      sent_by: true,
    },
  }) as Promise<TextMessageRow[]>
}

async function generateSingleReply(history: TextMessageRow[], conversationId: string) {
  const messages = toChatMessages(history.slice(-MAX_CONTEXT_MESSAGES))
  if (messages.length === 0) return null

  // Agenda da loja (com as marcações da equipe) calculada uma vez por resposta
  const [marcacoes, aliancas] = await Promise.all([carregarMarcacoesIA(), carregarContextoAliancas()])
  const contexto = `${contextoDoDia(new Date(), marcacoes)}\n\n${aliancas}`

  // Estima tokens de input: system prompt + mensagens de contexto
  const systemTokens = estimateTokens(SYSTEM_PROMPT + contexto)
  const inputTokens = systemTokens + estimateHistoryTokens(history.slice(-MAX_CONTEXT_MESSAGES))
  const maxOutputTokens = 400

  // Verifica budget antes de chamar a API
  if (!checkAndTrackBudget(conversationId, inputTokens, maxOutputTokens)) {
    console.warn(`[ai-responder] singleReply bloqueado por budget: ${conversationId}`)
    return null
  }

  const completion = await openaiClient.chat.completions.create({
    model: AI_MODEL,
    messages: [
      { role: 'system', content: SYSTEM_PROMPT },
      { role: 'system', content: contexto },
      ...messages,
    ],
    max_completion_tokens: AI_MAX_COMPLETION_TOKENS,
    reasoning_effort: AI_REASONING_EFFORT,
  })

  const raw = completion.choices[0]?.message?.content?.trim()
  const reply = raw ? formatarParaWhatsApp(raw) : null
  const actualOutputTokens = completion.usage?.completion_tokens ?? maxOutputTokens
  const actualInputTokens = completion.usage?.prompt_tokens ?? inputTokens

  console.log(
    `[ai-responder] singleReply tokens — conv=${conversationId} ` +
    `in=${actualInputTokens} out=${actualOutputTokens} ` +
    `budget=${budgetMap.get(conversationId)?.tokens ?? '?'}/${TOKEN_BUDGET_PER_CONVERSATION}`
  )

  return reply
}

async function generateCatchUpReplies(history: TextMessageRow[], conversationId: string) {
  const messages = toChatMessages(history.slice(-MAX_CONTEXT_MESSAGES))
  if (messages.length === 0) return []

  // Agenda da loja (com as marcações da equipe) calculada uma vez por resposta
  const [marcacoes, aliancas] = await Promise.all([carregarMarcacoesIA(), carregarContextoAliancas()])
  const contexto = `${contextoDoDia(new Date(), marcacoes)}\n\n${aliancas}`

  // Estima tokens de input: prompts do sistema + mensagens de contexto
  const systemTokens = estimateTokens(SYSTEM_PROMPT + contexto + CATCH_UP_STYLE_PROMPT + CATCH_UP_JSON_PROMPT)
  const inputTokens = systemTokens + estimateHistoryTokens(history.slice(-MAX_CONTEXT_MESSAGES))
  const maxOutputTokens = 550

  // Verifica budget antes de chamar a API
  if (!checkAndTrackBudget(conversationId, inputTokens, maxOutputTokens)) {
    console.warn(`[ai-responder] catchUp bloqueado por budget: ${conversationId}`)
    return []
  }

  const completion = await openaiClient.chat.completions.create({
    model: AI_MODEL,
    messages: [
      { role: 'system', content: SYSTEM_PROMPT },
      { role: 'system', content: contexto },
      { role: 'system', content: CATCH_UP_STYLE_PROMPT },
      { role: 'system', content: CATCH_UP_JSON_PROMPT },
      ...messages,
    ],
    max_completion_tokens: AI_MAX_COMPLETION_TOKENS,
    reasoning_effort: AI_REASONING_EFFORT,
  })

  const raw = completion.choices[0]?.message?.content?.trim()
  const actualOutputTokens = completion.usage?.completion_tokens ?? maxOutputTokens
  const actualInputTokens = completion.usage?.prompt_tokens ?? inputTokens

  console.log(
    `[ai-responder] catchUp tokens — conv=${conversationId} ` +
    `in=${actualInputTokens} out=${actualOutputTokens} ` +
    `budget=${budgetMap.get(conversationId)?.tokens ?? '?'}/${TOKEN_BUDGET_PER_CONVERSATION}`
  )

  if (!raw) return []

  const segments: string[] = []

  try {
    const parsed = JSON.parse(raw) as { messages?: unknown }
    if (Array.isArray(parsed.messages)) {
      for (const value of parsed.messages) {
        if (typeof value === 'string') {
          const segment = normalizeSegment(value)
          if (segment && !segment.includes(SEM_RESPOSTA)) segments.push(segment)
        }
      }
    }
  } catch {
    for (const part of raw.split(/\n{2,}/)) {
      const segment = normalizeSegment(part)
      if (segment && !segment.includes(SEM_RESPOSTA)) segments.push(segment)
    }
  }

  const normalized = segments
    .flatMap((segment) => splitLongSegment(segment))
    .map(normalizeSegment)
    .filter(Boolean)

  if (normalized.length === 0) {
    const fallback = normalizeSegment(raw)
    return fallback && !fallback.includes(SEM_RESPOSTA) && !fallback.startsWith('{') ? [fallback] : []
  }
  return normalized.slice(0, MAX_CATCH_UP_SEGMENTS)
}

async function sendAiReplies(waId: string, conversationId: string, replies: string[]) {
  const createdMessageIds: string[] = []

  for (let index = 0; index < replies.length; index += 1) {
    const reply = normalizeSegment(replies[index])
    if (!reply) continue

    if (index > 0) {
      const gapMs = CATCH_UP_REPLY_GAP_MIN_MS + Math.floor(Math.random() * CATCH_UP_REPLY_GAP_JITTER_MS)
      await new Promise((resolve) => setTimeout(resolve, gapMs))
    }

    const waMessageId = await sendTextMessage(waId, reply)
    const created = await prisma.waMessage.create({
      data: {
        wa_message_id: waMessageId || undefined,
        conversation_id: conversationId,
        direction: 'outbound',
        type: 'text',
        content: reply,
        status: 'sent',
        timestamp: new Date(),
        sent_by: 'ai',
      },
      select: { id: true },
    })

    createdMessageIds.push(created.id)
  }

  return createdMessageIds
}

export async function getAiCatchUpPreview(conversationId: string): Promise<CatchUpPreview> {
  const windowStart = buildWindowStart()
  const history = await fetchRecentTextHistory(conversationId, windowStart)
  const lastOutboundAt = pickLastHumanOutboundAt(history)
  const pending = pickPendingMessages(history, lastOutboundAt)

  return {
    pendingCount: pending.length,
    windowStart,
    lastOutboundAt,
    snippets: pending.slice(-3).map((message) => ({
      id: message.id,
      content: message.content,
      timestamp: message.timestamp,
    })),
  }
}

type RespondTrigger = {
  /** tipo da mensagem que disparou (o menu só vale para texto) */
  type?: string
  /** wa_message_id dela: se chegar outra mais nova durante a espera, quem responde é a mais nova */
  waMessageId?: string
}

export async function maybeRespondWithAI(
  conversationId: string,
  waId: string,
  trigger: RespondTrigger = {}
): Promise<void> {
  const conversation = await prisma.waConversation.findUnique({
    where: { id: conversationId },
    select: { ia_ativa: true, welcome_sent_at: true },
  })

  // Verifica se é uma resposta de menu automático (funciona mesmo com IA desativada)
  if ((trigger.type ?? 'text') === 'text') {
    const history = await prisma.waMessage.findMany({
      where: { conversation_id: conversationId, type: 'text' },
      orderBy: { timestamp: 'desc' },
      take: MAX_CONTEXT_MESSAGES,
      select: { direction: true, content: true, timestamp: true, sent_by: true, id: true },
    }) as TextMessageRow[]

    const menuResponse = await tryHandleWelcomeMenu(
      conversationId,
      waId,
      history,
      conversation?.welcome_sent_at ?? null
    )
    if (menuResponse) {
      console.log(`[ai-responder] Menu automático processado na conversa ${conversationId}`)
      return
    }
  }

  // Se não é menu ou IA está desativada, retorna
  if (!conversation?.ia_ativa) return

  if (trigger.waMessageId) {
    await new Promise((resolve) => setTimeout(resolve, REPLY_DEBOUNCE_MS))
    const newest = await prisma.waMessage.findFirst({
      where: { conversation_id: conversationId, direction: 'inbound' },
      // desempate fixo: mensagens no mesmo segundo apontam para a mesma "mais nova" e só uma responde
      orderBy: [{ timestamp: 'desc' }, { created_at: 'desc' }, { id: 'desc' }],
      select: { wa_message_id: true },
    })
    if (newest?.wa_message_id && newest.wa_message_id !== trigger.waMessageId) {
      console.log(`[ai-responder] Chegou mensagem mais nova em ${conversationId}; ela responde`)
      return
    }
  }

  const context = await fetchAiContext(conversationId)
  const lastInbound = [...context].reverse().find((m) => m.direction === 'inbound')
  // "ok", "obrigada", "tô no aguardo", 👍: não precisa responder (nem chamar a OpenAI)
  if (lastInbound && ehSoConfirmacao(lastInbound.content)) {
    console.log(`[ai-responder] Sem resposta (só confirmação) em ${conversationId}`)
    return
  }

  const aiReply = await generateSingleReply(context, conversationId)
  if (!aiReply || aiReply.includes(SEM_RESPOSTA)) {
    if (aiReply) console.log(`[ai-responder] IA decidiu não responder em ${conversationId}`)
    return
  }

  const waMessageId = await sendTextMessage(waId, aiReply)
  await prisma.waMessage.create({
    data: {
      wa_message_id: waMessageId || undefined,
      conversation_id: conversationId,
      direction: 'outbound',
      type: 'text',
      content: aiReply,
      status: 'sent',
      timestamp: new Date(),
      sent_by: 'ai',
    },
  })

  console.log(`[ai-responder] Resposta enviada na conversa ${conversationId}`)
}

export async function activateAiWithCatchUp(conversationId: string, waId: string) {
  const windowStart = buildWindowStart()
  const history = await fetchRecentTextHistory(conversationId, windowStart)
  const lastOutboundAt = pickLastHumanOutboundAt(history)
  const pending = pickPendingMessages(history, lastOutboundAt)
  let sentCount = 0

  if (pending.length > 0 && !pending.every((m) => ehSoConfirmacao(m.content))) {
    const replies = await generateCatchUpReplies(await fetchAiContext(conversationId, windowStart), conversationId)
    if (replies.length > 0) {
      sentCount = (await sendAiReplies(waId, conversationId, replies)).length
    }
  }

  const updated = await prisma.waConversation.update({
    where: { id: conversationId },
    data: { ia_ativa: true },
    select: { ia_ativa: true },
  })

  return {
    ia_ativa: updated.ia_ativa,
    pendingCount: pending.length,
    sentCount,
  }
}

/**
 * Tenta processar uma resposta como seleção de menu automático
 * Funciona mesmo com IA desativada se a resposta for 0-5 após boas-vindas
 */
async function tryHandleWelcomeMenu(
  conversationId: string,
  waId: string,
  history: TextMessageRow[],
  welcomeSentAt: Date | null
): Promise<boolean> {
  // Precisamos de welcome_sent_at para validar
  if (!welcomeSentAt) return false

  const now = new Date()
  const welcomeAge = now.getTime() - welcomeSentAt.getTime()

  // Verifica se está dentro da janela de 5 minutos
  if (welcomeAge > WELCOME_MENU_WINDOW_MS) return false

  // history vem em ordem desc (mais recente primeiro), então o primeiro inbound é o mais novo
  const lastInbound = history.find((m) => m.direction === 'inbound' && m.content)

  if (!lastInbound?.content) return false

  // Normaliza o conteúdo: remove espaços, converte para lowercase
  const normalized = lastInbound.content.trim().toLowerCase()

  // Verifica se é uma opção de menu (0 a 5, com ou sem barra)
  const menuMatch = normalized.match(/^\/?(\d)$/)
  if (!menuMatch) return false

  const option = menuMatch[1]
  if (!WELCOME_MENU_OPTIONS[option]) return false

  // Verifica se houve uma mensagem de boas-vindas outbound após welcome_sent_at
  const welcomeMessage = history.find(
    (m) =>
      m.direction === 'outbound' &&
      m.timestamp >= welcomeSentAt &&
      m.content &&
      (m.content.includes('1️⃣') || m.content.includes('1\u20E3')) &&
      (m.content.includes('2️⃣') || m.content.includes('2\u20E3'))
  )

  // Se não encontrou mensagem de boas-vindas com menu, não processa
  if (!welcomeMessage) return false

  // O número só vale como escolha enquanto o menu está "sem resposta":
  // 1) nada foi enviado ao cliente depois do menu (resposta automática, IA ou atendente);
  // 2) as mensagens anteriores dele depois do menu não citam números.
  // Assim "oi?" + "5" vale (intenção de escolher), mas "tamanho 3" + "3" ou
  // um "2" depois de já ter escolhido uma opção são conversa normal.
  const afterWelcome = await prisma.waMessage.findMany({
    where: { conversation_id: conversationId, timestamp: { gt: welcomeMessage.timestamp } },
    select: { id: true, direction: true, content: true },
  })
  if (afterWelcome.some((m) => m.direction === 'outbound')) return false
  const earlierInboundCitesNumber = afterWelcome.some(
    (m) => m.direction === 'inbound' && m.id !== lastInbound.id && /\d/.test(m.content ?? '')
  )
  if (earlierInboundCitesNumber) return false

  // Obtém a mensagem de resposta do template
  const responseText = MENU_RESPONSE_TEMPLATES[option]
  if (!responseText) return false

  // Envia a resposta automática
  const waMessageId = await sendTextMessage(waId, responseText)
  await prisma.waMessage.create({
    data: {
      wa_message_id: waMessageId || undefined,
      conversation_id: conversationId,
      direction: 'outbound',
      type: 'text',
      content: responseText,
      status: 'sent',
      timestamp: new Date(),
      sent_by: 'ai', // Marca como resposta automática
    },
  })

  console.log(`[ai-responder] Menu option ${option} - resposta automática enviada na conversa ${conversationId}`)
  return true
}

