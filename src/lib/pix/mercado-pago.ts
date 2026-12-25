import { createHmac, timingSafeEqual } from 'node:crypto'

/**
 * Mercado Pago, só no servidor. Orders para emitir, consultar e cancelar; a busca de pagamentos só para o líquido
 * e a tarifa, que a Orders não traz. Nunca registrar o corpo: tem e-mail do pagador e código Pix.
 * https://www.mercadopago.com.br/developers/pt/docs/checkout-api-orders/payment-integration/websites/pix
 */
const BASE = 'https://api.mercadopago.com'
const TEMPO_LIMITE_MS = 10_000
/** Prazo pedido ao provedor. O vencimento mostrado é sempre o que ele devolve. */
const PRAZO = 'PT72H'
const PRAZO_QR_MIN = 15
/** Caixa que já existe na conta. */
const CAIXA_QR = 'default'

export class ErroMercadoPago extends Error {
  /** `status` nulo = sem resposta (queda ou demora). */
  constructor(readonly status: number | null, readonly codigo: string) {
    super(`Mercado Pago ${status ?? 'sem resposta'}: ${codigo}`)
    this.name = 'ErroMercadoPago'
  }
  /** Pode ter funcionado do lado de lá: repetir só com a mesma chave. */
  get incerto(): boolean {
    return this.status === null || this.status >= 500 || [408, 409, 425, 429].includes(this.status)
  }
}

export type OrderPix = {
  id: string
  referencia: string | null
  status: string
  detalhe: string
  pagamentoStatus: string
  pagamentoDetalhe: string
  moeda: string | null
  totalCentavos: number | null
  pagoCentavos: number | null
  codigo: string | null
  expiraEm: Date | null
  /** Como foi pago: `bank_transfer` (Pix), `account_money`, `credit_card`... Quem lê o QR pelo app do Mercado Pago pode não usar Pix. */
  meio: string | null
}

export type TaxaPix = { liquidoCentavos: number; taxaCentavos: number; aprovadoEm: Date | null }

export const mercadoPagoConfigurado = () => Boolean(process.env.MP_ACCESS_TOKEN?.trim())

async function chamar(caminho: string, init: { method?: 'POST'; chave?: string; corpo?: unknown } = {}): Promise<unknown> {
  const token = process.env.MP_ACCESS_TOKEN?.trim()
  if (!token) throw new ErroMercadoPago(401, 'sem_token')
  let status: number | null = null
  try {
    const res = await fetch(BASE + caminho, {
      method: init.method ?? 'GET',
      headers: {
        Authorization: `Bearer ${token}`,
        ...(init.method ? { 'Content-Type': 'application/json' } : {}),
        ...(init.chave ? { 'X-Idempotency-Key': init.chave } : {}),
      },
      ...(init.corpo ? { body: JSON.stringify(init.corpo) } : {}),
      cache: 'no-store',
      signal: AbortSignal.timeout(TEMPO_LIMITE_MS),
    })
    status = res.status
    const dados: unknown = await res.json()
    if (res.ok) return dados
    const erro = dados as { errors?: { code?: string }[]; error?: string }
    throw new ErroMercadoPago(status, String(erro.errors?.[0]?.code ?? erro.error ?? 'erro').slice(0, 80))
  } catch (e) {
    if (e instanceof ErroMercadoPago) throw e
    // Resposta 2xx ilegível também é incerta: a cobrança pode ter sido criada.
    throw new ErroMercadoPago(status !== null && status >= 400 ? status : null, 'resposta_ilegivel')
  }
}

const centavos = (v: unknown): number | null => {
  const n = v === null || v === undefined || v === '' ? NaN : Number(v)
  return Number.isFinite(n) ? Math.round(n * 100) : null
}
const data = (v: unknown): Date | null => {
  const d = typeof v === 'string' ? new Date(v) : null
  return d && !Number.isNaN(d.getTime()) ? d : null
}

/** O QR traz a duração do prazo ("PT15M"), não a data. */
function fimDoPrazo(criado: unknown, duracao: unknown): Date | null {
  const inicio = data(criado)
  const m = typeof duracao === 'string' ? /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(duracao) : null
  if (!inicio || !m) return null
  const [d, h, min, s] = m.slice(1).map((n) => Number(n ?? 0))
  const ms = (((d * 24 + h) * 60 + min) * 60 + s) * 1000
  return ms > 0 ? new Date(inicio.getTime() + ms) : null
}

