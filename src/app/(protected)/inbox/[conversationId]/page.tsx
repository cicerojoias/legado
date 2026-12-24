import { notFound } from 'next/navigation'
import { prisma } from '@/lib/prisma'
import { cotacaoAtual } from '@/lib/aliancas/cotacao'
import { createServerTiming } from '@/lib/server-timing'
import { ChatWindow } from '../_components/ChatWindow'
import { ContactHeader } from '../_components/ContactHeader'
import { PixProvider } from '../_components/PixContext'
import { SelectionProvider } from '../_components/SelectionContext'
import { InsertTextProvider } from '../_components/InsertTextContext'
import { INITIAL_MESSAGES } from '../_components/chat-constants'
import type { ConversationNoteWithAuthor } from '../_components/types'
import { responsavelEfetivo } from '@/lib/whatsapp/responsavel'
import { quemViu } from '@/lib/whatsapp/quem-viu'
import { silencioValendo } from '@/lib/whatsapp/silencio'

interface PageProps {
  params: Promise<{ conversationId: string }>
}

export const dynamic = 'force-dynamic'

/**
 * Só os dados da conversa, em paralelo. Sidebar/lista/tags/role vêm do layout (já carregado),
 * auth + RBAC ficam no middleware e a leitura (unread) é marcada pelo ChatWindow via mark-read.
 * Mensagens mais antigas são carregadas sob demanda ao rolar para cima.
 */
export default async function ConversationPage({ params }: PageProps) {
  const { conversationId } = await params
  const timing = createServerTiming('inbox/chat-page')

  const [conversation, rawMessages, notes, responsavel, viram, cotacaoAoAbrir] = await Promise.all([
    timing.measure('conversation', prisma.waConversation.findUnique({
      where: { id: conversationId },
      include: {
        contact: true,
        conversation_tags: {
          include: { tag: true },
          orderBy: { assignedAt: 'asc' },
        },
        // O cabeçalho filtra o de quem está logado (o layout já sabe o id).
        silencios: { where: silencioValendo(new Date()), select: { user_id: true, ate: true } },
      },
    })),
    timing.measure('messages', prisma.waMessage.findMany({
      where: { conversation_id: conversationId },
      orderBy: { timestamp: 'desc' },
      take: INITIAL_MESSAGES + 1,
    })),
    timing.measure('notes', prisma.waConversationNote.findMany({
      where: {
        conversation_id: conversationId,
        deleted_at: null,
      },
      orderBy: { created_at: 'asc' },
      include: {
        author: {
          select: {
            id: true,
            nome: true,
            email: true,
          },
        },
      },
    }) as Promise<ConversationNoteWithAuthor[]>),
    timing.measure('responsavel', responsavelEfetivo(prisma, conversationId)),
    timing.measure('quem-viu', quemViu(prisma, conversationId)),
    // R10: só para conferir valores no envio; se falhar, o chat abre sem a conferência.
    timing.measure('cotacao', cotacaoAtual(prisma).then((c) => c?.valorCentavos ?? null).catch(() => undefined)),
  ])
  timing.log()

  if (!conversation) notFound()

  const initialHasMore = rawMessages.length > INITIAL_MESSAGES
  const messages = rawMessages.slice(0, INITIAL_MESSAGES).reverse()

  return (
    <div className="flex-1 flex flex-col overflow-clip min-h-0">
      <InsertTextProvider>
        <SelectionProvider>
          <PixProvider key={conversationId} conversationId={conversationId} contact={conversation.contact} notas={notes}>
            <ContactHeader
              conversation={conversation}
              showBackButton
              currentTags={conversation.conversation_tags}
              responsavel={responsavel}
              viram={viram}
              silencios={conversation.silencios}
            />
            <ChatWindow
              conversationId={conversationId}
              initialMessages={messages}
              initialHasMore={initialHasMore}
              cotacaoAoAbrir={cotacaoAoAbrir}
            />
          </PixProvider>
        </SelectionProvider>
      </InsertTextProvider>
    </div>
  )
}
