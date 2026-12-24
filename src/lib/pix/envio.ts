import type { PixCobranca, Prisma, PrismaClient } from '@prisma/client'
import { ehEnvioAceito, registrarEnvioHumano } from '@/lib/whatsapp/aguardando'

/** O que se sabe do envio das mensagens do Pix. Módulo leve: o webhook da Meta importa daqui. */

/** `pix:<mensagem>`, id nosso (uuid), nunca dado do cliente. Volta da Meta em `biz_opaque_callback_data`. */
const RASTREIO = /^pix:([0-9a-f-]{36})$/
export const rastreioDoPix = (mensagemId: string) => `pix:${mensagemId}`

/** A Meta respondeu que não. Qualquer outro erro (demora, queda) é incerto: a mensagem pode ter saído. */
export const metaRecusou = (e: unknown) => e instanceof Error && /^Meta (API|Template) error/.test(e.message)

/**
 * Webhook: a Meta aceitou, mas a resposta não chegou a ser gravada (demora de 15 s ou queda da função). Guarda o ID pelo
 * rastreio; daí em diante o status segue o caminho normal pelo `wa_message_id`.
 */
export async function recuperarPixPeloStatus(db: PrismaClient, rastreio: string | undefined, waMessageId: string, status: string): Promise<void> {
  const mensagemId = rastreio && RASTREIO.exec(rastreio)?.[1]
  if (!mensagemId || !['sent', 'delivered', 'read', 'failed'].includes(status)) return
  const m = await db.waMessage.findUnique({ where: { id: mensagemId }, select: { conversation_id: true, automatica: true, wa_message_id: true } })
  if (!m || m.wa_message_id || !m.automatica?.startsWith('pix_')) return
  await registrarEnvioHumano(db, m.conversation_id, mensagemId, { status: status === 'failed' ? 'failed' : 'sent', wa_message_id: waMessageId })
}

type Linha = Pick<PixCobranca, 'id' | 'estado' | 'codigo' | 'conversation_id' | 'codigo_enviado_em'> & { codigo_mensagem: Parameters<typeof ehEnvioAceito>[0] | null }

/**
 * Cobranças cujo código o cliente já tem. Vale qualquer envio aceito, não só o último: um reenvio recusado não desfaz o
 * primeiro. `codigo_enviado_em` cobre a conversa que foi limpa.
 */
export async function comCodigoAceito(db: PrismaClient, linhas: Linha[]): Promise<Set<string>> {
  const aceitas = new Set(linhas.filter((c) => c.codigo_enviado_em || (c.codigo_mensagem && ehEnvioAceito(c.codigo_mensagem))).map((c) => c.id))
  const duvida = linhas.filter((c) => !aceitas.has(c.id) && c.estado === 'pendente' && c.codigo && c.codigo_mensagem && c.conversation_id)
  if (duvida.length === 0) return aceitas
  const mensagens = await codigosEnviados(db, { conversation_id: { in: duvida.map((c) => c.conversation_id!) }, content: { in: duvida.map((c) => c.codigo!) } })
  const codigos = new Set(mensagens.map((m) => m.content))
  for (const c of duvida) if (codigos.has(c.codigo)) aceitas.add(c.id)
  return aceitas
}

async function codigosEnviados(db: Prisma.TransactionClient, onde: Prisma.WaMessageWhereInput) {
  const mensagens = await db.waMessage.findMany({
    where: { ...onde, direction: 'outbound', automatica: 'pix_codigo' },
    select: { content: true, timestamp: true, direction: true, type: true, wa_message_id: true, status: true },
  })
  return mensagens.filter(ehEnvioAceito)
}

/** Antes de apagar as mensagens da conversa: sem isto, um Pix já entregue voltaria a parecer "não enviado". */
export async function guardarCodigosEnviados(tx: Prisma.TransactionClient, conversationId: string): Promise<void> {
  for (const m of await codigosEnviados(tx, { conversation_id: conversationId })) {
    await tx.pixCobranca.updateMany({ where: { conversation_id: conversationId, codigo: m.content, codigo_enviado_em: null }, data: { codigo_enviado_em: m.timestamp } })
  }
}
