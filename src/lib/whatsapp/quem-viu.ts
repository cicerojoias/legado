import type { Prisma, PrismaClient } from '@prisma/client'
import { PAPEIS_RESPONSAVEL } from './responsavel'

/**
 * Quem da equipe viu a conversa (etapa 7, T-R2.22): leu até a última mensagem do cliente.
 * Só `marcarConversaLida` grava `lastReadAt` de propósito; até a v0.21.16 a linha criada na chegada
 * da mensagem nascia com a hora da chegada e pareceria "viu". Por isso só contam leituras a partir
 * desta publicação (as linhas novas nascem com data zero). Leitura anterior = ainda não viu, até
 * a pessoa abrir de novo (erro do lado seguro).
 */
export const PUBLICACAO_DO_QUEM_VIU = Date.parse('2026-12-04T22:45:00.000Z')

type Db = PrismaClient | Prisma.TransactionClient

export async function quemViu(db: Db, conversationId: string, corte = PUBLICACAO_DO_QUEM_VIU): Promise<string[]> {
  const ultima = await db.waMessage.findFirst({
    where: { conversation_id: conversationId, direction: 'inbound' },
    orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
    select: { created_at: true },
  })
  const desde = new Date(Math.max(corte, ultima?.created_at.getTime() ?? 0))
  const leituras = await db.waConversationRead.findMany({
    where: {
      conversationId,
      lastReadAt: { gte: desde },
      user: { ativo: true, role: { in: [...PAPEIS_RESPONSAVEL] } },
    },
    orderBy: { lastReadAt: 'asc' },
    select: { userId: true },
  })
  return leituras.map((l) => l.userId)
}
