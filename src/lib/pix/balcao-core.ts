import type { PixCobranca, PrismaClient } from '@prisma/client'
import { emitirNoProvedor, reconciliar, registrar, type DepsPix } from './cobranca-core'
import { ErroMercadoPago, mercadoPagoConfigurado } from './mercado-pago'

/**
 * QR Pix do balcão (docs/PLANO-PIX-WHATSAPP.md, "QR do balcão"). Usa a mesma tabela e as mesmas regras da cobrança do
 * WhatsApp: a intenção é gravada antes, e só a consulta ao provedor muda a situação. Sem cliente, conversa nem e-mail.
 */

/** Várias telas abertas na mesma cobrança não multiplicam as consultas. */
const INTERVALO_MS = 2_000
/** Margem depois do prazo antes de encerrar no provedor. */
const FOLGA_FIM_MS = 5_000

/** Ausente = ninguém gera QR; ids de usuário por vírgula = só eles; `todos` = toda a equipe. Conferir segue sempre ligado. */
export function balcaoLiberado(usuarioId: string, valor = process.env.PIX_BALCAO_USUARIOS): boolean {
  const itens = (valor ?? '').split(',').map((i) => i.trim()).filter(Boolean)
  return (itens.length === 1 && itens[0].toLowerCase() === 'todos') || itens.includes(usuarioId)
}

export const podeCobrarNoBalcao = (usuarioId: string) => mercadoPagoConfigurado() && balcaoLiberado(usuarioId)

export const cobrancaDoBalcao = (db: PrismaClient, id: string) => db.pixCobranca.findFirst({ where: { id, origem: 'balcao' } })

/**
 * O `id` vem do navegador: toque duplo e nova tentativa trazem a mesma cobrança enquanto ela está aberta. Encerrada não volta
 * como resposta de um pedido novo: mostraria "Pagamento confirmado" para quem não pagou.
 */
export async function criarCobrancaBalcao(
  db: PrismaClient, p: { id: string; valorCentavos: number; descricao: string }, usuarioId: string,
  deps: Pick<DepsPix, 'criarQr' | 'lerOrder' | 'lerTaxa'>, agora = new Date(),
) {
  if (!balcaoLiberado(usuarioId)) return { ok: false as const, motivo: 'nao_liberada' as const }
  const { intencao, nova } = await db.$transaction(async (tx) => {
    const { count } = await tx.pixCobranca.createMany({
      data: [{
        id: p.id, origem: 'balcao', valor_centavos: p.valorCentavos, descricao: p.descricao, criado_por: usuarioId,
        proxima_consulta_em: new Date(agora.getTime() + 3_600_000),
      }],
      skipDuplicates: true,
    })
    const c = await tx.pixCobranca.findUniqueOrThrow({ where: { id: p.id } })
    if (count) await registrar(tx, 'PIX_CRIADO', c, usuarioId, { origem: 'balcao' })
    return { intencao: c, nova: count > 0 }
  })
  if (intencao.origem !== 'balcao' || intencao.criado_por !== usuarioId || intencao.valor_centavos !== p.valorCentavos || intencao.descricao !== p.descricao) {
    return { ok: false as const, motivo: 'id_em_uso' as const }
  }
  if (!nova && !['criando', 'pendente', 'falhou'].includes(intencao.estado)) return { ok: false as const, motivo: 'encerrada' as const }
  return emitirNoProvedor(db, intencao, () => deps.criarQr({ id: p.id, valorCentavos: p.valorCentavos }), deps, agora)
}

/**
 * Consulta da tela aberta, a cada poucos segundos. `respondeu: false` = o provedor não respondeu e a situação é a última conhecida.
 * Passado o prazo, encerra o pedido no provedor: o resultado vira definitivo na hora e o código não pode mais ser pago.
 */
export async function conferirBalcao(
  db: PrismaClient, id: string, deps: Pick<DepsPix, 'lerOrder' | 'lerTaxa' | 'cancelarOrder'>, agora = new Date(),
): Promise<{ cobranca: PixCobranca; respondeu: boolean } | null> {
  const c = await cobrancaDoBalcao(db, id)
  if (!c) return null
  if (!['criando', 'pendente'].includes(c.estado) || !c.order_id) return { cobranca: c, respondeu: true }
  if (agora.getTime() - c.updated_at.getTime() < INTERVALO_MS) return { cobranca: c, respondeu: true }
  try {
    if (c.estado === 'pendente' && c.expira_em && agora.getTime() >= c.expira_em.getTime() + FOLGA_FIM_MS) {
      // Recusa não decide nada (pode ter sido paga no último instante): vale a consulta logo abaixo.
      await deps.cancelarOrder(c.order_id, id).catch((e) => { if (!(e instanceof ErroMercadoPago)) throw e })
    }
    return { cobranca: (await reconciliar(db, id, deps, agora)) ?? c, respondeu: true }
  } catch (e) {
    if (!(e instanceof ErroMercadoPago)) throw e
    return { cobranca: c, respondeu: false }
  }
}

/** Aviso em Hoje: QR que ainda pode ser pago e o que precisa de conferência (inclui devolução). */
export const pendenciasDoBalcao = (db: PrismaClient) => db.pixCobranca.findMany({
  where: { origem: 'balcao', OR: [{ estado: 'pendente' }, { estado: 'revisar', visto_em: null }] },
  orderBy: { created_at: 'desc' }, take: 10,
})
