import type { Prisma, PrismaClient } from '@prisma/client'
import { ASSUNTOS_LIBERAVEIS } from './ai-prompt'
import { ehEnvioAceito } from './aguardando'
import { mensagensNovas } from './ia-analise'
import { equipeOlhouHaPouco } from './presenca'

/**
 * Entrega C, etapa 9: registro do que a IA teria enviado (M11, nada sai ao cliente) e placar por assunto
 * (M15k / R8). Zero mudança no banco: usa `wa_sugestoes` (`enviaria_em`, `resultado`, `avaliacao`, `contada_em`)
 * e `wa_placar_assuntos`.
 */

export const META_ACERTOS_SEGUIDOS = 5
export const JANELA_DESFAZER_RUIM_MS = 15_000
const MINUTO = 60_000
export const MIN_ESPERA_ENVIO_MS = 2 * MINUTO
export const MAX_IDADE_ENVIO_MS = 10 * MINUTO
export const JANELA_HUMANO_RECENTE_MS = 30 * MINUTO
const JANELA_24H_MS = 24 * 60 * MINUTO
const POR_RODADA_M11 = 20
const MENSAGENS_LIDAS = 60
const MAX_EXEMPLOS = 15

export type AssuntoLiberavel = (typeof ASSUNTOS_LIBERAVEIS)[number]

const SET_LIBERAVEIS = new Set<string>(ASSUNTOS_LIBERAVEIS)
export const ehAssuntoLiberavel = (assunto: string): assunto is AssuntoLiberavel => SET_LIBERAVEIS.has(assunto)

export const ROTULOS_ASSUNTOS: Record<AssuntoLiberavel, string> = {
  saudacao: 'Saudação',
  endereco: 'Endereço',
  agendar: 'Agendamento',
  horario: 'Horário',
  pagamento: 'Pagamento',
  correios: 'Correios',
  banho: 'Banho de ouro',
  alianca: 'Alianças',
  conserto: 'Consertos',
  compra_de_ouro: 'Compra de ouro',
  outro_servico: 'Outro serviço',
}

type DbLike = PrismaClient | Prisma.TransactionClient

