'use client'

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import type { WaContact, WaMessage } from '@prisma/client'
import { createClient } from '@/lib/supabase/client'
import { ehMensagemPix } from '@/lib/pix/textos'
import { daFaixa, estaAberta, type CobrancaTela, type FichaTela, type PixDaConversa } from '@/lib/pix/tela'
import { WAB_RETOMADA } from '@/lib/whatsapp/realtime-retomada'
import type { ConversationNoteWithAuthor } from './types'

/**
 * Cobranças Pix e ficha do cliente na conversa aberta. As duas tabelas são fechadas ao navegador, então não chegam pelo
 * tempo real: o servidor toca a conversa a cada mudança e a tela relê.
 */

/** Cobrança que ainda espera o e-mail do cliente: só neste aparelho, sem e-mail guardado. */
export type RascunhoPix = { valorCentavos: number; servico: string; desde: number }
export type BaseCobranca = { valorCentavos: number; servico: string; email?: string }
export type Painel = { tipo: 'cobrar'; base?: BaseCobranca } | { tipo: 'cobranca'; id: string }
export type SecaoFicha = 'dados' | 'notas' | 'pix'

interface PixValor {
  conversationId: string
  /** Já com o nome personalizado mais novo. */
  contato: WaContact
  notas: ConversationNoteWithAuthor[]
  dados: PixDaConversa | null
  faixa: CobrancaTela[]
  temAberta: boolean
  rascunho: RascunhoPix | null
  guardarRascunho: (r: Omit<RascunhoPix, 'desde'> | null) => void
  ficha: { secao?: SecaoFicha } | null
  painel: Painel | null
  abrirFicha: (secao?: SecaoFicha) => void
  fecharFicha: () => void
  abrirPainel: (p: Painel) => void
  fecharPainel: () => void
  aplicarCobranca: (c: CobrancaTela) => void
  aplicarFicha: (f: Partial<FichaTela>) => void
  recarregar: () => void
}

const Contexto = createContext<PixValor | null>(null)

/** Fora da conversa devolve null. */
export const usePixOpcional = () => useContext(Contexto)
export function usePix(): PixValor {
  const v = useContext(Contexto)
  if (!v) throw new Error('usePix fora do PixProvider')
  return v
}

const chaveRascunho = (id: string) => `pix-rascunho:${id}`
const VALIDADE_RASCUNHO_MS = 7 * 24 * 60 * 60 * 1000
const CONFERIR_ABERTAS_MS = 30_000

function lerRascunho(id: string): RascunhoPix | null {
  try {
    const r = JSON.parse(localStorage.getItem(chaveRascunho(id)) ?? 'null') as RascunhoPix | null
    if (!r || typeof r.valorCentavos !== 'number' || typeof r.servico !== 'string' || typeof r.desde !== 'number') return null
    if (Date.now() - r.desde < VALIDADE_RASCUNHO_MS) return r
    localStorage.removeItem(chaveRascunho(id))
  } catch { /* sem armazenamento: segue sem rascunho */ }
  return null
}

