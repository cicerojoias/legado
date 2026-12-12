import type { PrismaClient } from '@prisma/client'
import { marcacoesEntre } from '@/lib/loja/dias-core'
import { agoraEmRecife, minutosAbertosEntre } from './agenda-loja'
import { contarAguardando } from './aguardando'
import { responsaveisEfetivos } from './responsavel'

/**
 * Lembretes de 30 min e 2 h (M8) e reserva atômica de avisos (T-R2.25). Entrega B, etapa 3.
 * - A chave do lembrete leva o `aguardando_desde`: responder, "Não precisa" ou Finalizar zera o selo
 *   (cancela) e uma mensagem nova abre um ciclo novo com chave nova.
 * - Reserva ANTES de enviar (INSERT … ON CONFLICT DO NOTHING). Nada entregue = reserva apagada e o
 *   próximo minuto tenta de novo (T-R2.10). Reserva que ficou sem conclusão (queda no meio) é
 *   reassumida após 5 min.
 */

/**
 * Decisão de 09/12/2026: só entram lembretes de esperas iniciadas depois deste instante fixo (a fila
 * antiga fica só com o selo; sem enxurrada na primeira rodada). Fixo no código, nunca `now()`.
 * É o instante da publicação da etapa 3 (12/12/2026, 20h10 de Recife).
 */
export const INICIO_DOS_LEMBRETES = Date.parse('2026-12-12T23:10:00.000Z')

export const MINUTOS_LEMBRETE_30 = 30
export const MINUTOS_LEMBRETE_2H = 120
const RECLAMAR_APOS_MS = 5 * 60 * 1000

export type Aparelho = { endpoint: string; p256dh: string; auth: string }
export type EnviarPush = (aparelho: Aparelho, payload: object) => Promise<void>

type Db = Pick<PrismaClient, '$queryRaw' | 'waAviso'>

export async function reservarAviso(
  db: Db,
  aviso: { chave: string; tipo: string; conversaId: string | null; agora: Date },
): Promise<boolean> {
  const novo = await db.$queryRaw<{ id: string }[]>`
    INSERT INTO public.wa_avisos (id, chave, tipo, conversa_id, reservado_em)
    VALUES (gen_random_uuid()::text, ${aviso.chave}, ${aviso.tipo}, ${aviso.conversaId}::text, ${aviso.agora})
    ON CONFLICT (chave) DO NOTHING
    RETURNING id`
  if (novo.length > 0) return true
  const limite = new Date(aviso.agora.getTime() - RECLAMAR_APOS_MS)
  const reassumido = await db.$queryRaw<{ id: string }[]>`
    UPDATE public.wa_avisos SET reservado_em = ${aviso.agora}
    WHERE chave = ${aviso.chave} AND concluido_em IS NULL AND reservado_em < ${limite}
    RETURNING id`
  return reassumido.length > 0
}

export async function concluirAviso(db: Db, chave: string, enviados: number, agora: Date) {
  await db.waAviso.updateMany({ where: { chave }, data: { concluido_em: agora, enviados } })
}

/** Nada saiu (ou foi cancelado): apaga a reserva ainda aberta, para o próximo ciclo tentar de novo. */
export async function liberarAviso(db: Db, chave: string) {
  await db.waAviso.deleteMany({ where: { chave, concluido_em: null } })
}

type Nivel = 'm30' | 'h2'
export type ResultadoLembretes = {
  candidatas: number
  m30: number
  h2: number
  liberadas: number
  aparelhos: number
}

const chaveDoLembrete = (nivel: Nivel, conversaId: string, desde: Date) => `lembrete-${nivel}:${conversaId}:${desde.getTime()}`

