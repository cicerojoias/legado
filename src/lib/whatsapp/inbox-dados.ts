import type { WaSettings, WaTag } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { PAPEIS_RESPONSAVEL, primeiroNome } from './responsavel'
import { iniciaisDaEquipe } from './iniciais'

/**
 * Leituras do layout do Inbox. Ficam fora dos arquivos de server actions para não
 * virarem endpoints chamáveis sem login (T-R2.15). Só o layout (servidor) usa.
 */
export type AjustesInbox = Pick<WaSettings, 'welcome_enabled' | 'welcome_message'>

/** Vai para o navegador de toda GERENTE+: só o que a tela usa. Chaves e teto da IA ficam em `carregarPainelIA` (ADMIN+). */
export async function getSettings(): Promise<AjustesInbox> {
  return prisma.waSettings.upsert({
    where: { id: 'singleton' },
    create: { id: 'singleton' },
    update: {},
    select: { welcome_enabled: true, welcome_message: true },
  })
}

export async function listTags(): Promise<WaTag[]> {
  return prisma.waTag.findMany({ orderBy: { name: 'asc' } })
}

/** Equipe que pode ser responsável (GERENTE+ ativa): id, primeiro nome e iniciais (Passar e bolinhas). */
export async function listarEquipe(): Promise<Array<{ id: string; nome: string; iniciais: string }>> {
  const equipe = await prisma.user.findMany({
    where: { ativo: true, role: { in: [...PAPEIS_RESPONSAVEL] } },
    select: { id: true, nome: true },
    orderBy: { nome: 'asc' },
  })
  const iniciais = iniciaisDaEquipe(equipe)
  return equipe.map((u) => ({ id: u.id, nome: primeiroNome(u.nome), iniciais: iniciais.get(u.id) ?? '?' }))
}
