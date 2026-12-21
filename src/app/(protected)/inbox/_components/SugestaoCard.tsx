'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { Loader2, Sparkles, ThumbsDown, ThumbsUp, X } from 'lucide-react'
import { toast } from 'sonner'
import type { WaMessage } from '@prisma/client'
import { cn } from '@/lib/utils'
import { WAB_RETOMADA } from '@/lib/whatsapp/realtime-retomada'
import { rotuloAtencaoIa, tipoAtencaoPorAssunto } from '@/lib/whatsapp/atencao-ia-texto'
import type { EstadoSugestao } from '@/lib/whatsapp/sugestoes'
import { abrirSugestaoAction, avaliarSugestaoAction, fecharSugestaoAction, pedirSugestaoAction } from '../actions/sugestoes'
import { useInsertText } from './InsertTextContext'

/**
 * Sugestão da IA (M14), acima da caixa de mensagem. Nada vai ao cliente por aqui: "Usar" só coloca o texto na caixa.
 * `wa_sugestoes` não chega pelo tempo real; o sinal é a mudança na conversa, e o cartão é buscado no servidor.
 */

const ESPERA_SINAL_MS = 500
const CONFERIR_GERANDO_MS = 5000
const CONFERIR_CARTAO_MS = 60_000

const ERROS: Record<string, string> = {
  teto: 'A IA chegou ao limite do mês. Ela volta no dia 1º.',
  sem_mensagem: 'Não há mensagem do cliente esperando resposta.',
  audio: 'O áudio ainda está virando texto. Tente de novo em 1 minuto.',
  limite: 'Você já pediu 20 sugestões nesta hora. Tente mais tarde.',
  desligada: 'As sugestões da IA estão desligadas.',
}

