import { NextResponse } from 'next/server'
import { z } from 'zod'
import { prisma } from '@/lib/prisma'
import { rateLimit } from '@/lib/rate-limit'
import { exigirEquipe } from '@/lib/whatsapp/inbox-auth'
import { paraQr } from '@/lib/pix/balcao'
import { conferirBalcao } from '@/lib/pix/balcao-core'
import { depsPix } from '@/lib/pix/deps'

export const dynamic = 'force-dynamic'
const SEM_CACHE = { 'Cache-Control': 'private, no-store' }

/**
 * Situação do QR aberto na tela, consultada a cada poucos segundos. Rota, e não server action: o navegador enfileira as
 * actions. Fora de /api/whatsapp porque toda a equipe usa, inclusive OPERADOR.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const usuario = await exigirEquipe()
  if (!usuario) return NextResponse.json({ error: 'Sem permissão' }, { status: 403 })
  const { id } = await params
  if (!z.uuid().safeParse(id).success) return NextResponse.json({ error: 'Cobrança inválida' }, { status: 400 })
  if (!rateLimit(`pix-qr-ver:${usuario.id}`, 150, 1).success) return NextResponse.json({ error: 'Muitas consultas' }, { status: 429 })
  try {
    const r = await conferirBalcao(prisma, id, depsPix())
    if (!r) return NextResponse.json({ error: 'Não encontrada' }, { status: 404 })
    return NextResponse.json({ qr: paraQr(r.cobranca, new Date()), respondeu: r.respondeu }, { headers: SEM_CACHE })
  } catch (e) {
    console.error('[pix] leitura do QR:', e instanceof Error ? e.name : 'erro')
    return NextResponse.json({ error: 'Erro interno' }, { status: 500 })
  }
}
