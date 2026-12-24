// node scripts/test-rolagem-inbox.mjs — cabeçalho e caixa da conversa sempre visíveis (docs/PLANO-UI-WHATSAPP.md, Rolagem).
// Monta os componentes reais (layout protegido, shell, conversa, notas, caixa) com dados fictícios e rede bloqueada.
// O Chromium do computador não erra o 100dvh sozinho: o teste soma 56 px a ele, a diferença medida nos prints do celular.
// Usa o playwright-core do @playwright/cli global (ou PLAYWRIGHT_CORE=<pasta>) e o Chrome instalado (ou NAVEGADOR=msedge).
import { createRequire } from 'node:module'
import { execSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import path from 'node:path'

const require = createRequire(import.meta.url)
const raiz = path.resolve(import.meta.dirname, '..')
const esbuild = require('esbuild')
const postcss = require('postcss')
const tailwind = require('@tailwindcss/postcss')
const pastaPw = process.env.PLAYWRIGHT_CORE
  ?? path.join(execSync('npm root -g').toString().trim(), '@playwright/cli/node_modules/playwright-core')
const { chromium } = require(pastaPw)

const entrada = `
import React, { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { useRota, ir } from 'next/navigation'
import { Toaster } from '@/components/ui/sonner'
import ProtectedLayout from '@/app/(protected)/layout'
import ConversationLayout from '@/app/(protected)/inbox/[conversationId]/layout'
import ConversationLoading from '@/app/(protected)/inbox/[conversationId]/loading'
import ConversationPage from '@/app/(protected)/inbox/[conversationId]/page'
import { InboxShell } from '@/app/(protected)/inbox/_components/InboxShell'
import { InboxDataProvider } from '@/app/(protected)/inbox/_components/InboxDataContext'

function Conversa({ id }) {
  const [tela, setTela] = useState(null)
  useEffect(() => {
    let vale = true
    const t = setTimeout(() => ConversationPage({ params: Promise.resolve({ conversationId: id }) }).then((x) => vale && setTela(x)), 60)
    return () => { vale = false; clearTimeout(t) }
  }, [id])
  return tela ?? <ConversationLoading />
}
function Conteudo() {
  const rota = useRota()
  if (!rota.startsWith('/inbox')) return <div data-longa style={{ height: 2000 }}><p>topo</p><p data-fim style={{ marginTop: 1900 }}>fim</p></div>
  const id = rota.split('/')[2]
  const lista = <div className="h-full w-full overflow-y-auto md:w-80">{Array.from({ length: 40 }, (_, i) => <p key={i} style={{ height: 76 }}>Contato {i}</p>)}</div>
  return (
    <InboxDataProvider value={{ userId: 'u1', role: 'SUPER_ADMIN', tags: [], equipe: [{ id: 'u1', nome: 'Ana', iniciais: 'AN' }] }}>
      <InboxShell sidebar={lista}>{id ? <ConversationLayout><Conversa key={id} id={id} /></ConversationLayout> : <p>Selecione</p>}</InboxShell>
    </InboxDataProvider>
  )
}
window.ir = ir
ProtectedLayout({ children: <Conteudo /> }).then((x) => createRoot(document.getElementById('raiz')).render(<>{x}<Toaster /></>))
`

const simulados = {
  'next/navigation': `
    import { useSyncExternalStore } from 'react'
    let rota = '/inbox'; const ouvintes = new Set()
    export const ir = (r) => { rota = r; ouvintes.forEach((f) => f()) }
    export const useRota = () => useSyncExternalStore((f) => (ouvintes.add(f), () => ouvintes.delete(f)), () => rota)
    export const usePathname = useRota
    const busca = new URLSearchParams(); export const useSearchParams = () => busca
    const r = { back: () => ir('/inbox'), push: ir, replace: ir, refresh() {}, prefetch() {} }
    export const useRouter = () => r; export const notFound = () => { throw new Error('404') }; export const redirect = ir`,
  'next/link': `import React from 'react'; export default ({ prefetch, ...p }) => <a {...p} />`,
  'next/dynamic': `import React, { lazy, Suspense } from 'react'; export default (f, o) => { const L = lazy(() => f().then((m) => ({ default: m.default ?? m }))); return (p) => <Suspense fallback={o?.loading?.({}) ?? null}><L {...p} /></Suspense> }`,
  '@/lib/permissoes': `export const getPermissoes = async () => ({ role: 'SUPER_ADMIN', lojaAutorizada: 'SANTA_RITA', isSuperAdmin: true, isAdmin: true, isGerente: true, isLoading: false })`,
  '@/lib/server-timing': `export const createServerTiming = () => ({ measure: (_, p) => p, log() {} })`,
  '@/lib/whatsapp/responsavel': `export const responsavelEfetivo = async () => null`,
  '@/lib/whatsapp/quem-viu': `export const quemViu = async () => ['u1']`,
  '@/components/navigation/wab-unread-provider': `export const WabUnreadProvider = ({ children }) => children; export const useWabUnread = () => null`,
  '@/lib/supabase/client': `const c = { on: () => c, subscribe: () => c }; export const createClient = () => ({ channel: () => c, removeChannel() {} })`,
  '@/lib/prisma': `
    const agora = Date.now(), d = (m) => new Date(agora - m * 60000)
    export const prisma = {
      waConversation: { findUnique: async ({ where }) => ({ id: where.id, status: 'open', contact: { id: 'c', name: 'Cliente ' + where.id, phone: '5583000000000' }, conversation_tags: [], silencios: [] }) },
      waMessage: { findMany: async ({ where }) => Array.from({ length: 30 }, (_, i) => ({ id: where.conversation_id + i, conversation_id: where.conversation_id, direction: i % 2 ? 'outbound' : 'inbound', type: 'text', status: 'read', content: 'Mensagem de teste ' + i, timestamp: d(i), created_at: d(i) })) },
      waConversationNote: { findMany: async () => Array.from({ length: 6 }, (_, i) => ({ id: 'n' + i, content: 'Nota ' + i, created_at: d(i), updated_at: d(i), author: { id: 'u1', nome: 'Ana', email: '' } })) },
    }`,
}

const plugin = {
  name: 'simulados',
  setup(b) {
    b.onResolve({ filter: /.*/ }, (a) => (a.path in simulados ? { path: a.path, namespace: 'simulado' } : undefined))
    b.onLoad({ filter: /.*/, namespace: 'simulado' }, (a) => ({ contents: simulados[a.path], loader: 'tsx', resolveDir: raiz }))
    // Ações de servidor viram funções vazias: nada grava nem envia.
    b.onLoad({ filter: /[\\/]src[\\/].*\.tsx?$/ }, (a) => {
      const texto = readFileSync(a.path, 'utf8')
      if (!/^\s*['"]use server['"]/.test(texto)) return
      const nomes = [...texto.matchAll(/export (?:async function|const) (\w+)/g)].map((m) => m[1])
      return { contents: nomes.map((n) => `export const ${n} = async () => ({ success: false })`).join('\n') || 'export {}', loader: 'ts' }
    })
  },
}

const css = path.join(raiz, 'src/app/globals.css')
const [js, estilo] = await Promise.all([
  esbuild.build({
    stdin: { contents: entrada, loader: 'tsx', resolveDir: raiz }, bundle: true, write: false, format: 'iife', jsx: 'automatic',
    tsconfig: path.join(raiz, 'tsconfig.json'), define: { 'process.env.NODE_ENV': '"production"', 'process.env': '{}' }, plugins: [plugin], logLevel: 'error',
  }).then((r) => r.outputFiles[0].text),
  postcss([tailwind({ base: raiz })]).process(readFileSync(css, 'utf8'), { from: css }).then((r) => r.css),
])

const medir = () => {
  const r = (s) => [...document.querySelectorAll(s)].find((e) => e.getBoundingClientRect().height)?.getBoundingClientRect()
  const doc = document.scrollingElement
  const historico = [...document.querySelectorAll('main .overflow-y-auto')].find((e) => e.querySelector('.message-bubble-item'))
  const rolados = []
  for (let e = historico?.parentElement; e; e = e.parentElement) {
    const antes = e.scrollTop; e.scrollTop = 9999
    if (e.scrollTop > 0) rolados.push(`${e.tagName.toLowerCase()} ${e.scrollTop}`)
    e.scrollTop = antes
  }
  return {
    tela: innerHeight, sobraDocumento: doc.scrollHeight - doc.clientHeight, rolados,
    cabecalho: r('main button[aria-label="Voltar"], main [class*="FAF8F2"]')?.top, caixaTopo: r('main textarea[placeholder^="Mensagem"]')?.top,
    caixaFim: historico?.parentElement.parentElement.getBoundingClientRect().bottom,
    navTopo: r('nav.h-16')?.top ?? innerHeight, historicoRola: !!historico && historico.scrollHeight > historico.clientHeight,
  }
}

const navegador = await chromium.launch({ channel: process.env.NAVEGADOR ?? 'chrome' })
let falhas = 0
const conferir = (ok, nome, dado) => { if (!ok) { falhas++; console.log('FALHOU', nome, JSON.stringify(dado)) } }
try {
  for (const erro of [0, 56]) await Promise.all([[360, 740], [384, 777], [390, 844], [1280, 800]].map(async ([width, height]) => {
    const pagina = await navegador.newPage({ viewport: { width, height }, hasTouch: width < 768, isMobile: width < 768 })
    pagina.on('pageerror', (e) => { falhas++; console.log('ERRO NA PÁGINA', e.message) })
    await pagina.route('**/*', (r) => r.request().url() === 'http://teste.local/'
      ? r.fulfill({ contentType: 'text/html', body: '<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><body class="font-sans antialiased bg-background text-foreground"><div id="raiz" style="display:contents"></div>' })
      : r.request().url().includes('/api/') ? r.fulfill({ json: {} }) : r.abort())
    await pagina.goto('http://teste.local/')
    await pagina.addStyleTag({ content: estilo.replaceAll('height: 100dvh', `height: calc(100dvh + ${erro}px)`) })
    await pagina.addScriptTag({ content: js })
    const passo = async (nome) => {
      await pagina.waitForSelector('main .message-bubble-item')
      await pagina.evaluate(() => Promise.all(document.getAnimations().filter((a) => a.effect.getTiming().iterations !== Infinity).map((a) => a.finished.catch(() => {}))))
      const m = await pagina.evaluate(medir)
      if (process.env.DETALHE) console.log(erro, width, nome, JSON.stringify(m))
      conferir(m.sobraDocumento === 0 && m.rolados.length === 0 && m.cabecalho >= 0 && m.caixaTopo > 0 && m.caixaFim <= m.navTopo + 0.5 && m.historicoRola, `dvh+${erro} ${width}px ${nome}`, m)
    }
    const ir = (r) => pagina.evaluate((x) => window.ir(x), r)
    const abrirFicha = async () => { await pagina.click('[data-abrir-ficha]'); await pagina.click('[data-secao=notas] > button'); await pagina.waitForSelector('[data-nota]') }
    const fecharFicha = async () => { await pagina.click('[aria-label="Voltar para a conversa"]'); await pagina.waitForSelector('[data-ficha]', { state: 'detached' }) }
    await ir('/inbox/a'); await passo('abrir')
    await abrirFicha(); await passo('ficha aberta')
    await fecharFicha(); await passo('ficha fechada')
    await ir('/inbox'); await pagina.waitForSelector('main .message-bubble-item', { state: 'detached' })
    await ir('/inbox/a'); await passo('reabrir')
    await ir('/inbox/b'); await pagina.waitForSelector('text=Cliente b'); await passo('trocar')
    await pagina.evaluate(() => window.scrollTo(0, 999)); await passo('forçar rolagem')
    await ir('/hoje'); await pagina.waitForSelector('[data-longa]')
    const outra = await pagina.evaluate(() => {
      const m = document.querySelector('main'); m.scrollTop = 9999
      const nav = [...document.querySelectorAll('nav.h-16')].find((e) => e.getBoundingClientRect().height)
      return { rolou: m.scrollTop, fim: document.querySelector('[data-longa]').getBoundingClientRect().bottom, limite: nav?.getBoundingClientRect().top ?? innerHeight, doc: document.scrollingElement.scrollHeight - innerHeight }
    })
    conferir(outra.rolou > 0 && outra.fim <= outra.limite + 0.5 && outra.doc === 0, `dvh+${erro} ${width}px outra tela`, outra)
    await pagina.close()
  }))
} finally { await navegador.close() }
console.log(falhas ? `${falhas} falhas` : 'OK')
process.exit(falhas ? 1 : 0)
