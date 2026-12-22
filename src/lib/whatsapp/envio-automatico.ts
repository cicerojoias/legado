import type { Prisma, PrismaClient, WaMessage } from '@prisma/client'
import { ASSUNTOS_LIBERAVEIS } from './ai-prompt'
import { recalcularAguardando } from './aguardando'
import { entregar, liberarAviso, reservarAviso, type EnviarPush } from './avisos'
import { contarEnviadasNoMes } from './consumo-avisos'
import type { Destinatario } from './contato'
import { travarConversa } from './conversa-lock'
import { META_TEMPO_LIMITE_MS } from './meta-client'
import { MAX_IDADE_ENVIO_MS, motivoParaNaoEnviar, type DepsM11 } from './placar'
import { conversasLiberadas } from './sugestoes'
import { concluirEnvioIa, rastreioDoEnvio } from './envio-ia-status'

/**
 * Entrega C, etapa 10 (C2, T-R2.4): a IA responde o cliente sozinha, um assunto liberado por vez.
 * Portões: `chave_envio_automatico` + `chave_sugestoes`, as duas listas de teste (`IA_SUGESTOES_CONVERSAS` e
 * `IA_ENVIO_AUTO_CONVERSAS`), assunto liberado e não bloqueado, mensagem do cliente depois da liberação, cota da
 * Meta abaixo de META_LIMITE_IA, resposta em um bloco só e sem "Vou verificar" (R6). Fora isso, a regra M11
 * inteira (`motivoParaNaoEnviar`).
 * Ordem: trava a conversa → rechecagem completa → grava "enviando" → solta a trava → envia UMA vez na Meta → trava
 * de novo e grava enviada ou falhou. Falha ou dúvida nunca reenvia: avisa a equipe e o selo continua.
 */

/** Decisão 2 (21/12/2026): o envio automático para quando o mês chega a este total de envios na Meta. */
export const META_LIMITE_IA = 850
/** Reserva da IA mais velha que isso: a função caiu no meio do envio. Não segura mais a equipe. */
export const RESERVA_VELHA_MS = META_TEMPO_LIMITE_MS + 45_000
const POR_RODADA = 5
const MINUTO = 60_000
/**
 * Até quando um push de falha perdido ainda é refeito, contado da criação da mensagem. Precisa passar bem de
 * RESERVA_VELHA_MS + 5 min (reserva do aviso sem conclusão). Depois disso valem o selo e os lembretes.
 */
export const JANELA_REAVISO_MS = 30 * MINUTO

/**
 * Decisão 4: ausente ou vazia = nenhuma; ids de conversa = só essas; `todos` = todas.
 * `?? ''` é obrigatório: `undefined` faria `conversasLiberadas` cair na lista das SUGESTÕES.
 */
export const conversasComEnvioAuto = (valor = process.env.IA_ENVIO_AUTO_CONVERSAS) => conversasLiberadas(valor ?? '')

/** Decisão 4: no começo, só resposta de uma mensagem (duas partes separadas por linha em branco ficam como sugestão). */
export const ehBlocoUnico = (texto: string) => !/\n[ \t]*\n/.test(texto.trim())

type Db = PrismaClient | Prisma.TransactionClient

async function envioLigado(db: Db): Promise<boolean> {
  const ajustes = await db.waSettings.findUnique({ where: { id: 'singleton' }, select: { chave_envio_automatico: true } })
  return ajustes?.chave_envio_automatico === true
}

export type DepsEnvio = DepsM11 & {
  conversasEnvio: () => 'todas' | string[]
  /** `rastreio` volta nos status da Meta: se a função cair depois do "ok", o webhook completa a gravação. */
  enviarTexto: (destino: Destinatario, texto: string, rastreio: string) => Promise<string>
  enviarPush: EnviarPush
  /** Hora em que a função pode ser cortada. Sem folga para um envio inteiro, a rodada não começa outro. */
  prazo?: Date
}

/** Folga antes do prazo da função, além dos 15 s da Meta: as duas transações e o push de falha. */
export const MARGEM_PRAZO_MS = 20_000

