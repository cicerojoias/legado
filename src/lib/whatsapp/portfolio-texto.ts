// Textos do portfólio no chat (busca e legenda), sem efeitos colaterais.
import type { PecaPortfolio } from './portfolio'

/** Limite da Meta para legenda de foto, vídeo e documento. */
export const LEGENDA_MAX = 1024

/** Largura em centésimos de mm: 450 vira "4,5 mm". */
export const larguraEmMm = (largura: number) => `${(largura / 100).toLocaleString('pt-BR')} mm`

const semAcento = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

/** Todas as palavras digitadas precisam estar no nome, em qualquer ordem e sem acento. */
export function filtrarPecas(pecas: PecaPortfolio[], busca: string): PecaPortfolio[] {
  const termos = semAcento(busca).split(/\s+/).filter(Boolean)
  return pecas.filter((p) => {
    const titulo = semAcento(p.titulo)
    return termos.every((t) => titulo.includes(t))
  })
}

export function legendaDaPeca(peca: PecaPortfolio, largura: number | null): string {
  const opcao = peca.larguras.find((l) => l.largura === largura)
  return opcao
    ? `${peca.titulo}\nLargura: ${larguraEmMm(opcao.largura)}\n${opcao.link}`
    : `${peca.titulo}\n${peca.link}`
}

/** Mantém o que o atendente já tinha digitado. */
export function juntarLegenda(rascunho: string, legenda: string): string {
  return rascunho.trim() ? `${rascunho.trimEnd()}\n\n${legenda}` : legenda
}
