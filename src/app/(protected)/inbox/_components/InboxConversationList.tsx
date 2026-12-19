'use client'

import { useEffect, useRef, useState } from 'react'
import { usePathname, useSearchParams } from 'next/navigation'
import { reconciliarAoRetomar, WAB_RETOMADA } from '@/lib/whatsapp/realtime-retomada'
import { useWabUnread } from '@/components/navigation/wab-unread-provider'
import { VirtualizedConversationList } from './VirtualizedConversationList'
import type { ConversationWithPreview } from './types'

const DEFAULT_KEY = 'all-notag'
const EVENTOS_DA_LISTA = [
  'wab-new-message', 'wab-message-update', 'wab-conversation-update', 'wab-conversation-read-update',
]

interface ListaAtualizada {
  conversations: ConversationWithPreview[]
  revisao: number
}

interface InboxConversationListProps {
  initialConversations: ConversationWithPreview[]
  userId: string
}

/**
 * Lista de conversas client-side: como vive no layout (que não recebe searchParams),
 * os filtros (não lidas / tag) são buscados na API. A lista padrão vem do servidor.
 */
export function InboxConversationList({ initialConversations, userId }: InboxConversationListProps) {
  const searchParams = useSearchParams()
  const pathname = usePathname()
  const filterUnread = searchParams.get('filter') === 'unread'
  const contadores = useWabUnread()
  const porConversa = contadores?.porConversa
  const idsNaoLidas = filterUnread && porConversa ? Object.keys(porConversa).sort().join(',') : ''
  const filterAguardando = searchParams.get('filter') === 'aguardando'
  const filterRevisar = searchParams.get('filter') === 'revisar'
  const filterRetomar = searchParams.get('filter') === 'retomar'
  // A lista Retomar é calculada no servidor: muda quando os ids do contador mudam
  const idsRetomar = filterRetomar ? (contadores?.retomar ?? []).join(',') : ''
  const filterTagId = searchParams.get('tag') ?? ''
  const filter = filterRetomar ? 'retomar' : filterRevisar ? 'revisar' : filterAguardando ? 'aguardando' : filterUnread ? 'unread' : 'all'
  const key = `${filter}-${filterTagId || 'notag'}`
  const activeId = pathname.startsWith('/inbox/') ? pathname.split('/')[2] : undefined

  const [lists, setLists] = useState<Record<string, ListaAtualizada>>({})
  const [errorKey, setErrorKey] = useState<string | null>(null)
  const skipInitialFetch = useRef(key === DEFAULT_KEY)
  const listaVazia = useRef(false)

  useEffect(() => {
    const isFiltered = filterUnread || filterRevisar || filterRetomar || (!!filterTagId && !filterAguardando)
    const qs = new URLSearchParams({ status: 'all', limit: isFiltered ? '1000' : '50' })
    if (filterUnread) qs.set('filter', 'unread')
    if (filterAguardando) qs.set('filter', 'aguardando')
    if (filterRevisar) qs.set('filter', 'revisar')
    if (filterRetomar) qs.set('filter', 'retomar')
    if (filterTagId) qs.set('tag', filterTagId)

    const consulta = reconciliarAoRetomar(async (signal) => {
      const resposta = await fetch(`/api/whatsapp/conversations?${qs}`, { cache: 'no-store', signal })
      if (!resposta.ok) throw new Error(`HTTP ${resposta.status}`)
      return await resposta.json() as { conversations: ConversationWithPreview[] }
    }, ({ conversations }) => {
      setErrorKey(null)
      setLists((prev) => ({
        ...prev,
        [key]: { conversations, revisao: (prev[key]?.revisao ?? 0) + 1 },
      }))
    }, () => setErrorKey(key))

    function aoReceberMudanca() {
      if (listaVazia.current) {
        void consulta.atualizar()
      } else {
        consulta.mudouDuranteConsulta()
      }
    }

    // A lista padrão já veio do servidor; a retomada repõe o que não chegou pelo WebSocket.
    if (skipInitialFetch.current) skipInitialFetch.current = false
    else void consulta.atualizar()
    window.addEventListener(WAB_RETOMADA, consulta.atualizar)
    for (const evento of EVENTOS_DA_LISTA) {
      window.addEventListener(evento, aoReceberMudanca)
    }

    return () => {
      consulta.parar()
      window.removeEventListener(WAB_RETOMADA, consulta.atualizar)
      for (const evento of EVENTOS_DA_LISTA) {
        window.removeEventListener(evento, aoReceberMudanca)
      }
    }
  }, [key, filterUnread, filterTagId, filterAguardando, filterRevisar, filterRetomar, idsNaoLidas, idsRetomar])

  const lista = lists[key]
  const conversations = lista?.conversations ?? (key === DEFAULT_KEY ? initialConversations : null)
  listaVazia.current = conversations?.length === 0
  const loadError = errorKey === key

  if (!conversations) {
    return loadError
      ? <p className="py-12 text-center text-sm text-muted-foreground">Erro ao carregar conversas.</p>
      : <ConversationListSkeleton />
  }

  if (conversations.length === 0 && filterRevisar) {
    return <p className="py-12 text-center text-sm text-muted-foreground">Nenhuma conversa para revisar.</p>
  }

  if (conversations.length === 0 && filterRetomar) {
    return <p className="py-12 text-center text-sm text-muted-foreground">Nenhum cliente para retomar agora.</p>
  }

  if (conversations.length === 0 && !filterAguardando) {
    return (
      <div className="flex flex-col items-center justify-center h-full text-muted-foreground text-sm px-8 text-center gap-2 py-16">
        <p className="text-2xl">{filterUnread || filterTagId ? '🔍' : '💬'}</p>
        <p className="font-medium">
          {filterUnread
            ? 'Nenhuma mensagem não lida'
            : filterTagId
            ? 'Nenhuma conversa com essa tag'
            : 'Nenhuma conversa ainda'}
        </p>
        <p className="text-xs">
          {filterUnread
            ? 'Você está em dia com todas as conversas.'
            : filterTagId
            ? 'Aplique esta tag em conversas para filtrá-las aqui.'
            : 'As mensagens recebidas no WhatsApp aparecerão aqui.'}
        </p>
      </div>
    )
  }

  return (
    <VirtualizedConversationList
      key={`${key}:${lista?.revisao ?? 0}`}
      conversations={conversations}
      activeId={activeId}
      userId={userId}
      filterAguardando={filterAguardando}
      filterRevisar={filterRevisar}
      filterRetomar={filterRetomar}
      filterTagId={filterTagId}
      query={searchParams.toString()}
    />
  )
}

export function ConversationListSkeleton() {
  return (
    <div className="space-y-0 divide-y">
      {Array.from({ length: 6 }).map((_, i) => (
        <div key={i} className="flex items-center gap-3 px-4 py-3">
          <div className="w-12 h-12 rounded-full bg-muted animate-pulse shrink-0" />
          <div className="flex-1 space-y-2">
            <div className="h-3 bg-muted animate-pulse rounded w-32" />
            <div className="h-3 bg-muted animate-pulse rounded w-48" />
          </div>
        </div>
      ))}
    </div>
  )
}