export type ResultadoEnvio = {
  parado: 'chave' | 'lista' | 'sem_assunto' | 'limite_meta' | null
  avaliadas: number
  enviadas: number
  falharam: number
  /** Reservas presas (função caiu antes da Meta responder) marcadas como falhou nesta rodada. */
  presas: number
  /** Pushes de falha que tinham se perdido em rodada anterior e chegaram agora. */
  reavisadas: number
  /** A rodada parou antes do fim porque não havia tempo para mais um envio. */
  semTempo: boolean
}


type Candidata = {
  id: string
  conversation_id: string
  mensagem_id: string
  acao: string
  assunto: string
  texto: string | null
  cotacao_centavos: number | null
  created_at: Date
  mensagem: { created_at: Date }
}

export async function processarEnviosAutomaticos(db: PrismaClient, agora: Date, deps: DepsEnvio): Promise<ResultadoEnvio> {
  const r: ResultadoEnvio = { parado: null, avaliadas: 0, enviadas: 0, falharam: 0, presas: 0, reavisadas: 0, semTempo: false }
  // Antes da varredura: a falha marcada nesta rodada já tenta o push na hora e só volta aqui na próxima.
  try {
    r.reavisadas = await reavisarFalhas(db, agora, deps.enviarPush)
  } catch (err) {
    console.error('[envio-automatico] novo aviso de falha não rodou:', err instanceof Error ? err.message : 'desconhecido')
  }
  // Antes dos portões: uma reserva presa precisa virar "falhou" e avisar a equipe mesmo com a chave já desligada.
  try {
    r.presas = await marcarEnviosPresos(db, agora, deps.enviarPush)
  } catch (err) {
    console.error('[envio-automatico] varredura de reservas presas falhou:', err instanceof Error ? err.message : 'desconhecido')
  }
  if (!(await envioLigado(db)) || !(await deps.chaveLigada(db))) return { ...r, parado: 'chave' }
  const sugestoes = deps.conversasLiberadas()
  const envio = deps.conversasEnvio()
  if ((sugestoes !== 'todas' && sugestoes.length === 0) || (envio !== 'todas' && envio.length === 0)) return { ...r, parado: 'lista' }
  const naLista = (id: string) => (sugestoes === 'todas' || sugestoes.includes(id)) && (envio === 'todas' || envio.includes(id))

  const liberados = new Map((await db.waPlacarAssunto.findMany({
    // Só os liberáveis: `buscar_ou_entregar` e os da equipe nunca vão sozinhos, mesmo com linha liberada no banco.
    where: { assunto: { in: [...ASSUNTOS_LIBERAVEIS] }, liberado_em: { not: null }, bloqueado_em: null },
    select: { assunto: true, liberado_em: true },
  })).map((p) => [p.assunto, p.liberado_em!]))
  if (liberados.size === 0) return { ...r, parado: 'sem_assunto' }
  if ((await contarEnviadasNoMes(db, agora)) >= META_LIMITE_IA) return { ...r, parado: 'limite_meta' }

  const candidatas: Candidata[] = await db.waSugestao.findMany({
    where: {
      tipo: 'resposta',
      acao: 'responder',
      assunto: { in: [...liberados.keys()] },
      abre_pendencia: false,
      fechada_em: null,
      usada_em: null,
      texto: { not: null },
      created_at: { gte: new Date(agora.getTime() - MAX_IDADE_ENVIO_MS - 2 * MINUTO) },
      ...(envio === 'todas' ? {} : { conversation_id: { in: envio } }),
    },
    orderBy: { created_at: 'asc' },
    take: 20,
    select: {
      id: true, conversation_id: true, mensagem_id: true, acao: true, assunto: true, texto: true,
      cotacao_centavos: true, created_at: true, mensagem: { select: { created_at: true } },
    },
  })

  for (const s of candidatas) {
    if (r.enviadas + r.falharam >= POR_RODADA) break
    if (!naLista(s.conversation_id) || !s.texto || !ehBlocoUnico(s.texto)) continue
    const liberadoEm = liberados.get(s.assunto)
    // Mensagem anterior à liberação do assunto: nunca responde o que chegou antes do ok.
    if (!liberadoEm || s.mensagem.created_at.getTime() < liberadoEm.getTime()) continue
    r.avaliadas++
    // Conferência sem trava, para não travar a conversa à toa; a decisiva vem dentro da reserva.
    if (await motivoParaNaoEnviar(db, s, agora, deps.envelheceu)) continue
    if (deps.prazo && Date.now() + META_TEMPO_LIMITE_MS + MARGEM_PRAZO_MS > deps.prazo.getTime()) {
      r.semTempo = true // a próxima rodada (1 min) pega esta sugestão, se ainda valer
      break
    }
    const resultado = await enviarUma(db, s, agora, deps)
    if (resultado === 'enviada') r.enviadas++
    else if (resultado === 'falhou') r.falharam++
  }
  return r
}

