// npx tsx scripts/test-portfolio.ts — leitura do portfólio do site (rede simulada), busca e legenda.
import assert from 'node:assert/strict'
import { buscarPortfolio } from '../src/lib/whatsapp/portfolio'
import { filtrarPecas, juntarLegenda, legendaDaPeca } from '../src/lib/whatsapp/portfolio-texto'

const base = 'https://cicerojoias.com/portfolio/a-000001'
const peca = { id: '1', title: 'Alianças em Ouro 16k Clássicas', mainImage: 'https://fotos.ufs.sh/a', link: base, defaultWidth: 350,
  widths: [{ width: 350, mainImage: 'https://fotos.ufs.sh/a', link: `${base}?largura=3.5` }, { width: 450, mainImage: 'https://fotos.ufs.sh/b', link: `${base}?largura=4.5` }] }
const simples = { ...peca, id: '2', title: 'Pingente Coração', mainImage: '/foto.webp', defaultWidth: null, widths: [] }
const simular = (...paginas: unknown[][]) => {
  const urls: string[] = []
  globalThis.fetch = (async (url: string) => {
    urls.push(url)
    return Response.json({ portfolioItems: paginas[urls.length - 1], pagination: { hasNextPage: urls.length < paginas.length } })
  }) as typeof fetch
  return urls
}

async function main() {
  const urls = simular([peca, { ...peca, link: 'https://outro.com/x' }], [simples])
  const lista = await buscarPortfolio()
  assert.equal(urls.length, 2)
  assert.deepEqual(lista.map((p) => p.id), ['1', '2'], 'peça com link de fora é ignorada')
  assert.equal(lista[1].foto, 'https://cicerojoias.com/foto.webp')

  const semCampos: Record<string, unknown> = { ...peca }
  delete semCampos.widths
  simular([semCampos])
  await assert.rejects(buscarPortfolio(), /formato inesperado/)
  globalThis.fetch = (async () => new Response('', { status: 503 })) as typeof fetch
  await assert.rejects(buscarPortfolio(), /503/)

  assert.deepEqual(filtrarPecas(lista, ' classicas OURO ').map((p) => p.id), ['1'])
  assert.deepEqual(filtrarPecas(lista, 'coracao').map((p) => p.id), ['2'])
  assert.equal(filtrarPecas(lista, '').length, 2)
  assert.equal(filtrarPecas(lista, 'platina').length, 0)

  assert.equal(legendaDaPeca(lista[0], 450), `Alianças em Ouro 16k Clássicas\nLargura: 4,5 mm\n${base}?largura=4.5`)
  assert.equal(legendaDaPeca(lista[1], null), `Pingente Coração\n${base}`)
  assert.equal(juntarLegenda('Olá \n', 'x'), 'Olá\n\nx')
  assert.equal(juntarLegenda('  ', 'x'), 'x')
  console.log('OK')
}
main().catch((e) => { console.error(e); process.exit(1) })
