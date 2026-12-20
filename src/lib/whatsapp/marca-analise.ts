/**
 * `wa_conversations.analisar_em` (M14) guarda a hora da análise e também serve de trava, sem coluna nova:
 * - nulo = nada a analisar;
 * - até 1 min à frente = espera o cliente parar de escrever;
 * - cerca de 24 h à frente = tomada por uma análise em andamento (`tomadaEm`).
 * Mensagem nova do cliente sempre grava por cima. Se o servidor cair no meio, nada se repete sozinho: a tomada só
 * vence depois de 24 h, quando já não dá para escrever ao cliente, e até lá o "Sugerir agora" resolve.
 */
const ESPERA_MS = 60_000
const TOMADA_MS = 24 * 60 * 60_000
// Duas chamadas de 20 s (a segunda só para a "grama"), com folga.
const DURACAO_MAXIMA_MS = 90_000

export const analisarDepoisDe = (recebidaEm: Date) => new Date(recebidaEm.getTime() + ESPERA_MS)

export const tomadaEm = (agora: Date) => new Date(agora.getTime() + TOMADA_MS)

export function analiseEmAndamento(analisarEm: Date | null, agora: Date): boolean {
  return analisarEm !== null && analisarEm.getTime() - TOMADA_MS > agora.getTime() - DURACAO_MAXIMA_MS
}