/** Serializa atualizações de placar do mesmo assunto dentro da transação. */
async function travarAssunto(tx: Prisma.TransactionClient, assunto: string): Promise<void> {
  if (typeof tx.$executeRaw !== 'function') return
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`wa_placar:${assunto}`}))`
}

type LinhaContada = { resultado: string | null; avaliacao: string | null }

const ehVereditoAcerto = (s: LinhaContada) =>
  s.resultado !== 'erro' && s.avaliacao !== 'ruim' && (s.resultado === 'acerto' || s.avaliacao === 'boa')

const ehVereditoErro = (s: LinhaContada) => s.resultado === 'erro' || s.avaliacao === 'ruim'

const elegivelNoPlacar = (s: { tipo: string; acao: string; assunto: string }) =>
  s.tipo === 'resposta' && s.acao === 'responder' && ehAssuntoLiberavel(s.assunto)

async function lerOuBasePlacar(tx: Prisma.TransactionClient, assunto: string) {
  const atual = await tx.waPlacarAssunto.findUnique({ where: { assunto } })
  return {
    existe: atual !== null,
    acertos: atual?.acertos ?? 0,
    acertos_seguidos: atual?.acertos_seguidos ?? 0,
    erros: atual?.erros ?? 0,
    bloqueado_em: atual?.bloqueado_em ?? null,
    liberado_em: atual?.liberado_em ?? null,
  }
}

async function gravarPlacar(
  tx: Prisma.TransactionClient,
  assunto: string,
  dados: { acertos: number; acertos_seguidos: number; erros: number; bloqueado_em: Date | null },
) {
  await tx.waPlacarAssunto.upsert({
    where: { assunto },
    create: { assunto, ...dados },
    update: dados,
  })
}

/** R8: no máximo 1 acerto contado por conversa em cada assunto. */
async function jaContouAcertoNaConversa(
  tx: Prisma.TransactionClient,
  params: { conversationId: string; assunto: string; excetoId: string },
): Promise<boolean> {
  const linhas = await tx.waSugestao.findMany({
    where: {
      conversation_id: params.conversationId,
      assunto: params.assunto,
      tipo: 'resposta',
      acao: 'responder',
      id: { not: params.excetoId },
      contada_em: { not: null },
    },
    select: { resultado: true, avaliacao: true },
  })
  return linhas.some(ehVereditoAcerto)
}

/** 👎 ainda pode ser desfeito: até 15 s, sem `resultado = 'erro'` e sem bloqueio mais novo no assunto. */
function podeDesfazerRuim(
  atual: { resultado: string | null; avaliada_em: Date | null; contada_em: Date | null },
  placar: { bloqueado_em: Date | null },
  agora: Date,
): boolean {
  if (atual.resultado === 'erro' || atual.contada_em === null || atual.avaliada_em === null) return false
  const dentroDaJanela = agora.getTime() - atual.avaliada_em.getTime() <= JANELA_DESFAZER_RUIM_MS
  const mesmoBloqueio = placar.bloqueado_em !== null && placar.bloqueado_em.getTime() === atual.avaliada_em.getTime()
  return dentroDaJanela && mesmoBloqueio
}

/** `erro_ja_contado`: 👍 recusado porque a sugestão já contou como erro (👎 fora dos 15 s ou erro no envio). */
export type ResultadoAvaliacao = boolean | 'erro_ja_contado'

/**
 * Avalia (👍, 👎 ou desfazer) e atualiza o placar M15k/R8 na mesma transação:
 * - Erro sempre vence acerto (zera sequência e bloqueia na hora).
 * - Desfazer 👍 só desconta da sequência atual se a marcação foi depois do último bloqueio.
 * - Desfazer 👎 só reverte erro/bloqueio se ocorrer em até 15 s, sem `resultado = 'erro'` e sem bloqueio mais novo.
 * - Trocar 👎 por 👍 dentro dessa janela = desfazer o 👎 e marcar 👍; fora dela, recusa (`erro_ja_contado`).
 */
export async function aplicarAvaliacaoComPlacar(
  db: PrismaClient,
  params: { id: string; conversationId: string; usuarioId: string; avaliacao: 'boa' | 'ruim' | null; agora?: Date },
): Promise<ResultadoAvaliacao> {
  const agora = params.agora ?? new Date()
  return db.$transaction(async (tx) => {
    const s = await tx.waSugestao.findFirst({
      where: { id: params.id, conversation_id: params.conversationId },
      select: {
        id: true, conversation_id: true, tipo: true, acao: true, assunto: true,
        resultado: true, avaliacao: true, avaliada_em: true, contada_em: true,
      },
    })
    if (!s) return false

    const avaliacaoDados = params.avaliacao
      ? { avaliacao: params.avaliacao, avaliada_em: agora, avaliada_por: params.usuarioId }
      : { avaliacao: null, avaliada_em: null, avaliada_por: null }

    if (!elegivelNoPlacar(s)) {
      await tx.waSugestao.updateMany({ where: { id: s.id, conversation_id: s.conversation_id }, data: avaliacaoDados })
      return true
    }

    await travarAssunto(tx, s.assunto)
    // Relê após a trava para evitar contagem dupla em dois toques simultâneos.
    const atual = await tx.waSugestao.findFirst({
      where: { id: s.id, conversation_id: s.conversation_id },
      select: {
        id: true, conversation_id: true, tipo: true, acao: true, assunto: true,
        resultado: true, avaliacao: true, avaliada_em: true, contada_em: true,
      },
    })
    if (!atual) return false
    const placar = await lerOuBasePlacar(tx, atual.assunto)
    let contadaEm: Date | null = atual.contada_em
    let manterAvaliadaEm = false

    if (params.avaliacao === 'boa') {
      if (ehVereditoErro(atual)) {
        // Erro vence acerto: a troca só vale como "desfaz o 👎" dentro da janela de 15 s.
        if (atual.avaliacao !== 'ruim' || !podeDesfazerRuim(atual, placar, agora)) return 'erro_ja_contado'
        placar.erros = Math.max(0, placar.erros - 1)
        // Sequência segue zerada por segurança, como no desfazer 👎.
        placar.acertos_seguidos = 0
        placar.bloqueado_em = null
        await gravarPlacar(tx, atual.assunto, {
          acertos: placar.acertos, acertos_seguidos: 0, erros: placar.erros, bloqueado_em: null,
        })
        contadaEm = null
      }
      if (atual.avaliacao !== 'boa' && contadaEm === null) {
        const repetida = await jaContouAcertoNaConversa(tx, {
          conversationId: atual.conversation_id, assunto: atual.assunto, excetoId: atual.id,
        })
        if (!repetida) {
          await gravarPlacar(tx, atual.assunto, {
            acertos: placar.acertos + 1,
            // Assunto bloqueado não sobe sequência até a revisão na etapa 10.
            acertos_seguidos: placar.bloqueado_em ? placar.acertos_seguidos : placar.acertos_seguidos + 1,
            erros: placar.erros,
            bloqueado_em: placar.bloqueado_em,
          })
          contadaEm = agora
        }
      }
    } else if (params.avaliacao === 'ruim') {
      if (ehVereditoErro(atual)) {
        // Já contado como erro: preserva o carimbo original para não reabrir janela de desfazer.
        manterAvaliadaEm = atual.avaliacao === 'ruim'
      } else {
        const eraAcertoContado = atual.contada_em !== null && ehVereditoAcerto(atual)
        await gravarPlacar(tx, atual.assunto, {
          acertos: eraAcertoContado ? Math.max(0, placar.acertos - 1) : placar.acertos,
          acertos_seguidos: 0,
          erros: placar.erros + 1,
          bloqueado_em: agora,
        })
        contadaEm = agora
      }
    } else {
      // Desfazer (null)
      if (atual.avaliacao === 'boa') {
        // Só desfaz se o acerto veio exclusivamente do 👍 (não de `resultado = 'acerto'` ao enviar sem mudar).
        if (atual.contada_em !== null && atual.resultado !== 'acerto' && atual.resultado !== 'erro') {
          const naSequenciaAtual = !placar.bloqueado_em || atual.contada_em.getTime() > placar.bloqueado_em.getTime()
          await gravarPlacar(tx, atual.assunto, {
            acertos: Math.max(0, placar.acertos - 1),
            acertos_seguidos: naSequenciaAtual ? Math.max(0, placar.acertos_seguidos - 1) : placar.acertos_seguidos,
            erros: placar.erros,
            bloqueado_em: placar.bloqueado_em,
          })
          contadaEm = null
        }
      } else if (atual.avaliacao === 'ruim') {
        if (podeDesfazerRuim(atual, placar, agora)) {
          await gravarPlacar(tx, atual.assunto, {
            acertos: placar.acertos,
            // Sequência segue zerada por segurança (sem coluna extra para histórico do streak).
            acertos_seguidos: 0,
            erros: Math.max(0, placar.erros - 1),
            bloqueado_em: null,
          })
          contadaEm = null
        }
      }
    }

    await tx.waSugestao.updateMany({
      where: { id: atual.id, conversation_id: atual.conversation_id },
      data: {
        ...avaliacaoDados,
        ...(manterAvaliadaEm ? { avaliada_em: atual.avaliada_em } : {}),
        contada_em: contadaEm,
      },
    })
    return true
  })
}

/**
 * Atualiza o placar após o uso real da sugestão no envio (`resultado = 'acerto' | 'erro' | null`).
 * `incerto` (`null`) nunca conta. Erro sempre vence acerto anterior da mesma linha.
 */
export async function aplicarResultadoUsoNoPlacar(
  tx: DbLike,
  params: { sugestaoId: string; resultado: 'acerto' | 'erro' | null; agora?: Date },
): Promise<void> {
  if (params.resultado === null) return
  const agora = params.agora ?? new Date()
  const s = await tx.waSugestao.findUnique({
    where: { id: params.sugestaoId },
    select: {
      id: true, conversation_id: true, tipo: true, acao: true, assunto: true,
      avaliacao: true, contada_em: true,
    },
  })
  if (!s || !elegivelNoPlacar(s)) return

  const t = tx as Prisma.TransactionClient
  await travarAssunto(t, s.assunto)
  // Relê após a trava para não correr com uma avaliação 👍/👎 simultânea.
  const atual = await t.waSugestao.findUnique({
    where: { id: params.sugestaoId },
    select: {
      id: true, conversation_id: true, tipo: true, acao: true, assunto: true,
      avaliacao: true, contada_em: true,
    },
  })
  if (!atual) return
  const placar = await lerOuBasePlacar(t, atual.assunto)

  if (params.resultado === 'acerto') {
    if (atual.contada_em !== null || atual.avaliacao === 'ruim') return
    const repetida = await jaContouAcertoNaConversa(t, {
      conversationId: atual.conversation_id, assunto: atual.assunto, excetoId: atual.id,
    })
    if (repetida) return
    await gravarPlacar(t, atual.assunto, {
      acertos: placar.acertos + 1,
      acertos_seguidos: placar.bloqueado_em ? placar.acertos_seguidos : placar.acertos_seguidos + 1,
      erros: placar.erros,
      bloqueado_em: placar.bloqueado_em,
    })
    await tx.waSugestao.updateMany({ where: { id: atual.id }, data: { contada_em: agora } })
    return
  }

  // params.resultado === 'erro': sempre vence
  if (atual.avaliacao === 'ruim') {
    if (atual.contada_em === null) await tx.waSugestao.updateMany({ where: { id: atual.id }, data: { contada_em: agora } })
    return
  }
  const eraAcertoContado = atual.contada_em !== null && atual.avaliacao === 'boa'
  await gravarPlacar(t, atual.assunto, {
    acertos: eraAcertoContado ? Math.max(0, placar.acertos - 1) : placar.acertos,
    acertos_seguidos: 0,
    erros: placar.erros + 1,
    bloqueado_em: agora,
  })
  await tx.waSugestao.updateMany({ where: { id: atual.id }, data: { contada_em: agora } })
}

// ── M11: registro do que a IA teria enviado (nada sai ao cliente) ───────────────────────────────────

export type ResultadoM11 = { avaliadas: number; marcadas: number }

export type DepsM11 = {
  chaveLigada: (db: PrismaClient) => Promise<boolean>
  conversasLiberadas: () => 'todas' | string[]
  envelheceu: (db: PrismaClient, s: { acao: string; created_at: Date; cotacao_centavos: number | null }, agora: Date) => Promise<boolean>
}

export type MotivoNaoEnviar =
  | 'sem_conversa' | 'conversa' | 'mensagem' | 'tempo' | 'presenca' | 'ja_respondida' | 'janela_24h' | 'humano_recente'
  | 'envelheceu'

/**
 * Regra única do M11 e do envio automático (etapa 10): null = a IA poderia enviar esta sugestão agora.
 * Lê a conversa e as mensagens de novo; dentro da trava da conversa, vale como a rechecagem completa (T-R2.4).
 * O assunto (bloqueado, liberado) fica com quem chama.
 */
export async function motivoParaNaoEnviar(
  db: PrismaClient | Prisma.TransactionClient,
  s: { conversation_id: string; mensagem_id: string; acao: string; created_at: Date; cotacao_centavos: number | null },
  agora: Date,
  envelheceu: DepsM11['envelheceu'],
): Promise<MotivoNaoEnviar | null> {
  const conversa = await db.waConversation.findUnique({
    where: { id: s.conversation_id },
    select: { status: true, ia_pausada_em: true, analisar_em: true, nao_precisa_em: true, finalizada_em: true },
  })
  if (!conversa) return 'sem_conversa'
  if (conversa.status !== 'open' || conversa.ia_pausada_em || conversa.analisar_em) return 'conversa'

  const linhas = await db.waMessage.findMany({
    where: { conversation_id: s.conversation_id },
    orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
    take: MENSAGENS_LIDAS,
    select: {
      id: true, direction: true, type: true, content: true, status: true, sent_by: true,
      forwarded: true, wa_message_id: true, created_at: true, timestamp: true, automatica: true,
    },
  })
  const doCliente = linhas.find((m) => m.id === s.mensagem_id && m.direction === 'inbound')
  if (!doCliente) return 'mensagem'
  const idade = agora.getTime() - doCliente.created_at.getTime()
  if (idade < MIN_ESPERA_ENVIO_MS || idade > MAX_IDADE_ENVIO_MS) return 'tempo'

  if (await equipeOlhouHaPouco(db, s.conversation_id, agora)) return 'presenca'

  // Qualquer envio nosso depois da mensagem (pessoa, menu, IA; a caminho, enviado ou falho) já tratou dela (M22a).
  if (linhas.some((m) => m.direction === 'outbound' && m.created_at.getTime() > doCliente.created_at.getTime())) {
    return 'ja_respondida'
  }

  const corte = Math.max(conversa.nao_precisa_em?.getTime() ?? 0, conversa.finalizada_em?.getTime() ?? 0)
  const mensagens = linhas.slice().reverse()
    .filter((m) => m.direction === 'inbound' || ehEnvioAceito(m))
    .map((m) => ({
      id: m.id,
      em: m.created_at,
      direction: m.direction,
      type: m.type,
      content: m.content,
      sent_by: m.forwarded ? null : m.sent_by,
      automatica: m.automatica,
      resolvida: m.direction === 'inbound' && m.created_at.getTime() <= corte,
    }))
  if (mensagensNovas(mensagens).at(-1)?.id !== s.mensagem_id) return 'ja_respondida'

  const ultimaDoCliente = Math.max(0, ...linhas.filter((m) => m.direction === 'inbound').map((m) => m.timestamp.getTime()))
  if (agora.getTime() - ultimaDoCliente >= JANELA_24H_MS) return 'janela_24h'

  const limiteHumano = agora.getTime() - JANELA_HUMANO_RECENTE_MS
  const humanoRecente = mensagens.some(
    (m) => m.direction === 'outbound' && Boolean(m.sent_by) && m.sent_by !== 'ai' && m.em.getTime() >= limiteHumano,
  )
  if (humanoRecente) return 'humano_recente'

  // Só leitura: dentro da transação também serve.
  if (await envelheceu(db as PrismaClient, s, agora)) return 'envelheceu'
  return null
}

/**
 * Passagem só de banco (sem OpenAI): grava `enviaria_em` quando a sugestão ainda é válida e a IA enviaria
 * sozinha pela regra M11 (2 a 10 min após a mensagem do cliente, sem pausa, sem presença, sem humano há 30 min,
 * assunto liberável e não bloqueado, e sem `abre_pendencia` R6).
 */
export async function processarEnviosSimulados(
  db: PrismaClient,
  agora: Date,
  deps: DepsM11,
): Promise<ResultadoM11> {
  const r: ResultadoM11 = { avaliadas: 0, marcadas: 0 }
  if (!(await deps.chaveLigada(db))) return r
  const lista = deps.conversasLiberadas()
  if (lista !== 'todas' && lista.length === 0) return r

  const candidatas = await db.waSugestao.findMany({
    where: {
      tipo: 'resposta',
      acao: 'responder',
      assunto: { in: [...ASSUNTOS_LIBERAVEIS] },
      abre_pendencia: false,
      enviaria_em: null,
      fechada_em: null,
      usada_em: null,
      created_at: { gte: new Date(agora.getTime() - MAX_IDADE_ENVIO_MS - 2 * MINUTO) },
      ...(lista === 'todas' ? {} : { conversation_id: { in: lista } }),
    },
    orderBy: { created_at: 'desc' },
    take: POR_RODADA_M11,
    select: {
      id: true,
      conversation_id: true,
      mensagem_id: true,
      acao: true,
      assunto: true,
      cotacao_centavos: true,
      created_at: true,
      mensagem: { select: { id: true, created_at: true, timestamp: true } },
      conversation: {
        select: { status: true, ia_pausada_em: true, analisar_em: true, nao_precisa_em: true, finalizada_em: true },
      },
    },
  })
  if (candidatas.length === 0) return r

  const bloqueados = new Set(
    (await db.waPlacarAssunto.findMany({
      where: { bloqueado_em: { not: null } },
      select: { assunto: true },
    })).map((b) => b.assunto),
  )

  for (const s of candidatas) {
    if (s.conversation.status !== 'open' || s.conversation.ia_pausada_em || s.conversation.analisar_em) continue
    if (bloqueados.has(s.assunto)) continue

    const idadeMensagem = agora.getTime() - s.mensagem.created_at.getTime()
    if (idadeMensagem < MIN_ESPERA_ENVIO_MS || idadeMensagem > MAX_IDADE_ENVIO_MS) continue

    r.avaliadas++

    if (await motivoParaNaoEnviar(db, s, agora, deps.envelheceu)) continue

    const { count } = await db.waSugestao.updateMany({
      where: { id: s.id, enviaria_em: null, fechada_em: null, usada_em: null },
      data: { enviaria_em: agora },
    })
    if (count === 1) r.marcadas++
  }

  return r
}

// ── Liberar, bloquear e desbloquear assunto (etapa 10, ADMIN+, com Log) ──────────────────────────────

export type AcaoAssunto = 'liberar' | 'bloquear' | 'desbloquear'
export type ResultadoAcaoAssunto = 'feito' | 'igual' | 'nao_pronto' | 'invalido'

const LOG_ACAO_ASSUNTO: Record<AcaoAssunto, string> = {
  liberar: 'WA_ASSUNTO_LIBERADO',
  bloquear: 'WA_ASSUNTO_BLOQUEADO',
  desbloquear: 'WA_ASSUNTO_DESBLOQUEADO',
}

/**
 * - liberar: só com 5/5 seguidos e sem bloqueio; a IA passa a responder sozinha mensagens que chegarem DEPOIS disso.
 * - bloquear: para na hora (tira a liberação e zera a sequência), mesmo sem erro.
 * - desbloquear: volta a contar do zero; nunca volta liberado (precisa de 5 acertos novos e outra revisão).
 */
export async function mudarAssunto(
  db: PrismaClient,
  { assunto, acao, usuarioId, agora = new Date() }: { assunto: string; acao: AcaoAssunto; usuarioId: string; agora?: Date },
): Promise<ResultadoAcaoAssunto> {
  if (!ehAssuntoLiberavel(assunto)) return 'invalido'
  return db.$transaction(async (tx) => {
    await travarAssunto(tx, assunto)
    const p = await lerOuBasePlacar(tx, assunto)
    let dados: Prisma.WaPlacarAssuntoUncheckedUpdateInput
    if (acao === 'liberar') {
      if (p.liberado_em) return 'igual'
      if (p.bloqueado_em || p.acertos_seguidos < META_ACERTOS_SEGUIDOS) return 'nao_pronto'
      dados = { liberado_em: agora, liberado_por: usuarioId }
    } else if (acao === 'bloquear') {
      if (p.bloqueado_em && !p.liberado_em) return 'igual'
      dados = { bloqueado_em: p.bloqueado_em ?? agora, liberado_em: null, liberado_por: null, acertos_seguidos: 0 }
    } else {
      if (!p.bloqueado_em) return 'igual'
      dados = { bloqueado_em: null, liberado_em: null, liberado_por: null, acertos_seguidos: 0 }
    }
    await tx.waPlacarAssunto.upsert({
      where: { assunto },
      create: { ...(dados as Omit<Prisma.WaPlacarAssuntoUncheckedCreateInput, 'assunto'>), assunto },
      update: dados,
    })
    await tx.log.create({
      data: {
        acao: LOG_ACAO_ASSUNTO[acao],
        detalhe: JSON.stringify({ assunto, antes: { seguidos: p.acertos_seguidos, bloqueado: Boolean(p.bloqueado_em), liberado: Boolean(p.liberado_em) } }),
        usuario_id: usuarioId,
      },
    })
    return 'feito'
  })
}

// ── Leitura ADMIN+ (Painel IA) ──────────────────────────────────────────────────────────────────────

export type StatusPlacarAssunto = 'bloqueado' | 'liberado' | 'pronto_revisao' | 'em_teste'

export type ResumoPlacarAssunto = {
  assunto: AssuntoLiberavel
  rotulo: string
  acertosSeguidos: number
  meta: number
  acertos: number
  erros: number
  bloqueadoEm: string | null
  liberadoEm: string | null
  enviariaTotal: number
  status: StatusPlacarAssunto
}

export async function carregarResumoPlacar(db: PrismaClient): Promise<ResumoPlacarAssunto[]> {
  const [linhas, contagensM11] = await Promise.all([
    db.waPlacarAssunto.findMany({ where: { assunto: { in: [...ASSUNTOS_LIBERAVEIS] } } }),
    db.waSugestao.groupBy({
      by: ['assunto'],
      where: {
        tipo: 'resposta',
        acao: 'responder',
        assunto: { in: [...ASSUNTOS_LIBERAVEIS] },
        enviaria_em: { not: null },
      },
      _count: { _all: true },
    }),
  ])
  const porAssunto = new Map(linhas.map((l) => [l.assunto, l]))
  const m11 = new Map(contagensM11.map((c) => [c.assunto, c._count._all]))

  return ASSUNTOS_LIBERAVEIS.map((assunto) => {
    const p = porAssunto.get(assunto)
    const acertosSeguidos = p?.acertos_seguidos ?? 0
    const bloqueadoEm = p?.bloqueado_em ?? null
    const status: StatusPlacarAssunto = bloqueadoEm
      ? 'bloqueado'
      : p?.liberado_em
        ? 'liberado'
        : acertosSeguidos >= META_ACERTOS_SEGUIDOS
        ? 'pronto_revisao'
        : 'em_teste'
    return {
      assunto,
      rotulo: ROTULOS_ASSUNTOS[assunto],
      acertosSeguidos,
      meta: META_ACERTOS_SEGUIDOS,
      acertos: p?.acertos ?? 0,
      erros: p?.erros ?? 0,
      bloqueadoEm: bloqueadoEm ? bloqueadoEm.toISOString() : null,
      liberadoEm: p?.liberado_em ? p.liberado_em.toISOString() : null,
      enviariaTotal: m11.get(assunto) ?? 0,
      status,
    }
  })
}

export type ExemploPlacar = {
  id: string
  criadoEm: string
  origem: string
  item: string | null
  texto: string | null
  avaliacao: string | null
  resultado: string | null
  enviariaEm: string | null
  avaliadaPorNome: string | null
  usadaPorNome: string | null
  /** Etapa 10: enviada sozinha pela IA (usada sem pessoa). */
  enviadaPelaIa: boolean
  /** Etapa 10: o que a equipe mandou no lugar (erro), mascarado. */
  textoEnviado: string | null
}

/** Exemplos marcados para revisão ADMIN+: nunca expõe conversa, telefone nem link que marca como lida. */
export async function carregarExemplosDoAssunto(db: PrismaClient, assunto: string): Promise<ExemploPlacar[] | null> {
  if (!ehAssuntoLiberavel(assunto)) return null
  const linhas = await db.waSugestao.findMany({
    where: {
      tipo: 'resposta',
      acao: 'responder',
      assunto,
      OR: [{ avaliacao: { not: null } }, { resultado: { not: null } }, { enviaria_em: { not: null } }, { usada_em: { not: null }, usada_por: null }],
    },
    orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
    take: MAX_EXEMPLOS,
    select: {
      id: true,
      created_at: true,
      origem: true,
      item: true,
      texto: true,
      avaliacao: true,
      resultado: true,
      enviaria_em: true,
      usada_em: true,
      usada_por: true,
      texto_enviado: true,
      quem_avaliou: { select: { nome: true } },
      quem_usou: { select: { nome: true } },
    },
  })
  return linhas.map((l) => ({
    id: l.id,
    criadoEm: l.created_at.toISOString(),
    origem: l.origem,
    item: l.item,
    texto: l.texto,
    avaliacao: l.avaliacao,
    resultado: l.resultado,
    enviariaEm: l.enviaria_em ? l.enviaria_em.toISOString() : null,
    avaliadaPorNome: l.quem_avaliou?.nome ?? null,
    usadaPorNome: l.quem_usou?.nome ?? null,
    enviadaPelaIa: l.usada_em !== null && l.usada_por === null,
    textoEnviado: l.texto_enviado,
  }))
}
