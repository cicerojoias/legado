import { cn } from '@/lib/utils'

const TAMANHOS = { p: 'size-9 text-sm', m: 'size-10 text-sm', g: 'size-12 text-sm', gg: 'size-14 text-lg' }

/** Avatar único do cliente: lista, busca, conversa, esqueleto, encaminhar e ficha. */
export function AvatarContato({ iniciais, tamanho = 'm' }: { iniciais?: string; tamanho?: keyof typeof TAMANHOS }) {
  return (
    <span aria-hidden data-avatar className={cn('grid shrink-0 place-items-center rounded-full bg-primary/20 font-semibold text-primary', TAMANHOS[tamanho])}>
      {iniciais}
    </span>
  )
}
