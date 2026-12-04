'use client'

import { useState } from 'react'
import { Gem } from 'lucide-react'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { AliancasTabela } from '@/components/aliancas-tabela'
import { obterTabela } from '@/app/(protected)/tabela-aliancas/actions'
import type { TabelaAliancas } from '@/lib/aliancas/tabela'

/** Consulta a tabela sem sair da conversa (busca de novo a cada abertura, para não mostrar preço velho). */
export function TabelaAliancasButton() {
  const [open, setOpen] = useState(false)
  const [tabela, setTabela] = useState<TabelaAliancas | null>(null)
  const [estado, setEstado] = useState<'carregando' | 'ok' | 'erro'>('carregando')

  function mudar(aberto: boolean) {
    setOpen(aberto)
    if (!aberto) return
    setEstado('carregando')
    obterTabela()
      .then((t) => { setTabela(t); setEstado(t ? 'ok' : 'erro') })
      .catch(() => setEstado('erro'))
  }

  return (
    <>
      <button
        onClick={() => mudar(true)}
        className="w-8 h-8 flex items-center justify-center rounded-full text-muted-foreground hover:bg-muted transition-colors"
        title="Tabela de alianças"
        aria-label="Tabela de alianças"
      >
        <Gem className="w-4 h-4" />
      </button>
      <Dialog open={open} onOpenChange={mudar}>
        <DialogContent className="max-h-[85dvh] overflow-y-auto">
          <DialogHeader><DialogTitle>Tabela de alianças</DialogTitle></DialogHeader>
          {estado === 'ok' && tabela && <AliancasTabela tabela={tabela} />}
          {estado === 'carregando' && <p className="text-sm text-muted-foreground">Carregando…</p>}
          {estado === 'erro' && <p className="text-sm text-muted-foreground">Não foi possível carregar a tabela.</p>}
        </DialogContent>
      </Dialog>
    </>
  )
}
