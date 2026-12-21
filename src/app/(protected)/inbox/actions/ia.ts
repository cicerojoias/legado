'use server'

import { z } from 'zod'
import { prisma } from '@/lib/prisma'
import { ASSUNTOS_LIBERAVEIS } from '@/lib/whatsapp/ai-prompt'
import { CHAVES_IA, CHAVES_LIBERADAS, mudarChave, type ChaveIA } from '@/lib/whatsapp/chaves-ia'
import { contarEnviadasNoMes } from '@/lib/whatsapp/consumo-avisos'
import { META_LIMITE_IA } from '@/lib/whatsapp/envio-automatico'
import { situacaoDoGasto, type SituacaoDoGasto } from '@/lib/whatsapp/ia-gasto'
import { exigirAdmin } from '@/lib/whatsapp/inbox-auth'
import {
  carregarExemplosDoAssunto,
  carregarResumoPlacar,
  mudarAssunto,
  type AcaoAssunto,
  type ExemploPlacar,
  type ResultadoAcaoAssunto,
  type ResumoPlacarAssunto,
} from '@/lib/whatsapp/placar'

export type PainelIA = {
  gasto: SituacaoDoGasto
  chaves: { chave: ChaveIA; ligada: boolean; liberada: boolean }[]
  placar: ResumoPlacarAssunto[]
  /** Só SUPER_ADMIN: envios do mês na Meta contra o limite do envio automático (etapa 10). */
  meta: { enviadas: number; limite: number } | null
}

/** Tela "IA" das configurações do Inbox (ADMIN+). Buscada ao abrir: o layout não recarrega entre conversas. */
export async function carregarPainelIA(): Promise<PainelIA | null> {
  const admin = await exigirAdmin()
  if (!admin) return null
  const agora = new Date()
  const [gasto, ajustes, placar, enviadas] = await Promise.all([
    situacaoDoGasto(prisma, agora),
    prisma.waSettings.findUnique({ where: { id: 'singleton' } }),
    carregarResumoPlacar(prisma),
    admin.role === 'SUPER_ADMIN' ? contarEnviadasNoMes(prisma, agora) : null,
  ])
  return {
    gasto,
    chaves: CHAVES_IA.map((chave) => ({ chave, ligada: ajustes?.[chave] ?? false, liberada: CHAVES_LIBERADAS.includes(chave) })),
    placar,
    meta: enviadas === null ? null : { enviadas, limite: META_LIMITE_IA },
  }
}

const AssuntoSchema = z.object({ assunto: z.enum(ASSUNTOS_LIBERAVEIS), acao: z.enum(['liberar', 'bloquear', 'desbloquear']) })

const MENSAGEM_ASSUNTO: Record<Exclude<ResultadoAcaoAssunto, 'feito'>, string> = {
  igual: 'Já estava assim.',
  nao_pronto: 'Só libera com 5 acertos seguidos e sem bloqueio.',
  invalido: 'Assunto inválido.',
}

/** Liberar (5/5, sem bloqueio), bloquear ou desbloquear um assunto (ADMIN+, com Log). Devolve o placar novo. */
export async function mudarAssuntoIA(
  assunto: string,
  acao: AcaoAssunto,
): Promise<{ success: boolean; message?: string; placar?: ResumoPlacarAssunto[] }> {
  const admin = await exigirAdmin()
  if (!admin) return { success: false, message: 'Só administradores mudam o placar.' }
  const dados = AssuntoSchema.safeParse({ assunto, acao })
  if (!dados.success) return { success: false, message: 'Pedido inválido.' }
  try {
    const r = await mudarAssunto(prisma, { ...dados.data, usuarioId: admin.id })
    if (r !== 'feito') return { success: false, message: MENSAGEM_ASSUNTO[r] }
    return { success: true, placar: await carregarResumoPlacar(prisma) }
  } catch {
    return { success: false, message: 'Erro ao salvar. Tente novamente.' }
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
