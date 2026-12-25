'use server'

import { z } from 'zod'
import { prisma } from '@/lib/prisma'
import { rateLimit } from '@/lib/rate-limit'
import { exigirEquipe } from '@/lib/whatsapp/inbox-auth'
import { descricaoDoLancamento, PedidoQrSchema, paraQr, type PedidoQr, type QrTela } from '@/lib/pix/balcao'
import { cobrancaDoBalcao, criarCobrancaBalcao, podeCobrarNoBalcao } from '@/lib/pix/balcao-core'
import { cancelarCobranca, dispensarCobranca } from '@/lib/pix/cobranca-core'
import { depsPix } from '@/lib/pix/deps'

/**
 * QR Pix do balcão. Toda a equipe ativa gera e cancela (decisão de 25/12/2026), com papel e `ativo` lidos do banco.
 * Só alcança cobranças do balcão: as do WhatsApp continuam GERENTE+ (inbox/actions/pix.ts).
 */

export type ErroQr = 'NAO_AUTORIZADO' | 'CAMPOS_INVALIDOS' | 'MUITAS_TENTATIVAS' | 'NAO_LIBERADA' | 'NAO_ENCONTRADA' | 'INCERTO' | 'RECUSADA' | 'ENCERRADA' | 'NAO_CANCELADA' | 'ERRO_INTERNO'
export type ResultadoQr = { success: true; qr: QrTela } | { success: false; code: ErroQr; qr?: QrTela }

const erro = (code: ErroQr, qr?: QrTela): ResultadoQr => ({ success: false, code, qr })

async function executar(nome: string, porMinuto: number, acao: (usuarioId: string) => Promise<ResultadoQr>): Promise<ResultadoQr> {
  try {
    const usuario = await exigirEquipe()
    if (!usuario) return erro('NAO_AUTORIZADO')
    if (!rateLimit(`pix-qr-${nome}:${usuario.id}`, porMinuto, 1).success) return erro('MUITAS_TENTATIVAS')
    return await acao(usuario.id)
  } catch (e) {
    console.error(`[pix] qr ${nome}:`, e instanceof Error ? e.name : 'erro')
    return erro('ERRO_INTERNO')
  }
}

async function emitir(p: { id: string; valorCentavos: number; descricao: string }, usuarioId: string): Promise<ResultadoQr> {
  if (!podeCobrarNoBalcao(usuarioId)) return erro('NAO_LIBERADA')
  const r = await criarCobrancaBalcao(prisma, p, usuarioId, depsPix())
  if (r.ok) return { success: true, qr: paraQr(r.cobranca, new Date()) }
  const codigos: Partial<Record<typeof r.motivo, ErroQr>> = { incerto: 'INCERTO', nao_liberada: 'NAO_LIBERADA', recusada: 'RECUSADA', encerrada: 'ENCERRADA' }
  return erro(codigos[r.motivo] ?? 'ERRO_INTERNO')
}

export async function gerarQrAction(pedido: PedidoQr): Promise<ResultadoQr> {
  return executar('gerar', 15, async (usuarioId) => {
    const d = PedidoQrSchema.safeParse(pedido)
    if (!d.success) return erro('CAMPOS_INVALIDOS')
    return emitir({ id: d.data.id, valorCentavos: d.data.valorCentavos, descricao: descricaoDoLancamento(d.data.descricao, d.data.categoria) }, usuarioId)
  })
}

/** QR vencido: outro com o mesmo valor e descrição. O antigo já não pode ser pago. */
export async function novoQrAction(novoId: string, antigoId: string): Promise<ResultadoQr> {
  return executar('gerar', 15, async (usuarioId) => {
    if (!z.uuid().safeParse(novoId).success || !z.uuid().safeParse(antigoId).success) return erro('CAMPOS_INVALIDOS')
    const c = await cobrancaDoBalcao(prisma, antigoId)
    if (!c) return erro('NAO_ENCONTRADA')
    if (c.estado !== 'vencido') return erro('CAMPOS_INVALIDOS', paraQr(c, new Date()))
    return emitir({ id: novoId, valorCentavos: c.valor_centavos, descricao: c.descricao ?? 'Pix no balcão' }, usuarioId)
  })
}

export async function cancelarQrAction(id: string): Promise<ResultadoQr> {
  return executar('cancelar', 15, async (usuarioId) => {
    if (!z.uuid().safeParse(id).success) return erro('CAMPOS_INVALIDOS')
    if (!(await cobrancaDoBalcao(prisma, id))) return erro('NAO_ENCONTRADA')
    const r = await cancelarCobranca(prisma, id, usuarioId, depsPix())
    if (!r.cobranca) return erro('NAO_ENCONTRADA')
    const qr = paraQr(r.cobranca, new Date())
    return r.ok ? { success: true, qr } : erro('NAO_CANCELADA', qr)
  })
}

/** "Entendi" no aviso de conferência, para toda a equipe. */
export async function entendiQrAction(id: string): Promise<ResultadoQr> {
  return executar('entendi', 30, async (usuarioId) => {
    if (!z.uuid().safeParse(id).success) return erro('CAMPOS_INVALIDOS')
    const c = await cobrancaDoBalcao(prisma, id)
    if (!c) return erro('NAO_ENCONTRADA')
    await dispensarCobranca(prisma, id, usuarioId)
    return { success: true, qr: paraQr(c, new Date()) }
  })
}
