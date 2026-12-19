// Conferência no código da resposta escrita pela IA (entrega C, desenho técnico 4). Pura, sem servidor.
// Na dúvida, barra: resposta barrada vai para a equipe, nunca para o cliente.
import { montarTabela } from '@/lib/aliancas/tabela'
import { LOJA } from './loja-info'
import { temDadoPessoal, temMarca } from './mascara'
import { parecePromessa } from './promessa-texto'

export type ContextoConferencia = {
  /** Tudo o que o cliente escreveu na conversa enviada à IA. */
  textosDoCliente: string[]
  cotacaoCentavos: number | null
  /** Há domingo marcado pela equipe na agenda enviada? Sem isso, a IA não cita domingo (R18). */
  domingoMarcado?: boolean
}

export type Problema =
  | 'vazia' | 'dado_pessoal' | 'colchetes' | 'valor' | 'sem_a_partir_de' | 'percentual' | 'parcelas'
  | 'prazo' | 'link' | 'grama' | 'promessa' | 'equipe' | 'domingo' | 'pix' | 'finge_pessoa' | 'coracao'

/** Única promessa permitida (R6): quem usa precisa abrir pendência para a equipe. */
const VOU_VERIFICAR = /vou verificar (?:pra|para) voc[êe]/giu

export function prometeVerificar(texto: string): boolean {
  return texto.search(VOU_VERIFICAR) !== -1
}

const GRAMA = /(?<!\p{L})gramas?(?!\p{L})|\d\s?(?:g|gr)(?![\p{L}\d])/iu

