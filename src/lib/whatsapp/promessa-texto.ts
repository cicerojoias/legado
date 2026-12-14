/** Sem dependência de servidor: usado no navegador (sugestão ao enviar) e nos testes. */

// ── Detecção por texto (sem IA): só sugere o lembrete; quem envia confirma em 1 toque ──────────────

const FRASES_PROMESSA = [
  /\bj[áa] (te |lhe )?(aviso|retorno|respondo|falo|digo|mando|passo)\b/,
  /\bvou (verificar|ver|confirmar|checar|conferir|consultar|perguntar|olhar)\b/,
  /\b(te|lhe) (retorno|aviso|confirmo|mando|envio|passo|falo)\b/,
  /\b(retorno|aviso|confirmo) (assim que|logo|em breve|daqui a pouco|amanh[ãa])(?!\p{L})/u,
  /\bvou (te |lhe )?(retornar|avisar|mandar|enviar|passar)\b/,
]

/** O texto enviado pela equipe parece uma promessa de retorno? */
export function parecePromessa(texto: string): boolean {
  const t = texto.toLowerCase().replace(/\s+/g, ' ')
  return FRASES_PROMESSA.some((re) => re.test(t))
}

/** Prazo sugerido pela frase: fala em amanhã = amanhã cedo; senão "já te aviso" = 2 h de loja. */
export function prazoSugerido(texto: string): 'aviso2h' | 'amanha' {
  return /\bamanh[ãa](?!\p{L})/iu.test(texto) ? 'amanha' : 'aviso2h'
}