export function SugestaoCard({ conversationId }: { conversationId: string }) {
  const { requestInsert, sugestaoUsada } = useInsertText()
  const [estado, setEstado] = useState<EstadoSugestao | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const pedidoRef = useRef(0)
  const ligadaRef = useRef(false)
  const pediRef = useRef(false)

  const buscar = useCallback(async () => {
    const pedido = ++pedidoRef.current
    const r = await abrirSugestaoAction(conversationId, document.visibilityState === 'visible').catch(() => null)
    if (!r || pedido !== pedidoRef.current) return
    ligadaRef.current = r.ligada
    setEstado(r)
    if (pediRef.current && !r.gerando) {
      pediRef.current = false
      if (r.semResposta) toast.info('A IA acha que essa mensagem não precisa de resposta.')
    }
  }, [conversationId])

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined
    // Desligada: só volta a perguntar ao retomar o app, sem uma consulta por mudança na conversa.
    const agendar = () => {
      if (!ligadaRef.current) return
      clearTimeout(timer)
      timer = setTimeout(() => void buscar(), ESPERA_SINAL_MS)
    }
    const aoMudarConversa = (e: Event) => {
      if ((e as CustomEvent<{ id?: string }>).detail?.id === conversationId) agendar()
    }
    // Mensagem nova, de qualquer lado: o cartão some na hora e o servidor diz se ainda vale.
    const aoChegarMensagem = (e: Event) => {
      if ((e as CustomEvent<WaMessage>).detail?.conversation_id !== conversationId || !ligadaRef.current) return
      pedidoRef.current++
      setEstado((s) => s && { ...s, cartao: null, podeSugerir: false, semResposta: false })
      agendar()
    }
    const aoMudarMensagem = (e: Event) => {
      const m = (e as CustomEvent<WaMessage>).detail
      if (m?.conversation_id === conversationId && (m.status === 'failed' || m.type === 'audio')) agendar()
    }
    const aoRetomar = () => void buscar()

    void buscar()
    window.addEventListener('wab-conversation-update', aoMudarConversa)
    window.addEventListener('wab-new-message', aoChegarMensagem)
    window.addEventListener('wab-message-update', aoMudarMensagem)
    window.addEventListener(WAB_RETOMADA, aoRetomar)
    return () => {
      clearTimeout(timer)
      window.removeEventListener('wab-conversation-update', aoMudarConversa)
      window.removeEventListener('wab-new-message', aoChegarMensagem)
      window.removeEventListener('wab-message-update', aoMudarMensagem)
      window.removeEventListener(WAB_RETOMADA, aoRetomar)
    }
  }, [conversationId, buscar])

  const gerando = estado?.gerando === true
  // Reserva para quando o sinal do tempo real não chega. O servidor encerra "gerando" sozinho depois de 90 s.
  useEffect(() => {
    if (!gerando) return
    const timer = setInterval(() => void buscar(), CONFERIR_GERANDO_MS)
    return () => clearInterval(timer)
  }, [gerando, buscar])

  // Chat aberto e parado: sem isto, "abertos até as 17h" seguiria na tela depois de a loja fechar.
  const temTexto = estado?.cartao?.acao === 'responder' && estado.cartao.id !== sugestaoUsada
  useEffect(() => {
    if (!temTexto) return
    const timer = setInterval(() => { if (document.visibilityState === 'visible') void buscar() }, CONFERIR_CARTAO_MS)
    return () => clearInterval(timer)
  }, [temTexto, buscar])

  async function sugerir() {
    if (ocupado) return
    setOcupado(true)
    const r = await pedirSugestaoAction(conversationId).catch(() => ({ ok: false as const, erro: 'falha' }))
    setOcupado(false)
    if (!r.ok) {
      toast.error(ERROS[r.erro] ?? 'Não foi possível pedir a sugestão. Tente de novo.')
      return
    }
    pediRef.current = true
    pedidoRef.current++
    setEstado((s) => s && { ...s, gerando: true, cartao: null, podeSugerir: false })
  }

  async function avaliar(nota: 'boa' | 'ruim') {
    const cartao = estado?.cartao
    if (!cartao || ocupado) return
    const nova = cartao.avaliacao === nota ? null : nota
    const pintar = (avaliacao: 'boa' | 'ruim' | null) =>
      setEstado((s) => s?.cartao?.id === cartao.id ? { ...s, cartao: { ...s.cartao, avaliacao } } : s)
    setOcupado(true)
    pintar(nova)
    const ok = await avaliarSugestaoAction(conversationId, cartao.id, nova).catch(() => false)
    setOcupado(false)
    if (ok === 'erro_ja_contado') {
      pintar(cartao.avaliacao)
      toast.error('Esta sugestão já contou como erro. Para trocar, desfaça o 👎 em até 15 s.')
    } else if (!ok) {
      pintar(cartao.avaliacao)
      toast.error('Não foi possível guardar sua avaliação.')
    }
  }

  async function fechar() {
    const cartao = estado?.cartao
    if (!cartao || ocupado) return
    setOcupado(true)
    const ok = await fecharSugestaoAction(conversationId, cartao.id).catch(() => false)
    setOcupado(false)
    if (!ok) { toast.error('Não foi possível fechar a sugestão.'); return }
    pedidoRef.current++
    setEstado((s) => s && { ...s, cartao: null, podeSugerir: true })
  }

  function usar() {
    const cartao = estado?.cartao
    if (!cartao) return
    requestInsert(cartao.texto, { id: cartao.id, cotacaoCentavos: cartao.cotacaoCentavos })
  }

  if (!estado?.ligada) return null
  const cartao = estado.cartao?.id === sugestaoUsada ? null : estado.cartao

  if (!cartao) {
    if (!estado.gerando && !estado.podeSugerir) return null
    return (
      <div className="flex justify-end border-t bg-background px-3 py-1">
        {estado.gerando ? (
          <span role="status" className="flex min-h-10 items-center gap-2 px-2 text-xs text-muted-foreground">
            <Loader2 className="size-4 animate-spin" /> Preparando sugestão…
          </span>
        ) : (
          <button
            onClick={sugerir}
            disabled={ocupado}
            className="flex min-h-10 items-center gap-1.5 rounded-full px-3 text-xs font-medium text-primary hover:bg-muted disabled:opacity-50"
          >
            <Sparkles className="size-4" /> Sugerir agora
          </button>
        )}
      </div>
    )
  }

  const botaoFechar = (
    <button
      onClick={fechar}
      disabled={ocupado}
      className="grid size-10 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-muted disabled:opacity-50"
      aria-label="Fechar sugestão para todos"
    >
      <X className="size-4" />
    </button>
  )

  if (cartao.acao === 'acionar') {
    const tipo = tipoAtencaoPorAssunto(cartao.assunto)
    const orcamento = tipo === 'orcamento'
    return (
      <div className={cn('flex items-center gap-2 border-t py-1 pl-3 pr-1 text-sm', orcamento ? 'bg-[#C79A34]/12' : 'bg-amber-50/70')}>
        <Sparkles className={cn('size-4 shrink-0', orcamento ? 'text-[#9A741B]' : 'text-amber-600')} />
        <p className="min-w-0 flex-1 break-words py-1.5">
          <span className="font-medium">{rotuloAtencaoIa(tipo)}{cartao.motivo ? ':' : ''}</span> {cartao.motivo}
        </p>
        {estado.podeSugerir && (
          <button onClick={sugerir} disabled={ocupado} className="min-h-10 shrink-0 px-2 text-xs font-medium text-primary disabled:opacity-50">
            Sugerir agora
          </button>
        )}
        {botaoFechar}
      </div>
    )
  }

  const notas = [
    { nota: 'boa' as const, Icone: ThumbsUp, rotulo: 'Sugestão boa' },
    { nota: 'ruim' as const, Icone: ThumbsDown, rotulo: 'Sugestão ruim' },
  ]
  return (
    <div className="border-t bg-primary/5 pb-2 pl-3 pr-1 text-sm">
      <div className="flex items-center gap-2">
        <Sparkles className="size-4 shrink-0 text-primary" />
        <p className="flex-1 text-xs font-medium text-primary">Sugestão da IA. O cliente ainda não recebeu nada.</p>
        {botaoFechar}
      </div>
      <p className="max-h-32 overflow-y-auto whitespace-pre-wrap break-words pr-2 leading-relaxed">{cartao.texto}</p>
      <div className="mt-2 flex items-center gap-1">
        <button onClick={usar} className="min-h-10 rounded-full bg-primary px-5 text-sm font-medium text-primary-foreground">
          Usar
        </button>
        <span className="ml-auto" />
        {notas.map(({ nota, Icone, rotulo }) => (
          <button
            key={nota}
            onClick={() => avaliar(nota)}
            disabled={ocupado}
            aria-label={rotulo}
            aria-pressed={cartao.avaliacao === nota}
            className={cn('grid size-10 place-items-center rounded-full text-muted-foreground hover:bg-muted',
              cartao.avaliacao === nota && 'bg-primary/15 text-primary')}
          >
            <Icone className="size-4" />
          </button>
        ))}
      </div>
    </div>
  )
}
