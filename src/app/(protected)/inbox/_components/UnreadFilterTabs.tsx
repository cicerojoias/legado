'use client'

import { useSearchParams, useRouter, usePathname } from 'next/navigation'
import { cn } from '@/lib/utils'

interface UnreadFilterTabsProps {
  unreadTotal: number
  /** Conversas em "Revisar" (ativação M10). A aba só aparece enquanto houver. */
  revisarTotal?: number
  /** Preço enviado e cliente sem responder (R21). A aba só aparece enquanto houver. */
  retomarTotal?: number
}

export function UnreadFilterTabs({ unreadTotal, revisarTotal = 0, retomarTotal = 0 }: UnreadFilterTabsProps) {
  const searchParams = useSearchParams()
  const router = useRouter()
  const pathname = usePathname()
  const isUnread = searchParams.get('filter') === 'unread'
  const isAguardando = searchParams.get('filter') === 'aguardando'
  const isRevisar = searchParams.get('filter') === 'revisar'
  const isRetomar = searchParams.get('filter') === 'retomar'
  const isTodas = !isUnread && !isAguardando && !isRevisar && !isRetomar

  const setFilter = (filter: 'all' | 'unread' | 'aguardando' | 'revisar' | 'retomar') => {
    const params = new URLSearchParams(searchParams.toString())
    if (filter === 'all') params.delete('filter')
    else params.set('filter', filter)
    const qs = params.toString()
    router.replace(qs ? `${pathname}?${qs}` : pathname)
  }

  return (
    <div className="flex items-center gap-1 px-2 pb-1 border-b shrink-0 overflow-x-auto no-scrollbar whitespace-nowrap [&>button]:shrink-0">
      <button
        onClick={() => setFilter('all')}
        aria-pressed={isTodas}
        className={cn(
          'h-10 px-2 rounded-full text-xs font-medium transition-colors',
          isTodas
            ? 'bg-primary text-primary-foreground'
            : 'text-muted-foreground hover:bg-muted/60'
        )}
      >
        Todas
      </button>
      <button
        onClick={() => setFilter('unread')}
        aria-pressed={isUnread}
        className={cn(
          'h-10 px-2 rounded-full text-xs font-medium transition-colors flex items-center gap-1',
          isUnread
            ? 'bg-primary text-primary-foreground'
            : 'text-muted-foreground hover:bg-muted/60'
        )}
      >
        Não lidas
        {unreadTotal > 0 && (
          <span
            className={cn(
              'min-w-[18px] h-[18px] rounded-full text-[11px] font-bold flex items-center justify-center px-1 leading-none',
              isUnread ? 'bg-white/30 text-white' : 'bg-green-500 text-white'
            )}
          >
            {unreadTotal > 99 ? '99+' : unreadTotal}
          </span>
        )}
      </button>
      <button
        onClick={() => setFilter('aguardando')}
        aria-pressed={isAguardando}
        className={cn(
          'h-10 px-2 rounded-full text-xs font-medium transition-colors',
          isAguardando ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted/60',
        )}
      >
        Aguardando
      </button>
      {(retomarTotal > 0 || isRetomar) && (
        <button
          onClick={() => setFilter('retomar')}
          aria-pressed={isRetomar}
          className={cn(
            'h-10 px-2 rounded-full text-xs font-medium transition-colors flex items-center gap-1',
            isRetomar ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted/60',
          )}
        >
          Retomar
          {retomarTotal > 0 && (
            <span className={cn(
              'min-w-[18px] h-[18px] rounded-full text-[11px] font-bold flex items-center justify-center px-1 leading-none',
              isRetomar ? 'bg-white/30 text-white' : 'bg-[#C79A34] text-white',
            )}>
              {retomarTotal > 99 ? '99+' : retomarTotal}
            </span>
          )}
        </button>
      )}
      {(revisarTotal > 0 || isRevisar) && (
        <button
          onClick={() => setFilter('revisar')}
          aria-pressed={isRevisar}
          className={cn(
            'h-10 px-2 rounded-full text-xs font-medium transition-colors flex items-center gap-1',
            isRevisar ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted/60',
          )}
        >
          Revisar
          {revisarTotal > 0 && (
            <span className={cn(
              'min-w-[18px] h-[18px] rounded-full text-[11px] font-bold flex items-center justify-center px-1 leading-none',
              isRevisar ? 'bg-white/30 text-white' : 'bg-[#C79A34] text-white',
            )}>
              {revisarTotal > 99 ? '99+' : revisarTotal}
            </span>
          )}
        </button>
      )}
    </div>
  )
}
