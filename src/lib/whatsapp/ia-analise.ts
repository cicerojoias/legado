// Análise de uma conversa pela IA (entrega C): regras grátis → uma chamada em formato fixo → conferência no código.
// Não lê nem grava banco e não envia nada: recebe tudo pronto e devolve a decisão. Serve à produção e aos testes.
import type OpenAI from 'openai'
import { z } from 'zod'
import { contextoAliancas } from '@/lib/aliancas/tabela'
import { diaDaSemana, type MarcacaoDia } from './agenda-loja'
import { ASSUNTOS_DA_EQUIPE, ASSUNTOS_LIBERAVEIS, ASSUNTOS_SO_SUGESTAO, SYSTEM_PROMPT, ajustarEstilo, contextoDoDia, formatarParaWhatsApp } from './ai-prompt'
import { ehSoConfirmacao } from './confirmacao'
import { conferirResposta, prometeVerificar, type Problema } from './ia-conferencia'
import { FAQ } from './knowledge-base'
import { criarMascara } from './mascara'
import { transcricaoDoAudio } from './transcricao'
import { temFormatoDePreco } from './valor-no-texto'
import { ehMensagemPix } from '@/lib/pix/textos'

export const MODELO_IA = 'gpt-6-luna'
const TEMPO_LIMITE_MS = 20_000
const MAX_HISTORICO = 20
const MAX_TEXTO = 1500

export type MensagemIA = {
  direction: string
  type: string
  content: string | null
  /** 'ai' = menu automático; null em envio = boas-vindas automáticas; outro = pessoa da equipe. */
  sent_by: string | null
  /** R5: menu | boas_vindas | resposta_ia | vou_verificar | loja_fechada. Ausente/nulo = pessoa ou anterior à C. */
  automatica?: string | null
  /** Anterior ao último "Não precisa" ou Finalizar: já resolvida, vai só como histórico. */
  resolvida?: boolean
}

export type UsoIA = { entrada: number; entradaEmCache: number; saida: number; chamadas: number }

export type DecisaoIA = {
  acao: 'responder' | 'acionar' | 'ignorar'
  assunto: string
  item: string
  /** Só em "responder": já conferido e no formato do WhatsApp. */
  texto: string
  motivo: string
  /** A resposta promete verificar (R6): quem usa precisa abrir pendência para a equipe. */
  abrePendencia: boolean
  origem: 'regra' | 'ia' | 'trava'
  problemas: Problema[]
  /** Texto que a conferência barrou, para revisão da equipe. Nunca enviar. */
  barrado?: string
  uso: UsoIA
}

const ASSUNTOS = [...ASSUNTOS_LIBERAVEIS, ...ASSUNTOS_SO_SUGESTAO, ...ASSUNTOS_DA_EQUIPE] as const
const ITENS = ['nenhum', 'SERVIÇOS', 'PAGAMENTO', 'AGENDA DA LOJA', 'VALORES DE ALIANÇAS', ...FAQ.map((f) => f.pergunta)]

const RespostaSchema = z.object({
  acao: z.enum(['responder', 'acionar', 'ignorar']),
  assunto: z.enum(ASSUNTOS),
  item: z.string().refine((i) => ITENS.includes(i)),
  texto: z.string(),
  motivo: z.string(),
})

const FORMATO = {
  type: 'json_schema' as const,
  json_schema: {
    name: 'decisao_atendimento',
    strict: true,
    schema: {
      type: 'object',
      properties: {
        acao: { type: 'string', enum: ['responder', 'acionar', 'ignorar'] },
        assunto: { type: 'string', enum: [...ASSUNTOS] },
        item: { type: 'string', enum: ITENS },
        texto: { type: 'string' },
        motivo: { type: 'string' },
      },
      required: ['acao', 'assunto', 'item', 'texto', 'motivo'],
      additionalProperties: false,
    },
  },
}

/** O motivo aparece para a equipe depois de "Precisa de você:". */
export const MOTIVO_SEM_RESPOSTA = 'a IA não conseguiu responder agora'
const MOTIVO_BARRADA = 'a resposta da IA não passou na nossa conferência'

const MIDIA: Record<string, string> = {
  image: 'uma foto', video: 'um vídeo', document: 'um documento', sticker: 'uma figurinha', audio: 'um áudio',
}

function descrever(m: MensagemIA): string | null {
  if (m.type === 'text') return m.content?.trim() || null
  const transcrito = m.type === 'audio' ? transcricaoDoAudio(m.content) : null
  if (transcrito) return `(áudio transcrito) ${transcrito}`
  if (m.type === 'deleted' || m.type === 'system') return null
  const legenda = m.content && !/^\[.*\]$/.test(m.content.trim()) ? `, com a legenda: ${m.content.trim()}` : ''
  return `(enviou ${MIDIA[m.type] ?? 'algo que não abriu'}; você não consegue ver${legenda})`
}

