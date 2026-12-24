import type { PrismaClient } from '@prisma/client'
import { guardarCodigosEnviados } from '@/lib/pix/envio'
import { travarConversa } from './conversa-lock'

/** Limpar ou excluir a conversa (R17): só ADMIN+, conferido na rota. Null = conversa não encontrada. */
export async function limparOuExcluirConversa(
  db: PrismaClient,
  { conversationId: id, acao, usuarioId }: { conversationId: string; acao: 'clear' | 'delete'; usuarioId: string },
): Promise<number | null> {
  return db.$transaction(async (tx) => {
    if (!(await travarConversa(tx, id))) return null
    const conversa = await tx.waConversation.findUnique({ where: { id }, select: { contact_id: true } })
    if (!conversa) return null

    await guardarCodigosEnviados(tx, id)
    // Mensagens não têm cascata no schema: apagar antes da conversa. As sugestões da IA somem com elas.
    const { count } = await tx.waMessage.deleteMany({ where: { conversation_id: id } })
    if (acao === 'delete') {
      await tx.waConversation.delete({ where: { id } })
    } else {
      await tx.waConversation.update({ where: { id }, data: { aguardando_desde: null, analisar_em: null } })
      await tx.waConversationRead.updateMany({ where: { conversationId: id }, data: { unreadCount: 0 } })
    }

    // Só ids e quantidade: nada de texto, nome ou telefone do cliente
    await tx.log.create({
      data: {
        acao: acao === 'delete' ? 'WA_CONVERSA_EXCLUIDA' : 'WA_CONVERSA_LIMPA',
        detalhe: JSON.stringify({ conversaId: id, contatoId: conversa.contact_id, mensagens: count }),
        usuario_id: usuarioId,
      },
    })
    return count
  })
}
