'use client'

import { useCallback, useEffect, useState } from 'react'
import { ChevronLeft, ChevronRight, Search } from 'lucide-react'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import type { PecaPortfolio } from '@/lib/whatsapp/portfolio'
import { filtrarPecas, larguraEmMm, legendaDaPeca } from '@/lib/whatsapp/portfolio-texto'
import { listarPortfolioAction } from '../actions/portfolio'

interface PortfolioDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Prepara a foto na conversa; false mantém a janela aberta para tentar de novo. */
  onUsar: (fotoUrl: string, legenda: string) => Promise<boolean>
}

/** Escolhe uma peça do site e a largura; a foto e a legenda vão para a caixa, sem enviar. */
export function PortfolioDialog({ open, onOpenChange, onUsar }: PortfolioDialogProps) {
  const [preparando, setPreparando] = useState(false)

  async function usar(fotoUrl: string, legenda: string) {
    setPreparando(true)
    const ok = await onUsar(fotoUrl, legenda)
    setPreparando(false)
    if (ok) onOpenChange(false)
  }

  return (
    <Dialog open={open} onOpenChange={(aberto) => { if (!preparando) onOpenChange(aberto) }}>
      <DialogContent
        aria-describedby={undefined}
        // Foca a janela, não a busca: no celular o teclado cobriria a lista ao abrir.
        onOpenAutoFocus={(e) => { e.preventDefault(); (e.currentTarget as HTMLElement).focus() }}
        className="flex h-[85dvh] max-h-[720px] flex-col gap-0 overflow-hidden rounded-2xl p-0 sm:max-w-md"
      >
        <Conteudo preparando={preparando} onUsar={usar} />
      </DialogContent>
    </Dialog>
  )
}

/** Montado a cada abertura: busca de novo no site e começa na lista. */
function Conteudo({ preparando, onUsar }: { preparando: boolean; onUsar: (fotoUrl: string, legenda: string) => void }) {
  const [pecas, setPecas] = useState<PecaPortfolio[] | null>(null)
  const [erro, setErro] = useState(false)
  const [busca, setBusca] = useState('')
  const [peca, setPeca] = useState<PecaPortfolio | null>(null)
  const [largura, setLargura] = useState<number | null>(null)

  const carregar = useCallback(() => {
    listarPortfolioAction()
      .then((lista) => { if (lista) setPecas(lista); else setErro(true) })
      .catch(() => setErro(true))
  }, [])
  useEffect(() => carregar(), [carregar])

  const lista = filtrarPecas(pecas ?? [], busca)
  const opcao = peca?.larguras.find((l) => l.largura === largura)
  const foto = opcao ?? peca

  function abrir(p: PecaPortfolio) {
    setPeca(p)
    setLargura(p.larguraPadrao)
  }

  return (
    <>
      <div className="flex h-14 shrink-0 items-center gap-1 border-b pl-4 pr-12">
        {peca && (
          <button onClick={() => setPeca(null)} disabled={preparando} aria-label="Voltar à lista" className="-ml-3 grid size-10 place-items-center rounded-full text-primary hover:bg-muted">
            <ChevronLeft className="size-5" />
          </button>
        )}
        <DialogTitle className="text-base">{peca ? 'Escolher foto' : 'Portfólio'}</DialogTitle>
      </div>

      {!peca && (
        <>
          <label className="mx-4 my-3 flex h-11 shrink-0 items-center gap-2 rounded-xl border bg-card px-3 focus-within:ring-2 focus-within:ring-primary/30">
            <Search className="size-4 shrink-0 text-muted-foreground" />
            <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar modelo" className="min-w-0 flex-1 bg-transparent text-base outline-none md:text-sm" />
          </label>
          <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-2">
            {!pecas && !erro && <p className="p-4 text-sm text-muted-foreground">Carregando…</p>}
            {erro && (
              <div className="p-4 text-sm text-muted-foreground">
                <p>Não foi possível carregar o portfólio.</p>
                <button onClick={() => { setErro(false); carregar() }} className="mt-3 h-11 rounded-xl border bg-card px-4 font-medium text-primary">Tentar de novo</button>
              </div>
            )}
            {pecas && !lista.length && <p className="p-4 text-sm text-muted-foreground">Nenhum modelo encontrado.</p>}
            {lista.map((p) => (
              <button key={p.id} onClick={() => abrir(p)} className="flex w-full items-center gap-3 rounded-xl p-2 text-left hover:bg-muted">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={p.foto} alt="" loading="lazy" className="size-16 shrink-0 rounded-lg object-cover" />
                <span className="min-w-0 flex-1">
                  <span className="line-clamp-2 text-sm font-medium leading-snug">{p.titulo}</span>
                  {p.larguras.length > 0 && (
                    <span className="mt-0.5 block text-xs text-muted-foreground">{p.larguras.length === 1
                        ? larguraEmMm(p.larguras[0].largura)
                        : `${p.larguras.length} larguras, de ${larguraEmMm(p.larguras[0].largura)} a ${larguraEmMm(p.larguras[p.larguras.length - 1].largura)}`}</span>
                  )}
                </span>
                <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
              </button>
            ))}
          </div>
        </>
      )}

      {peca && foto && (
        <>
          <div className="min-h-0 flex-1 overflow-y-auto p-4">
            {/* key: ao trocar a largura, a foto anterior não fica na tela enquanto a nova carrega */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img key={foto.foto} src={foto.foto} alt={peca.titulo} className="bg-white mx-auto aspect-square w-full max-w-[min(100%,38dvh)] rounded-xl object-cover" />
            <p className="mt-3 text-sm font-semibold leading-snug">{peca.titulo}</p>
            {peca.larguras.length > 0 && (
              <div role="group" aria-label="Largura" className="mt-3 grid grid-cols-4 gap-2">
                {peca.larguras.map((l) => (
                  <button key={l.largura} disabled={preparando} onClick={() => setLargura(l.largura)} aria-pressed={l.largura === largura}
                    className="h-11 rounded-xl border bg-card text-sm aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:font-semibold aria-pressed:text-primary-foreground">
                    {larguraEmMm(l.largura)}
                  </button>
                ))}
              </div>
            )}
          </div>
          <div className="shrink-0 border-t p-4">
            <button onClick={() => onUsar(foto.foto, legendaDaPeca(peca, largura))} disabled={preparando} className="h-12 w-full disabled:opacity-60 rounded-xl bg-primary text-sm font-semibold text-primary-foreground hover:bg-primary/90">
              {preparando ? 'Preparando a foto…' : 'Colocar na conversa'}
            </button>
            <p className="mt-2 text-center text-xs text-muted-foreground">Você revisa a legenda antes de enviar.</p>
          </div>
        </>
      )}
    </>
  )
}
