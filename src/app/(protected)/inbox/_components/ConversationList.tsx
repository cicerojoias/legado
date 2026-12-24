import { Suspense } from 'react'
import { prisma } from '@/lib/prisma'
import { createServerTiming } from '@/lib/server-timing'
import { InboxConversationList } from './InboxConversationList'
import type { ConversationWithPreview } from './types'
import { silencioValendo } from '@/lib/whatsapp/silencio'
import { buscarAtencaoIa } from '@/lib/whatsapp/atencao-ia'
import { ULTIMA_DA_LISTA, buscarPixDaLista } from '@/lib/pix/tela-dados'

/**
 * Carrega a lista padrão (top 50, sem filtros) no servidor, em streaming dentro do layout.
 * Filtros são resolvidos client-side em InboxConversationList.
 */
export async function ConversationList({ userId }: { userId: string }) {
  const timing = createServerTiming('inbox/conversation-list')
  const rawConversations = await timing.measure('list', prisma.waConversation.findMany({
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
    take: 50,
  }))
  const [atencaoPorConversa, pixPorConversa] = await Promise.all([
    timing.measure('atencao-ia', buscarAtencaoIa(prisma, rawConversations).catch(() => new Map())),
    timing.measure('pix', buscarPixDaLista(prisma, rawConversations).catch(() => new Map())),
  ])
  timing.log()

  const conversations: ConversationWithPreview[] = rawConversations.map((conv) => ({
    ...conv,
    unreadCount: conv.conversation_reads[0]?.unreadCount ?? 0,
    atencaoIa: atencaoPorConversa.get(conv.id) ?? null,
    pix: pixPorConversa.get(conv.id) ?? null,
  }))

  return (
    <Suspense fallback={null}>
      <InboxConversationList initialConversations={conversations} userId={userId} />
    </Suspense>
  )
}
