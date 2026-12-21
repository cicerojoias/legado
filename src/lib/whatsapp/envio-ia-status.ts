import type { Prisma, PrismaClient } from '@prisma/client'
import { recalcularAguardando } from './aguardando'
import { travarConversa } from './conversa-lock'

/**
 * Entrega C, etapa 10: fecha o envio automático da IA, pelo cron (resposta da Meta) ou pelo webhook (status com o
 * rastreio, quando a função caiu depois de a Meta aceitar). Módulo leve: o webhook importa daqui.
 */

/** `ia:<mensagem>:<sugestão>`, ids nossos (uuid), nunca dado do cliente. Vai em `biz_opaque_callback_data`. */
const RASTREIO = /^ia:([0-9a-f-]{36}):([0-9a-f-]{36})$/
export const rastreioDoEnvio = (mensagemId: string, sugestaoId: string) => `ia:${mensagemId}:${sugestaoId}`

/**
 * Fecha um envio da IA aceito pela Meta: mensagem enviada, cartão usado pela IA (`usada_por` nulo), espera da análise
 * zerada e selo recalculado. Chamar com a trava da conversa. Só sai de um status de `de`: nunca volta "delivered" para
 * "sent" nem mexe em mensagem que não seja resposta da IA. Devolve se mudou algo.
 */
export async function concluirEnvioIa(
  tx: Prisma.TransactionClient,
  c: {
    conversaId: string; mensagemId: string; sugestaoId: string; waMessageId: string | null
    status: 'sent' | 'delivered' | 'read'; de: ('pending' | 'failed')[]
  },
): Promise<boolean> {
  const { count } = await tx.waMessage.updateMany({
    where: {
      id: c.mensagemId, conversation_id: c.conversaId, direction: 'outbound', automatica: 'resposta_ia',
      status: { in: c.de }, ...(c.de.includes('failed') ? { wa_message_id: null } : {}),
    },
    data: { status: c.status, ...(c.waMessageId ? { wa_message_id: c.waMessageId } : {}) },
  })
  if (count === 0) return false
  const mensagem = await tx.waMessage.findUniqueOrThrow({ where: { id: c.mensagemId }, select: { created_at: true } })
  await tx.waSugestao.updateMany({
    where: { id: c.sugestaoId, conversation_id: c.conversaId, usada_em: null }, data: { usada_em: new Date() },
  })
  // Respondida, a IA não precisa mais analisar (a não ser que o cliente tenha escrito de novo depois).
  await tx.waConversation.updateMany({
    where: {
      id: c.conversaId, analisar_em: { not: null },
      messages: { none: { direction: 'inbound', created_at: { gt: mensagem.created_at } } },
    },
    data: { analisar_em: null },
  })
  await recalcularAguardando(tx, c.conversaId)
  return true
}

/**
 * Webhook: status sent/delivered/read com o rastreio da IA para uma mensagem ainda "enviando" ou "falhou" e sem ID da
 * Meta = a função caiu (ou estourou os 15 s) depois de a Meta aceitar. Completa a gravação e desfaz o "falhou".
 * Devolve false quando não é o caso (o webhook segue o caminho normal pelo `wa_message_id`).
 */
export async function recuperarEnvioPeloStatus(
  db: PrismaClient,
  rastreio: string | undefined,
  waMessageId: string,
  status: string,
): Promise<boolean> {
  const partes = rastreio ? RASTREIO.exec(rastreio) : null
  if (!partes || (status !== 'sent' && status !== 'delivered' && status !== 'read')) return false
  const [, mensagemId, sugestaoId] = partes
  const mensagem = await db.waMessage.findUnique({
    where: { id: mensagemId }, select: { conversation_id: true, automatica: true, wa_message_id: true },
  })
  if (!mensagem || mensagem.automatica !== 'resposta_ia' || mensagem.wa_message_id) return false
  // Outra mensagem já tem esse ID (não deveria): não arrisca a trava única.
  if (await db.waMessage.findUnique({ where: { wa_message_id: waMessageId }, select: { id: true } })) return false
  const feito = await db.$transaction(async (tx) => {
    if (!(await travarConversa(tx, mensagem.conversation_id))) return false
    return concluirEnvioIa(tx, {
      conversaId: mensagem.conversation_id, mensagemId, sugestaoId, waMessageId, status, de: ['pending', 'failed'],
    })
  })
  if (feito) console.warn('[envio-automatico] envio da IA confirmado pelo status da Meta', { mensagemId, status })
  return feito
}
