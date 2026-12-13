import type { PrismaClient } from '@prisma/client'

/**
 * Presença no chat (T-R2.9): quem está com a conversa aberta e ativa.
 * A tela bate a cada BATIDA_MS; a linha vale por VALIDADE_MS e expira sozinha
 * (sem limpeza). Usada pelo aviso de fechado (etapa 8) e, na C, pela IA.
 */
export const BATIDA_MS = 30_000
export const VALIDADE_MS = 90_000 // 3 batidas
/** Sem toque, tecla, clique ou rolagem por este tempo, a pessoa deixa de contar (computador esquecido). */
export const OCIOSO_MS = 5 * 60_000

/** Regra de "ativa" (opção 3): aba visível, em foco e com interação recente. */
export function presencaAtiva(p: {
  visivel: boolean
  emFoco: boolean
  ultimaInteracaoMs: number
  agoraMs: number
}): boolean {
  return p.visivel && p.emFoco && p.agoraMs - p.ultimaInteracaoMs < OCIOSO_MS
}

/** Grava ou renova a batida. Conversa inexistente: devolve false (FK). */
export async function registrarPresenca(
  db: PrismaClient,
  userId: string,
  conversationId: string,
  agora: Date = new Date(),
): Promise<boolean> {
  try {
    await db.waPresenca.upsert({
      where: { user_id_conversation_id: { user_id: userId, conversation_id: conversationId } },
      create: { user_id: userId, conversation_id: conversationId, visto_em: agora },
      update: { visto_em: agora },
    })
    return true
  } catch (err) {
    if ((err as { code?: string })?.code === 'P2003') return false
    throw err
  }
}

/** Saída explícita (fechou, trocou de conversa, ficou ocioso). Idempotente. */
export async function sairDaPresenca(db: PrismaClient, userId: string, conversationId: string): Promise<void> {
  await db.waPresenca.deleteMany({ where: { user_id: userId, conversation_id: conversationId } })
}

/** Ids de quem tem batida dentro da validade. */
export async function quemEstaNoChat(
  db: PrismaClient,
  conversationId: string,
  agora: Date = new Date(),
): Promise<string[]> {
  const rows = await db.waPresenca.findMany({
    where: { conversation_id: conversationId, visto_em: { gt: new Date(agora.getTime() - VALIDADE_MS) } },
    select: { user_id: true },
  })
  return rows.map((r) => r.user_id)
}
