/**
 * Iniciais da equipe nas bolinhas do Inbox (etapa 7 da entrega A, R13; regra aprovada em 04/12/2026):
 * - com sobrenome: inicial do primeiro nome + do último sobrenome, pulando de/da/do/dos/das/e;
 * - nome só: as duas primeiras letras, sem acento;
 * - duas pessoas com as mesmas iniciais: as duas usam as duas primeiras letras do primeiro nome
 *   (com acento). O nome inteiro aparece ao tocar ou passar o mouse.
 */
const LIGACOES = new Set(['de', 'da', 'do', 'dos', 'das', 'e'])

function partes(nome: string) {
  return nome.replace(/[^\p{L}\s]/gu, ' ').trim().split(/\s+/).filter(Boolean)
}

function semAcento(texto: string) {
  return texto.normalize('NFD').replace(/\p{M}/gu, '')
}

export function iniciaisDoNome(nome: string): string {
  const p = partes(nome)
  if (p.length === 0) return '?'
  const sobrenomes = p.slice(1).filter((x) => !LIGACOES.has(x.toLowerCase()))
  const base = sobrenomes.length > 0 ? p[0][0] + sobrenomes[sobrenomes.length - 1][0] : p[0].slice(0, 2)
  return semAcento(base).toUpperCase()
}

export function iniciaisDaEquipe(pessoas: Array<{ id: string; nome: string }>): Map<string, string> {
  const base = new Map(pessoas.map((p) => [p.id, iniciaisDoNome(p.nome)]))
  const contagem = new Map<string, number>()
  for (const i of base.values()) contagem.set(i, (contagem.get(i) ?? 0) + 1)
  for (const p of pessoas) {
    if ((contagem.get(base.get(p.id)!) ?? 0) > 1) {
      const primeiro = partes(p.nome)[0] ?? '?'
      base.set(p.id, primeiro.slice(0, 2).toUpperCase())
    }
  }
  return base
}
