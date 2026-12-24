import { z } from 'zod'

/** Entradas da cobrança e da ficha. Usado no formulário e, de novo, no servidor. */

export const VALOR_MAX_CENTAVOS = 10_000_000 // igual à regra do banco

/** Vai dentro do texto do WhatsApp: uma linha só, sem marcas de formatação nem ponto final (o texto já põe o dele). */
export function limparServico(texto: string): string | null {
  const limpo = texto.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\s]+/gu, ' ').replace(/[*_~`]/g, '').replace(/ {2,}/g, ' ').trim()
  return [...limpo].slice(0, 80).join('').replace(/[\s.]+$/, '') || null
}

export const EmailSchema = z.string().trim().toLowerCase().max(254).pipe(z.email())
export const emailValido = (e: string) => EmailSchema.safeParse(e).success

export const PedidoPixSchema = z.object({
  id: z.uuid(),
  conversationId: z.uuid(),
  valorCentavos: z.number().int().min(1).max(VALOR_MAX_CENTAVOS),
  servico: z.string().max(500).nullable().transform((s) => (s ? limparServico(s) : null)),
  email: EmailSchema,
  salvarNaFicha: z.boolean(),
  outraMesmoAssim: z.boolean(),
})
export type PedidoPix = z.input<typeof PedidoPixSchema>

const umaLinha = (max: number) => z.string().max(500).transform((s) => [...s.replace(/[\p{Cc}\s]+/gu, ' ').trim()].slice(0, max).join('') || null)
/** Vazio apaga o campo. */
export const FichaSchema = z.discriminatedUnion('campo', [
  z.object({ campo: z.literal('nome'), valor: umaLinha(80) }),
  z.object({ campo: z.literal('email'), valor: z.union([z.string().trim().length(0).transform(() => null), EmailSchema]) }),
  z.object({ campo: z.literal('resumo'), valor: z.string().trim().max(1000).transform((s) => s || null) }),
])
export type EdicaoFicha = z.input<typeof FichaSchema>
export type CampoFicha = EdicaoFicha['campo']

const EMAIL_NO_TEXTO = /[^\s@<>()[\]:;,"']+@[^\s@<>()[\]:;,"']+\.[a-z]{2,}/i
/** E-mail dentro de uma mensagem do cliente ("é maria@exemplo.com."). Só sugestão: quem confirma é o atendente. */
export function emailNoTexto(texto: string | null): string | null {
  const r = EmailSchema.safeParse(texto?.match(EMAIL_NO_TEXTO)?.[0] ?? '')
  return r.success ? r.data : null
}
