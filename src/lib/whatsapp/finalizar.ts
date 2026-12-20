import type { PrismaClient, Role } from '@prisma/client'
import { travarConversa } from './conversa-lock'
import { recalcularAguardando } from './aguardando'
import { responsavelEfetivo } from './responsavel'

/**
 * Finalizar atendimento (etapa 8 da entrega A, M5a). Registro só da equipe: nada vai ao cliente.
 * - Quem pode (M5): o responsável que vale agora, ADMIN+ a qualquer momento, ou qualquer GERENTE+
 *   quando não há responsável (o papel GERENTE+ é conferido antes, na action).
 * - Com o selo "Aguardando" ligado, pede confirmação. A confirmação vale só para o que foi mostrado:
 *   se chegou mensagem do cliente depois, pergunta de novo (prioridade 1: não perder mensagem).
 * - Solta o responsável, apaga o selo e grava `finalizada_em` (corte do selo) e `finalizada_por`.
 * - Mensagem nova do cliente reabre (webhook põe `status = 'open'`); o selo só conta o que veio depois.
 * - Desfazer volta exatamente o que havia antes, a partir do registro em `logs` (só ids e datas).
 */

const ACAO_FINALIZADA = 'WA_CONVERSA_FINALIZADA'
const ACAO_DESFEITA = 'WA_CONVERSA_FINALIZACAO_DESFEITA'
const ADMIN_OU_MAIS: readonly Role[] = ['ADMIN', 'SUPER_ADMIN']

type Autor = { id: string; role: Role }

export type ErroFinalizar = 'NAO_ENCONTRADA' | 'JA_FINALIZADA' | 'SEM_PERMISSAO' | 'PENDENCIA'
export type ResultadoFinalizar =
  | { ok: true }
  | { ok: false; erro: Exclude<ErroFinalizar, 'PENDENCIA'> }
  /** `confirmacao` volta na próxima chamada para finalizar mesmo assim. */
  | { ok: false; erro: 'PENDENCIA'; aguardandoDesde: string; confirmacao: string }

export type ErroDesfazer = 'NAO_ENCONTRADA' | 'JA_REABERTA' | 'SEM_PERMISSAO' | 'SEM_REGISTRO'
export type ResultadoDesfazer = { ok: true } | { ok: false; erro: ErroDesfazer }

type Antes = {
  responsavelId: string | null
  responsavelDesde: string | null
  finalizadaEm: string | null
  finalizadaPor: string | null
  revisar: boolean
}

export async function finalizarConversa(
  db: PrismaClient,
  conversationId: string,
  autor: Autor,
  confirmacao?: string,
): Promise<ResultadoFinalizar> {
  return db.$transaction(async (tx) => {
    if (!(await travarConversa(tx, conversationId))) return { ok: false, erro: 'NAO_ENCONTRADA' as const }
    await recalcularAguardando(tx, conversationId)
    const conversa = await tx.waConversation.findUniqueOrThrow({
      where: { id: conversationId },
      select: {
        status: true, aguardando_desde: true, responsavel_id: true, responsavel_desde: true,
        finalizada_em: true, finalizada_por: true, revisar: true,
      },
    })
    if (conversa.status === 'resolved') return { ok: false, erro: 'JA_FINALIZADA' as const }

    const efetivo = await responsavelEfetivo(tx, conversationId)
    if (efetivo && efetivo.id !== autor.id && !ADMIN_OU_MAIS.includes(autor.role)) {
      return { ok: false, erro: 'SEM_PERMISSAO' as const }
    }

    if (conversa.aguardando_desde) {
      const ultima = await tx.waMessage.findFirst({
        where: { conversation_id: conversationId, direction: 'inbound' },
        orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
        select: { id: true },
      })
      const esperada = `${conversa.aguardando_desde.toISOString()}|${ultima?.id ?? ''}`
      if (confirmacao !== esperada) {
        return { ok: false, erro: 'PENDENCIA' as const, aguardandoDesde: conversa.aguardando_desde.toISOString(), confirmacao: esperada }
      }
    }

    const agora = new Date()
    const antes: Antes = {
      responsavelId: conversa.responsavel_id,
      responsavelDesde: conversa.responsavel_desde?.toISOString() ?? null,
      finalizadaEm: conversa.finalizada_em?.toISOString() ?? null,
      finalizadaPor: conversa.finalizada_por,
      revisar: conversa.revisar,
    }
    await tx.waConversation.update({
      where: { id: conversationId },
      data: {
        status: 'resolved', aguardando_desde: null, finalizada_em: agora, finalizada_por: autor.id,
        responsavel_id: null, responsavel_desde: null, revisar: false, analisar_em: null,
      },
    })
    // M9 (decisão de 14/12/2026): Finalizar também fecha as promessas abertas da conversa.
    await tx.waPromessa.updateMany({
      where: { conversation_id: conversationId, cumprida_em: null, cancelada_em: null },
      data: { cumprida_em: agora },
    })
    await tx.log.create({
      data: {
        acao: ACAO_FINALIZADA,
        // `conversaId` primeiro: o Desfazer procura por este trecho exato.
        detalhe: JSON.stringify({ conversaId: conversationId, finalizadaEm: agora.toISOString(), comPendencia: Boolean(conversa.aguardando_desde), antes }),
        usuario_id: autor.id,
      },
    })
    return { ok: true as const }
  })
}