function lerFormato(bruto: unknown): OrderPix {
  const o = bruto as {
    id?: string; external_reference?: string; status?: string; status_detail?: string; currency?: string; total_amount?: string
    created_date?: string; expiration_time?: string; type_response?: { qr_data?: string }
    transactions?: { payments?: { status?: string; status_detail?: string; paid_amount?: string; date_of_expiration?: string; payment_method?: { qr_code?: string; type?: string } }[] }
  }
  if (!o?.id || !o.status) throw new ErroMercadoPago(null, 'formato_inesperado')
  const p = o.transactions?.payments?.[0]
  return {
    id: o.id,
    referencia: o.external_reference ?? null,
    status: o.status,
    detalhe: o.status_detail ?? '',
    pagamentoStatus: p?.status ?? '',
    pagamentoDetalhe: p?.status_detail ?? '',
    moeda: o.currency ?? null,
    totalCentavos: centavos(o.total_amount),
    pagoCentavos: centavos(p?.paid_amount),
    codigo: p?.payment_method?.qr_code ?? o.type_response?.qr_data ?? null,
    expiraEm: data(p?.date_of_expiration) ?? fimDoPrazo(o.created_date, o.expiration_time),
    meio: p?.payment_method?.type ?? null,
  }
}

/** O mesmo `id` é a referência e a chave de repetição: repetir devolve a mesma cobrança. */
export async function criarOrderPix(c: { id: string; valorCentavos: number; email: string }): Promise<OrderPix> {
  const valor = (c.valorCentavos / 100).toFixed(2)
  return lerFormato(await chamar('/v1/orders', {
    method: 'POST',
    chave: c.id,
    corpo: {
      type: 'online',
      processing_mode: 'automatic',
      external_reference: c.id,
      total_amount: valor,
      payer: { email: c.email },
      transactions: { payments: [{ amount: valor, payment_method: { id: 'pix', type: 'bank_transfer' }, expiration_time: PRAZO }] },
    },
  }))
}

/** QR dinâmico do balcão: um código por cobrança, sem e-mail do cliente. Mesmo corpo dos dois testes pagos em 23/12/2026. */
export async function criarOrderQr(c: { id: string; valorCentavos: number }): Promise<OrderPix> {
  const valor = (c.valorCentavos / 100).toFixed(2)
  return lerFormato(await chamar('/v1/orders', {
    method: 'POST',
    chave: c.id,
    corpo: {
      type: 'qr',
      external_reference: c.id,
      total_amount: valor,
      description: 'Cicero Joias',
      expiration_time: `PT${PRAZO_QR_MIN}M`,
      config: { qr: { external_pos_id: CAIXA_QR, mode: 'dynamic' } },
      transactions: { payments: [{ amount: valor }] },
    },
  }))
}

export const lerOrder = async (orderId: string) => lerFormato(await chamar(`/v1/orders/${encodeURIComponent(orderId)}`))

export async function cancelarOrder(orderId: string, cobrancaId: string): Promise<void> {
  await chamar(`/v1/orders/${encodeURIComponent(orderId)}/cancel`, { method: 'POST', chave: `${cobrancaId}-cancelar` })
}

/** Líquido e tarifa do pagamento aprovado. Nulo enquanto a busca não o mostra. */
export async function lerTaxa(referencia: string): Promise<TaxaPix | null> {
  const r = await chamar(`/v1/payments/search?external_reference=${encodeURIComponent(referencia)}`) as {
    results?: { external_reference?: string; status?: string; date_approved?: string; transaction_details?: { net_received_amount?: number }; fee_details?: { amount?: number }[] }[]
  }
  const p = r.results?.find((x) => x.status === 'approved' && x.external_reference === referencia)
  const liquidoCentavos = centavos(p?.transaction_details?.net_received_amount)
  if (!p || liquidoCentavos === null) return null
  return {
    liquidoCentavos,
    taxaCentavos: (p.fee_details ?? []).reduce((s, f) => s + (centavos(f.amount) ?? 0), 0),
    aprovadoEm: data(p.date_approved),
  }
}

/**
 * Assinatura do aviso do Mercado Pago. Uma página da documentação manda usar o `data.id` em minúsculas e a da Orders
 * não fala disso: vale nas duas formas (as duas exigem o segredo). Sem segredo configurado, recusa sempre: o cron confere as cobranças de qualquer jeito.
 */
export function assinaturaValida(h: { assinatura: string | null; requestId: string | null; dataId: string | null }): boolean {
  const segredo = process.env.MP_WEBHOOK_SECRET?.trim()
  if (!segredo || !h.assinatura || !h.dataId) return false
  const partes = new Map(h.assinatura.split(',').map((p) => {
    const i = p.indexOf('=')
    return [p.slice(0, i).trim(), p.slice(i + 1).trim()] as const
  }))
  const ts = partes.get('ts')
  const v1 = partes.get('v1')
  if (!ts || !v1) return false
  const recebido = Buffer.from(v1, 'hex')
  return [h.dataId.toLowerCase(), h.dataId].some((id) => {
    const esperado = createHmac('sha256', segredo).update(`id:${id};${h.requestId ? `request-id:${h.requestId};` : ''}ts:${ts};`).digest()
    return recebido.length === esperado.length && timingSafeEqual(esperado, recebido)
  })
}
