import type { Prisma, PrismaClient } from '@prisma/client'
import { ehSoConfirmacao } from './confirmacao'
import { travarConversa } from './conversa-lock'
import { medirWhatsApp } from './metricas'
import { assumirAoResponder, responsavelEfetivo } from './responsavel'
import { temFormatoDePreco } from './valor-no-texto'
import { ehMensagemPix } from '@/lib/pix/textos'

// Publicação da v0.21.8: antes disso o selo não existia.
const PUBLICACAO_DO_SELO = Date.parse('2026-12-04T06:39:48.893Z')

/**
 * Ativação (etapa 10, M10): conversas marcadas em "Revisar" contam o selo desde este instante fixo
 * (00h de Recife de 30/11/2026), para mostrar o que ficou sem resposta na última semana.
 * As demais seguem em PUBLICACAO_DO_SELO. Igual no código e no script de ativação; nunca `now()`.
 */
export const INICIO_DA_REVISAO = Date.parse('2026-11-30T03:00:00.000Z')

const CAMPOS = {
  id: true,
  direction: true,
  type: true,
  content: true,
  status: true,
  sent_by: true,
  forwarded: true,
  wa_message_id: true,
  created_at: true,
  reaction: true,
  reaction_at: true,
  replyToId: true,
  automatica: true,
} satisfies Prisma.WaMessageSelect

type Mensagem = Prisma.WaMessageGetPayload<{ select: typeof CAMPOS }>

/** Envio nosso aceito pela Meta (não apagado, com ID e sem falha). */
export function ehEnvioAceito(
  mensagem: Pick<Mensagem, 'direction' | 'type' | 'wa_message_id' | 'status'>,
) {
  return mensagem.direction === 'outbound' && mensagem.type !== 'deleted'
    && Boolean(mensagem.wa_message_id) && ['sent', 'delivered', 'read'].includes(mensagem.status)
}

function pedeRetorno(mensagem: Mensagem) {
  // "Ok" depois da cobrança ou de "Recebemos seu pagamento" não espera nada da equipe.
  if (ehMensagemPix(mensagem)) return false
  return mensagem.type !== 'text' || /[?？]/.test(mensagem.content ?? '') || temFormatoDePreco(mensagem.content)
}

export function ehOkOuJoinha(texto: string | null) {
  return /^(?:ok(?:ay|k|ok)?\b|👍)/iu.test(texto?.trim() ?? '')
}

function calcularSelo(mensagens: Mensagem[], corte: number): Date | null {
  const envios = new Map(mensagens.filter(ehEnvioAceito).map((m) => [m.id, m]))
  const eventos = mensagens.flatMap((mensagem) => {
    const evento = { mensagem, em: mensagem.created_at, reacao: false }
    if (mensagem.reaction_at && envios.has(mensagem.id)
        && mensagem.reaction?.startsWith('👍') && pedeRetorno(mensagem)) {
      return [evento, { mensagem, em: mensagem.reaction_at, reacao: true }]
    }
    return [evento]
  })
  eventos.sort((a, b) => {
    const ordem = a.em.getTime() - b.em.getTime()
    if (ordem !== 0) return ordem
    // Na mesma fração de segundo, preservar a pendência quando a ordem for incerta.
    const peso = (evento: typeof a) => Number(evento.reacao || evento.mensagem.direction === 'inbound')
    return peso(a) - peso(b) || a.mensagem.id.localeCompare(b.mensagem.id)
  })

  let aguardando: Date | null = null
  let ultimoEnvio: Mensagem | undefined
  for (const { mensagem, em, reacao } of eventos) {
    if (!reacao && envios.has(mensagem.id)) ultimoEnvio = mensagem
    if (em.getTime() <= corte) continue

    if (reacao) {
      aguardando ??= em
    } else if (mensagem.direction === 'outbound') {
      // R5: só resposta de pessoa ou a resposta final da IA limpa; menu, boas-vindas e avisos automáticos não.
      const respondeu = (mensagem.sent_by && mensagem.sent_by !== 'ai' && !mensagem.forwarded) || mensagem.automatica === 'resposta_ia'
      if (envios.has(mensagem.id) && respondeu) aguardando = null
    } else if (mensagem.type !== 'deleted') {
      if (mensagem.type !== 'text' || !ehSoConfirmacao(mensagem.content)) {
        aguardando ??= em
      } else if (ehOkOuJoinha(mensagem.content)) {
        const envio = (mensagem.replyToId && envios.get(mensagem.replyToId)) || ultimoEnvio
        if (envio && pedeRetorno(envio)) aguardando ??= em
      }
    }
  }
  return aguardando
}

