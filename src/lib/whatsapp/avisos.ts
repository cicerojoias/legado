import type { PrismaClient } from '@prisma/client'
import { marcacoesEntre } from '@/lib/loja/dias-core'
import { aberturaAtual, agoraEmRecife, instanteEmRecife, minutosAbertosEntre, somarDias } from './agenda-loja'
import { contarAguardando, ehOkOuJoinha } from './aguardando'
import { ehSoConfirmacao } from './confirmacao'
import { VALIDADE_MS } from './presenca'
import { responsaveisEfetivos } from './responsavel'
import { quemSilenciou } from './silencio'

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

  const entregas = await entregar(db, agora, enviar, validas, {
    chave: (v) => chaveDoLembrete(v.nivel, v.id, v.desde),
    soResponsavel: (v) => v.nivel === 'm30',
    respeitaSilencio: true,
    montar: montarPush,
  })
  for (const { item, chegou } of entregas) {
    if (chegou === 0) {
      resultado.liberadas++
      continue
    }
    resultado[item.nivel]++
    resultado.aparelhos += chegou
  }
  return resultado
}

/**
 * Envio das reservas já reconferidas: um push por pessoa e por rodada, com todas as conversas dela.
 * Conclui o que chegou a algum aparelho e libera o que não chegou a nenhum (T-R2.10).
 */
