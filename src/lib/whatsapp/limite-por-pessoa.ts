import type { PrismaClient } from '@prisma/client'

const HORA_MS = 60 * 60 * 1000

/**
 * Limite de usos da IA por pessoa, por hora, guardado em `logs` (sem texto): vale em todas as instâncias.
 * A trava impede dois toques juntos de furar. `false` = passou do limite e nada foi registrado.
 */
export async function registrarUsoDaIA(
  db: PrismaClient,
  { acao, usuarioId, porHora, agora }: { acao: string; usuarioId: string; porHora: number; agora: Date },
): Promise<boolean> {
  return db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`${acao}:${usuarioId}`}))`
    const usadas = await tx.log.count({
      where: { acao, usuario_id: usuarioId, created_at: { gt: new Date(agora.getTime() - HORA_MS) } },
    })
    if (usadas >= porHora) return false
    await tx.log.create({ data: { acao, usuario_id: usuarioId, created_at: agora } })
    return true
  })
}
