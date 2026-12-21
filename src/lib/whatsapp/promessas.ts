import type { PrismaClient } from '@prisma/client'
import { marcacoesEntre } from '@/lib/loja/dias-core'
import {
  agoraEmRecife, instanteEmRecife, janelaParaLembretes, minutosAbertosEntre, somarDias,
  type MarcacaoDia,
} from './agenda-loja'
import { concluirAviso, liberarAviso, reservarAviso, type Aparelho, type EnviarPush } from './avisos'
import { responsaveisEfetivos } from './responsavel'
import { criarMascara } from './mascara'

/**
 * Promessas e "Me lembrar" (M9, entrega B etapa 7). Sem IA: o prazo vem do botão (ou da sugestão por
 * texto), conta em tempo de loja aberta (mesma janela dos lembretes) e a promessa só fecha pelo "Feito"
 * ou ao Finalizar a conversa (decisão de 14/12/2026). Avisos pela reserva atômica de `wa_avisos`.
 */

export const PRAZOS = ['aviso2h', 'amanha', 'umDia', 'data'] as const
export type TipoPrazo = (typeof PRAZOS)[number]
export type Prazo = { tipo: Exclude<TipoPrazo, 'data'> } | { tipo: 'data'; data: string }

export const MINUTOS_JA_TE_AVISO = 120
export const MINUTOS_AVISO_TODOS = 120
const DIAS_BUSCA = 60

/** Marcações dos dias da loja de hoje até o fim da busca. */
export function marcacoesDaBusca(db: Pick<PrismaClient, 'lojaDiaEspecial'>, agora: Date) {
  const hoje = agoraEmRecife(agora).iso
  return marcacoesEntre(db, hoje, somarDias(hoje, DIAS_BUSCA + 2))
}

/** Instante depois de somar N minutos de loja aberta a `desde` (janela dos lembretes). Null se não couber em 60 dias. */
export function somarMinutosAbertos(desde: Date, minutos: number, marcacoes: MarcacaoDia[] = []): Date | null {
  let restanteMs = minutos * 60000
  const primeiro = agoraEmRecife(desde).iso
  for (let i = 0; i <= DIAS_BUSCA; i++) {
    const iso = somarDias(primeiro, i)
    const janela = janelaParaLembretes(iso, marcacoes)
    if (!janela) continue
    const ini = Math.max(desde.getTime(), instanteEmRecife(iso, janela.abre).getTime())
    const fim = instanteEmRecife(iso, janela.fecha).getTime()
    if (fim <= ini) continue
    if (restanteMs <= fim - ini) return new Date(ini + restanteMs)
    restanteMs -= fim - ini
  }
  return null
}

/** Primeiro dia aberto a partir de `iso` (inclusive), com a janela. */
function primeiroDiaAberto(iso: string, marcacoes: MarcacaoDia[]) {
  for (let i = 0; i <= DIAS_BUSCA; i++) {
    const dia = somarDias(iso, i)
    const janela = janelaParaLembretes(dia, marcacoes)
    if (janela) return { iso: dia, janela }
  }
  return null
}

/**
 * Vencimento do prazo (M9): "já te aviso" = 2 h de loja; amanhã = abertura do próximo dia aberto;
 * 1 dia = mesmo horário do próximo dia aberto (dentro do expediente); data = abertura do dia (ou do
 * próximo aberto). Data tem de ser depois de hoje. Null = prazo inválido.
 */
export function calcularVencimento(prazo: Prazo, agora: Date, marcacoes: MarcacaoDia[] = []): Date | null {
  const { iso: hoje, hora, minuto } = agoraEmRecife(agora)
  const amanha = somarDias(hoje, 1)
  switch (prazo.tipo) {
    case 'aviso2h':
      return somarMinutosAbertos(agora, MINUTOS_JA_TE_AVISO, marcacoes)
    case 'amanha': {
      const d = primeiroDiaAberto(amanha, marcacoes)
      return d ? instanteEmRecife(d.iso, d.janela.abre) : null
    }
    case 'umDia': {
      const d = primeiroDiaAberto(amanha, marcacoes)
      if (!d) return null
      const alvo = Math.min(Math.max(hora * 60 + minuto, d.janela.abre), d.janela.fecha - 30)
      return instanteEmRecife(d.iso, Math.max(alvo, d.janela.abre))
    }
    case 'data': {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(prazo.data) || prazo.data <= hoje || prazo.data > somarDias(hoje, DIAS_BUSCA)) return null
      const d = primeiroDiaAberto(prazo.data, marcacoes)
      return d ? instanteEmRecife(d.iso, d.janela.abre) : null
    }
  }
}

// ── Avisos (cron de 1 min) ───────────────────────────────────────────────────────────────────────────

export type ResultadoPromessas = { vencidas: number; avisadas: number; todos: number; liberadas: number; aparelhos: number }

