import type { PrismaClient } from '@prisma/client'
import { PRAZOS_DE_SILENCIO, type PrazoDeSilencio } from './silencio-prazos'

/**
 * Silenciar conversa (entrega B, etapa 8b): por pessoa. Cala o push de mensagem, os lembretes de
 * 30 min e 2 h e o aviso da abertura. A janela de 24 h, as promessas e a passagem de conversa chegam.
 */
export const silencioValendo = (agora: Date) => ({ OR: [{ ate: null }, { ate: { gt: agora } }] })

export async function silenciarConversa(
  db: PrismaClient,
  userId: string,
  conversationId: string,
  prazo: PrazoDeSilencio,
  agora: Date = new Date(),
): Promise<Date | null> {
  const { ms } = PRAZOS_DE_SILENCIO[prazo]
  const ate = ms === null ? null : new Date(agora.getTime() + ms)
  await db.waSilencio.upsert({
    where: { user_id_conversation_id: { user_id: userId, conversation_id: conversationId } },
    create: { user_id: userId, conversation_id: conversationId, ate },
    update: { ate },
  })
  return ate
}

export async function reativarConversa(db: PrismaClient, userId: string, conversationId: string): Promise<void> {
  await db.waSilencio.deleteMany({ where: { user_id: userId, conversation_id: conversationId } })
}

/**
 * Quem silenciou cada conversa agora. Se a consulta falhar, devolve vazio: melhor avisar demais do que
 * deixar de avisar.
 */
export async function quemSilenciou(
  db: Pick<PrismaClient, 'waSilencio'>,
  conversationIds: string[],
  agora: Date = new Date(),
): Promise<Map<string, Set<string>>> {
  const mapa = new Map<string, Set<string>>()
  try {
    const linhas = await db.waSilencio.findMany({
      where: { conversation_id: { in: conversationIds }, ...silencioValendo(agora) },
      select: { user_id: true, conversation_id: true },
    })
    for (const l of linhas) {
      mapa.set(l.conversation_id, (mapa.get(l.conversation_id) ?? new Set()).add(l.user_id))
    }
  } catch (error) {
    console.error('[silencio] consulta falhou; avisando todos:', error instanceof Error ? error.message : 'desconhecido')
  }
  return mapa
}
