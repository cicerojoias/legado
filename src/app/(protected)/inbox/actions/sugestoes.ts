'use server'

import { after } from 'next/server'
import { z } from 'zod'
import { cotacaoAtual } from '@/lib/aliancas/cotacao'
import { prisma } from '@/lib/prisma'
import { exigirGerente } from '@/lib/whatsapp/inbox-auth'
import {
  abrirSugestao, avaliarSugestao, fecharSugestao, gerarSugestao, pedirSugestao,
  type ErroPedido, type EstadoSugestao, type Tomada,
} from '@/lib/whatsapp/sugestoes'
import { abrirSugestaoFinalizar, type CartaoFinalizar } from '@/lib/whatsapp/sugestao-finalizar'
import type { ResultadoAvaliacao } from '@/lib/whatsapp/placar'

/**
 * Sugestões da IA (M14). GERENTE+ com papel e `ativo` lidos do banco. A geração roda em `after`: o navegador
 * enfileira as server actions, e esperar a IA aqui travaria "Finalizar" e as outras por até 40 s.
 */

const uuid = z.string().uuid()
const gerarDepois = (tomada: Tomada) => after(async () => { await gerarSugestao(prisma, tomada) })

export async function abrirSugestaoAction(conversationId: string, visivel: boolean): Promise<EstadoSugestao | null> {
  const usuario = await exigirGerente()
  if (!usuario || !uuid.safeParse(conversationId).success) return null
  try {
    const { estado, tomada } = await abrirSugestao(prisma, { conversationId, usuarioId: usuario.id, visivel: visivel === true })
    if (tomada) gerarDepois(tomada)
    return estado
  } catch {
    return null
  }
}

export async function pedirSugestaoAction(conversationId: string): Promise<{ ok: true } | { ok: false; erro: ErroPedido | 'falha' }> {
  const usuario = await exigirGerente()
  if (!usuario || !uuid.safeParse(conversationId).success) return { ok: false, erro: 'falha' }
  try {
    const r = await pedirSugestao(prisma, { conversationId, usuarioId: usuario.id })
    if (!r.ok) return r
    if (r.tomada) gerarDepois(r.tomada)
    return { ok: true }
  } catch {
    return { ok: false, erro: 'falha' }
  }
}

const AvaliarSchema = z.object({ conversationId: uuid, id: uuid, avaliacao: z.enum(['boa', 'ruim']).nullable() })

export async function avaliarSugestaoAction(conversationId: string, id: string, avaliacao: 'boa' | 'ruim' | null): Promise<ResultadoAvaliacao> {
  const usuario = await exigirGerente()
  const dados = AvaliarSchema.safeParse({ conversationId, id, avaliacao })
  if (!usuario || !dados.success) return false
  try { return await avaliarSugestao(prisma, { ...dados.data, usuarioId: usuario.id }) } catch { return false }
}

export async function fecharSugestaoAction(conversationId: string, id: string): Promise<boolean> {
  const usuario = await exigirGerente()
  if (!usuario || !uuid.safeParse(conversationId).success || !uuid.safeParse(id).success) return false
  try { return await fecharSugestao(prisma, { id, conversationId, usuarioId: usuario.id }) } catch { return false }
}

/** R10: a cotação ainda é a que a pessoa viu ao abrir o chat? Null = não deu para conferir (o envio segue). */
export async function conferirCotacaoAction(vista: number | null): Promise<{ mudou: boolean; atual: number | null } | null> {
  if (!(await exigirGerente())) return null
  try {
    const atual = (await cotacaoAtual(prisma))?.valorCentavos ?? null
    return { mudou: atual !== vista, atual }
  } catch {
    return null
  }
}

/** Decisão 9 (etapa 8): sugestão de finalizar com 1 toque, se a conversa seguir elegível. */
export async function abrirFinalizarAction(conversationId: string): Promise<CartaoFinalizar | null> {
  if (!(await exigirGerente()) || !uuid.safeParse(conversationId).success) return null
  try {
    return await abrirSugestaoFinalizar(prisma, { conversationId })
  } catch {
    return null
  }
}
