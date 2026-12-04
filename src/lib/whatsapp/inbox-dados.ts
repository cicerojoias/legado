import type { WaSettings, WaTag } from '@prisma/client'
import { prisma } from '@/lib/prisma'

/**
 * Leituras do layout do Inbox. Ficam fora dos arquivos 'use server' para não virarem
 * endpoints de ação chamáveis sem login (T-R2.15). Só o layout (servidor) usa.
 */
export async function getSettings(): Promise<WaSettings> {
  return prisma.waSettings.upsert({
    where: { id: 'singleton' },
    create: { id: 'singleton' },
    update: {},
  })
}

export async function listTags(): Promise<WaTag[]> {
  return prisma.waTag.findMany({ orderBy: { name: 'asc' } })
}
