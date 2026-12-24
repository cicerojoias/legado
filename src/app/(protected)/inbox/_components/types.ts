import type { WaConversation, WaContact, WaMessage, WaTag, ConversationTag, WaConversationNote, User } from '@prisma/client'
import type { AtencaoIa } from '@/lib/whatsapp/atencao-ia-texto'
import type { PixDaLista } from '@/lib/pix/tela'

export type TagWithMeta = ConversationTag & {
  tag: WaTag
}

export type ConversationWithPreview = WaConversation & {
  contact:           WaContact
  messages:          WaMessage[]
  unreadCount:       number
  conversation_tags: TagWithMeta[]
  /** Só o silêncio valendo de quem está logado (etapa 8b). */
  silencios?:        { ate: Date | null }[]
  /** Destaque ativo da IA: "Orçamento pendente" ou "Precisa de você" + motivo (entrega C, etapa 7). */
  atencaoIa?:        AtencaoIa | null
  /** Cobranças Pix abertas ou recebidas sem "Entendi". */
  pix?:              PixDaLista | null
}

export type ConversationWithMessages = WaConversation & {
  contact:  WaContact
  messages: WaMessage[]
}

export type ConversationNoteWithAuthor = WaConversationNote & {
  author: Pick<User, 'id' | 'nome' | 'email'> | null
}
