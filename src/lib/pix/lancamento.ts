import type { PixCobranca, Prisma } from '@prisma/client'

/** Entrada em Hoje criada sozinha quando o provedor confirma o Pix (balcão e WhatsApp). */

/** Quem lê o QR pelo app do Mercado Pago pode pagar com cartão. Saldo em conta entra como Pix: cai na hora. */
const METODO: Record<string, string> = { credit_card: 'C_CREDITO', debit_card: 'C_DEBITO' }

/** Dia de Recife (UTC-3, sem horário de verão) à meia-noite UTC, como os lançamentos feitos à mão. */
export const diaDoLancamento = (em: Date) => new Date(`${new Date(em.getTime() - 3 * 3_600_000).toISOString().slice(0, 10)}T00:00:00.000Z`)

/** Roda dentro da transação que marca "pago", com a linha travada. Devolve o ID do lançamento. */
export async function lancarPixPago(tx: Prisma.TransactionClient, c: PixCobranca, pagoEm: Date, meio: string | null): Promise<string | null> {
  if (c.lancamento_id) return c.lancamento_id
  const usuario_id = c.criado_por
    ?? (await tx.user.findFirst({ where: { role: 'SUPER_ADMIN' }, orderBy: { created_at: 'asc' }, select: { id: true } }))?.id
  if (!usuario_id) {
    // Falta de dono não pode impedir a confirmação do pagamento.
    console.error('[pix] pago sem lançamento: ninguém para assinar', { cobrancaId: c.id })
    return null
  }
  const valor = (c.valor_centavos / 100).toFixed(2)
  const { id } = await tx.lancamento.create({
    data: {
      tipo: 'ENTRADA', valor, loja: 'SANTA_RITA', usuario_id, data_ref: diaDoLancamento(pagoEm),
      metodo_pgto: METODO[meio ?? ''] ?? 'PIX',
      descricao: c.origem === 'balcao' ? c.descricao ?? 'Pix no balcão' : c.servico ?? 'Pix pelo WhatsApp',
    },
  })
  await tx.log.create({ data: { acao: 'LANCAMENTO_CRIADO', usuario_id, detalhe: `ENTRADA de ${valor} em SANTA_RITA (Pix confirmado)` } })
  return id
}
