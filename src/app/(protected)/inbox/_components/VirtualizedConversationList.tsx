'use client'

import { useEffect, useState, useRef, useCallback } from 'react'
import { useVirtualizer } from '@tanstack/react-virtual'
import { ConversationItem } from './ConversationItem'
import { ehMensagemPix } from '@/lib/pix/textos'
import type { ConversationWithPreview } from './types'

interface VirtualizedConversationListProps {
  conversations: ConversationWithPreview[]
  activeId?: string
  userId?: string
  filterAguardando?: boolean
  filterRevisar?: boolean
  filterRetomar?: boolean
  filterTagId?: string
  query?: string
}

function cursorDaPagina(conversas: ConversationWithPreview[]) {
  const ultima = conversas.findLast((c) => c.last_message_at)
  return ultima?.last_message_at ? new Date(ultima.last_message_at).toISOString() : null
}

/**
 * Renderiza lista de conversas com virtualização via @tanstack/react-virtual
 * e suporte a paginação cursor-based sob rolagem (Scroll Infinito).
 */
export function VirtualizedConversationList({
  conversations, activeId, userId, filterAguardando, filterRevisar, filterRetomar, filterTagId, query,
}: VirtualizedConversationListProps) {
  const [loadedConversations, setLoadedConversations] = useState<ConversationWithPreview[]>(conversations)
  const [hasMore, setHasMore] = useState(conversations.length === 50)
  const [isLoadingMore, setIsLoadingMore] = useState(false)
  const loadMoreRef = useRef(false)
  const cursorRef = useRef(cursorDaPagina(conversations))
  const [scrollElement, setScrollElement] = useState<HTMLElement | null>(null)
  const loadedRef = useRef(loadedConversations)
  loadedRef.current = loadedConversations

  // Ouvir eventos realtime client-side e atualizar estado interno localmente
  useEffect(() => {
    const consultas = new Set<string>()
    const timersDestaques = new Map<string, ReturnType<typeof setTimeout>>()
    const aguardandoAtual = new Map<string, boolean>()
    let ativo = true

    const atualizarDestaques = (id: string) => {
      const anterior = timersDestaques.get(id)
      if (anterior) clearTimeout(anterior)
      timersDestaques.set(id, setTimeout(() => {
        timersDestaques.delete(id)
        if (!ativo) return
        void fetch(`/api/whatsapp/conversations?conversationId=${id}`, { cache: 'no-store' })
          .then(async (res) => res.ok ? await res.json() as { conversations: ConversationWithPreview[] } : null)
          .then((data) => {
            const fetched = data?.conversations[0]
            if (!ativo || !fetched) return
            setLoadedConversations((prev) => {
              const index = prev.findIndex((c) => c.id === id)
              if (index < 0) return prev
              const atual = prev[index].atencaoIa ?? null
              const nova = fetched.atencaoIa ?? null
              const pix = fetched.pix ?? null
              if (atual?.tipo === nova?.tipo && atual?.motivo === nova?.motivo
                && JSON.stringify(prev[index].pix ?? null) === JSON.stringify(pix)) return prev
              const updatedList = [...prev]
              updatedList[index] = { ...updatedList[index], atencaoIa: nova, pix }
              return updatedList
            })
          })
          .catch(() => {})
      }, 400))
    }

    const buscarAguardando = (id: string) => {
      if (consultas.has(id)) return
      consultas.add(id)
      const query = new URLSearchParams({ conversationId: id })
      void fetch(`/api/whatsapp/conversations?${query}`)
        .then(async (res) => res.ok ? await res.json() as { conversations: ConversationWithPreview[] } : null)
        .then((data) => {
          const conversa = data?.conversations[0]
          if (!ativo || !conversa?.aguardando_desde || aguardandoAtual.get(id) === false) return
          if (filterTagId && !conversa.conversation_tags.some((tag) => tag.tagId === filterTagId)) return
          setLoadedConversations((prev) => {
            if (prev.some((c) => c.id === id)) return prev
            return [...prev, conversa].sort((a, b) =>
              (b.last_message_at ? new Date(b.last_message_at).getTime() : 0)
              - (a.last_message_at ? new Date(a.last_message_at).getTime() : 0),
            )
          })
        })
        .catch(() => {})
        .finally(() => consultas.delete(id))
    }

    const handleNewMessage = async (e: Event) => {
      const customEvent = e as CustomEvent<ConversationWithPreview['messages'][number]>
      const newMsg = customEvent.detail
      if (!newMsg) return
      if (ehMensagemPix(newMsg)) atualizarDestaques(newMsg.conversation_id)
      if (filterAguardando && newMsg.direction === 'inbound'
          && !loadedRef.current.some((c) => c.id === newMsg.conversation_id)) {
        buscarAguardando(newMsg.conversation_id)
      }

      setLoadedConversations((prev) => {
        const index = prev.findIndex((c) => c.id === newMsg.conversation_id)
        if (index >= 0) {
          const updated = [...prev]
          const conv = { ...updated[index] }
          conv.last_message_at = newMsg.timestamp
          // A confirmação automática não esconde a pergunta que o cliente deixou.
          if (newMsg.automatica !== 'pix_confirmado') conv.messages = [newMsg]
          // Mensagem nova do cliente ou resposta humana invalida o destaque anterior até nova análise
          if (newMsg.direction === 'inbound' || (!newMsg.forwarded && newMsg.sent_by && newMsg.sent_by !== 'ai')) {
            conv.atencaoIa = null
          }
          updated[index] = conv
          return updated.sort((a, b) => {
            const dateA = a.last_message_at ? new Date(a.last_message_at).getTime() : 0
            const dateB = b.last_message_at ? new Date(b.last_message_at).getTime() : 0
            return dateB - dateA
          })
        } else {
          if (filterAguardando || filterRevisar || filterRetomar) return prev
          // Conversa totalmente nova ou fora do Top 50 carregado inicialmente. Busca dados completos da API.
          fetch(`/api/whatsapp/conversations?conversationId=${newMsg.conversation_id}`)
            .then((res) => {
              if (res.ok) return res.json()
            })
            .then((data) => {
              const fetchedConv = data?.conversations?.[0]
              if (fetchedConv) {
                setLoadedConversations((current) => {
                  if (current.some((c) => c.id === fetchedConv.id)) return current
                  const updated = [fetchedConv, ...current]
                  return updated.sort((a, b) => {
                    const dateA = a.last_message_at ? new Date(a.last_message_at).getTime() : 0
                    const dateB = b.last_message_at ? new Date(b.last_message_at).getTime() : 0
                    return dateB - dateA
                  })
                })
              }
            })
            .catch((err) => console.error('[VirtualizedConversationList] Erro ao buscar nova conversa:', err))
          return prev
        }
      })
    }

    const handleMessageUpdate = (e: Event) => {
      const customEvent = e as CustomEvent<Pick<ConversationWithPreview['messages'][number], 'id' | 'conversation_id' | 'status' | 'reaction' | 'type' | 'content' | 'mediaUrl'>>
      const updated = customEvent.detail
      if (!updated) return

      setLoadedConversations((prev) => {
        const index = prev.findIndex((c) => c.id === updated.conversation_id)
        if (index >= 0) {
          const updatedList = [...prev]
          const conv = { ...updatedList[index] }
          const lastMsg = conv.messages[0]
          if (lastMsg && lastMsg.id === updated.id) {
            conv.messages = [{
              ...lastMsg,
              status: updated.status,
              reaction: updated.reaction,
              type: updated.type,
              content: updated.content,
              mediaUrl: updated.mediaUrl
            }]
            updatedList[index] = conv
            // "Pix pendente" só aparece depois que a Meta aceita o código.
            if (updated.status === 'failed' || (ehMensagemPix(lastMsg) && lastMsg.status !== updated.status)) atualizarDestaques(updated.conversation_id)
            return updatedList
          }
        }
        return prev
      })
    }

    const handleConversationUpdate = (e: Event) => {
      const customEvent = e as CustomEvent<Partial<ConversationWithPreview> & Pick<ConversationWithPreview, 'id'>>
      const updatedConv = customEvent.detail
      if (!updatedConv) return
      if (filterAguardando && updatedConv.aguardando_desde !== undefined) {
        const pendente = Boolean(updatedConv.aguardando_desde)
        aguardandoAtual.set(updatedConv.id, pendente)
        if (pendente && !loadedRef.current.some((c) => c.id === updatedConv.id)) buscarAguardando(updatedConv.id)
      }

      setLoadedConversations((prev) => {
        const index = prev.findIndex((c) => c.id === updatedConv.id)
        if ((filterAguardando && updatedConv.aguardando_desde === null) || (filterRevisar && updatedConv.revisar === false)) {
          return index < 0 ? prev : prev.filter((c) => c.id !== updatedConv.id)
        }
        if (index >= 0) {
          const atual = prev[index]
          const updatedList = [...prev]
          const resolveu =
            updatedConv.status === 'resolved'
            || (updatedConv.nao_precisa_em !== undefined && String(updatedConv.nao_precisa_em ?? '') !== String(atual.nao_precisa_em ?? ''))
            || (updatedConv.finalizada_em !== undefined && String(updatedConv.finalizada_em ?? '') !== String(atual.finalizada_em ?? ''))
          const analiseTerminou = Boolean(atual.analisar_em) && updatedConv.analisar_em === null
          const updatedMudou = updatedConv.updated_at !== undefined && atual.updated_at !== undefined
            && new Date(updatedConv.updated_at).getTime() !== new Date(atual.updated_at).getTime()
          if (resolveu) {
            updatedList[index] = { ...atual, ...updatedConv, atencaoIa: null }
            if (atual.pix && updatedMudou) atualizarDestaques(updatedConv.id)
          } else {
            updatedList[index] = { ...atual, ...updatedConv }
            if (analiseTerminou || ((atual.atencaoIa || atual.pix) && updatedMudou)) {
              atualizarDestaques(updatedConv.id)
            }
          }
          return updatedList
        }
        return prev
      })
    }

    const handleConversationReadUpdate = (e: Event) => {
      const customEvent = e as CustomEvent<{ conversationId: string; unreadCount: number; userId: string }>
      const updatedRead = customEvent.detail
      if (!updatedRead) return

      // Apenas atualiza se for correspondente ao usuário logado
      if (userId && updatedRead.userId !== userId) return

      setLoadedConversations((prev) => {
        const index = prev.findIndex((c) => c.id === updatedRead.conversationId)
        if (index >= 0) {
          const updatedList = [...prev]
          updatedList[index] = {
            ...updatedList[index],
            unreadCount: updatedRead.unreadCount,
          }
          return updatedList
        }
        return prev
      })
    }

    window.addEventListener('wab-new-message', handleNewMessage)
    window.addEventListener('wab-message-update', handleMessageUpdate)
    window.addEventListener('wab-conversation-update', handleConversationUpdate)
    window.addEventListener('wab-conversation-read-update', handleConversationReadUpdate)

    return () => {
      ativo = false
      for (const timer of timersDestaques.values()) clearTimeout(timer)
      timersDestaques.clear()
      window.removeEventListener('wab-new-message', handleNewMessage)
      window.removeEventListener('wab-message-update', handleMessageUpdate)
      window.removeEventListener('wab-conversation-update', handleConversationUpdate)
      window.removeEventListener('wab-conversation-read-update', handleConversationReadUpdate)
    }
  }, [userId, filterAguardando, filterRevisar, filterRetomar, filterTagId])

  useEffect(() => {
    const el = document.getElementById('conversation-list-scroll')
    if (el) {
      setScrollElement(el)
    }
  }, [])

  const virtualizer = useVirtualizer({
    count: loadedConversations.length + (hasMore || isLoadingMore ? 1 : 0),
    getScrollElement: () => scrollElement,
    estimateSize: () => 76, // h-19 de ConversationItem
    overscan: 5,            // renderiza 5 itens extras acima/abaixo do viewport
  })

  // Sincroniza e mescla a lista de conversas vinda do servidor
  // (preserva itens já carregados no cliente e atualiza propriedades em tempo real)
  useEffect(() => {
    setLoadedConversations((prev) => {
      if (conversations.length === 0) return []

      const newMap = new Map(conversations.map((c) => [c.id, c]))

      // Atualiza os itens existentes
      const updatedPrev = prev.map((c) => {
        if (newMap.has(c.id)) {
          return newMap.get(c.id)!
        }
        return c
      })

      // Identifica itens totalmente novos no início da lista
      const prevIds = new Set(prev.map((c) => c.id))
      const brandNew = conversations.filter((c) => !prevIds.has(c.id))

      const merged = [...brandNew, ...updatedPrev]

      // Reordena por data da última mensagem decrescente
      return merged.sort((a, b) => {
        const dateA = a.last_message_at ? new Date(a.last_message_at).getTime() : 0
        const dateB = b.last_message_at ? new Date(b.last_message_at).getTime() : 0
        return dateB - dateA
      })
    })

    if (conversations.length < 50) {
      setHasMore(false)
    } else {
      setHasMore(true)
    }
    cursorRef.current = cursorDaPagina(conversations)
  }, [conversations])

  // Busca a próxima página de conversas
  const loadMore = useCallback(async () => {
    if (isLoadingMore || !hasMore || loadMoreRef.current) return
    loadMoreRef.current = true
    setIsLoadingMore(true)

    try {
      const cursor = cursorRef.current
      if (!cursor) {
        setHasMore(false)
        return
      }

      const before = encodeURIComponent(cursor)
      const searchParams = new URLSearchParams(window.location.search)
      const filter = searchParams.get('filter') ?? ''
      const tag = searchParams.get('tag') ?? ''
      const status = searchParams.get('status') ?? 'all' // Inbox padrão exibe open e resolved, usamos 'all'

      const res = await fetch(
        `/api/whatsapp/conversations?status=${status}&filter=${filter}&tag=${tag}&before=${before}&limit=50`
      )

      if (!res.ok) throw new Error('Falha ao buscar mais conversas')

      const data = await res.json()
      const newConvs: ConversationWithPreview[] = data.conversations ?? []

      if (newConvs.length === 0) {
        setHasMore(false)
      } else {
        cursorRef.current = cursorDaPagina(newConvs)
        setLoadedConversations((prev) => {
          const existingIds = new Set(prev.map((c) => c.id))
          const unique = newConvs.filter((c) => !existingIds.has(c.id))
          return [...prev, ...unique]
        })
        setHasMore(newConvs.length === 50)
      }
    } catch (err) {
      console.error('[VirtualizedConversationList] Erro no loadMore:', err)
    } finally {
      setIsLoadingMore(false)
      loadMoreRef.current = false
    }
  }, [hasMore, isLoadingMore])

  // Monitora a rolagem e ativa loadMore ao chegar perto do fim da lista
  const virtualItems = virtualizer.getVirtualItems()
  const lastItem = virtualItems[virtualItems.length - 1]

  useEffect(() => {
    if (
      lastItem &&
      lastItem.index >= loadedConversations.length - 2 &&
      hasMore &&
      !isLoadingMore
    ) {
      void loadMore()
    }
  }, [lastItem, loadedConversations.length, hasMore, isLoadingMore, loadMore])

  // Scrolla para o item ativo quando activeId muda
  useEffect(() => {
    if (!activeId) return
    const idx = loadedConversations.findIndex((c) => c.id === activeId)
    if (idx >= 0) {
      virtualizer.scrollToIndex(idx, { align: 'center' })
    }
  }, [activeId, loadedConversations]) // eslint-disable-line react-hooks/exhaustive-deps

  if ((filterAguardando || filterRevisar) && loadedConversations.length === 0 && !hasMore) {
    return (
      <p className="px-8 py-16 text-center text-sm text-muted-foreground">
        {filterRevisar ? 'Nenhuma conversa para revisar.' : 'Nenhuma conversa aguardando resposta.'}
      </p>
    )
  }

  return (
    <div className="divide-y divide-border/50">
      {/* Container interno com altura total virtual */}
      <div className="relative w-full" style={{ height: `${virtualizer.getTotalSize()}px` }}>
        <div
          className="absolute top-0 left-0 w-full"
          style={{
            transform: `translateY(${virtualizer.getVirtualItems()[0]?.start ?? 0}px)`,
          }}
        >
          {virtualizer.getVirtualItems().map((virtualItem) => {
            const isLoader = virtualItem.index === loadedConversations.length

            if (isLoader) {
              return (
                <div
                  key="loader-item"
                  data-index={virtualItem.index}
                  ref={virtualizer.measureElement}
                  className="flex items-center justify-center py-4 text-muted-foreground text-xs bg-muted/10 border-t border-b"
                >
                  <div className="w-4 h-4 border-2 border-primary/30 border-t-primary rounded-full animate-spin mr-2" />
                  Carregando mais conversas...
                </div>
              )
            }

            const conv = loadedConversations[virtualItem.index]
            if (!conv) return null

            return (
              <div
                key={conv.id}
                data-index={virtualItem.index}
                ref={virtualizer.measureElement}
              >
                <ConversationItem
                  conversation={conv}
                  isActive={conv.id === activeId}
                  query={query}
                />
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}
