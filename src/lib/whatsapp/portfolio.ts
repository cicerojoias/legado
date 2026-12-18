// Portfólio público do site cicerojoias.com, para enviar uma peça na conversa.
// Lido pelo servidor: a API do site não libera leitura por outro domínio (CORS).
import { z } from 'zod'

const SITE = 'https://cicerojoias.com'
const MAX_PAGINAS = 10

const foto = z.string().min(1).transform((v) => new URL(v, SITE).href).refine((v) => v.startsWith('https://'))
const link = z.string().startsWith(`${SITE}/portfolio/`)
const PecaSchema = z.object({
  id: z.string(),
  title: z.string(),
  mainImage: foto,
  link,
  defaultWidth: z.number().nullable(),
  widths: z.array(z.object({ width: z.number().int().positive(), mainImage: foto, link })),
})
const PaginaSchema = z.object({
  portfolioItems: z.array(z.unknown()),
  pagination: z.object({ hasNextPage: z.boolean() }),
})

export interface PecaPortfolio {
  id: string
  titulo: string
  foto: string
  link: string
  /** Largura principal, em centésimos de mm. */
  larguraPadrao: number | null
  larguras: { largura: number; foto: string; link: string }[]
}

export async function buscarPortfolio(): Promise<PecaPortfolio[]> {
  const brutas: unknown[] = []
  for (let page = 1; page <= MAX_PAGINAS; page++) {
    const res = await fetch(`${SITE}/api/public/portfolio?limit=100&page=${page}`, {
      signal: AbortSignal.timeout(10_000),
      next: { revalidate: 60 },
    })
    if (!res.ok) throw new Error(`Portfólio do site respondeu ${res.status}`)
    const dados = PaginaSchema.parse(await res.json())
    brutas.push(...dados.portfolioItems)
    if (!dados.pagination.hasNextPage) break
  }
  // Uma peça com dado ruim não derruba a lista inteira.
  const pecas = brutas.flatMap((bruta) => {
    const r = PecaSchema.safeParse(bruta)
    if (!r.success) return []
    const p = r.data
    return [{
      id: p.id,
      titulo: p.title,
      foto: p.mainImage,
      link: p.link,
      larguraPadrao: p.defaultWidth,
      larguras: p.widths.map((l) => ({ largura: l.width, foto: l.mainImage, link: l.link })),
    }]
  })
  if (pecas.length < brutas.length) console.warn(`[portfolio] ${brutas.length - pecas.length} peça(s) ignorada(s) por dado inválido`)
  if (brutas.length && !pecas.length) throw new Error('Portfólio do site em formato inesperado')
  return pecas
}