export function PixProvider({ conversationId, contact, notas, children }: {
  conversationId: string; contact: WaContact; notas: ConversationNoteWithAuthor[]; children: React.ReactNode
}) {
  const router = useRouter()
  const [dados, setDados] = useState<PixDaConversa | null>(null)
  const [rascunho, setRascunho] = useState<RascunhoPix | null>(null)
  const [ficha, setFicha] = useState<PixValor['ficha']>(null)
  const [painel, setPainel] = useState<Painel | null>(null)
  // Leitura que saiu antes de uma ação nossa não pode apagar o resultado dela.
  const versao = useRef(0)

  const carregar = useCallback(async () => {
    const minha = ++versao.current
    try {
      const res = await fetch(`/api/whatsapp/conversations/${conversationId}/pix`, { cache: 'no-store' })
      if (!res.ok) return
      const novo = await res.json() as Partial<PixDaConversa>
      if (minha === versao.current && novo.cobrancas && novo.ficha) setDados(novo as PixDaConversa)
    } catch { /* a próxima leitura resolve */ }
  }, [conversationId])

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined
    const agendar = (espera = 400) => { clearTimeout(timer); timer = setTimeout(() => void carregar(), espera) }
    const aoRetomar = () => agendar()
    const daConversa = (e: Event) => { if ((e as CustomEvent<{ id?: string }>).detail?.id === conversationId) agendar() }
    const daMensagem = (e: Event) => {
      const m = (e as CustomEvent<WaMessage>).detail
      if (m?.conversation_id === conversationId && ehMensagemPix(m)) agendar()
    }
    agendar(0)
    window.addEventListener('wab-conversation-update', daConversa)
    window.addEventListener('wab-new-message', daMensagem)
    window.addEventListener('wab-message-update', daMensagem)
    window.addEventListener(WAB_RETOMADA, aoRetomar)
    return () => {
      clearTimeout(timer)
      window.removeEventListener('wab-conversation-update', daConversa)
      window.removeEventListener('wab-new-message', daMensagem)
      window.removeEventListener('wab-message-update', daMensagem)
      window.removeEventListener(WAB_RETOMADA, aoRetomar)
    }
  }, [conversationId, carregar])

  // Só no navegador: no servidor não há rascunho e o HTML não pode divergir.
  useEffect(() => {
    const t = setTimeout(() => setRascunho(lerRascunho(conversationId)), 0)
    return () => clearTimeout(t)
  }, [conversationId])

  const temAberta = dados?.cobrancas.some(estaAberta) ?? false
  // Reserva para quando o tempo real cair: só com Pix aberto e a tela à vista.
  useEffect(() => {
    if (!temAberta) return
    const i = setInterval(() => { if (document.visibilityState === 'visible') void carregar() }, CONFERIR_ABERTAS_MS)
    return () => clearInterval(i)
  }, [temAberta, carregar])

  // Aqui, e não na ficha: o contador do cabeçalho acompanha as anotações dos colegas com a ficha fechada.
  useEffect(() => {
    const supabase = createClient()
    const filtro = { schema: 'public', table: 'wa_conversation_notes', filter: `conversation_id=eq.${conversationId}` } as const
    const canal = supabase
      .channel(`wab-notes-${conversationId}`)
      .on('postgres_changes', { event: 'INSERT', ...filtro }, () => router.refresh())
      .on('postgres_changes', { event: 'UPDATE', ...filtro }, () => router.refresh())
      .subscribe()
    return () => { supabase.removeChannel(canal) }
  }, [conversationId, router])

  const guardarRascunho = useCallback((r: Omit<RascunhoPix, 'desde'> | null) => {
    const novo = r && { ...r, desde: Date.now() }
    setRascunho(novo)
    try {
      if (novo) localStorage.setItem(chaveRascunho(conversationId), JSON.stringify(novo))
      else localStorage.removeItem(chaveRascunho(conversationId))
    } catch { /* fica só na memória */ }
  }, [conversationId])

  const aplicarCobranca = useCallback((c: CobrancaTela) => {
    versao.current++
    setDados((d) => d && { ...d, cobrancas: d.cobrancas.some((x) => x.id === c.id) ? d.cobrancas.map((x) => (x.id === c.id ? c : x)) : [c, ...d.cobrancas] })
  }, [])
  const aplicarFicha = useCallback((f: Partial<FichaTela>) => {
    versao.current++
    setDados((d) => d && { ...d, ficha: { ...d.ficha, ...f } })
  }, [])

  const nome = dados ? dados.ficha.nomePersonalizado : contact.nome_personalizado
  const valor = useMemo<PixValor>(() => ({
    conversationId, notas, dados, rascunho, ficha, painel, temAberta, guardarRascunho, aplicarCobranca, aplicarFicha,
    contato: { ...contact, nome_personalizado: nome },
    faixa: dados ? daFaixa(dados.cobrancas) : [],
    abrirFicha: (secao) => setFicha({ secao }),
    fecharFicha: () => setFicha(null),
    abrirPainel: setPainel,
    fecharPainel: () => setPainel(null),
    recarregar: () => void carregar(),
  }), [conversationId, notas, dados, rascunho, ficha, painel, temAberta, guardarRascunho, aplicarCobranca, aplicarFicha, contact, nome, carregar])

  return <Contexto.Provider value={valor}>{children}</Contexto.Provider>
}
