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

/** Etapa 10 (M11): quem abriu a conversa e saiu segura o envio automático por mais este tempo. */
export const ESPERA_APOS_SAIR_MS = 2 * 60_000

/** Grava ou renova a batida (e volta a contar como presente). Conversa inexistente: devolve false (FK). */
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
      update: { visto_em: agora, saiu_em: null },
    })
    return true
  } catch (err) {
    if ((err as { code?: string })?.code === 'P2003') return false
    throw err
  }
}

/**
 * Saída explícita (fechou, trocou de conversa, ficou ocioso). Idempotente. Guarda a hora em `saiu_em` em vez de
 * apagar: deixa de contar como presente na hora, mas segura o envio automático por ESPERA_APOS_SAIR_MS.
 */
export async function sairDaPresenca(
  db: PrismaClient,
  userId: string,
  conversationId: string,
  agora: Date = new Date(),
): Promise<void> {
  await db.waPresenca.updateMany({ where: { user_id: userId, conversation_id: conversationId }, data: { saiu_em: agora } })
}

/** Ids de quem tem batida dentro da validade e não saiu. */
export async function quemEstaNoChat(
  db: PrismaClient,
  conversationId: string,
  agora: Date = new Date(),
): Promise<string[]> {
  const rows = await db.waPresenca.findMany({
    where: { conversation_id: conversationId, saiu_em: null, visto_em: { gt: new Date(agora.getTime() - VALIDADE_MS) } },
    select: { user_id: true },
  })
  return rows.map((r) => r.user_id)
}

/**
 * Alguém da equipe está na conversa ou esteve nos últimos 2 min (saiu ou parou de bater). Usado pelo M11 e pelo
 * envio automático: a IA não responde por cima de quem acabou de olhar.
 */
export async function equipeOlhouHaPouco(
  db: Pick<PrismaClient, 'waPresenca'>,
  conversationId: string,
  agora: Date = new Date(),
): Promise<boolean> {
  const limite = new Date(agora.getTime() - ESPERA_APOS_SAIR_MS)
  const linha = await db.waPresenca.findFirst({
    where: {
      conversation_id: conversationId,
      OR: [{ saiu_em: { gt: limite } }, { saiu_em: null, visto_em: { gt: limite } }],
    },
    select: { user_id: true },
  })
  return linha !== null
}