export async function entregar<T extends { id: string }>(
  db: PrismaClient,
  agora: Date,
  enviar: EnviarPush,
  itens: T[],
  regras: {
    chave: (item: T) => string
    soResponsavel: (item: T) => boolean
    /** Tira da lista quem silenciou a conversa (etapa 8b). */
    respeitaSilencio: boolean
    /** Todos silenciaram: por padrão ninguém recebe; 'avisa-todos' ignora o silêncio (decisão 6 da C). */
    todosSilenciaram?: 'avisa-todos'
    montar: (lista: T[], unreadCount: number) => object
  },
): Promise<{ item: T; chegou: number }[]> {
  const aparelhos = await db.waPushSubscription.findMany({
    where: { user: { ativo: true, role: { in: ['GERENTE', 'ADMIN', 'SUPER_ADMIN'] } } },
    select: { endpoint: true, p256dh: true, auth: true, userId: true },
  })
  const porUsuario = new Map<string, Aparelho[]>()
  for (const a of aparelhos) porUsuario.set(a.userId, [...(porUsuario.get(a.userId) ?? []), a])
  const todos = [...porUsuario.keys()]

  // Só o responsável de hoje (R16) quando a regra pede; sem responsável, ou sem aparelho, vai a todos.
  const responsaveis = await responsaveisEfetivos(db, itens.map((v) => v.id), agora)
  const silenciados = regras.respeitaSilencio
    ? await quemSilenciou(db, itens.map((v) => v.id), agora)
    : new Map<string, Set<string>>()
  const elegiveis = new Map(itens.map((v) => {
    const lista = todos.filter((u) => !silenciados.get(v.id)?.has(u))
    return [v.id, lista.length === 0 && regras.todosSilenciaram === 'avisa-todos' ? todos : lista] as const
  }))
  const destinatarios = new Map<string, readonly string[]>(itens.map((v) => {
    const resp = responsaveis.get(v.id)
    const lista = elegiveis.get(v.id)!
    // Responsável sem aparelho ou que silenciou: vai aos outros.
    return [v.id, regras.soResponsavel(v) && resp && lista.includes(resp.id) ? [resp.id] : lista] as const
  }))

  const unreadCount = await contarAguardando(db)
  const aceitosPorUsuario = new Map<string, number>()
  const enviarRodada = async (alvo: T[], dest: Map<string, readonly string[]>) => {
    const doUsuario = new Map<string, T[]>()
    for (const v of alvo) for (const u of dest.get(v.id)!) doUsuario.set(u, [...(doUsuario.get(u) ?? []), v])
    for (const [userId, lista] of doUsuario) {
      const payload = regras.montar(lista, unreadCount)
      const envios = await Promise.allSettled((porUsuario.get(userId) ?? []).map((a) => enviar(a, payload)))
      aceitosPorUsuario.set(userId, (aceitosPorUsuario.get(userId) ?? 0) + envios.filter((e) => e.status === 'fulfilled').length)
    }
  }
  const chegouDe = (id: string) => destinatarios.get(id)!.reduce((soma, u) => soma + (aceitosPorUsuario.get(u) ?? 0), 0)

  await enviarRodada(itens, destinatarios)

  // Decisão 3: se o responsável tem aparelho, mas nenhum aceitou, o aviso dele cai para todos na mesma rodada.
  const semResposta = itens.filter((v) => destinatarios.get(v.id)!.length < elegiveis.get(v.id)!.length && chegouDe(v.id) === 0)
  if (semResposta.length > 0) {
    const reserva = new Map(semResposta.map((v) => [v.id, elegiveis.get(v.id)!.filter((u) => !destinatarios.get(v.id)!.includes(u))] as const))
    await enviarRodada(semResposta, reserva)
    for (const v of semResposta) destinatarios.set(v.id, elegiveis.get(v.id)!)
  }

  const entregas: { item: T; chegou: number }[] = []
  for (const item of itens) {
    const chegou = chegouDe(item.id)
    if (chegou === 0) await liberarAviso(db, regras.chave(item))
    else await concluirAviso(db, regras.chave(item), chegou, agora)
    entregas.push({ item, chegou })
  }
  return entregas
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

// ── Janela de 24 h da Meta (M13b, etapa 4) ─────────────────────────────────────────────────────────

const HORA_MS = 60 * 60 * 1000
const JANELA_META_MS = 24 * HORA_MS
const ANTECEDENCIA_JANELA_MS = 2 * HORA_MS

/**
 * Quando avisar: 2 h antes de a janela vencer, em hora de relógio (a loja fechada não adia). Se cair na
 * madrugada (22h–7h de Recife, T-R2.14), adianta para as 20h anteriores.
 */
export function instanteDoAvisoDaJanela(ultimaDoCliente: Date): Date {
  const alvo = new Date(ultimaDoCliente.getTime() + JANELA_META_MS - ANTECEDENCIA_JANELA_MS)
  const { iso, hora } = agoraEmRecife(alvo)
  if (hora >= 22) return instanteEmRecife(iso, 20 * 60)
  if (hora < 7) return instanteEmRecife(somarDias(iso, -1), 20 * 60)
  return alvo
}

export type ResultadoJanela = { candidatas: number; avisadas: number; liberadas: number; aparelhos: number }

type NaJanela = { id: string; nome: string; ultima: number; vence: Date }

const chaveDaJanela = (v: NaJanela) => `janela24:${v.id}:${v.ultima}`

/** Última mensagem do cliente de cada conversa, só as que ainda estão dentro das 24 h. */
async function ultimasDoCliente(db: PrismaClient, ids: string[], agora: Date): Promise<Map<string, number>> {
  const linhas = await db.waMessage.groupBy({
    by: ['conversation_id'],
    where: { conversation_id: { in: ids }, direction: 'inbound', timestamp: { gt: new Date(agora.getTime() - JANELA_META_MS) } },
    _max: { timestamp: true },
  })
  return new Map(linhas.map((l) => [l.conversation_id, l._max.timestamp!.getTime()]))
}

/**
 * Conversas "Aguardando nós" com a janela vencendo. O relógio é a ÚLTIMA mensagem do cliente (não o
 * `aguardando_desde`, que marca a primeira sem resposta): mensagem nova reinicia as 24 h e abre chave nova.
 * Janela já vencida não avisa. Sem corte de publicação (decisão de 13/12/2026).
 */
export async function processarJanela24h(db: PrismaClient, agora: Date, enviar: EnviarPush): Promise<ResultadoJanela> {
  const resultado: ResultadoJanela = { candidatas: 0, avisadas: 0, liberadas: 0, aparelhos: 0 }
  const pendentes = { status: { not: 'resolved' }, aguardando_desde: { not: null } }

  const conversas = await db.waConversation.findMany({
    where: pendentes,
    select: { id: true, contact: { select: { name: true } } },
  })
  if (conversas.length === 0) return resultado

  const ultimas = await ultimasDoCliente(db, conversas.map((c) => c.id), agora)
  const vencendo: NaJanela[] = conversas.flatMap((c) => {
    const ultima = ultimas.get(c.id)
    if (ultima === undefined || instanteDoAvisoDaJanela(new Date(ultima)) > agora) return []
    return [{ id: c.id, nome: c.contact.name?.trim() || 'Cliente', ultima, vence: new Date(ultima + JANELA_META_MS) }]
  }).sort((a, b) => a.ultima - b.ultima)
  resultado.candidatas = vencendo.length
  if (vencendo.length === 0) return resultado

  const reservadas: NaJanela[] = []
  for (const v of vencendo) {
    if (await reservarAviso(db, { chave: chaveDaJanela(v), tipo: 'janela24', conversaId: v.id, agora })) reservadas.push(v)
  }
  if (reservadas.length === 0) return resultado

  // Reconferido antes de enviar: selo zerado, finalizada ou mensagem nova do cliente cancelam.
  const ids = reservadas.map((v) => v.id)
  const aindaPendentes = new Set((await db.waConversation.findMany({
    where: { id: { in: ids }, ...pendentes },
    select: { id: true },
  })).map((c) => c.id))
  const atuais = await ultimasDoCliente(db, ids, agora)
  const validas: NaJanela[] = []
  for (const v of reservadas) {
    if (aindaPendentes.has(v.id) && atuais.get(v.id) === v.ultima) validas.push(v)
    else {
      await liberarAviso(db, chaveDaJanela(v))
      resultado.liberadas++
    }
  }
  if (validas.length === 0) return resultado

  const entregas = await entregar(db, agora, enviar, validas, {
    chave: chaveDaJanela,
    soResponsavel: () => false, // M13b relembra a equipe toda
    respeitaSilencio: false, // última rede antes de perder o prazo da Meta
    montar: (lista, unreadCount) => montarPushDaJanela(lista, unreadCount, agora),
  })
  for (const { chegou } of entregas) {
    if (chegou === 0) {
      resultado.liberadas++
      continue
    }
    resultado.avisadas++
    resultado.aparelhos += chegou
  }
  return resultado
}

export function quandoFecha(vence: Date, agora: Date): string {
  const v = agoraEmRecife(vence)
  const dia = v.iso === agoraEmRecife(agora).iso ? 'hoje' : 'amanhã'
  return `${dia} às ${String(v.hora).padStart(2, '0')}:${String(v.minuto).padStart(2, '0')}`
}

/** `lista` vem ordenada: a primeira é a que fecha antes. */
function montarPushDaJanela(lista: NaJanela[], unreadCount: number, agora: Date) {
  const base = { icon: '/icon-192.png', badge: '/notification-badge-v2.png', type: 'wa-janela', unreadCount }
  if (lista.length === 1) {
    const [v] = lista
    return {
      ...base,
      title: v.nome,
      body: `A janela de 24 h fecha ${quandoFecha(v.vence, agora)}. Responda antes disso.`,
      conversationId: v.id,
      url: `/inbox/${v.id}`,
    }
  }
  const nomes = lista.slice(0, 3).map((v) => v.nome).join(', ')
  const resto = lista.length > 3 ? ` e mais ${lista.length - 3}` : ''
  return {
    ...base,
    title: `${lista.length} conversas com a janela de 24 h fechando`,
    body: `${nomes}${resto}. A primeira fecha ${quandoFecha(lista[0].vence, agora)}.`,
    url: '/inbox',
  }
}

// ── Loja fechada: aviso à equipe na abertura (M13, etapa 8) ────────────────────────────────────────
// Na chegada vale o push de mensagem (M7), sem mudança. Nada vai ao cliente.

const EQUIPE_ATIVA_MS = 30 * 60 * 1000

/** Mensagem que sozinha não cobra a equipe: figurinha ou agradecimento (M13c). Número do menu cobra. */
function dispensavel(m: { type: string; content: string | null }): boolean {
  if (m.type === 'sticker') return true
  if (m.type !== 'text') return false
  const texto = m.content?.trim() ?? ''
  // "Ok"/👍 fica de fora do agradecimento: pode ser o aceite de um orçamento (R20).
  return ehSoConfirmacao(texto) && !ehOkOuJoinha(texto)
}

export type ResultadoAbertura = { candidatas: number; avisadas: number; liberadas: number; aparelhos: number }

type NaAbertura = { id: string; nome: string }

/**
 * Só durante o expediente: conversas ainda "Aguardando nós" com mensagem do cliente recebida desde o
 * fechamento anterior. Uma vez por conversa e por abertura. Não avisa com alguém no chat, resposta
 * humana há menos de 30 min ou IA pausada (M13c).
 */
export async function processarAbertura(db: PrismaClient, agora: Date, enviar: EnviarPush): Promise<ResultadoAbertura> {
  const resultado: ResultadoAbertura = { candidatas: 0, avisadas: 0, liberadas: 0, aparelhos: 0 }
  const hoje = agoraEmRecife(agora).iso
  const marcacoes = await marcacoesEntre(db, somarDias(hoje, -14), hoje)
  const expediente = aberturaAtual(agora, marcacoes)
  if (!expediente) return resultado
  const noPeriodo = { direction: 'inbound', type: { not: 'deleted' }, created_at: { gte: expediente.fechouAntes, lt: expediente.abriu } }
  const pendentes = { status: { not: 'resolved' }, aguardando_desde: { not: null }, ia_pausada_em: null }

  const buscar = async (ids?: string[]) => {
    const conversas = await db.waConversation.findMany({
      where: {
        ...(ids ? { id: { in: ids } } : {}),
        ...pendentes,
        messages: { some: noPeriodo },
        presencas: { none: { visto_em: { gt: new Date(agora.getTime() - VALIDADE_MS) } } },
        NOT: { messages: { some: {
          direction: 'outbound',
          status: { in: ['sent', 'delivered', 'read'] },
          sent_by: { notIn: ['ai'] },
          created_at: { gt: new Date(agora.getTime() - EQUIPE_ATIVA_MS) },
        } } },
      },
      select: {
        id: true,
        aguardando_desde: true,
        contact: { select: { name: true } },
        messages: { where: noPeriodo, select: { type: true, content: true, created_at: true } },
      },
      orderBy: { aguardando_desde: 'asc' },
    })
    return conversas
      // Só o que ainda está pendente: o que veio antes do selo já foi respondido.
      .filter((c) => c.messages.some((m) => m.created_at >= c.aguardando_desde! && !dispensavel(m)))
      .map((c): NaAbertura => ({ id: c.id, nome: c.contact.name?.trim() || 'Cliente' }))
  }
  const chave = (v: NaAbertura) => `abertura:${v.id}:${expediente.abriu.getTime()}`

  const candidatas = await buscar()
  resultado.candidatas = candidatas.length
  const reservadas: NaAbertura[] = []
  for (const v of candidatas) {
    if (await reservarAviso(db, { chave: chave(v), tipo: 'abertura', conversaId: v.id, agora })) reservadas.push(v)
  }
  if (reservadas.length === 0) return resultado

  // Reconferido antes de enviar: respondeu, abriu o chat, pausou ou finalizou no meio do caminho.
  const aindaValem = new Set((await buscar(reservadas.map((v) => v.id))).map((v) => v.id))
  const validas: NaAbertura[] = []
  for (const v of reservadas) {
    if (aindaValem.has(v.id)) validas.push(v)
    else {
      await liberarAviso(db, chave(v))
      resultado.liberadas++
    }
  }
  if (validas.length === 0) return resultado

  const entregas = await entregar(db, agora, enviar, validas, {
    chave,
    soResponsavel: () => false,
    respeitaSilencio: true,
    montar: montarPushDaAbertura,
  })
  for (const { chegou } of entregas) {
    if (chegou === 0) {
      resultado.liberadas++
      continue
    }
    resultado.avisadas++
    resultado.aparelhos += chegou
  }
  return resultado
}

function montarPushDaAbertura(lista: NaAbertura[], unreadCount: number) {
  const base = { icon: '/icon-192.png', badge: '/notification-badge-v2.png', type: 'wa-abertura', unreadCount }
  if (lista.length === 1) {
    const [v] = lista
    return { ...base, title: v.nome, body: 'Escreveu com a loja fechada e ainda espera resposta.', conversationId: v.id, url: `/inbox/${v.id}` }
  }
  const nomes = lista.slice(0, 3).map((v) => v.nome).join(', ')
  return {
    ...base,
    title: `${lista.length} conversas da loja fechada sem resposta`,
    body: lista.length > 3 ? `${nomes} e mais ${lista.length - 3}.` : `${nomes}.`,
    url: '/inbox',
  }
}
