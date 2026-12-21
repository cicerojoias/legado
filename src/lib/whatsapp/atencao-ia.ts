import type { PrismaClient } from '@prisma/client'
import { ehEnvioAceito } from './aguardando'
import { classificarAtencaoIa, type AtencaoIa } from './atencao-ia-texto'
import { mensagensNovas } from './ia-analise'
import { conversasLiberadas } from './sugestoes'

const JANELA_24H = 24 * 60 * 60 * 1000

export type ConversaParaAtencao = {
  id: string
  nao_precisa_em: Date | null
  finalizada_em: Date | null
}

/**
 * Busca, em lote e sem N+1, o destaque ativo ("Orçamento pendente" ou "Precisa de você")
 * para uma página de conversas da lista. Só devolve a última sugestão `tipo = 'resposta'`
 * quando `chave_sugestoes` está ligada, a conversa está liberada, `acao === 'acionar'`,
 * não foi fechada/usada, está dentro da janela de 24 h e ainda corresponde à última
 * mensagem do cliente sem resposta.
 */
export async function buscarAtencaoIa(
  db: PrismaClient,
  conversas: ConversaParaAtencao[],
  agora: Date = new Date(),
): Promise<Map<string, AtencaoIa>> {
  const resultado = new Map<string, AtencaoIa>()
  if (conversas.length === 0) return resultado

  const ajustes = await db.waSettings.findUnique({
    where: { id: 'singleton' },
    select: { chave_sugestoes: true },
  })
  if (ajustes?.chave_sugestoes !== true) return resultado

  const lista = conversasLiberadas()
  const liberadas = lista === 'todas' ? conversas : conversas.filter((c) => lista.includes(c.id))
  if (liberadas.length === 0) return resultado

  const mapaConversas = new Map(liberadas.map((c) => [c.id, c]))
  const corte24h = new Date(agora.getTime() - JANELA_24H)

  // Busca a sugestão mais recente por conversa (sem filtrar acao antes, para que um
  // "responder" ou "ignorar" mais novo não deixe um "acionar" antigo reaparecer).
  const sugestoes = await db.waSugestao.findMany({
    where: {
      conversation_id: { in: liberadas.map((c) => c.id) },
      tipo: 'resposta',
      created_at: { gt: corte24h },
    },
    distinct: ['conversation_id'],
    orderBy: [{ conversation_id: 'asc' }, { created_at: 'desc' }, { id: 'desc' }],
    select: {
      conversation_id: true,
      mensagem_id: true,
      acao: true,
      assunto: true,
      motivo: true,
      fechada_em: true,
      usada_em: true,
      mensagem: { select: { created_at: true, timestamp: true } },
    },
  })

  const candidatas = sugestoes.filter((s) => {
    if (s.acao !== 'acionar' || s.fechada_em || s.usada_em) return false
    if (s.mensagem.timestamp.getTime() <= corte24h.getTime()) return false
    const conv = mapaConversas.get(s.conversation_id)
    if (!conv) return false
    const corte = Math.max(conv.nao_precisa_em?.getTime() ?? 0, conv.finalizada_em?.getTime() ?? 0)
    return s.mensagem.created_at.getTime() > corte
  })
  if (candidatas.length === 0) return resultado

  const minCreatedAt = new Date(Math.min(...candidatas.map((s) => s.mensagem.created_at.getTime())))
  const msgs = await db.waMessage.findMany({
    where: {
      conversation_id: { in: candidatas.map((s) => s.conversation_id) },
      created_at: { gte: minCreatedAt },
    },
    orderBy: [{ created_at: 'asc' }, { id: 'asc' }],
    select: {
      id: true,
      conversation_id: true,
      direction: true,
      type: true,
      content: true,
      status: true,
      sent_by: true,
      forwarded: true,
      wa_message_id: true,
      created_at: true,
      timestamp: true,
      automatica: true,
    },
  })

  const porConversa = new Map<string, typeof msgs>()
  for (const m of msgs) {
    const grupo = porConversa.get(m.conversation_id)
    if (grupo) grupo.push(m)
    else porConversa.set(m.conversation_id, [m])
  }

  for (const s of candidatas) {
    const conv = mapaConversas.get(s.conversation_id)
    if (!conv) continue
    const corte = Math.max(conv.nao_precisa_em?.getTime() ?? 0, conv.finalizada_em?.getTime() ?? 0)
    const linhas = (porConversa.get(s.conversation_id) ?? []).filter(
      (m) => m.created_at.getTime() >= s.mensagem.created_at.getTime(),
    )
    const validas = linhas
      .filter((m) => m.direction === 'inbound' || ehEnvioAceito(m))
      .map((m) => ({
        id: m.id,
        direction: m.direction,
        type: m.type,
        content: m.content,
        sent_by: m.forwarded ? null : m.sent_by,
        automatica: m.automatica,
        resolvida: m.direction === 'inbound' && m.created_at.getTime() <= corte,
      }))
    const novas = mensagensNovas(validas)
    const ultima = novas.at(-1)
    const ultimaDoCliente = Math.max(
      0,
      ...linhas.filter((m) => m.direction === 'inbound').map((m) => m.timestamp.getTime()),
    )
    if (ultima?.id !== s.mensagem_id || agora.getTime() - ultimaDoCliente >= JANELA_24H) continue
    const atencao = classificarAtencaoIa(s.acao, s.assunto, s.motivo)
    if (atencao) resultado.set(s.conversation_id, atencao)
  }

  return resultado
}
