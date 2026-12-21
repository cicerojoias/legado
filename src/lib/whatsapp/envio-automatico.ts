import type { Prisma, PrismaClient, WaMessage } from '@prisma/client'
import { ASSUNTOS_LIBERAVEIS } from './ai-prompt'
import { recalcularAguardando } from './aguardando'
import { entregar, reservarAviso, type EnviarPush } from './avisos'
import { contarEnviadasNoMes } from './consumo-avisos'
import type { Destinatario } from './contato'
import { travarConversa } from './conversa-lock'
import { META_TEMPO_LIMITE_MS } from './meta-client'
import { MAX_IDADE_ENVIO_MS, motivoParaNaoEnviar, type DepsM11 } from './placar'
import { conversasLiberadas } from './sugestoes'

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
  enviarTexto: (destino: Destinatario, texto: string) => Promise<string>
  enviarPush: EnviarPush
}

export type ResultadoEnvio = {
  parado: 'chave' | 'lista' | 'sem_assunto' | 'limite_meta' | null
  avaliadas: number
  enviadas: number
  falharam: number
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
  const r: ResultadoEnvio = { parado: null, avaliadas: 0, enviadas: 0, falharam: 0 }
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
    waMessageId = await deps.enviarTexto(reserva.contato, texto)
  } catch (err) {
    console.error('[envio-automatico] Meta não confirmou:', err instanceof Error ? err.message.slice(0, 200) : 'desconhecido')
  }

  // 3) Grava o resultado com a trava; o selo "Aguardando" volta a ser calculado (R5).
  await db.$transaction(async (tx) => {
    await travarConversa(tx, s.conversation_id)
    await tx.waMessage.update({
      where: { id: reserva.mensagem.id },
      data: waMessageId !== null ? { status: 'sent', wa_message_id: waMessageId || undefined } : { status: 'failed' },
    })
    if (waMessageId !== null) {
      // Cartão fechado: usada pela IA (`usada_por` nulo). Respondida, a IA não precisa mais analisar.
      await tx.waSugestao.updateMany({ where: { id: s.id, usada_em: null }, data: { usada_em: new Date() } })
      await tx.waConversation.updateMany({
        where: {
          id: s.conversation_id, analisar_em: { not: null },
          messages: { none: { direction: 'inbound', created_at: { gt: reserva.mensagem.created_at } } },
        },
        data: { analisar_em: null },
      })
    }
    await recalcularAguardando(tx, s.conversation_id)
  })

  if (waMessageId !== null) return 'enviada'
  await avisarFalha(db, agora, deps.enviarPush, {
    id: s.conversation_id, mensagemId: reserva.mensagem.id, nome: reserva.contato.name?.trim() || 'Cliente',
  }).catch((err) => console.error('[envio-automatico] aviso de falha não saiu:', err instanceof Error ? err.message : 'desconhecido'))
  return 'falhou'
}

/** Push único à equipe (GERENTE+), mesmo para quem silenciou: o cliente ficou sem a resposta. */
async function avisarFalha(
  db: PrismaClient,
  agora: Date,
  enviar: EnviarPush,
  item: { id: string; mensagemId: string; nome: string },
): Promise<void> {
  const chave = `ia-falhou:${item.mensagemId}`
  if (!(await reservarAviso(db, { chave, tipo: 'ia_falhou', conversaId: item.id, agora }))) return
  await entregar(db, agora, enviar, [item], {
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
