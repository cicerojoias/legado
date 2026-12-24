// Esconde dados pessoais do texto antes de ele ir para a OpenAI (decisão R12 da entrega C).
// Sem dependências de servidor. Os dados públicos da loja (telefone, link do Cícero, CEP) passam.
// Limite conhecido: nomes e endereços escritos no texto não são detectados.
import { LOJA } from './loja-info'

type Tipo = 'telefone' | 'CPF' | 'CNPJ' | 'CEP' | 'e-mail' | 'número'

const soDigitos = (s: string) => s.replace(/\D/g, '')
const semDDI = (d: string) => (d.length > 11 && d.startsWith('55') ? d.slice(2) : d)

// O link do Cícero tem o telefone dele: sai do próprio LOJA para não haver duas fontes.
const PUBLICOS = new Set([
  soDigitos(LOJA.whatsapp),
  semDDI(LOJA.linkCicero.match(/wa\.me\/(\d+)/)?.[1] ?? ''),
  soDigitos(LOJA.endereco.match(/\d{5}-\d{3}/)?.[0] ?? ''),
])

const SEP = '[ \\u00a0.\\-\\u2010-\\u2015]*'
const PADROES: { tipo: Tipo; re: RegExp }[] = [
  { tipo: 'e-mail', re: /[\p{L}\d._%+-]+@[\p{L}\d-]+(?:\.[\p{L}\d-]+)+/gu },
  { tipo: 'CNPJ', re: /(?<!\d)\d{2}\.?\d{3}\.?\d{3}\/\d{4}-?\d{2}(?!\d)/g },
  // Celular com DDD antes do CPF sem pontuação: os dois têm 11 dígitos e o celular é o caso comum.
  { tipo: 'telefone', re: new RegExp(`(?<!\\d)(?:\\+?55${SEP})?\\(?0?[1-9]\\d\\)?${SEP}9${SEP}\\d{4}${SEP}\\d{4}(?!\\d)`, 'g') },
  { tipo: 'telefone', re: new RegExp(`(?<!\\d)(?:\\+?55${SEP})?\\(?0?[1-9]\\d\\)?${SEP}[2-9]\\d{3}${SEP}\\d{4}(?!\\d)`, 'g') },
  { tipo: 'CPF', re: new RegExp(`(?<!\\d)\\d{3}${SEP}\\d{3}${SEP}\\d{3}${SEP}\\d{2}(?!\\d)`, 'g') },
  { tipo: 'telefone', re: /(?<!\d)9[ .]?\d{4}[ .\-\u2010-\u2015]?\d{4}(?!\d)/g },
  { tipo: 'telefone', re: /(?<!\d)[2-9]\d{3}[\-\u2010-\u2015]\d{4}(?!\d)/g },
  { tipo: 'CEP', re: /(?<!\d)\d{2}\.?\d{3}[\-\u2010-\u2015]?\d{3}(?!\d)/g },
  { tipo: 'CEP', re: /(?<=\bcep\D{0,10})\d{2}[ .]?\d{3}[ .\-]?\d{3}(?!\d)/gi },
  // Dígitos soltos ("8 3 9 9 1 1 8...") e números longos (cartão, código de barras).
  { tipo: 'número', re: /(?<!\d)(?:\d[ .-]){7,}\d(?!\d)/g },
  { tipo: 'número', re: /(?<!\d)(?:\d[ .-]?){12,}\d(?!\d)/g },
  // Áudio transcrito pode trazer o número por extenso.
  {
    tipo: 'número',
    re: /(?<!\p{L})(?:(?:zero|uma?|dois|duas|tr[êe]s|quatro|cinco|seis|meia|sete|oito|nove)(?!\p{L})[\s,.-]*){7,}/giu,
  },
]

/**
 * Máscara de um pedido: o mesmo dado recebe sempre a mesma marca ("[telefone 1]"), e `restaurar`
 * devolve o original no texto gerado. A tabela fica só na memória do pedido.
 */
export function criarMascara() {
  const marcaPorChave = new Map<string, string>()
  const originalPorMarca = new Map<string, string>()
  const contagem = new Map<Tipo, number>()

  function marcar(tipo: Tipo, original: string): string {
    const digitos = semDDI(soDigitos(original))
    if (tipo !== 'e-mail' && PUBLICOS.has(digitos)) return original
    const chave = `${tipo}:${digitos || original.toLowerCase()}`
    const existente = marcaPorChave.get(chave)
    if (existente) return existente
    const n = (contagem.get(tipo) ?? 0) + 1
    contagem.set(tipo, n)
    const marca = `[${tipo} ${n}]`
    marcaPorChave.set(chave, marca)
    originalPorMarca.set(marca, original.trim())
    return marca
  }

  return {
    mascarar(texto: string): string {
      // Cada achado sai do texto antes do próximo padrão, para um padrão não reler dado público nem marca.
      const guardados: string[] = []
      const limpo = PADROES.reduce(
        (t, { tipo, re }) =>
          t.replace(re, (achado) => {
            const fim = achado.match(/[\s,.-]*$/)?.[0] ?? ''
            guardados.push(marcar(tipo, achado.slice(0, achado.length - fim.length)))
            return `\uE000${String.fromCharCode(0xe100 + guardados.length - 1)}\uE001${fim}`
          }),
        texto.replace(/[\uE000-\uF8FF]/g, '').replace(CODIGO_PIX, '[código Pix]'),
      )
      return limpo.replace(/\uE000([\uE100-\uF8FF])\uE001/g, (_, c: string) => guardados[c.charCodeAt(0) - 0xe100] ?? '[número]')
    },
    restaurar(texto: string): string {
      return texto.replace(MARCA, (marca) => originalPorMarca.get(marca) ?? marca)
    },
  }
}

/** Pix Copia e Cola inteiro. Não volta no texto gerado: a IA nunca repete um código de pagamento. */
const CODIGO_PIX = /000201[^\n]{20,700}6304[0-9A-F]{4}/gi

const MARCA = /\[(?:telefone|CPF|CNPJ|CEP|e-mail|número) \d+\]/g

export function temMarca(texto: string): boolean {
  return texto.search(MARCA) !== -1
}

/** O texto tem algum dado pessoal (que não seja público da loja)? */
export function temDadoPessoal(texto: string): boolean {
  return criarMascara().mascarar(texto) !== texto
}
