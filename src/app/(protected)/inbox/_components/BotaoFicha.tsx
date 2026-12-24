'use client'

import { BellOff, ChevronRight, StickyNote } from 'lucide-react'
import { iniciaisDoContato, nomeDoContato, telefoneOuUsuario, temNome } from '@/lib/whatsapp/contato'
import { AvatarContato } from './AvatarContato'
import { usePix } from './PixContext'

/** Avatar e nome do cabeçalho num botão só, visível, que abre a ficha. `finalizado`: quem finalizou o atendimento. */
export function BotaoFicha({ silenciada, finalizado }: { silenciada: boolean; finalizado: string | null }) {
  const { contato, notas, abrirFicha } = usePix()
  const nome = nomeDoContato(contato)
  return (
    <button
      type="button"
      data-abrir-ficha
      onClick={() => abrirFicha()}
      aria-haspopup="dialog"
      aria-label={`Ver ficha de ${nome}`}
      className="flex h-11 min-w-0 flex-1 items-center gap-1.5 rounded-xl border border-[#DEDACE] bg-card pl-1 pr-1 text-left transition-colors min-[360px]:gap-2 min-[360px]:pr-2 hover:bg-muted/40 focus-visible:ring-2 focus-visible:ring-primary/40 active:bg-muted"
    >
      <AvatarContato iniciais={iniciaisDoContato(contato)} tamanho="p" />
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5 text-[15px] font-semibold leading-5">
          <span className="truncate" title={nome}>{nome}</span>
          {finalizado && <span className="hidden shrink-0 rounded-full bg-primary/10 px-1.5 text-[11px] font-medium leading-4 text-primary min-[360px]:inline" title={finalizado}>Finalizado</span>}
          {silenciada && <BellOff className="size-3.5 shrink-0 text-muted-foreground" aria-label="Avisos silenciados" />}
          {notas.length > 0 && (
            <span data-notas className="hidden shrink-0 items-center gap-0.5 text-xs font-medium text-amber-700 min-[360px]:flex" title="Anotações internas">
              <StickyNote className="size-3.5" />{notas.length}
            </span>
          )}
        </span>
        <span className="flex h-4 items-center gap-1 text-xs text-muted-foreground min-[360px]:gap-1.5">
          <span className="flex shrink-0 items-center font-semibold text-primary">Ver ficha<ChevronRight className="size-3.5" /></span>
          {finalizado && <span className="truncate text-[11px] font-medium text-primary min-[360px]:hidden" title={finalizado}>Finalizado</span>}
          {temNome(contato) && <span data-telefone className="hidden truncate min-[360px]:inline">{telefoneOuUsuario(contato)}</span>}
        </span>
      </span>
    </button>
  )
}