type Nivel = 'vence' | 'todos'
const chaveDaPromessa = (nivel: Nivel, id: string, vence: Date) =>
  `${nivel === 'vence' ? 'promessa' : 'promessa-todos'}:${id}:${vence.getTime()}`

type Candidata = { id: string; conversaId: string; criadaPor: string | null; vence: Date; trecho: string | null; nivel: Nivel }

/**
 * Ao vencer: avisa quem prometeu e o responsável (sem aparelho de nenhum dos dois = todos).
 * +2 h de loja aberta depois do vencimento, ainda aberta: todos (M9).
 */
export async function processarPromessas(db: PrismaClient, agora: Date, enviar: EnviarPush): Promise<ResultadoPromessas> {
  const r: ResultadoPromessas = { vencidas: 0, avisadas: 0, todos: 0, liberadas: 0, aparelhos: 0 }
  const abertas = await db.waPromessa.findMany({
    where: {
      cumprida_em: null, cancelada_em: null, vence_em: { lte: agora },
      OR: [{ avisada_em: null }, { avisada_todos_em: null }],
    },
    select: { id: true, conversation_id: true, criada_por: true, vence_em: true, trecho: true, avisada_em: true },
  })
  if (abertas.length === 0) return r

  const maisAntiga = new Date(Math.min(...abertas.map((p) => p.vence_em.getTime())))
  const marcacoes = await marcacoesEntre(db, agoraEmRecife(maisAntiga).iso, agoraEmRecife(agora).iso)

  const candidatas: Candidata[] = abertas.flatMap((p): Candidata[] => {
    const base = { id: p.id, conversaId: p.conversation_id, criadaPor: p.criada_por, vence: p.vence_em, trecho: p.trecho }
    if (!p.avisada_em) return [{ ...base, nivel: 'vence' as const }]
    return minutosAbertosEntre(p.vence_em, agora, marcacoes) >= MINUTOS_AVISO_TODOS ? [{ ...base, nivel: 'todos' as const }] : []
  })
  r.vencidas = candidatas.length
  if (candidatas.length === 0) return r

  const reservadas: Candidata[] = []
  for (const c of candidatas) {
    if (await reservarAviso(db, { chave: chaveDaPromessa(c.nivel, c.id, c.vence), tipo: `promessa_${c.nivel}`, conversaId: c.conversaId, agora })) {
      reservadas.push(c)
    }
  }
  if (reservadas.length === 0) return r

  // Reconferida depois da reserva: feita, cancelada ou prazo ajustado no meio do caminho = não avisa.
  const atuais = new Map((await db.waPromessa.findMany({
    where: { id: { in: reservadas.map((c) => c.id) } },
    select: { id: true, vence_em: true, cumprida_em: true, cancelada_em: true },
  })).map((p) => [p.id, p]))
  const validas = reservadas.filter((c) => {
    const p = atuais.get(c.id)
    return p && !p.cumprida_em && !p.cancelada_em && p.vence_em.getTime() === c.vence.getTime()
  })
  for (const c of reservadas) {
    if (!validas.includes(c)) {
      await liberarAviso(db, chaveDaPromessa(c.nivel, c.id, c.vence))
      r.liberadas++
    }
  }
  if (validas.length === 0) return r

  const aparelhos = await db.waPushSubscription.findMany({
    where: { user: { ativo: true, role: { in: ['GERENTE', 'ADMIN', 'SUPER_ADMIN'] } } },
    select: { endpoint: true, p256dh: true, auth: true, userId: true },
  })
  const porUsuario = new Map<string, Aparelho[]>()
  for (const a of aparelhos) porUsuario.set(a.userId, [...(porUsuario.get(a.userId) ?? []), a])
  const todos = [...porUsuario.keys()]

  const conversaIds = [...new Set(validas.map((c) => c.conversaId))]
  const responsaveis = await responsaveisEfetivos(db, conversaIds, agora)
  const nomes = new Map((await db.waConversation.findMany({
    where: { id: { in: conversaIds } },
    select: { id: true, contact: { select: { name: true } } },
  })).map((c) => [c.id, c.contact.name?.trim() || 'Cliente']))

  for (const c of validas) {
    const chave = chaveDaPromessa(c.nivel, c.id, c.vence)
    const donos = [...new Set([c.criadaPor, responsaveis.get(c.conversaId)?.id].filter((u): u is string => Boolean(u && porUsuario.has(u))))]
    const destino = c.nivel === 'todos' || donos.length === 0 ? todos : donos
    const payload = montarPush(c, nomes.get(c.conversaId) ?? 'Cliente')
    let chegou = 0
    for (const u of destino) {
      const envios = await Promise.allSettled((porUsuario.get(u) ?? []).map((a) => enviar(a, payload)))
      chegou += envios.filter((e) => e.status === 'fulfilled').length
    }
    if (chegou === 0) {
      await liberarAviso(db, chave)
      r.liberadas++
      continue
    }
    await concluirAviso(db, chave, chegou, agora)
    await db.waPromessa.updateMany({
      where: { id: c.id, vence_em: c.vence },
      data: c.nivel === 'vence' ? { avisada_em: agora } : { avisada_todos_em: agora },
    })
    if (c.nivel === 'vence') r.avisadas++
    else r.todos++
    r.aparelhos += chegou
  }
  return r
}

