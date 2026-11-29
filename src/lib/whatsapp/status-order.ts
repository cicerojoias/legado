/**
 * Ordem dos status de mensagem enviada (tiques do WhatsApp).
 * A Meta manda sent → delivered → read em webhooks separados, que podem chegar
 * fora de ordem. O status nunca pode andar para trás (ex.: "read" não volta a "sent").
 */
const ORDEM: Record<string, number> = {
  pending: 0,
  sent: 1,
  delivered: 2,
  read: 3,
}

/** Status que podem ser substituídos pelo novo (os de ordem menor). `failed` só vale antes da entrega. */
export function statusSubstituiveis(novo: string): string[] | null {
  if (novo === 'failed') return ['pending', 'sent']
  const rank = ORDEM[novo]
  if (rank === undefined) return null // status desconhecido: ignora
  return Object.keys(ORDEM).filter((s) => ORDEM[s] < rank)
}
