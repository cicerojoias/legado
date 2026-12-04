const PALAVRAS_DE_CONFIRMACAO = new Set([
  'ok', 'okay', 'okk', 'okok', 'blz', 'beleza', 'certo', 'certinho', 'ta', 'to', 'tudo', 'bem', 'bom', 'otimo',
  'obrigado', 'obrigada', 'obrigadu', 'obg', 'brigado', 'brigada', 'agradeco', 'valeu', 'vlw', 'show', 'top',
  'perfeito', 'combinado', 'entendi', 'entendido', 'aguardo', 'aguardando', 'no', 'fico', 'ficamos', 'ah', 'ata',
  'maravilha', 'joia', 'tmj', 'muito', 'mt', 'e', 'de', 'nada', 'amem', 'kk', 'kkk', 'kkkk', 'rs', 'rsrs', 'sei',
])

export function ehSoConfirmacao(texto: string | null | undefined): boolean {
  if (!texto) return false
  const t = texto.trim()
  if (!t || t.length > 60 || t.includes('?')) return false
  const palavras = t
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z\s]/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
  if (palavras.length === 0) return /\p{Extended_Pictographic}/u.test(t)
  return palavras.every((p) => PALAVRAS_DE_CONFIRMACAO.has(p))
}
