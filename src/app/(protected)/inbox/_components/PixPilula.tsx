import { CircleCheck, Clock3 } from 'lucide-react'
import { cn } from '@/lib/utils'
import { valorEmReais } from '@/lib/pix/textos'

export const PILULA = {
  recebido: { rotulo: 'Pix recebido', outro: 'Pix pendente', Icone: CircleCheck, cor: 'bg-[#E4F3E7] text-[#206743]' },
  pendente: { rotulo: 'Pix pendente', outro: 'Pix recebido', Icone: Clock3, cor: 'bg-[#FFE2C4] text-[#8A3F00]' },
}

/** Mesma medida para recebido e pendente: o `::after` invisível reserva a largura do outro rótulo. */
export function PixPilula({ estado, valorCentavos }: { estado: keyof typeof PILULA; valorCentavos: number }) {
  const { rotulo, outro, Icone, cor } = PILULA[estado]
  const valor = `R$ ${valorEmReais(valorCentavos)}`
  return (
    <span data-pilula={estado} className={cn('inline-flex h-6 shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2 text-xs font-semibold tabular-nums', cor)}>
      <Icone className="size-3.5 shrink-0" />
      <span data-valor data-outro={`${outro} · ${valor}`} className="inline-grid after:invisible after:h-0 after:overflow-hidden after:content-[attr(data-outro)]">{rotulo} · {valor}</span>
    </span>
  )
}
