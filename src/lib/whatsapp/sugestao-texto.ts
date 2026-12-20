import { temFormatoDePreco } from './valor-no-texto'

/** Sem dependência de servidor: usado no navegador e nos testes. */

/** R10: texto com valor em reais, do jeito que a equipe escreve ("R$ 120", "120,00", "120 reais"). */
export function temValorEmReais(texto: string): boolean {
  return temFormatoDePreco(texto) || /\d\s*reais(?!\p{L})/iu.test(texto)
}

const palavras = (texto: string) => texto
  .normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  .replace(/(\d),00(?!\d)/g, '$1')
  // Vírgula decimal e barra de link fazem parte da informação; o resto da pontuação e os emojis, não.
  .replace(/(\d)[.](?=\d{3}(?!\d))/g, '$1')
  .replace(/(?<!\d)[^\p{L}\p{N}\s]+|[^\p{L}\p{N}\s]+(?!\d)/gu, ' ')
  .split(/\s+/).filter(Boolean)

const contar = (lista: string[]) => lista.reduce((m, p) => m.set(p, (m.get(p) ?? 0) + 1), new Map<string, number>())
const faltam = (de: Map<string, number>, em: Map<string, number>) => [...de].some(([p, n]) => n > (em.get(p) ?? 0))

/**
 * R8, sem IA: o que a pessoa enviou mantém a informação sugerida?
 * - acerto: mesmas palavras (pontuação, emoji e acento podem mudar);
 * - erro: trocou um número ou mexeu num "não"/"sem";
 * - incerto: mudou palavras, sem dar para saber. A etapa 9 não deve contar como acerto;
 * - outro_texto: quase nada da sugestão sobrou (a pessoa apagou e escreveu outra coisa).
 */
export function compararInformacao(sugerido: string, enviado: string): 'acerto' | 'erro' | 'incerto' | 'outro_texto' {
  const a = palavras(sugerido)
  const b = palavras(enviado)
  if (a.join(' ') === b.join(' ')) return 'acerto'
  const doEnvio = new Set(b)
  if (a.filter((p) => doEnvio.has(p)).length < a.length * 0.3) return 'outro_texto'
  const numeros = (l: string[]) => contar(l.filter((p) => /\d/.test(p)))
  const [na, nb] = [numeros(a), numeros(b)]
  if (faltam(na, nb) && faltam(nb, na)) return 'erro'
  const negacoes = (l: string[]) => l.filter((p) => p === 'nao' || p === 'sem').length
  return negacoes(a) !== negacoes(b) ? 'erro' : 'incerto'
}
