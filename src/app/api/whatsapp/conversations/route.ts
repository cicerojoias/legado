import { prisma } from '@/lib/prisma'
import { createClient } from '@/lib/supabase/server'
import { silencioValendo } from '@/lib/whatsapp/silencio'
import { conversasParaRetomar } from '@/lib/whatsapp/retomar'
import { buscarAtencaoIa } from '@/lib/whatsapp/atencao-ia'
import { ULTIMA_DA_LISTA, buscarPixDaLista } from '@/lib/pix/tela-dados'

// GET /api/whatsapp/conversations — lista paginada de conversas
export async function GET(req: Request) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return new Response('Unauthorized', { status: 401 })

  const userId = user.id
  const { searchParams } = new URL(req.url)
  const status = searchParams.get('status') ?? 'open'
  const filter = searchParams.get('filter')
  const tagId = searchParams.get('tag')
  const conversationId = searchParams.get('conversationId')
  const beforeParam = searchParams.get('before')
  const before = beforeParam ? new Date(beforeParam) : null
  const limit = parseInt(searchParams.get('limit') ?? '50', 10)

  // R21: a lista é calculada na hora, pela mesma regra do push
  const retomar = filter === 'retomar' && !conversationId
    ? (await conversasParaRetomar(prisma, new Date())).map((c) => c.id)
    : null

  const where = conversationId
    ? { id: conversationId }
    : {
        ...(status !== 'all' ? { status } : {}),
        ...(filter === 'unread' ? { conversation_reads: { some: { userId, unreadCount: { gt: 0 } } } } : {}),
        ...(filter === 'aguardando' ? { aguardando_desde: { not: null } } : {}),
        ...(filter === 'revisar' ? { revisar: true } : {}),
        ...(retomar ? { id: { in: retomar } } : {}),
        ...(tagId ? { conversation_tags: { some: { tagId } } } : {}),
        ...(before ? { last_message_at: { lt: before } } : {}),
      }

  const rawConversations = await prisma.waConversation.findMany({
    where,
    orderBy: { last_message_at: 'desc' },
    include: {
      contact: true,
      messages: ULTIMA_DA_LISTA,
      conversation_reads: {
        where: { userId },
        take: 1,
      },
      silencios: {
        where: { user_id: userId, ...silencioValendo(new Date()) },
        select: { ate: true },
      },
      conversation_tags: {
        include: { tag: true },
        orderBy: { assignedAt: 'asc' },
      },
    },
    take: limit,
  })

  const [atencaoPorConversa, pixPorConversa] = await Promise.all([
    buscarAtencaoIa(prisma, rawConversations).catch(() => new Map()),
    buscarPixDaLista(prisma, rawConversations).catch(() => new Map()),
  ])

  const conversations = rawConversations.map((conv) => ({
    ...conv,
    unreadCount: conv.conversation_reads[0]?.unreadCount ?? 0,
    atencaoIa: atencaoPorConversa.get(conv.id) ?? null,
    pix: pixPorConversa.get(conv.id) ?? null,
  }))

  return Response.json({ conversations })
}
