import type { Prisma } from '@prisma/client'

export async function travarConversa(tx: Prisma.TransactionClient, conversationId: string) {
  const rows = await tx.$queryRaw<{ id: string }[]>`
    SELECT id FROM public.wa_conversations WHERE id = ${conversationId} FOR UPDATE
  `
  return rows.length > 0
}
