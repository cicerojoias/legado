// Acha links no texto das mensagens para a conversa mostrá-los clicáveis. Sem efeitos colaterais.

export type PedacoTexto = { texto: string; href?: string; host?: string; daLoja?: boolean }

const HOSTS_DA_LOJA = ['cicerojoias.com', 'www.cicerojoias.com']

// Com http(s) ou www; domínio comum sem http; ou domínio curto só com "/" depois (wa.me/…),
// para "ok.me liga" não virar link. O que vem depois de "@" é e-mail, não link.
const LINK = new RegExp(
  [
    String.raw`https?:\/\/[^\s<>"\p{Cf}]+`,
    String.raw`(?<![\p{L}\d@.\/-])www\.[^\s<>"\p{Cf}]+`,
    String.raw`(?<![\p{L}\d@.\/-])(?:[a-z\d-]+\.)+(?:(?:com|net|org|br)(?![\p{L}\d@-])(?:[\/?#:][^\s<>"\p{Cf}]*)?|[a-z]{2,}\/[^\s<>"\p{Cf}]+)`,
  ].join('|'),
  'giu',
)

/** Tira a pontuação da frase colada no fim; o parêntese só sai se não abriu dentro do link. */
function semPontuacaoFinal(link: string): string {
  for (;;) {
    const fim = link.at(-1) ?? ''
    const sobra = fim === ')' ? link.split(')').length > link.split('(').length : /[.,;:!?*'”’\]}…]/u.test(fim)
    if (!sobra) return link
    link = link.slice(0, -1)
  }
}

export function separarLinks(texto: string): PedacoTexto[] {
  const pedacos: PedacoTexto[] = []
  let lido = 0
  for (const achado of texto.matchAll(LINK)) {
    const visivel = semPontuacaoFinal(achado[0])
    let url: URL
    try {
      url = new URL(/^https?:\/\//i.test(visivel) ? visivel : `https://${visivel}`)
    } catch {
      continue
    }
    if (!url.hostname.includes('.')) continue
    if (achado.index > lido) pedacos.push({ texto: texto.slice(lido, achado.index) })
    pedacos.push({
      texto: visivel,
      href: url.href,
      host: url.hostname,
      // Usuário no endereço (loja@outro) e porta diferente nunca contam como o site da loja.
      daLoja: HOSTS_DA_LOJA.includes(url.host) && !url.username && !url.password,
    })
    lido = achado.index + visivel.length
  }
  if (lido < texto.length) pedacos.push({ texto: texto.slice(lido) })
  return pedacos
}
