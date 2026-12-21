'use server'

import { z } from 'zod'
import { prisma } from '@/lib/prisma'
import { CHAVES_IA, CHAVES_LIBERADAS, mudarChave, type ChaveIA } from '@/lib/whatsapp/chaves-ia'
import { situacaoDoGasto, type SituacaoDoGasto } from '@/lib/whatsapp/ia-gasto'
import { exigirAdmin } from '@/lib/whatsapp/inbox-auth'
import {
  carregarExemplosDoAssunto,
  carregarResumoPlacar,
  type ExemploPlacar,
  type ResumoPlacarAssunto,
} from '@/lib/whatsapp/placar'

export type PainelIA = {
  gasto: SituacaoDoGasto
  chaves: { chave: ChaveIA; ligada: boolean; liberada: boolean }[]
  placar: ResumoPlacarAssunto[]
}

/** Tela "IA" das configurações do Inbox (ADMIN+). Buscada ao abrir: o layout não recarrega entre conversas. */
export async function carregarPainelIA(): Promise<PainelIA | null> {
  if (!(await exigirAdmin())) return null
  const [gasto, ajustes, placar] = await Promise.all([
    situacaoDoGasto(prisma, new Date()),
    prisma.waSettings.findUnique({ where: { id: 'singleton' } }),
    carregarResumoPlacar(prisma),
  ])
  return {
    gasto,
    chaves: CHAVES_IA.map((chave) => ({ chave, ligada: ajustes?.[chave] ?? false, liberada: CHAVES_LIBERADAS.includes(chave) })),
    placar,
  }
}

/** Exemplos marcados de um assunto para revisão ADMIN+ (sem abrir conversa nem expor cliente). */
export async function carregarExemplosPlacar(assunto: string): Promise<ExemploPlacar[] | null> {
  if (!(await exigirAdmin())) return null
  try {
    return await carregarExemplosDoAssunto(prisma, assunto)
  } catch {
    return null
  }
}

const MudarSchema = z.object({ chave: z.enum(CHAVES_IA), ligada: z.boolean() })

export async function mudarChaveIA(chave: ChaveIA, ligada: boolean): Promise<{ success: boolean; message?: string }> {
  const admin = await exigirAdmin()
  if (!admin) return { success: false, message: 'Só administradores mudam as chaves da IA.' }
  const dados = MudarSchema.safeParse({ chave, ligada })
  if (!dados.success) return { success: false, message: 'Pedido inválido.' }
  try {
    const r = await mudarChave(prisma, { ...dados.data, usuarioId: admin.id })
    return r === 'nao_liberada' ? { success: false, message: 'Essa função ainda não está pronta.' } : { success: true }
  } catch {
    return { success: false, message: 'Erro ao salvar. Tente novamente.' }
  }
}