function montarPush(c: Candidata, nome: string) {
  const trecho = c.trecho ? `: “${c.trecho.slice(0, 80)}”` : ''
  return {
    icon: '/icon-192.png',
    badge: '/notification-badge-v2.png',
    type: 'wa-promessa',
    title: nome,
    body: c.nivel === 'todos'
      ? `Promessa ainda aberta há 2 h de loja${trecho}`
      : `Promessa vencida${trecho}`,
    conversationId: c.conversaId,
    url: `/inbox/${c.conversaId}`,
  }
}

// ── Criar, ajustar, fechar (chamado pelas server actions, que já conferiram o papel) ─────────────────

export type PromessaAberta = { id: string; vence_em: Date; trecho: string | null; origem: string; criada_por: string | null }
export type ErroPromessa = 'NAO_ENCONTRADA' | 'PRAZO_INVALIDO' | 'JA_FECHADA'

const SELECT_ABERTA = { id: true, vence_em: true, trecho: true, origem: true, criada_por: true } as const

export async function listarPromessasAbertas(db: PrismaClient, conversationId: string): Promise<PromessaAberta[]> {
  return db.waPromessa.findMany({
    where: { conversation_id: conversationId, cumprida_em: null, cancelada_em: null },
    orderBy: { vence_em: 'asc' },
    select: SELECT_ABERTA,
  })
}

export async function criarPromessa(
  db: PrismaClient,
  d: { conversationId: string; autorId: string; prazo: Prazo; origem: 'botao' | 'texto' | 'ia'; trecho?: string | null; agora?: Date },
): Promise<{ ok: true; promessa: PromessaAberta } | { ok: false; erro: ErroPromessa }> {
  const agora = d.agora ?? new Date()
  const conversa = await db.waConversation.findUnique({ where: { id: d.conversationId }, select: { id: true } })
  if (!conversa) return { ok: false, erro: 'NAO_ENCONTRADA' }
  const vence = calcularVencimento(d.prazo, agora, await marcacoesDaBusca(db, agora))
  if (!vence) return { ok: false, erro: 'PRAZO_INVALIDO' }
  const trechoLimpo = d.trecho?.trim()
  const trecho = trechoLimpo ? criarMascara().mascarar(trechoLimpo).slice(0, 200) : null
  const promessa = await db.waPromessa.create({
    data: {
      conversation_id: d.conversationId, criada_por: d.autorId, origem: d.origem,
      trecho, vence_em: vence,
    },
    select: SELECT_ABERTA,
  })
  return { ok: true, promessa }
}

/** Novo prazo: zera os avisos (a chave do aviso leva o vencimento, então abre ciclo novo). */
export async function ajustarPromessa(
  db: PrismaClient, promessaId: string, prazo: Prazo, agora: Date = new Date(),
): Promise<{ ok: true; promessa: PromessaAberta } | { ok: false; erro: ErroPromessa }> {
  const vence = calcularVencimento(prazo, agora, await marcacoesDaBusca(db, agora))
  if (!vence) return { ok: false, erro: 'PRAZO_INVALIDO' }
  const { count } = await db.waPromessa.updateMany({
    where: { id: promessaId, cumprida_em: null, cancelada_em: null },
    data: { vence_em: vence, avisada_em: null, avisada_todos_em: null },
  })
  if (count === 0) return { ok: false, erro: await existe(db, promessaId) ? 'JA_FECHADA' : 'NAO_ENCONTRADA' }
  return { ok: true, promessa: await db.waPromessa.findUniqueOrThrow({ where: { id: promessaId }, select: SELECT_ABERTA }) }
}

export async function fecharPromessa(
  db: PrismaClient, promessaId: string, como: 'cumprida' | 'cancelada', agora: Date = new Date(),
): Promise<{ ok: true; conversationId: string } | { ok: false; erro: ErroPromessa }> {
  const { count } = await db.waPromessa.updateMany({
    where: { id: promessaId, cumprida_em: null, cancelada_em: null },
    data: como === 'cumprida' ? { cumprida_em: agora } : { cancelada_em: agora },
  })
  if (count === 0) return { ok: false, erro: await existe(db, promessaId) ? 'JA_FECHADA' : 'NAO_ENCONTRADA' }
  const p = await db.waPromessa.findUniqueOrThrow({ where: { id: promessaId }, select: { conversation_id: true } })
  return { ok: true, conversationId: p.conversation_id }
}

async function existe(db: PrismaClient, id: string) {
  return Boolean(await db.waPromessa.findUnique({ where: { id }, select: { id: true } }))
}
