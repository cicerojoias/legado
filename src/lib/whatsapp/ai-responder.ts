import { prisma } from '@/lib/prisma'
import { sendTextMessage } from './meta-client'
import { MENU_RESPONSE_TEMPLATES } from './menu-templates'
import type { Destinatario } from './contato'

// Entrega B (R1): nenhuma resposta de IA paga. Aqui só o menu 0–5 depois das boas-vindas
// (texto fixo, sem custo). A IA (OpenAI, catch-up, orçamento) volta na entrega C; o código
// anterior está no histórico do git (antes do commit "Entrega B etapa 6").

const MAX_CONTEXT_MESSAGES = 20
const WELCOME_MENU_WINDOW_MS = 48 * 60 * 60 * 1000 // 48h para resposta de menu

// Mapeamento de opções do menu de boas-vindas
const WELCOME_MENU_OPTIONS: Record<string, string> = {
  '0': '/0',
  '1': '/1',
  '2': '/2',
  '3': '/3',
  '4': '/4',
  '5': '/5',
}

type TextMessageRow = {
  id: string
  direction: string
  content: string | null
  timestamp: Date
  sent_by: string | null
}

type RespondTrigger = {
  /** tipo da mensagem que disparou (o menu só vale para texto) */
  type?: string
  /** wa_message_id dela (reservado para a entrega C) */
  waMessageId?: string
}

/**
 * Responde só ao menu automático (opções 0–5 logo após as boas-vindas).
 * Não chama IA e não depende de `ia_ativa` nem da pausa (`ia_pausada_em`): a pausa é lida
 * pela etapa 8 (loja fechada) e pela entrega C.
 */
export async function maybeRespondWithAI(
  conversationId: string,
  destino: Destinatario,
  trigger: RespondTrigger = {}
): Promise<void> {
  if ((trigger.type ?? 'text') !== 'text') return

  const conversation = await prisma.waConversation.findUnique({
    where: { id: conversationId },
    select: { welcome_sent_at: true },
  })

  const history = await prisma.waMessage.findMany({
    where: { conversation_id: conversationId, type: 'text' },
    orderBy: { timestamp: 'desc' },
    take: MAX_CONTEXT_MESSAGES,
    select: { direction: true, content: true, timestamp: true, sent_by: true, id: true },
  }) as TextMessageRow[]

  const menuResponse = await tryHandleWelcomeMenu(
    conversationId,
    destino,
    history,
    conversation?.welcome_sent_at ?? null
  )
  if (menuResponse) {
    console.log(`[ai-responder] Menu automático processado na conversa ${conversationId}`)
  }
}

/**
 * M22a: envio nosso que respondeu o cliente depois do menu e invalida o número escolhido. Aviso automático que não
 * responde nada (loja fechada, boas-vindas sem `automatica`, que vêm com `sent_by` nulo) não invalida.
 */
export function respondeuAoMenu(m: { direction: string; sent_by: string | null; automatica: string | null }): boolean {
  if (m.direction !== 'outbound') return false
  if (m.automatica === 'loja_fechada' || m.automatica === 'boas_vindas' || m.automatica === 'pix_confirmado') return false
  return m.sent_by !== null || m.automatica !== null
}

/**
 * Tenta processar uma resposta como seleção de menu automático
 * Funciona mesmo com IA desativada se a resposta for 0-5 após boas-vindas
 */
async function tryHandleWelcomeMenu(
  conversationId: string,
  destino: Destinatario,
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
  // 1) nenhuma resposta foi enviada ao cliente depois do menu (do menu, da IA ou de atendente);
  //    aviso automático que não responde nada (loja fechada, boas-vindas) não conta (M22a);
  // 2) as mensagens anteriores dele depois do menu não citam números.
  // Assim "oi?" + "5" vale (intenção de escolher), mas "tamanho 3" + "3" ou
  // um "2" depois de já ter escolhido uma opção são conversa normal.
  const afterWelcome = await prisma.waMessage.findMany({
    where: { conversation_id: conversationId, timestamp: { gt: welcomeMessage.timestamp } },
    select: { id: true, direction: true, content: true, sent_by: true, automatica: true },
  })
  if (afterWelcome.some(respondeuAoMenu)) return false
  const earlierInboundCitesNumber = afterWelcome.some(
    (m) => m.direction === 'inbound' && m.id !== lastInbound.id && /\d/.test(m.content ?? '')
  )
  if (earlierInboundCitesNumber) return false

  // Obtém a mensagem de resposta do template
  const responseText = MENU_RESPONSE_TEMPLATES[option]
  if (!responseText) return false

  // Envia a resposta automática
  const waMessageId = await sendTextMessage(destino, responseText)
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
      automatica: 'menu', // R5: não limpa o selo "Aguardando"
    },
  })

  console.log(`[ai-responder] Menu option ${option} - resposta automática enviada na conversa ${conversationId}`)
  return true
}