export async function desfazerFinalizacao(db: PrismaClient, conversationId: string, autor: Autor): Promise<ResultadoDesfazer> {
  return db.$transaction(async (tx) => {
    if (!(await travarConversa(tx, conversationId))) return { ok: false, erro: 'NAO_ENCONTRADA' as const }
    const conversa = await tx.waConversation.findUniqueOrThrow({
      where: { id: conversationId },
      select: { status: true, finalizada_em: true, finalizada_por: true, responsavel_id: true },
    })
    // Reabriu (mensagem nova do cliente): não há o que desfazer.
    if (conversa.status !== 'resolved' || !conversa.finalizada_em) return { ok: false, erro: 'JA_REABERTA' as const }
    if (conversa.finalizada_por !== autor.id && !ADMIN_OU_MAIS.includes(autor.role)) {
      return { ok: false, erro: 'SEM_PERMISSAO' as const }
    }

    const registro = await tx.log.findFirst({
      where: { acao: ACAO_FINALIZADA, detalhe: { startsWith: `{"conversaId":"${conversationId}"` } },
      orderBy: { created_at: 'desc' },
      select: { detalhe: true },
    })
    const dados = registro?.detalhe ? JSON.parse(registro.detalhe) as { finalizadaEm: string; antes: Antes } : null
    // O registro tem de ser desta finalização (a atual), não de uma anterior.
    if (!dados || dados.finalizadaEm !== conversa.finalizada_em.toISOString()) return { ok: false, erro: 'SEM_REGISTRO' as const }

    const { antes } = dados
    const existentes = new Set((await tx.user.findMany({
      where: { id: { in: [antes.responsavelId, antes.finalizadaPor].filter((id): id is string => Boolean(id)) } },
      select: { id: true },
    })).map((u) => u.id))
    // Quem assumiu ou recebeu a conversa enquanto estava finalizada continua responsável.
    const voltaResponsavel = !conversa.responsavel_id && antes.responsavelId && existentes.has(antes.responsavelId)

    await tx.waConversation.update({
      where: { id: conversationId },
      data: {
        status: 'open',
        finalizada_em: antes.finalizadaEm ? new Date(antes.finalizadaEm) : null,
        finalizada_por: antes.finalizadaPor && existentes.has(antes.finalizadaPor) ? antes.finalizadaPor : null,
        revisar: antes.revisar,
        ...(voltaResponsavel ? {
          responsavel_id: antes.responsavelId,
          responsavel_desde: antes.responsavelDesde ? new Date(antes.responsavelDesde) : new Date(),
        } : {}),
      },
    })
    await recalcularAguardando(tx, conversationId)
    await tx.log.create({
      data: { acao: ACAO_DESFEITA, detalhe: JSON.stringify({ conversaId: conversationId }), usuario_id: autor.id },
    })
    return { ok: true as const }
  })
}
