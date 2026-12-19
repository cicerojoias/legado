'use server'

import { prisma } from '@/lib/prisma'
import { exigirGerente } from '@/lib/whatsapp/inbox-auth'
import { revalidatePath } from 'next/cache'
import { dispensarAguardando } from '@/lib/whatsapp/aguardando'
import { dispensarRetomar } from '@/lib/whatsapp/retomar'
import { z } from 'zod'

export async function naoPrecisaDeResposta(conversationId: string) {
  if (!(await exigirGerente()) || !z.string().uuid().safeParse(conversationId).success) {
    return { success: false }
  }

  try {
    const success = await dispensarAguardando(prisma, conversationId)
    if (success) revalidatePath(`/inbox/${conversationId}`)
    return { success }
  } catch {
    return { success: false }
  }
}

/** "Não precisa" de uma conversa na lista Retomar (R21), que não tem o selo "Aguardando". */
export async function naoPrecisaRetomar(conversationId: string) {
  if (!(await exigirGerente()) || !z.string().uuid().safeParse(conversationId).success) {
    return { success: false }
  }

  try {
    const success = await dispensarRetomar(prisma, conversationId)
    if (success) revalidatePath(`/inbox/${conversationId}`)
    return { success }
  } catch {
    return { success: false }
  }
}

type PausaIaResult =
  | { success: true; pausada: boolean }
  | { success: false; code: 'NAO_AUTORIZADO' | 'NAO_ENCONTRADO' | 'ERRO_INTERNO' }

// R1 / T-R2.3: pausa por conversa em ia_pausada_em/por (nulo = não pausada). Não usa ia_ativa.
async function definirPausaIa(conversationId: string, pausar: boolean): Promise<PausaIaResult> {
  const usuario = await exigirGerente()
  if (!usuario || !z.string().uuid().safeParse(conversationId).success) {
    return { success: false, code: 'NAO_AUTORIZADO' }
  }

  try {
    const { count } = await prisma.waConversation.updateMany({
      where: { id: conversationId },
      data: pausar
        ? { ia_pausada_em: new Date(), ia_pausada_por: usuario.id }
        : { ia_pausada_em: null, ia_pausada_por: null },
    })
    if (count === 0) return { success: false, code: 'NAO_ENCONTRADO' }

    revalidatePath(`/inbox/${conversationId}`)
    return { success: true, pausada: pausar }
  } catch {
    return { success: false, code: 'ERRO_INTERNO' }
  }
}

export async function pausarIa(conversationId: string) {
  return definirPausaIa(conversationId, true)
}

export async function retomarIa(conversationId: string) {
  return definirPausaIa(conversationId, false)
}
