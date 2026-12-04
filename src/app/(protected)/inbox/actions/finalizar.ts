'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { prisma } from '@/lib/prisma'
import { exigirGerente } from '@/lib/whatsapp/inbox-auth'
import {
  desfazerFinalizacao, finalizarConversa,
  type ErroDesfazer, type ErroFinalizar,
} from '@/lib/whatsapp/finalizar'

export type ResultadoAcaoFinalizar =
  | { success: true }
  | { success: false; code: 'PENDENCIA'; aguardandoDesde: string; confirmacao: string }
  | { success: false; code: Exclude<ErroFinalizar, 'PENDENCIA'> | ErroDesfazer | 'NAO_AUTORIZADO' | 'ERRO_INTERNO' }

const uuid = z.string().uuid()

/** M5a: finalizar atendimento. Papel lido do banco; regra de quem pode no núcleo. */
export async function finalizarConversaAction(conversationId: string, confirmacao?: string): Promise<ResultadoAcaoFinalizar> {
  const usuario = await exigirGerente()
  if (!usuario || !uuid.safeParse(conversationId).success || (confirmacao !== undefined && typeof confirmacao !== 'string')) {
    return { success: false, code: 'NAO_AUTORIZADO' }
  }
  try {
    const r = await finalizarConversa(prisma, conversationId, usuario, confirmacao?.slice(0, 120))
    if (!r.ok) return r.erro === 'PENDENCIA'
      ? { success: false, code: 'PENDENCIA', aguardandoDesde: r.aguardandoDesde, confirmacao: r.confirmacao }
      : { success: false, code: r.erro }
    revalidatePath(`/inbox/${conversationId}`)
    return { success: true }
  } catch {
    return { success: false, code: 'ERRO_INTERNO' }
  }
}

/** M5a: desfazer a finalização (quem finalizou ou ADMIN+), enquanto não reabriu. */
export async function desfazerFinalizacaoAction(conversationId: string): Promise<ResultadoAcaoFinalizar> {
  const usuario = await exigirGerente()
  if (!usuario || !uuid.safeParse(conversationId).success) return { success: false, code: 'NAO_AUTORIZADO' }
  try {
    const r = await desfazerFinalizacao(prisma, conversationId, usuario)
    if (!r.ok) return { success: false, code: r.erro }
    revalidatePath(`/inbox/${conversationId}`)
    return { success: true }
  } catch {
    return { success: false, code: 'ERRO_INTERNO' }
  }
}
