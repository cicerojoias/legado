import type { Prisma, PrismaClient } from '@prisma/client'
import { travarConversa } from './conversa-lock'

function mensagensNaoLidas(conversationId: string): Prisma.WaMessageWhereInput {
  return { conversation_id: conversationId, direction: 'inbound', status: { not: 'read' } }
}

// Mesmo bloqueio da leitura, para o webhook não religar o aviso de uma mensagem já vista.
export async function sincronizarNaoLidas(db: PrismaClient, conversationId: string) {
  await db.$transaction(async (tx) => {
    if (!(await travarConversa(tx, conversationId))) return

    const unreadCount = await tx.waMessage.count({ where: mensagensNaoLidas(conversationId) })
    const equipe = await tx.user.findMany({
      where: { role: { in: ['GERENTE', 'ADMIN', 'SUPER_ADMIN'] }, ativo: true },
      select: { id: true },
    })

    for (const { id: userId } of equipe) {
      await tx.waConversationRead.upsert({
        where: { userId_conversationId: { userId, conversationId } },
        update: { unreadCount },
        // Data zero = ainda não leu (a linha nasce na chegada da mensagem, não numa leitura: etapa 7).
        create: { userId, conversationId, unreadCount, lastReadAt: new Date(0) },
      })
    }
  })
}

export async function marcarConversaLida(
  db: PrismaClient,
  conversationId: string,
  userId: string,
  messageId?: string | null,
) {
  return db.$transaction(async (tx) => {
    if (!(await travarConversa(tx, conversationId))) return null

    const limite = messageId ? await tx.waMessage.findFirst({
      where: { id: messageId, conversation_id: conversationId },
      select: { id: true, created_at: true },
    }) : null
    if (messageId && !limite) return null

    const where: Prisma.WaMessageWhereInput = {
      ...mensagensNaoLidas(conversationId),
      ...(limite && {
        OR: [
          { created_at: { lt: limite.created_at } },
          { created_at: limite.created_at, id: { lte: limite.id } },
        ],
      }),
    }
    let marked = 0
    let waMessageId: string | null = null
    if (messageId !== null) {
      const ultima = await tx.waMessage.findFirst({
        where: { ...where, wa_message_id: { not: null } },
        orderBy: [{ timestamp: 'desc' }, { created_at: 'desc' }, { id: 'desc' }],
        select: { wa_message_id: true },
      })
      waMessageId = ultima?.wa_message_id ?? null
      const resultado = await tx.waMessage.updateMany({ where, data: { status: 'read' } })
      marked = resultado.count
    }

    const unreadCount = await tx.waMessage.count({ where: mensagensNaoLidas(conversationId) })
    await tx.waConversationRead.updateMany({
      where: { conversationId, unreadCount: { not: unreadCount } },
      data: { unreadCount },
    })
    const lastReadAt = new Date()
    await tx.waConversationRead.upsert({
      where: { userId_conversationId: { userId, conversationId } },
      update: { unreadCount, lastReadAt },
      create: { userId, conversationId, unreadCount, lastReadAt },
    })
    return { marked, waMessageId }
  })
}
