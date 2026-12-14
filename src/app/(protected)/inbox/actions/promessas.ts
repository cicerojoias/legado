'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { prisma } from '@/lib/prisma'
import { exigirGerente } from '@/lib/whatsapp/inbox-auth'
import {
  ajustarPromessa, criarPromessa, fecharPromessa, listarPromessasAbertas,
  type ErroPromessa, type Prazo,
} from '@/lib/whatsapp/promessas'

/** Promessas e "Me lembrar" (M9). GERENTE+ com papel e `ativo` lidos do banco (exigirGerente). */

export type PromessaTela = { id: string; venceEm: string; trecho: string | null; origem: string }
export type ResultadoPromessa =
  | { success: true; promessas: PromessaTela[] }
  | { success: false; code: ErroPromessa | 'NAO_AUTORIZADO' | 'ERRO_INTERNO' }

const uuid = z.string().uuid()
const PrazoSchema: z.ZodType<Prazo> = z.union([
  z.object({ tipo: z.enum(['aviso2h', 'amanha', 'umDia']) }),
  z.object({ tipo: z.literal('data'), data: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) }),
])

async function lista(conversationId: string): Promise<ResultadoPromessa> {
  const abertas = await listarPromessasAbertas(prisma, conversationId)
  return {
    success: true,
    promessas: abertas.map((p) => ({ id: p.id, venceEm: p.vence_em.toISOString(), trecho: p.trecho, origem: p.origem })),
  }
}

export async function listarPromessasAction(conversationId: string): Promise<ResultadoPromessa> {
  if (!(await exigirGerente()) || !uuid.safeParse(conversationId).success) return { success: false, code: 'NAO_AUTORIZADO' }
  try { return await lista(conversationId) } catch { return { success: false, code: 'ERRO_INTERNO' } }
}

export async function criarPromessaAction(
  conversationId: string, prazo: Prazo, origem: 'botao' | 'texto', trecho?: string,
): Promise<ResultadoPromessa> {
  const usuario = await exigirGerente()
  const p = PrazoSchema.safeParse(prazo)
  if (!usuario || !uuid.safeParse(conversationId).success || !p.success || !['botao', 'texto'].includes(origem)
    || (trecho !== undefined && typeof trecho !== 'string')) {
    return { success: false, code: 'NAO_AUTORIZADO' }
  }
  try {
    const r = await criarPromessa(prisma, { conversationId, autorId: usuario.id, prazo: p.data, origem, trecho: trecho?.slice(0, 200) })
    if (!r.ok) return { success: false, code: r.erro }
    revalidatePath(`/inbox/${conversationId}`)
    return await lista(conversationId)
  } catch {
    return { success: false, code: 'ERRO_INTERNO' }
  }
}

export async function ajustarPromessaAction(promessaId: string, prazo: Prazo): Promise<ResultadoPromessa> {
  const p = PrazoSchema.safeParse(prazo)
  if (!(await exigirGerente()) || !uuid.safeParse(promessaId).success || !p.success) return { success: false, code: 'NAO_AUTORIZADO' }
  try {
    const r = await ajustarPromessa(prisma, promessaId, p.data)
    if (!r.ok) return { success: false, code: r.erro }
    const conv = await prisma.waPromessa.findUniqueOrThrow({ where: { id: promessaId }, select: { conversation_id: true } })
    return await lista(conv.conversation_id)
  } catch {
    return { success: false, code: 'ERRO_INTERNO' }
  }
}

export async function fecharPromessaAction(promessaId: string, como: 'cumprida' | 'cancelada'): Promise<ResultadoPromessa> {
  if (!(await exigirGerente()) || !uuid.safeParse(promessaId).success || !['cumprida', 'cancelada'].includes(como)) {
    return { success: false, code: 'NAO_AUTORIZADO' }
  }
  try {
    const r = await fecharPromessa(prisma, promessaId, como)
    if (!r.ok) return { success: false, code: r.erro }
    return await lista(r.conversationId)
  } catch {
    return { success: false, code: 'ERRO_INTERNO' }
  }
}
