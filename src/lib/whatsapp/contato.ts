import { getContactInitials } from '@/lib/utils'

/**
 * Contato do WhatsApp com ou sem telefone. Quem ativa nome de usuário pode chegar só com o
 * ID da Meta (BSUID, `meta_user_id`); o telefone deixa de vir. Sem dependência de servidor:
 * as telas também usam os rótulos daqui.
 * https://developers.facebook.com/documentation/business-messaging/whatsapp/business-scoped-user-ids
 */

export interface Destinatario {
  phone: string | null
  meta_user_id: string | null
}

type Rotulavel = { name?: string | null; phone?: string | null; username?: string | null; nome_personalizado?: string | null }

/** Campos de destino do envio. Com telefone, o pedido é o mesmo de sempre (`to`). */
export function camposDestino(d: Destinatario): { to: string } | { recipient_type: 'individual'; recipient: string } {
  if (d.phone) return { to: d.phone }
  if (d.meta_user_id) return { recipient_type: 'individual', recipient: d.meta_user_id }
  throw new Error('Contato sem telefone e sem ID da Meta')
}

/** Telefone ou, na falta dele, o nome de usuário. Nunca mostra o ID da Meta. */
export function telefoneOuUsuario(c: Rotulavel): string {
  return c.phone || (c.username ? `@${c.username}` : 'Cliente sem telefone')
}

/** Nome para a equipe: o personalizado vem antes do nome do WhatsApp. Nunca usar em texto que vai ao cliente ou à IA. */
export function nomeDoContato(c: Rotulavel): string {
  return c.nome_personalizado || c.name || telefoneOuUsuario(c)
}

/** O nome mostrado não é o telefone: vale mostrar o telefone embaixo. */
export const temNome = (c: Rotulavel): boolean => Boolean(c.nome_personalizado || c.name)

export const iniciaisDoContato = (c: Rotulavel): string => getContactInitials(c.nome_personalizado || c.name, c.phone ?? null)