async function enviarUma(db: PrismaClient, s: Candidata, agora: Date, deps: DepsEnvio): Promise<'enviada' | 'falhou' | 'desistiu'> {
  const texto = s.texto!
  // 1) Reserva: com a conversa travada, confere tudo de novo e grava a mensagem como "enviando".
  const reserva = await db.$transaction(async (tx) => {
    if (!(await travarConversa(tx, s.conversation_id))) return null
    if (!(await envioLigado(tx))) return null
    const placar = await tx.waPlacarAssunto.findUnique({ where: { assunto: s.assunto }, select: { liberado_em: true, bloqueado_em: true } })
    if (!placar?.liberado_em || placar.bloqueado_em || s.mensagem.created_at.getTime() < placar.liberado_em.getTime()) return null
    const valendo = await tx.waSugestao.findFirst({
      where: { id: s.id, conversation_id: s.conversation_id, usada_em: null, fechada_em: null }, select: { id: true },
    })
    if (!valendo) return null
    if ((await contarEnviadasNoMes(tx, agora)) >= META_LIMITE_IA) return null
    if (await motivoParaNaoEnviar(tx, s, agora, deps.envelheceu)) return null
    const conversa = await tx.waConversation.findUnique({
      where: { id: s.conversation_id },
      select: { contact: { select: { phone: true, meta_user_id: true, name: true } } },
    })
    if (!conversa) return null
    const quando = new Date()
    const mensagem = await tx.waMessage.create({
      data: {
        conversation_id: s.conversation_id,
        direction: 'outbound',
        type: 'text',
        content: texto,
        status: 'pending',
        sent_by: 'ai',
        automatica: 'resposta_ia',
        timestamp: quando,
      },
    })
    await tx.waConversation.updateMany({
      where: { id: s.conversation_id, OR: [{ last_message_at: null }, { last_message_at: { lt: quando } }] },
      data: { last_message_at: quando },
    })
    return { mensagem, contato: conversa.contact }
  })
  if (!reserva) return 'desistiu'

  // 2) Uma tentativa só, sem trava aberta. Erro, prazo estourado ou resposta estranha = falhou, sem reenvio.
  let waMessageId: string | null = null
  try {
    waMessageId = await deps.enviarTexto(reserva.contato, texto, rastreioDoEnvio(reserva.mensagem.id, s.id))
  } catch (err) {
    console.error('[envio-automatico] Meta não confirmou:', err instanceof Error ? err.message.slice(0, 200) : 'desconhecido')
  }

  // 3) Grava o resultado com a trava; o selo "Aguardando" volta a ser calculado (R5).
  // O status da Meta pode ter chegado antes (webhook pelo rastreio): aí a mensagem já não está "enviando" e vale o dele.
  const final = await db.$transaction(async (tx) => {
    await travarConversa(tx, s.conversation_id)
    const alvo = { conversaId: s.conversation_id, mensagemId: reserva.mensagem.id, sugestaoId: s.id }
    if (waMessageId !== null) {
      await concluirEnvioIa(tx, { ...alvo, waMessageId: waMessageId || null, status: 'sent', de: ['pending'] })
      return 'enviada' as const
    }
    const { count } = await tx.waMessage.updateMany({ where: { id: reserva.mensagem.id, status: 'pending' }, data: { status: 'failed' } })
    if (count === 0) return 'enviada' as const // a Meta confirmou pelo webhook durante a espera
    await recalcularAguardando(tx, s.conversation_id)
    return 'falhou' as const
  })

  if (final === 'enviada') return 'enviada'
  await avisarFalha(db, agora, deps.enviarPush, {
    id: s.conversation_id, mensagemId: reserva.mensagem.id, nome: reserva.contato.name?.trim() || 'Cliente',
  }).catch((err) => console.error('[envio-automatico] aviso de falha não saiu:', err instanceof Error ? err.message : 'desconhecido'))
  return 'falhou'
}