const ehPessoa = (m: MensagemIA) => m.direction !== 'inbound' && Boolean(m.sent_by) && m.sent_by !== 'ai'

/**
 * Resposta final da IA enviada sozinha (etapa 10): responde o cliente, mas não é pessoa (não conta para "humano
 * recente", responsável, Revisar nem Retomar). Menu e avisos automáticos seguem sem contar como resposta.
 */
const respondeuSozinho = (m: MensagemIA) => m.direction !== 'inbound' && m.automatica === 'resposta_ia'

/** Mensagens do cliente depois da última resposta (de uma pessoa ou da IA). */
export function mensagensNovas<T extends MensagemIA>(mensagens: T[]): T[] {
  const ultima = mensagens.findLastIndex((m) => ehPessoa(m) || respondeuSozinho(m))
  return mensagens.slice(ultima + 1).filter((m) => m.direction === 'inbound' && !m.resolvida && m.type !== 'deleted' && m.type !== 'system')
}

const PERGUNTA_ROBO = /(?<!\p{L})(?:rob[ôo]|bot|intelig[êe]ncia artificial|atendente virtual|[ée] (?:uma )?(?:ia|m[áa]quina|grava[çc][ãa]o))(?!\p{L})/iu
const PEDE_PESSOA = /(?:falar|conversar|atendid[oa]) (?:com|por) (?:um |uma |o |a |alguma )?(?:atendente|pessoa|humano|algu[ée]m|vendedor|gerente|respons[áa]vel)/iu

// Opções 0 (atendente) e 5 (Cícero) do menu automático, como número ou emoji de número.
const MENU_PESSOA = /^\s*[05]\uFE0F?\u20E3?\s*$/u

type Regra = Pick<DecisaoIA, 'acao' | 'assunto' | 'motivo'>

/** Regras sem custo. Null = precisa da IA. */
export function decidirPorRegra(mensagens: MensagemIA[]): Regra | null {
  const novas = mensagensNovas(mensagens)
  if (novas.length === 0) return { acao: 'ignorar', assunto: 'fora_da_base', motivo: 'nada novo do cliente' }

  const semLeitura = novas.find((m) => !['text', 'image', 'sticker'].includes(m.type) && !(m.type === 'audio' && transcricaoDoAudio(m.content)))
  if (semLeitura) return { acao: 'acionar', assunto: 'fora_da_base', motivo: semLeitura.type === 'audio' ? 'mandou um áudio que não virou texto' : 'mandou algo que a IA não consegue ver' }

  const textos = novas.map((m) => (m.type === 'text' ? m.content ?? '' : transcricaoDoAudio(m.content) ?? ''))
  if (textos.some((t) => PERGUNTA_ROBO.test(t))) return { acao: 'acionar', assunto: 'pergunta_se_e_robo', motivo: 'perguntou se é robô' }
  if (textos.some((t) => PEDE_PESSOA.test(t) || MENU_PESSOA.test(t))) return { acao: 'acionar', assunto: 'pediu_uma_pessoa', motivo: 'pediu para falar com uma pessoa' }

  if (novas.every((m) => m.type === 'sticker' || (m.type === 'text' && ehSoConfirmacao(m.content)))) {
    // R20: "ok" depois de pergunta, valor ou mídia nossa espera um retorno da equipe.
    const ultimaNossa = mensagens.findLast(ehPessoa)
    const pede = ultimaNossa && !ehMensagemPix(ultimaNossa) && (ultimaNossa.type !== 'text' || /[?？]/.test(ultimaNossa.content ?? '') || temFormatoDePreco(ultimaNossa.content))
    return pede
      ? { acao: 'acionar', assunto: 'pedido_em_andamento', motivo: 'confirmou algo que perguntamos ou enviamos' }
      : { acao: 'ignorar', assunto: 'saudacao', motivo: 'só confirmação ou agradecimento' }
  }
  return null
}

export type EntradaAnalise = {
  mensagens: MensagemIA[]
  now: Date
  marcacoes: MarcacaoDia[]
  cotacaoCentavos: number | null
}

/** Mensagens exatas enviadas à OpenAI (já mascaradas). Separado para poder conferir sem gastar. */
export function montarPedido({ mensagens, now, marcacoes, cotacaoCentavos }: EntradaAnalise): OpenAI.Chat.ChatCompletionMessageParam[] {
  const mascara = criarMascara()
  const novas = new Set(mensagensNovas(mensagens))
  const linha = (m: MensagemIA) => {
    const texto = descrever(m)
    if (!texto) return []
    const de = m.direction === 'inbound' ? 'cliente' : ehPessoa(m) ? 'loja' : 'mensagem automática da loja'
    return [{ de, texto: mascara.mascarar(texto).slice(0, MAX_TEXTO) }]
  }
  const recentes = mensagens.slice(-MAX_HISTORICO)
  const conversa = {
    historico: recentes.filter((m) => !novas.has(m)).flatMap(linha),
    novas: recentes.filter((m) => novas.has(m)).flatMap(linha),
  }
  return [
    { role: 'system', content: SYSTEM_PROMPT },
    { role: 'system', content: `${contextoDoDia(now, marcacoes)}\n\n${contextoAliancas(cotacaoCentavos)}` },
    { role: 'user', content: JSON.stringify(conversa) },
  ]
}

