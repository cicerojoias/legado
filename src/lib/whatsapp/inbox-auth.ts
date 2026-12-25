import type { Role } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { createClient } from '@/lib/supabase/server'

/**
 * Permissão das ações do Inbox (T-R2.2 + T-R2.15, R17): papel e `ativo` lidos do banco,
 * nunca do cliente nem do cookie de papel. Lista de papéis permitidos (não "tudo menos X"),
 * porque server actions podem ser chamadas de qualquer tela.
 */
const GERENTE_OU_MAIS: readonly Role[] = ['GERENTE', 'ADMIN', 'SUPER_ADMIN']
const EQUIPE: readonly Role[] = ['OPERADOR', ...GERENTE_OU_MAIS]
const ADMIN_OU_MAIS: readonly Role[] = ['ADMIN', 'SUPER_ADMIN']

export type UsuarioInbox = { id: string; role: Role }

async function usuarioComPapel(permitidos: readonly Role[]): Promise<UsuarioInbox | null> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return null

  const dbUser = await prisma.user.findUnique({
    where: { id: user.id },
    select: { id: true, role: true, ativo: true },
  })
  if (!dbUser?.ativo || !permitidos.includes(dbUser.role)) return null
  return { id: dbUser.id, role: dbUser.role }
}

/** GERENTE, ADMIN ou SUPER_ADMIN ativo; senão null. */
export function exigirGerente(): Promise<UsuarioInbox | null> {
  return usuarioComPapel(GERENTE_OU_MAIS)
}

/** Qualquer pessoa ativa da equipe, inclusive OPERADOR: QR do balcão. */
export function exigirEquipe(): Promise<UsuarioInbox | null> {
  return usuarioComPapel(EQUIPE)
}

/** ADMIN ou SUPER_ADMIN ativo; senão null. */
export function exigirAdmin(): Promise<UsuarioInbox | null> {
  return usuarioComPapel(ADMIN_OU_MAIS)
}
