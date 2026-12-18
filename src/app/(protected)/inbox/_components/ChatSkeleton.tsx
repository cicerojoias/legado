'use client'

import { useEffect, useSyncExternalStore } from 'react'
import { ArrowLeft } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { perfHas, perfMark } from '@/lib/client-perf'
import { getPendingChatPreview } from './chat-preview'

const noopSubscribe = () => () => {}

const BUBBLES = [
  { side: 'left', w: 'w-40' },
  { side: 'right', w: 'w-56' },
  { side: 'left', w: 'w-64' },
  { side: 'left', w: 'w-32' },
  { side: 'right', w: 'w-48' },
  { side: 'right', w: 'w-28' },
  { side: 'left', w: 'w-52' },
] as const

/**
 * Esqueleto do chat exibido no instante do clique. Mostra nome/iniciais do contato
 * (já conhecidos pela lista) para a transição parecer o WhatsApp nativo.
 */
export function ChatSkeleton() {
  const router = useRouter()
  // Snapshot do servidor é null: o HTML inicial não diverge na hidratação
  const preview = useSyncExternalStore(noopSubscribe, getPendingChatPreview, () => null)

  useEffect(() => {
    if (perfHas('chat-open')) perfMark('chat-open', 'abrir chat (clique → esqueleto)')
  }, [])

  return (
    <div className="flex-1 flex flex-col overflow-clip min-h-0">
      <div className="flex flex-wrap items-center gap-x-1 px-1 pt-1.5 md:px-3 border-b bg-card shrink-0">
        <button
          onClick={() => router.back()}
          className="md:hidden size-10 grid place-items-center text-muted-foreground"
          aria-label="Voltar"
        >
          <ArrowLeft className="w-5 h-5" />
        </button>
        <div className="size-9 mr-2 rounded-full bg-primary/20 hidden lg:flex items-center justify-center text-primary font-semibold text-sm shrink-0">
          {preview?.initials}
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex h-5 items-center font-semibold text-sm">
            {preview ? (
              <span className="truncate">{preview.name}</span>
            ) : (
              <div className="h-3.5 w-36 bg-muted animate-pulse rounded" />
            )}
          </div>
          <div className="flex h-4 items-center">
            <div className="h-2.5 w-24 rounded bg-muted animate-pulse" />
          </div>
        </div>
        <div className="size-10 grid place-items-center">
          <div className="size-4 rounded-full bg-muted animate-pulse" />
        </div>
        <div className="size-10 grid place-items-center">
          <div className="size-4 rounded-full bg-muted animate-pulse" />
        </div>
        <div className="flex h-10 w-full items-center justify-between px-1">
          <div className="h-3 w-32 rounded bg-muted animate-pulse" />
          <div className="h-3 w-10 rounded bg-muted animate-pulse" />
        </div>
      </div>

      <div className="flex-1 min-h-0 overflow-hidden px-4 py-4 flex flex-col justify-end gap-2">
        {BUBBLES.map((b, i) => (
          <div key={i} className={b.side === 'right' ? 'flex justify-end' : 'flex justify-start'}>
            <div
              className={`h-9 ${b.w} rounded-2xl animate-pulse ${b.side === 'right' ? 'bg-primary/15' : 'bg-muted'}`}
            />
          </div>
        ))}
      </div>

      <div className="border-t bg-background px-2 py-2 shrink-0">
        <div className="h-[42px] rounded-2xl bg-muted/60 border" />
      </div>
    </div>
  )
}
