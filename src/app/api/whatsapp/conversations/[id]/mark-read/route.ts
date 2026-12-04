import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { prisma } from '@/lib/prisma'
import { exigirGerente } from '@/lib/whatsapp/inbox-auth'
import { markAsRead } from '@/lib/whatsapp/meta-client'
import { medirWhatsApp } from '@/lib/whatsapp/metricas'
import { createServerTiming } from '@/lib/server-timing'
import { marcarConversaLida } from '@/lib/whatsapp/unread-manager'

const uuid = z.string().uuid()
const leituraSchema = z.object({ messageId: uuid.nullable().optional() })

export const dynamic = 'force-dynamic'

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const inicio = performance.now()
  let resultadoMetrica: 'ok' | 'erro' | undefined
  try {
    const timing = createServerTiming('api/whatsapp/mark-read')
    const usuario = await exigirGerente()
    if (!usuario) return NextResponse.json({ error: 'Sem permissão' }, { status: 403 })

    const { id: conversationId } = await params
    if (!uuid.safeParse(conversationId).success) {
      return NextResponse.json({ error: 'Conversa inválida' }, { status: 400 })
    }

    // Um POST sem corpo mantém compatibilidade com a versão anterior do Inbox.
    const raw = await req.text()
    let body: unknown = {}
    if (raw) {
      try {
        body = JSON.parse(raw)
      } catch {
        return NextResponse.json({ error: 'Leitura inválida' }, { status: 400 })
      }
    }
    const parsed = leituraSchema.safeParse(body)
    if (!parsed.success) {
      return NextResponse.json({ error: 'Leitura inválida' }, { status: 400 })
    }

    resultadoMetrica = 'erro'
    const resultado = await timing.measure(
      'db', marcarConversaLida(prisma, conversationId, usuario.id, parsed.data.messageId),
    )
    if (!resultado) return NextResponse.json({ error: 'Não encontrada' }, { status: 404 })

    if (resultado.waMessageId) {
      try {
        await timing.measure('meta', markAsRead(resultado.waMessageId))
      } catch (err) {
        console.error('[mark-read] Falha ao enviar leitura à Meta:', err)
      }
    }
    resultadoMetrica = 'ok'
    return NextResponse.json(
      { ok: true, marked: resultado.marked },
      { headers: { 'Server-Timing': timing.header() } },
    )
  } catch (err) {
    console.error('[mark-read] Erro interno:', err)
    return NextResponse.json({ error: 'Erro interno' }, { status: 500 })
  } finally {
    medirWhatsApp('leitura', inicio, resultadoMetrica)
  }
}
