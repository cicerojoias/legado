'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { CheckCircle2, X } from 'lucide-react'
import { toast } from 'sonner'
import { WAB_RETOMADA } from '@/lib/whatsapp/realtime-retomada'
import type { CartaoFinalizar } from '@/lib/whatsapp/sugestao-finalizar'
import { desfazerFinalizacaoAction, finalizarConversaAction } from '../actions/finalizar'
import { abrirFinalizarAction, fecharSugestaoAction } from '../actions/sugestoes'

const ESPERA_SINAL_MS = 500

const ERROS_FINALIZAR: Record<string, string> = {
  SEM_PERMISSAO: 'Só quem está atendendo ou um administrador pode finalizar',
  JA_FINALIZADA: 'Esse atendimento já foi finalizado',
  NAO_ENCONTRADA: 'Conversa não encontrada',
  JA_REABERTA: 'O cliente voltou a escrever, não deu para desfazer',
  PENDENCIA: 'Chegou mensagem do cliente — confira antes de finalizar',
}

/**
 * Sugestão discreta de finalizar atendimento com 1 toque (decisão 9, etapa 8).
 * Nada finaliza sozinho: "Finalizar" chama a mesma ação do menu (com Desfazer) e × fecha para todos.
 */
export function FinalizarSugestaoCard({ conversationId }: { conversationId: string }) {
  const router = useRouter()
  const [cartao, setCartao] = useState<CartaoFinalizar | null>(null)
  const [ocupado, setOcupado] = useState(false)

  useEffect(() => {
    let vivo = true
    let timer: ReturnType<typeof setTimeout> | undefined
    const carregar = () => {
      abrirFinalizarAction(conversationId).then((r) => {
        if (vivo) setCartao(r)
      }).catch(() => {
        if (vivo) setCartao(null)
      })
    }
    const agendar = () => {
      clearTimeout(timer)
      timer = setTimeout(carregar, ESPERA_SINAL_MS)
    }
    const aoMudarConversa = (e: Event) => {
      if ((e as CustomEvent<{ id?: string }>).detail?.id === conversationId) agendar()
    }
    const aoChegarMensagem = (e: Event) => {
      if ((e as CustomEvent<{ conversation_id?: string }>).detail?.conversation_id !== conversationId) return
      setCartao(null)
      agendar()
    }

    carregar()
    window.addEventListener('wab-conversation-update', aoMudarConversa)
    window.addEventListener('wab-new-message', aoChegarMensagem)
    window.addEventListener(WAB_RETOMADA, carregar)
    return () => {
      vivo = false
      clearTimeout(timer)
      window.removeEventListener('wab-conversation-update', aoMudarConversa)
      window.removeEventListener('wab-new-message', aoChegarMensagem)
      window.removeEventListener(WAB_RETOMADA, carregar)
    }
  }, [conversationId])

  async function finalizar() {
    if (!cartao || ocupado) return
    setOcupado(true)
    try {
      const r = await finalizarConversaAction(conversationId)
      if (!r.success) {
        if (r.code === 'PENDENCIA') setCartao(null)
        toast.error(ERROS_FINALIZAR[r.code] ?? 'Não foi possível finalizar')
        return
      }
      setCartao(null)
      router.refresh()
      toast.success('Atendimento finalizado', {
        duration: 10000,
        action: {
          label: 'Desfazer',
          onClick: () => {
            void desfazerFinalizacaoAction(conversationId).then((res) => {
              if (res.success) {
                toast.success('Finalização desfeita')
                router.refresh()
              } else {
                toast.error(ERROS_FINALIZAR[res.code] ?? 'Não foi possível desfazer')
              }
            }).catch(() => toast.error('Não foi possível desfazer'))
          },
        },
      })
    } catch {
      toast.error('Não foi possível finalizar')
    } finally {
      setOcupado(false)
    }
  }

  async function dispensar() {
    if (!cartao || ocupado) return
    setOcupado(true)
    const ok = await fecharSugestaoAction(conversationId, cartao.id).catch(() => false)
    setOcupado(false)
    if (!ok) {
      toast.error('Não foi possível fechar a sugestão')
      return
    }
    setCartao(null)
  }

  if (!cartao) return null

  return (
    <div className="flex items-center gap-2 border-t bg-muted/40 py-1.5 pl-3 pr-1 text-sm">
      <CheckCircle2 className="size-4 shrink-0 text-primary" />
      <p className="min-w-0 flex-1 break-words text-xs leading-snug text-foreground">
        <span className="font-medium">Finalizar?</span> {cartao.motivo}
      </p>
      <button
        onClick={finalizar}
        disabled={ocupado}
        className="min-h-9 shrink-0 rounded-full bg-primary px-3.5 text-xs font-medium text-primary-foreground disabled:opacity-50"
      >
        Finalizar
      </button>
      <button
        onClick={dispensar}
        disabled={ocupado}
        className="grid size-9 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-muted disabled:opacity-50"
        aria-label="Manter conversa aberta"
      >
        <X className="size-4" />
      </button>
    </div>
  )
}