/**
 * Reserva da IA "enviando" há mais de RESERVA_VELHA_MS sem nenhum status da Meta: a função caiu antes de a Meta aceitar
 * (se tivesse aceitado, o status com o rastreio já teria chegado). Vira "falhou", o selo volta e a equipe recebe 1 push.
 * Não reenvia: a mensagem falha continua contando como "já respondida" para a IA.
 */
export async function marcarEnviosPresos(db: PrismaClient, agora: Date, enviarPush: EnviarPush): Promise<number> {
  const presas = await db.waMessage.findMany({
    where: {
      direction: 'outbound', automatica: 'resposta_ia', status: 'pending',
      created_at: { lt: new Date(agora.getTime() - RESERVA_VELHA_MS) },
    },
    orderBy: { created_at: 'asc' },
    take: 10,
    select: { id: true, conversation_id: true, conversation: { select: { contact: { select: { name: true } } } } },
  })
  let marcadas = 0
  for (const m of presas) {
    const mudou = await db.$transaction(async (tx) => {
      if (!(await travarConversa(tx, m.conversation_id))) return false
      const { count } = await tx.waMessage.updateMany({ where: { id: m.id, status: 'pending' }, data: { status: 'failed' } })
      if (count > 0) await recalcularAguardando(tx, m.conversation_id)
      return count > 0
    })
    if (!mudou) continue
    marcadas++
    console.warn('[envio-automatico] reserva presa marcada como falhou', { mensagemId: m.id })
    await avisarFalha(db, agora, enviarPush, {
      id: m.conversation_id, mensagemId: m.id, nome: m.conversation.contact.name?.trim() || 'Cliente',
    }).catch((err) => console.error('[envio-automatico] aviso de falha não saiu:', err instanceof Error ? err.message : 'desconhecido'))
  }
  return marcadas
}

/**
 * Push de falha que se perdeu: a função caiu entre gravar "falhou" e avisar, ou nenhum aparelho aceitou. Procura as
 * falhas recentes sem aviso concluído e tenta de novo; `avisarFalha` confere se ainda cabe. Nada vai ao cliente.
 * Só falha sem ID da Meta: a que a Meta aceitou e depois recusou não é deste caso.
 */
export async function reavisarFalhas(db: PrismaClient, agora: Date, enviarPush: EnviarPush): Promise<number> {
  const falhas = await db.waMessage.findMany({
    where: {
      direction: 'outbound', automatica: 'resposta_ia', status: 'failed', wa_message_id: null,
      created_at: { gte: new Date(agora.getTime() - JANELA_REAVISO_MS) },
    },
    orderBy: { created_at: 'asc' },
    select: { id: true, conversation_id: true, conversation: { select: { contact: { select: { name: true } } } } },
  })
  if (falhas.length === 0) return 0
  const avisadas = new Set((await db.waAviso.findMany({
    where: { chave: { in: falhas.map((m) => chaveDaFalha(m.id)) }, concluido_em: { not: null } }, select: { chave: true },
  })).map((a) => a.chave))
  let chegaram = 0
  for (const m of falhas) {
    if (avisadas.has(chaveDaFalha(m.id))) continue
    try {
      if (await avisarFalha(db, agora, enviarPush, {
        id: m.conversation_id, mensagemId: m.id, nome: m.conversation.contact.name?.trim() || 'Cliente',
      })) chegaram++
    } catch (err) {
      console.error('[envio-automatico] aviso de falha não saiu:', err instanceof Error ? err.message : 'desconhecido')
    }
  }
  return chegaram
}

const chaveDaFalha = (mensagemId: string) => `ia-falhou:${mensagemId}`

