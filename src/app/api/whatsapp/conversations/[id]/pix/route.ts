import { NextResponse } from 'next/server'
import { z } from 'zod'
import { prisma } from '@/lib/prisma'
import { exigirGerente } from '@/lib/whatsapp/inbox-auth'
import { pixDaConversa } from '@/lib/pix/tela-dados'

export const dynamic = 'force-dynamic'

/**
 * Cobranças e ficha do cliente desta conversa. Rota, e não server action: o navegador enfileira as actions, e a leitura
 * ficaria presa atrás de um envio. Tem e-mail e código Pix: nunca guardar em cache.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await exigirGerente())) return NextResponse.json({ error: 'Sem permissão' }, { status: 403 })
  const { id } = await params
  if (!z.uuid().safeParse(id).success) return NextResponse.json({ error: 'Conversa inválida' }, { status: 400 })
  try {
    const dados = await pixDaConversa(prisma, id)
    if (!dados) return NextResponse.json({ error: 'Não encontrada' }, { status: 404 })
    return NextResponse.json(dados, { headers: { 'Cache-Control': 'private, no-store' } })
  } catch (e) {
    console.error('[pix] leitura da conversa:', e instanceof Error ? e.name : 'erro')
    return NextResponse.json({ error: 'Erro interno' }, { status: 500 })
  }
}
