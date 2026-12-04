'use client'

import { useEffect, useState } from 'react'
import { observarRetomada, reconciliarAoRetomar } from '@/lib/whatsapp/realtime-retomada'

export type WabUnreadCounts = {
  total: number
  totalConversations: number
  porConversa?: Record<string, number>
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
      if (dados.porConversa) setTotais(dados)
    })
    const retomada = observarRetomada(consulta.atualizar)
    retomada.agendar()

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
      retomada.parar()
      consulta.parar()
      limpar?.()
    }
  }, [ativo])

  return ativo ? totais : null
}
