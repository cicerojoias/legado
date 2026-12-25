import type { PixCobranca, Prisma, PrismaClient } from '@prisma/client'
import { ehEnvioAceito } from '@/lib/whatsapp/aguardando'
import { travarConversa } from '@/lib/whatsapp/conversa-lock'
import { emissaoLiberada } from './cobranca-core'
import { comCodigoAceito } from './envio'
import { mercadoPagoConfigurado } from './mercado-pago'
import type { FichaSchema } from './pedido'
import { paraTela, type CobrancaTela, type PixDaConversa, type PixDaLista } from './tela'
import type { z } from 'zod'

/** Leituras e ficha para as telas. Tudo sai do contato, não da conversa: o histórico sobrevive à exclusão dela. */

const MENSAGEM = { select: { direction: true, type: true, wa_message_id: true, status: true } } satisfies Prisma.PixCobranca$codigo_mensagemArgs
const LIGADOS = { codigo_mensagem: MENSAGEM, aviso_mensagem: MENSAGEM, lancamento: { select: { deletado_at: true } } }
const HISTORICO_MAX = 200
const ABERTAS = ['criando', 'pendente', 'revisar']

type Db = PrismaClient | Prisma.TransactionClient

export const podeCobrar = (conversationId: string) => mercadoPagoConfigurado() && emissaoLiberada(conversationId)

export async function pixDaConversa(db: PrismaClient, conversationId: string, agora = new Date()): Promise<PixDaConversa | null> {
  const conversa = await db.waConversation.findUnique({
    where: { id: conversationId },
    select: { contact: { select: {
      nome_personalizado: true,
      ficha: { select: { email: true, resumo: true } },
      cobrancas: { orderBy: { created_at: 'desc' }, take: HISTORICO_MAX, include: LIGADOS },
    } } },
  })
  if (!conversa) return null
  const { ficha, cobrancas, nome_personalizado } = conversa.contact
  const aceitas = await comCodigoAceito(db, cobrancas)
  return {
    podeCobrar: podeCobrar(conversationId),
    cobrancas: cobrancas.map((c) => paraTela(c, aceitas.has(c.id), agora)),
    ficha: { nomePersonalizado: nome_personalizado, email: ficha?.email ?? null, resumo: ficha?.resumo ?? null },
  }
}

/** A cobrança só responde pela conversa do mesmo cliente. Conversa excluída e refeita: passa a usar a atual. */
export async function cobrancaDoCliente(db: PrismaClient, conversationId: string, cobrancaId: string): Promise<PixCobranca | null> {
  const conversa = await db.waConversation.findUnique({ where: { id: conversationId }, select: { contact_id: true } })
  if (!conversa) return null
  const c = await db.pixCobranca.findFirst({ where: { id: cobrancaId, contact_id: conversa.contact_id } })
  if (c && c.conversation_id === null) {
    await db.pixCobranca.updateMany({ where: { id: c.id, conversation_id: null }, data: { conversation_id: conversationId } })
    return { ...c, conversation_id: conversationId }
  }
  return c
}

export async function lerParaTela(db: PrismaClient, ids: string[], agora = new Date()): Promise<CobrancaTela[]> {
  const linhas = await db.pixCobranca.findMany({ where: { id: { in: ids } }, orderBy: { created_at: 'desc' }, include: LIGADOS })
  const aceitas = await comCodigoAceito(db, linhas)
  return linhas.map((c) => paraTela(c, aceitas.has(c.id), agora))
}

/** Com cobrança aberta, a IA não pode oferecer a chave avulsa. */
export async function temPixAberto(db: Db, conversationId: string): Promise<boolean> {
  const n = await db.pixCobranca.count({
    where: { estado: { in: ABERTAS }, contact: { conversations: { some: { id: conversationId } } } },
  })
  return n > 0
}

/** Confirmação automática não ocupa a prévia da lista: esconderia a pergunta do cliente. O nulo precisa entrar à parte. */
export const ULTIMA_DA_LISTA = {
  where: { OR: [{ automatica: null }, { automatica: { not: 'pix_confirmado' } }] },
  orderBy: { timestamp: 'desc' },
  take: 1,
} satisfies Prisma.WaConversation$messagesArgs

export async function buscarPixDaLista(db: PrismaClient, conversas: { id: string; contact_id: string }[]): Promise<Map<string, PixDaLista>> {
  const mapa = new Map<string, PixDaLista>()
  if (conversas.length === 0) return mapa
  const linhas = await db.pixCobranca.findMany({
    where: { contact_id: { in: conversas.map((c) => c.contact_id) }, OR: [{ estado: 'pago', visto_em: null }, { estado: 'pendente' }] },
    orderBy: [{ pago_em: 'desc' }, { created_at: 'desc' }],
    select: { contact_id: true, estado: true, valor_centavos: true, codigo_mensagem_id: true, codigo_mensagem: MENSAGEM },
  })
  const porContato = new Map<string, PixDaLista>()
  for (const l of linhas) {
    if (!l.contact_id) continue
    const p = porContato.get(l.contact_id) ?? { recebidoCentavos: null, abertas: [] }
    porContato.set(l.contact_id, p)
    if (l.estado === 'pago') p.recebidoCentavos ??= l.valor_centavos
    else p.abertas.push({ valorCentavos: l.valor_centavos, mensagemId: l.codigo_mensagem && ehEnvioAceito(l.codigo_mensagem) ? l.codigo_mensagem_id : null })
  }
  for (const c of conversas) {
    const p = porContato.get(c.contact_id)
    if (p) mapa.set(c.id, p)
  }
  return mapa
}

/** Edição da ficha. O registro guarda só qual campo mudou, nunca o conteúdo. */
export async function salvarFicha(
  db: PrismaClient, conversationId: string, usuarioId: string, e: z.output<typeof FichaSchema>,
): Promise<boolean> {
  const salvou = await db.$transaction(async (tx) => {
    if (!(await travarConversa(tx, conversationId))) return false
    const { contact_id } = await tx.waConversation.findUniqueOrThrow({ where: { id: conversationId }, select: { contact_id: true } })
    if (e.campo === 'nome') {
      await tx.waContact.update({ where: { id: contact_id }, data: { nome_personalizado: e.valor } })
    } else {
      const dados = { [e.campo]: e.valor, atualizado_por: usuarioId }
      await tx.waFicha.upsert({ where: { contact_id }, create: { contact_id, ...dados }, update: dados })
    }
    await tx.log.create({ data: { acao: 'WA_FICHA_EDITADA', usuario_id: usuarioId, detalhe: JSON.stringify({ contatoId: contact_id, campo: e.campo, apagou: e.valor === null }) } })
    // Avisa as outras telas pelo tempo real: a ficha é fechada para ele.
    await tx.waConversation.update({ where: { id: conversationId }, data: { updated_at: new Date() } })
    return true
  })
  return salvou
}
