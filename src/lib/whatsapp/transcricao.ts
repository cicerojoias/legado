// Formato da transcrição de áudio guardada no `content` da mensagem (sem coluna nova no banco).
// Sem dependências: usado no servidor (webhook/IA) e no Inbox (MessageBubble).

export const TRANSCRICAO_PREFIXO = '[Áudio] Transcrição: '

export function comTranscricao(texto: string): string {
  return TRANSCRICAO_PREFIXO + texto.trim()
}

/** Texto transcrito do áudio, ou null se ainda não foi transcrito. */
export function transcricaoDoAudio(content: string | null | undefined): string | null {
  if (!content?.startsWith(TRANSCRICAO_PREFIXO)) return null
  return content.slice(TRANSCRICAO_PREFIXO.length).trim() || null
}
