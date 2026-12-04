import { NextResponse } from 'next/server'
import { z } from 'zod'
import { prisma } from '@/lib/prisma'
import { exigirGerente } from '@/lib/whatsapp/inbox-auth'
import { responsavelEfetivo } from '@/lib/whatsapp/responsavel'

export const dynamic = 'force-dynamic'

// GET /api/whatsapp/conversations/[id]/responsavel — quem responde pela conversa agora (etapa 6)
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await exigirGerente())) return NextResponse.json({ error: 'Sem permissão' }, { status: 403 })
  const { id } = await params
  if (!z.string().uuid().safeParse(id).success) return NextResponse.json({ error: 'Conversa inválida' }, { status: 400 })
  const responsavel = await responsavelEfetivo(prisma, id)
  return NextResponse.json({ responsavel }, { headers: { 'Cache-Control': 'private, no-store' } })
}
