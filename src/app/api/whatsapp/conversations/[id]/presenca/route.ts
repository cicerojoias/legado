import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { prisma } from '@/lib/prisma'
import { exigirGerente } from '@/lib/whatsapp/inbox-auth'
import { registrarPresenca, sairDaPresenca } from '@/lib/whatsapp/presenca'

const uuid = z.string().uuid()
const corpoSchema = z.object({ saindo: z.boolean().optional() })

export const dynamic = 'force-dynamic'

/**
 * Batida de presença (T-R2.9). Corpo vazio ou JSON (inclusive text/plain do sendBeacon):
 * `{}` = batida; `{ "saindo": true }` = saída. Sem Log por batida.
 */
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const usuario = await exigirGerente()
    if (!usuario) return NextResponse.json({ error: 'Sem permissão' }, { status: 403 })

    const { id: conversationId } = await params
    if (!uuid.safeParse(conversationId).success) {
      return NextResponse.json({ error: 'Conversa inválida' }, { status: 400 })
    }

    const raw = await req.text()
    let body: unknown = {}
    if (raw) {
      try {
        body = JSON.parse(raw)
      } catch {
        return NextResponse.json({ error: 'Corpo inválido' }, { status: 400 })
      }
    }
    const parsed = corpoSchema.safeParse(body)
    if (!parsed.success) return NextResponse.json({ error: 'Corpo inválido' }, { status: 400 })

    if (parsed.data.saindo) {
      await sairDaPresenca(prisma, usuario.id, conversationId)
      return NextResponse.json({ ok: true })
    }
    const ok = await registrarPresenca(prisma, usuario.id, conversationId)
    if (!ok) return NextResponse.json({ error: 'Não encontrada' }, { status: 404 })
    return NextResponse.json({ ok: true })
  } catch (err) {
    console.error('[presenca] Erro interno:', err)
    return NextResponse.json({ error: 'Erro interno' }, { status: 500 })
  }
}