/**
 * O aviso ainda cabe? Não, se a Meta confirmou depois (webhook), se uma pessoa já mandou algo depois da falha (em
 * qualquer status: ela está na conversa) ou se a espera acabou ("Não precisa", Finalizar, ciclo novo do cliente).
 */
async function falhaAindaVale(db: PrismaClient, mensagemId: string): Promise<boolean> {
  const m = await db.waMessage.findUnique({
    where: { id: mensagemId },
    select: { status: true, wa_message_id: true, created_at: true, conversation_id: true, conversation: { select: { aguardando_desde: true } } },
  })
  if (!m || m.status !== 'failed' || m.wa_message_id) return false
  const espera = m.conversation.aguardando_desde
  if (!espera || espera.getTime() > m.created_at.getTime()) return false
  const daEquipe = await db.waMessage.findFirst({
    where: {
      conversation_id: m.conversation_id, direction: 'outbound', created_at: { gt: m.created_at },
      AND: [{ sent_by: { not: null } }, { sent_by: { not: 'ai' } }],
    },
    select: { id: true },
  })
  return !daEquipe
}

/**
 * Push à equipe (GERENTE+), um por mensagem, mesmo para quem silenciou: o cliente ficou sem a resposta. Reserva,
 * confere de novo e envia; se nenhum aparelho aceitar, a reserva é solta e `reavisarFalhas` tenta na próxima rodada.
 * Devolve se chegou a algum aparelho.
 */
async function avisarFalha(
  db: PrismaClient,
  agora: Date,
  enviar: EnviarPush,
  item: { id: string; mensagemId: string; nome: string },
): Promise<boolean> {
  const chave = chaveDaFalha(item.mensagemId)
  if (!(await reservarAviso(db, { chave, tipo: 'ia_falhou', conversaId: item.id, agora }))) return false
  if (!(await falhaAindaVale(db, item.mensagemId))) {
    await liberarAviso(db, chave)
    return false
  }
  const [entrega] = await entregar(db, agora, enviar, [item], {
    chave: () => chave,
    soResponsavel: () => false,
    respeitaSilencio: false,
    montar: (lista, unreadCount) => ({
      type: 'wa-ia-falhou',
      title: lista[0].nome,
      body: 'A IA não conseguiu enviar a resposta. Responda pela equipe.',
      conversationId: lista[0].id,
      url: `/inbox/${lista[0].id}`,
      icon: '/icon-192.png',
      badge: '/notification-badge-v2.png',
      unreadCount,
    }),
  })
  return entrega.chegou > 0
}

// ── Envio da equipe × envio da IA ─────────────────────────────────────────────────────────────────────

export type RascunhoHumano = { ok: true; mensagem: WaMessage } | { ok: false; motivo: 'sem_conversa' | 'ia_enviando' }

/** Mensagem para a pessoa quando a IA está enviando na mesma conversa. */
export const AVISO_IA_ENVIANDO = 'A IA está respondendo esta conversa agora. Confira a resposta dela antes de enviar.'

/**
 * Grava o rascunho "enviando" de um envio da equipe com a conversa travada (T-R2.4). Se a IA estiver no meio de um
 * envio, recusa: a pessoa vê a resposta da IA chegar e decide. Reserva da IA presa (função caiu) não segura: vira
 * "falhou" e a equipe segue.
 */
export async function criarRascunhoHumano(
  db: PrismaClient,
  data: Prisma.WaMessageUncheckedCreateInput,
  agora: Date = new Date(),
): Promise<RascunhoHumano> {
  return db.$transaction(async (tx) => {
    if (!(await travarConversa(tx, data.conversation_id))) return { ok: false, motivo: 'sem_conversa' }
    const daIa = await tx.waMessage.findFirst({
      where: { conversation_id: data.conversation_id, automatica: 'resposta_ia', status: 'pending' },
      select: { id: true, created_at: true },
    })
    if (daIa) {
      if (agora.getTime() - daIa.created_at.getTime() < RESERVA_VELHA_MS) return { ok: false, motivo: 'ia_enviando' }
      await tx.waMessage.update({ where: { id: daIa.id }, data: { status: 'failed' } })
    }
    return { ok: true, mensagem: await tx.waMessage.create({ data }) }
  })
}
