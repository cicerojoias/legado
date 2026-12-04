'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { prisma } from '@/lib/prisma'
import { exigirGerente } from '@/lib/whatsapp/inbox-auth'
import {
  assumirConversa, passarConversa, responsavelEfetivo,
  type ErroResponsavel, type ResponsavelEfetivo,
} from '@/lib/whatsapp/responsavel'

export type ResultadoAcaoResponsavel =
  | { success: true; responsavel: ResponsavelEfetivo | null }
  | { success: false; code: ErroResponsavel | 'NAO_AUTORIZADO' | 'ERRO_INTERNO'; responsavel?: ResponsavelEfetivo | null }

const uuid = z.string().uuid()

/** M3: assumir a conversa sem responsável. Papel lido do banco. */
export async function assumirConversaAction(conversationId: string): Promise<ResultadoAcaoResponsavel> {
  const usuario = await exigirGerente()
  if (!usuario || !uuid.safeParse(conversationId).success) return { success: false, code: 'NAO_AUTORIZADO' }
  return executar(conversationId, () => assumirConversa(prisma, conversationId, usuario.id))
}

/** M4, M13e/R22: passar para outra pessoa da equipe (responsável atual ou ADMIN+). */
export async function passarConversaAction(conversationId: string, destinoId: string): Promise<ResultadoAcaoResponsavel> {
  const usuario = await exigirGerente()
  if (!usuario || !uuid.safeParse(conversationId).success || !uuid.safeParse(destinoId).success) {
    return { success: false, code: 'NAO_AUTORIZADO' }
  }
  return executar(conversationId, () => passarConversa(prisma, conversationId, usuario, destinoId))
}

async function executar(
  conversationId: string,
  acao: () => ReturnType<typeof assumirConversa>,
): Promise<ResultadoAcaoResponsavel> {
  try {
    const resultado = await acao()
    const responsavel = await responsavelEfetivo(prisma, conversationId)
    if (!resultado.ok) return { success: false, code: resultado.erro, responsavel }
    revalidatePath(`/inbox/${conversationId}`)
    return { success: true, responsavel }
  } catch {
    return { success: false, code: 'ERRO_INTERNO' }
  }
}
