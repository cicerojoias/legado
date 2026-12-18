'use server'

import { z } from 'zod'
import { prisma } from '@/lib/prisma'
import { exigirGerente } from '@/lib/whatsapp/inbox-auth'
import { reativarConversa, silenciarConversa } from '@/lib/whatsapp/silencio'
import { PRAZOS_DE_SILENCIO, type PrazoDeSilencio } from '@/lib/whatsapp/silencio-prazos'

const Id = z.string().uuid()
const Prazo = z.enum(Object.keys(PRAZOS_DE_SILENCIO) as [PrazoDeSilencio, ...PrazoDeSilencio[]])

// O usuário vem sempre da sessão: ninguém silencia no nome de outra pessoa.
export async function silenciar(conversationId: string, prazo: PrazoDeSilencio) {
  const usuario = await exigirGerente()
  if (!usuario || !Id.safeParse(conversationId).success || !Prazo.safeParse(prazo).success) return { success: false as const }
  try {
    const ate = await silenciarConversa(prisma, usuario.id, conversationId, prazo)
    return { success: true as const, ate }
  } catch {
    return { success: false as const }
  }
}

export async function reativarAvisos(conversationId: string) {
  const usuario = await exigirGerente()
  if (!usuario || !Id.safeParse(conversationId).success) return { success: false as const }
  try {
    await reativarConversa(prisma, usuario.id, conversationId)
    return { success: true as const, ate: null }
  } catch {
    return { success: false as const }
  }
}
