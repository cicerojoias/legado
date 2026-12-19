import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { prisma } from '@/lib/prisma'
import { medirWhatsApp } from '@/lib/whatsapp/metricas'
import { contarAguardando } from '@/lib/whatsapp/aguardando'
import { conversasParaRetomar } from '@/lib/whatsapp/retomar'

export const dynamic = 'force-dynamic'

export async function GET() {
  const inicio = performance.now()
  let resultado: 'ok' | 'erro' | undefined
  try {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return NextResponse.json({ total: 0 })

    resultado = 'erro'
    const [reads, aguardando, revisar, retomar] = await Promise.all([
      prisma.waConversationRead.findMany({
        where: { userId: user.id, unreadCount: { gt: 0 } },
        select: { conversationId: true, unreadCount: true },
      }),
      contarAguardando(prisma),
      prisma.waConversation.count({ where: { revisar: true } }),
      // Falha aqui não pode derrubar o contador de não lidas
      conversasParaRetomar(prisma, new Date()).then((l) => l.map((c) => c.id)).catch(() => []),
    ])

    const total = reads.reduce((sum, r) => sum + r.unreadCount, 0)
    const porConversa = Object.fromEntries(reads.map(({ conversationId, unreadCount }) => [conversationId, unreadCount]))
    resultado = 'ok'
    return NextResponse.json(
      { total, totalConversations: reads.length, porConversa, aguardando, revisar, retomar },
      { headers: { 'Cache-Control': 'private, no-store' } },
    )
  } catch {
    return NextResponse.json({ total: 0, totalConversations: 0 })
  } finally {
    medirWhatsApp('nao_lidas', inicio, resultado)
  }
}