type PedidoIA = OpenAI.Chat.ChatCompletionCreateParamsNonStreaming

/** Faz UMA chamada paga, já dentro do teto do mês (`chamarComTeto`), sem repetir sozinha. Null = não coube no teto. */
export type ChamarIA = (
  pedido: PedidoIA,
  opcoes: { timeout: number; maxRetries: 0 },
) => Promise<OpenAI.Chat.ChatCompletion | null>

/** Null = o teto do mês não deixou nem a primeira chamada. Falha da OpenAI é lançada. */
export async function analisarConversa(chamar: ChamarIA, entrada: EntradaAnalise): Promise<DecisaoIA | null> {
  const uso: UsoIA = { entrada: 0, entradaEmCache: 0, saida: 0, chamadas: 0 }
  const base = { item: 'nenhum', texto: '', abrePendencia: false, problemas: [] as Problema[], uso }

  const regra = decidirPorRegra(entrada.mensagens)
  if (regra) return { ...base, ...regra, origem: 'regra' }

  const acionar = (motivo: string, extra: Partial<DecisaoIA> = {}): DecisaoIA =>
    ({ ...base, acao: 'acionar', assunto: 'fora_da_base', motivo, origem: 'trava', ...extra })

  const pedido = montarPedido(entrada)
  const textosDoCliente = entrada.mensagens.filter((m) => m.direction === 'inbound').map((m) => m.content ?? '')
  const ultimaDaLoja = entrada.mensagens.findLast((m) => m.direction !== 'inbound' && m.type === 'text')?.content ?? ''
  const domingoMarcado = entrada.marcacoes.some((m) => diaDaSemana(m.data) === 0)

  // Segunda tentativa só para "grama" (R11); qualquer outro problema vai direto para a equipe.
  for (let tentativa = 1; ; tentativa++) {
    const r = await chamar(
      { model: MODELO_IA, messages: pedido, response_format: FORMATO, max_completion_tokens: 800, reasoning_effort: 'none', store: false },
      { timeout: TEMPO_LIMITE_MS, maxRetries: 0 },
    )
    // Sem verba para refazer a "grama": fica para a equipe, como se a segunda também tivesse falhado.
    if (!r) return tentativa === 1 ? null : acionar(MOTIVO_BARRADA, { problemas: ['grama'] })
    uso.chamadas++
    uso.entrada += r.usage?.prompt_tokens ?? 0
    uso.entradaEmCache += r.usage?.prompt_tokens_details?.cached_tokens ?? 0
    uso.saida += r.usage?.completion_tokens ?? 0

    const escolha = r.choices[0]
    if (!escolha || escolha.finish_reason !== 'stop' || escolha.message.refusal) return acionar(MOTIVO_SEM_RESPOSTA)
    let bruto: unknown
    try {
      bruto = JSON.parse(escolha.message.content ?? '')
    } catch {
      return acionar(MOTIVO_SEM_RESPOSTA)
    }
    const lido = RespostaSchema.safeParse(bruto)
    if (!lido.success) return acionar(MOTIVO_SEM_RESPOSTA)

    const { acao, assunto, item, motivo } = lido.data
    if (acao !== 'responder') return { ...base, acao, assunto, item, motivo, origem: 'ia' }

    const texto = ajustarEstilo(formatarParaWhatsApp(lido.data.texto), ultimaDaLoja)
    if ((ASSUNTOS_DA_EQUIPE as readonly string[]).includes(assunto)) return acionar(motivo, { assunto, item, barrado: texto })
    if (item === 'nenhum' && assunto !== 'saudacao') return acionar('a IA não achou a resposta na nossa base', { assunto, barrado: texto })

    const problemas = conferirResposta(texto, { textosDoCliente, cotacaoCentavos: entrada.cotacaoCentavos, domingoMarcado })
    if (problemas.length === 0) return { ...base, acao, assunto, item, texto, motivo, abrePendencia: prometeVerificar(texto), origem: 'ia' }
    if (problemas.length === 1 && problemas[0] === 'grama' && tentativa === 1) {
      pedido.push({ role: 'system', content: 'Refaça sem usar a palavra "grama" nem peso em gramas: o cliente não falou nisso.' })
      continue
    }
    return acionar(MOTIVO_BARRADA, { assunto, item, problemas, barrado: texto })
  }
}