export async function processarLembretes(
  db: PrismaClient,
  agora: Date,
  enviar: EnviarPush,
  inicio: number = INICIO_DOS_LEMBRETES,
): Promise<ResultadoLembretes> {
  const resultado: ResultadoLembretes = { candidatas: 0, m30: 0, h2: 0, liberadas: 0, aparelhos: 0 }

  const conversas = await db.waConversation.findMany({
    where: {
      status: { not: 'resolved' },
      aguardando_desde: { gte: new Date(inicio), lte: new Date(agora.getTime() - MINUTOS_LEMBRETE_30 * 60000) },
    },
    select: { id: true, aguardando_desde: true, contact: { select: { name: true } } },
  })
  if (conversas.length === 0) return resultado

  const maisAntiga = new Date(Math.min(...conversas.map((c) => c.aguardando_desde!.getTime())))
  const marcacoes = await marcacoesEntre(db, agoraEmRecife(maisAntiga).iso, agoraEmRecife(agora).iso)

  // Só o nível mais alto vencido: se o cron ficou parado, sai o de 2 h e o de 30 min não sai depois.
  const vencidas = conversas.flatMap((c) => {
    const desde = c.aguardando_desde!
    const minutos = minutosAbertosEntre(desde, agora, marcacoes)
    const nivel: Nivel | null = minutos >= MINUTOS_LEMBRETE_2H ? 'h2' : minutos >= MINUTOS_LEMBRETE_30 ? 'm30' : null
    return nivel ? [{ id: c.id, desde, nome: c.contact.name?.trim() || 'Cliente', nivel }] : []
  })
  resultado.candidatas = vencidas.length
  if (vencidas.length === 0) return resultado

  // Reserva atômica; só quem reservou envia.
  const reservadas: typeof vencidas = []
  for (const v of vencidas) {
    if (await reservarAviso(db, { chave: chaveDoLembrete(v.nivel, v.id, v.desde), tipo: `lembrete_${v.nivel}`, conversaId: v.id, agora })) {
      reservadas.push(v)
    }
  }
  if (reservadas.length === 0) return resultado

  // Reconferido antes de enviar: respondeu, "Não precisa" ou finalizou no meio do caminho = cancela.
  const atuais = new Map((await db.waConversation.findMany({
    where: { id: { in: reservadas.map((v) => v.id) } },
    select: { id: true, aguardando_desde: true, status: true },
  })).map((c) => [c.id, c]))
  const validas: typeof vencidas = []
  for (const v of reservadas) {
    const atual = atuais.get(v.id)
    if (atual && atual.status !== 'resolved' && atual.aguardando_desde?.getTime() === v.desde.getTime()) validas.push(v)
    else {
      await liberarAviso(db, chaveDoLembrete(v.nivel, v.id, v.desde))
      resultado.liberadas++
    }
  }
  if (validas.length === 0) return resultado

  const aparelhos = await db.waPushSubscription.findMany({
    where: { user: { ativo: true, role: { in: ['GERENTE', 'ADMIN', 'SUPER_ADMIN'] } } },
    select: { endpoint: true, p256dh: true, auth: true, userId: true },
  })
  const porUsuario = new Map<string, Aparelho[]>()
  for (const a of aparelhos) porUsuario.set(a.userId, [...(porUsuario.get(a.userId) ?? []), a])
  const todos = [...porUsuario.keys()]

  // 30 min: responsável de hoje (R16); sem responsável, ou sem aparelho, vai a todos. 2 h: todos.
  const responsaveis = await responsaveisEfetivos(db, validas.map((v) => v.id), agora)
  const destinatarios = new Map<string, readonly string[]>(validas.map((v) => {
    const resp = responsaveis.get(v.id)
    return [v.id, v.nivel === 'm30' && resp && porUsuario.has(resp.id) ? [resp.id] : todos] as const
  }))

  const unreadCount = await contarAguardando(db)
  const aceitosPorUsuario = new Map<string, number>()
  // Um push por pessoa e por rodada, com todas as conversas dela.
  const enviarRodada = async (alvo: typeof validas, dest: Map<string, readonly string[]>) => {
    const doUsuario = new Map<string, typeof validas>()
    for (const v of alvo) for (const u of dest.get(v.id)!) doUsuario.set(u, [...(doUsuario.get(u) ?? []), v])
    for (const [userId, lista] of doUsuario) {
      const payload = montarPush(lista, unreadCount)
      const envios = await Promise.allSettled((porUsuario.get(userId) ?? []).map((a) => enviar(a, payload)))
      aceitosPorUsuario.set(userId, (aceitosPorUsuario.get(userId) ?? 0) + envios.filter((e) => e.status === 'fulfilled').length)
    }
  }
  const chegouDe = (id: string) => destinatarios.get(id)!.reduce((soma, u) => soma + (aceitosPorUsuario.get(u) ?? 0), 0)

  await enviarRodada(validas, destinatarios)

  // Decisão 3: se o responsável tem aparelho, mas nenhum aceitou, o de 30 min cai para todos na mesma rodada.
  const semResposta = validas.filter((v) => destinatarios.get(v.id)!.length < todos.length && chegouDe(v.id) === 0)
  if (semResposta.length > 0) {
    const reserva = new Map(semResposta.map((v) => [v.id, todos.filter((u) => !destinatarios.get(v.id)!.includes(u))] as const))
    await enviarRodada(semResposta, reserva)
    for (const v of semResposta) destinatarios.set(v.id, todos)
  }

  for (const v of validas) {
    const chegou = chegouDe(v.id)
    const chave = chaveDoLembrete(v.nivel, v.id, v.desde)
    if (chegou === 0) {
      await liberarAviso(db, chave)
      resultado.liberadas++
      continue
    }
    await concluirAviso(db, chave, chegou, agora)
    resultado[v.nivel]++
    resultado.aparelhos += chegou
  }
  return resultado
}

/** Um push por pessoa: uma conversa abre ela; várias abrem a lista. */
function montarPush(lista: { id: string; nome: string; nivel: Nivel }[], unreadCount: number) {
  const base = { icon: '/icon-192.png', badge: '/notification-badge-v2.png', type: 'wa-lembrete', unreadCount }
  if (lista.length === 1) {
    const [v] = lista
    return {
      ...base,
      title: v.nome,
      body: v.nivel === 'h2' ? 'Espera resposta há mais de 2 h de loja aberta.' : 'Espera resposta há mais de 30 min de loja aberta.',
      conversationId: v.id,
      url: `/inbox/${v.id}`,
    }
  }
  const nomes = lista.slice(0, 3).map((v) => v.nome).join(', ')
  return {
    ...base,
    title: `${lista.length} conversas esperando resposta`,
    body: lista.length > 3 ? `${nomes} e mais ${lista.length - 3}.` : `${nomes}.`,
    url: '/inbox',
  }
}