const normalizarLink = (l: string) => l.replace(/^https?:\/\//i, '').replace(/^www\./i, '').replace(/[.,;:!?)*_"'\]]+$/, '').replace(/\/$/, '')
const LINKS = new Set(
  [LOJA.portfolio, LOJA.paginaBanho, LOJA.linkCicero, LOJA.modelosAlianca.ouro16k, LOJA.modelosAlianca.prata990, 'cicerojoias.com'].map(normalizarLink),
)
const LINK = /https?:\/\/\S+|(?<![\p{L}\d@.])(?:[a-z\d-]+\.)+(?:com|net|org|br|me|app|site|shop|store|link|ly|io)(?![\p{L}\d])\S*/giu

const VALOR = /R\$\s*(\d[\d.]*)(?:,(\d{1,2}))?|(?<![\d.,])(\d[\d.]*)(?:,(\d{1,2}))?\s*(?:reais|conto)|a partir de\s+(\d[\d.]*)(?![\d.])(?:,(\d{1,2}))?(?!\s*(?:h(?:oras?)?\b|:|\/|x\b|mm\b|mil[ií]))/giu
const DIA = '(?:hoje|amanh[ãa]|segunda|ter[çc]a|quarta|quinta|sexta|s[áa]bado)'

/** Valores "a partir de" que a base permite, e de qual material cada um é. */
function valoresPermitidos(cotacaoCentavos: number | null): Map<number, string | null> {
  const m = new Map<number, string | null>([[20, null], [30, 'ouro'], [300, 'prata']])
  if (cotacaoCentavos !== null) {
    const t = montarTabela(cotacaoCentavos)
    m.set(t.ouro16k[0].reais, '16')
    m.set(t.ouro18k[0].reais, '18')
  }
  return m
}

/** Solda (19/12/2026): R$20 é prata ou folheado, R$30 é ouro. Olha o material citado logo antes e logo depois do valor. */
function soldaConfere(texto: string, inicio: number, fim: number, valor: number): boolean {
  const citados = [...texto.matchAll(/ouro|prata|folhead/giu)].map((m) => ({ em: m.index, ouro: /ouro/i.test(m[0]) }))
  const perto = [citados.filter((c) => c.em < inicio).at(-1), citados.find((c) => c.em >= fim)].filter((c) => c !== undefined)
  return valor === 30 ? perto.some((c) => c.ouro) : perto.length === 0 || perto.some((c) => !c.ouro)
}

/** O material citado mais perto do valor (antes ou depois) precisa ser o dele. */
function materialConfere(texto: string, inicio: number, fim: number, esperado: string): boolean {
  const citados = [...texto.matchAll(/(16|18)\s*k|prata/giu)].map((m) => ({ em: m.index, material: m[1] ?? 'prata' }))
  const antes = citados.filter((c) => c.em < inicio).at(-1)
  const depois = citados.find((c) => c.em >= fim)
  return antes?.material === esperado || depois?.material === esperado
}

/** Lista de problemas; vazia = a resposta pode ser mostrada. */
export function conferirResposta(texto: string, ctx: ContextoConferencia): Problema[] {
  const p = new Set<Problema>()
  if (!texto.trim()) return ['vazia']

  const links = texto.match(LINK) ?? []
  if (links.some((l) => !LINKS.has(normalizarLink(l)))) p.add('link')
  const semLinks = texto.replace(LINK, ' ')

  if (temMarca(texto) || temDadoPessoal(semLinks)) p.add('dado_pessoal')
  if (/[[\]]/.test(semLinks)) p.add('colchetes')

  const permitidos = valoresPermitidos(ctx.cotacaoCentavos)
  for (const m of semLinks.matchAll(VALOR)) {
    const inteiro = m[1] ?? m[3] ?? m[5]
    const centavos = m[2] ?? m[4] ?? m[6]
    const n = Number(inteiro.replace(/\./g, '')) + Number(centavos ?? 0) / 100
    const material = permitidos.get(n)
    const solda = /sold/iu.test(semLinks)
    if (material === undefined) p.add('valor')
    else if (n === 30 || (n === 20 && solda)) {
      if (!solda || !soldaConfere(semLinks, m.index, m.index + m[0].length, n)) p.add('valor')
    }
    else if (material !== null && !materialConfere(semLinks, m.index, m.index + m[0].length, material)) p.add('valor')
    if (!/a partir d/iu.test(semLinks.slice(0, m.index + m[0].length))) p.add('sem_a_partir_de')
  }

  // 50% de entrada é o único percentual da base.
  for (const m of semLinks.matchAll(/(\d+)(?:,\d+)?\s*(?:%|por cento)/giu)) {
    if (m[1] !== '50' || /50\s*(?:%|por cento)[^.!?\n]{0,15}descont|descont[^.!?\n]{0,15}50/iu.test(semLinks)) p.add('percentual')
  }
  for (const m of semLinks.matchAll(/(\d+)\s*(?:x(?![\p{L}\d])|vezes|parcelas)/giu)) if (Number(m[1]) > 10) p.add('parcelas')

  // Prazos da base: 7 e 15 dias úteis; garantia de 6 meses e 1 ano.
  for (const m of semLinks.matchAll(/(\d+)\s*dias?(\s*[úu]te)?/giu)) if (!['7', '15'].includes(m[1]) || !m[2]) p.add('prazo')
  for (const m of semLinks.matchAll(/(\d+)\s*(m[eê]s(?:es)?|anos?|semanas?)(?!\p{L})/giu)) {
    const ok = /^m/i.test(m[2]) ? m[1] === '6' : /^a/i.test(m[2]) ? ['1', '40'].includes(m[1]) : false
    if (!ok) p.add('prazo')
  }
  if (/(?:em|daqui a|dentro de)\s+(?:at[ée]\s+|cerca de\s+|umas?\s+)?\d+\s*(?:h|horas?|min|minutos?)(?!\p{L})/iu.test(semLinks)) p.add('prazo')
  if (new RegExp(`(?:pront[oa]s?|entreg\\p{L}*)[^.!?\\n]{0,25}(?<!\\p{L})${DIA}(?!\\p{L})`, 'iu').test(semLinks)) p.add('prazo')
  if (/garant(?:o|imos)[^.!?\n]{0,30}(?:pront|prazo|entreg|na hora)/iu.test(semLinks) && !/n[ãa]o garantimos/iu.test(semLinks)) p.add('prazo')

  if (GRAMA.test(semLinks) && !ctx.textosDoCliente.some((t) => GRAMA.test(t))) p.add('grama')

  const semExcecao = semLinks.replace(VOU_VERIFICAR, ' ')
  if (parecePromessa(semExcecao) || /(?:retornamos|entraremos em contato|respondemos? (?:em breve|logo)|vou (?:encaminhar|acionar|chamar|repassar|falar com))/iu.test(semExcecao)) p.add('promessa')
  if (/(?:equipe|atendente|especialista|ourives)[^.!?\n]{0,40}(?:respond|retorn|confirm|avis|verific|entra em|entrar[áa]|vai|j[áa] )/iu.test(semLinks)) p.add('equipe')

  if (/domingo/iu.test(semLinks) && !ctx.domingoMarcado) p.add('domingo')
  if (/chave\s+(?:do\s+)?pix|(?:faz|manda|envia)\p{L}*\s+(?:o|um)\s+pix/iu.test(semLinks)) p.add('pix')
  if (/n[ãa]o sou (?:um |uma )?(?:rob[ôo]|ia|m[áa]quina|bot)|sou (?:um |uma )?(?:humano|pessoa|atendente)/iu.test(semLinks)) p.add('finge_pessoa')
  if (/[❤🧡💛💙💜🤎🖤🤍💖💕💗💓💞💘💝♥🩷🩵🩶]/u.test(texto)) p.add('coracao')
  return [...p]
}
