'use client'

import { useEffect, useState } from 'react'
import { observarRetomada, reconciliarAoRetomar } from '@/lib/whatsapp/realtime-retomada'

export type WabUnreadCounts = {
  total: number
  totalConversations: number
  porConversa?: Record<string, number>
  /** Conversas "Aguardando": número do ícone do app (etapa 9). */
  aguardando?: number
  /** Conversas no filtro "Revisar" (ativação M10); some da tela quando chega a zero. */
  revisar?: number
  /** Conversas no filtro "Retomar" (R21): preço enviado, sem resposta, janela fechando. */
  retomar?: string[]
}

/** Número no ícone do app instalado, onde o aparelho aceita (iPhone, computador; Android usa as notificações). */
function atualizarIcone(n: number | undefined) {
  if (n === undefined || typeof navigator === 'undefined') return
  const nav = navigator as Navigator & { setAppBadge?: (n: number) => Promise<void>; clearAppBadge?: () => Promise<void> }
  const pedido = n > 0 ? nav.setAppBadge?.(n) : nav.clearAppBadge?.()
  pedido?.catch(() => {})
}

/**
 * Totais de mensagens e conversas não lidas do WhatsApp, em tempo real.
 * Só roda para quem vê o inbox (`ativo`). O cliente Supabase é carregado sob demanda,
 * depois da tela pronta, para não pesar em todas as telas (P1).
 */
export function useWabUnreadTotal(ativo: boolean) {
  const [totais, setTotais] = useState<WabUnreadCounts | null>(null)

  useEffect(() => {
    if (!ativo) return
    let cancelado = false
    let limpar: (() => void) | undefined

    const consulta = reconciliarAoRetomar(async (signal) => {
      const resposta = await fetch('/api/whatsapp/unread-count', { cache: 'no-store', signal })
      if (!resposta.ok) throw new Error('Contador indisponível')
      return await resposta.json() as WabUnreadCounts
    }, (dados) => {
      // O servidor devolve somente os totais se a consulta falhar. Preserva a última leitura válida.
      if (dados.porConversa) {
        setTotais(dados)
        atualizarIcone(dados.aguardando)
      }
    })
    const retomada = observarRetomada(consulta.atualizar)
    retomada.agendar()
    // Selo mudou numa conversa (resposta, Finalizar, "Não precisa"): o número do ícone muda junto.
    // O evento vem do Realtime do Inbox, quando ele está aberto.
    const aoMudarConversa = (e: Event) => {
      const linha = (e as CustomEvent<{ aguardando_desde?: unknown; revisar?: unknown }>).detail
      if (linha?.aguardando_desde !== undefined || linha?.revisar !== undefined) retomada.agendar()
    }
    window.addEventListener('wab-conversation-update', aoMudarConversa)

    import('@/lib/supabase/client').then(({ createClient }) => {
      if (cancelado) return
      const supabase = createClient()
      // RLS garante que só recebemos eventos das próprias rows (userId = auth.uid())
      const channel = supabase
        .channel('wab-unread-total')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'wa_conversation_reads' }, retomada.agendar)
        .subscribe((status) => {
          if (status === 'SUBSCRIBED') retomada.agendar()
        })
      limpar = () => { supabase.removeChannel(channel) }
    })

    return () => {
      cancelado = true
      window.removeEventListener('wab-conversation-update', aoMudarConversa)
      retomada.parar()
      consulta.parar()
      limpar?.()
    }
  }, [ativo])

  return ativo ? totais : null
}
