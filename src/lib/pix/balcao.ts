import type { PixCobranca } from '@prisma/client'
import { z } from 'zod'
import { CATEGORIAS_ENTRADA } from '@/lib/financeiro/categorias'
import { VALOR_MAX_CENTAVOS } from './pedido'

/** QR do balcão: entradas e o que a tela sabe. Puro, usado no servidor e no navegador. */

/**
 * - conferindo: emissão ou prazo sem resultado final do provedor;
 * - conferir: valor ou situação não bate, ou houve devolução. Uma pessoa precisa olhar no Mercado Pago.
 */
export type EstadoQr = 'aguardando' | 'conferindo' | 'pago' | 'vencido' | 'cancelado' | 'falhou' | 'conferir'

export type QrTela = {
  id: string
  estado: EstadoQr
  valorCentavos: number
  descricao: string
  /** Só enquanto pode ser pago. */
  codigo: string | null
  /** Falta até vencer. Duração, e não hora: o relógio do aparelho pode estar errado. */
  restanteMs: number
  /** Já existe a entrada em Hoje. */
  lancado: boolean
}

export const qrEmAberto = (q: Pick<QrTela, 'estado'>) => q.estado === 'aguardando' || q.estado === 'conferindo'

export function paraQr(c: PixCobranca, agora: Date): QrTela {
  const restanteMs = c.estado === 'pendente' && c.expira_em ? Math.max(0, c.expira_em.getTime() - agora.getTime()) : 0
  const estado: EstadoQr = c.estado === 'pendente' ? (restanteMs > 0 ? 'aguardando' : 'conferindo')
    : c.estado === 'criando' ? 'conferindo'
      : c.estado === 'pago' || c.estado === 'vencido' || c.estado === 'cancelado' || c.estado === 'falhou' ? c.estado : 'conferir'
  return {
    id: c.id, estado, valorCentavos: c.valor_centavos, descricao: c.descricao ?? 'Pix no balcão',
    codigo: estado === 'aguardando' ? c.codigo : null, restanteMs, lancado: c.lancamento_id !== null,
  }
}

export const PedidoQrSchema = z.object({
  id: z.uuid(),
  valorCentavos: z.number().int().min(1).max(VALOR_MAX_CENTAVOS),
  descricao: z.string().trim().max(200),
  categoria: z.string().refine((c) => CATEGORIAS_ENTRADA.includes(c)).nullable(),
})
export type PedidoQr = z.input<typeof PedidoQrSchema>

/** Mesmo formato dos lançamentos feitos à mão: "Solda de corrente [CONSERTO]". */
export const descricaoDoLancamento = (descricao: string, categoria: string | null) =>
  `${descricao || 'Pix no balcão'}${categoria ? ` [${categoria}]` : ''}`

/** Para mostrar ao cliente: sem a marca interna da categoria. */
export const semCategoria = (descricao: string) => descricao.replace(/ \[[A-Z_]+\]$/, '')