/** Chamar dentro da transação que detém a trava da conversa. */
export async function recalcularAguardando(tx: Prisma.TransactionClient, conversationId: string) {
  const conversa = await tx.waConversation.findUniqueOrThrow({
    where: { id: conversationId },
    select: { aguardando_desde: true, nao_precisa_em: true, finalizada_em: true, status: true, revisar: true },
  })
  const corte = Math.max(
    conversa.revisar ? INICIO_DA_REVISAO : PUBLICACAO_DO_SELO,
    conversa.nao_precisa_em?.getTime() ?? 0,
    conversa.finalizada_em?.getTime() ?? 0,
  )
  const aguardando = conversa.status === 'resolved' ? null : calcularSelo(
    await tx.waMessage.findMany({ where: { conversation_id: conversationId }, select: CAMPOS }),
    corte,
  )
  if (aguardando?.getTime() !== conversa.aguardando_desde?.getTime()) {
    await tx.waConversation.update({ where: { id: conversationId }, data: { aguardando_desde: aguardando } })
  }
}

export async function registrarEnvioHumano(
  db: PrismaClient,
  conversationId: string,
  messageId: string,
  data: { status: 'sent' | 'failed'; wa_message_id?: string },
) {
  const inicio = performance.now()
  let resultado: 'ok' | 'erro' = 'erro'
  try {
    const mensagem = await db.$transaction(async (tx) => {
      if (!(await travarConversa(tx, conversationId))) throw new Error('Conversa não encontrada')
      // M3: "sem responsável" é conferido antes de gravar o envio, que muda a janela da R16.
      // Responder em conversa finalizada (ex.: "obrigado, volte sempre") não assume: só o cliente reabre (M5a).
      const { status } = await tx.waConversation.findUniqueOrThrow({ where: { id: conversationId }, select: { status: true } })
      const livre = data.status === 'sent' && status !== 'resolved' && !(await responsavelEfetivo(tx, conversationId))
      // O webhook pode ter gravado este mesmo envio antes (rastreio do Pix): "entregue" não volta a "enviada".
      const ja = data.wa_message_id
        ? await tx.waMessage.findFirst({ where: { id: messageId, conversation_id: conversationId, wa_message_id: data.wa_message_id } })
        : null
      const salva = ja ?? await tx.waMessage.update({ where: { id: messageId, conversation_id: conversationId }, data })
      // Resposta humana aceita pela Meta tira a conversa do "Revisar" (M10); antes do recálculo, que usa o corte normal.
      const respostaHumana = ehEnvioAceito(salva) && Boolean(salva.sent_by) && salva.sent_by !== 'ai' && !salva.forwarded
      if (respostaHumana) {
        await tx.waConversation.updateMany({ where: { id: conversationId, revisar: true }, data: { revisar: false } })
        // M14: respondida, a IA não precisa mais sugerir. Vale só se o cliente não escreveu durante o envio.
        await tx.waConversation.updateMany({
          where: {
            id: conversationId, analisar_em: { not: null },
            messages: { none: { direction: 'inbound', created_at: { gt: salva.created_at } } },
          },
          data: { analisar_em: null },
        })
      }
      await recalcularAguardando(tx, conversationId)
      // A primeira resposta humana aceita pela Meta assume a conversa sem responsável.
      if (respostaHumana && salva.sent_by) {
        await assumirAoResponder(tx, conversationId, salva.sent_by, livre)
      }
      return salva
    })
    if (data.status === 'sent') resultado = 'ok'
    return mensagem
  } finally {
    medirWhatsApp('envio', inicio, resultado)
  }
}

export async function dispensarAguardando(db: PrismaClient, conversationId: string) {
  const inicio = performance.now()
  let resultado: 'ok' | 'erro' = 'erro'
  try {
    const existe = await db.$transaction(async (tx) => {
      if (!(await travarConversa(tx, conversationId))) return false
      await tx.waConversation.updateMany({
        where: { id: conversationId, aguardando_desde: { not: null } },
        data: { nao_precisa_em: new Date(), aguardando_desde: null, revisar: false },
      })
      await tx.waConversation.updateMany({ where: { id: conversationId, analisar_em: { not: null } }, data: { analisar_em: null } })
      return true
    })
    if (existe) resultado = 'ok'
    return existe
  } finally {
    medirWhatsApp('nao_precisa', inicio, resultado)
  }
}

/** Número do ícone do app (etapa 9, T-R2.25): conversas com o selo "Aguardando" (finalizada não tem selo). */
export function contarAguardando(db: Pick<PrismaClient, 'waConversation'>) {
  return db.waConversation.count({ where: { aguardando_desde: { not: null } } })
}
