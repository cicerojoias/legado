'use client'

import { useEffect } from 'react'
import { BATIDA_MS, presencaAtiva } from '@/lib/whatsapp/presenca'

/**
 * T-R2.9: avisa o servidor que esta pessoa está com a conversa aberta e ativa
 * (aba visível, em foco e com interação nos últimos 5 min). Bate a cada 30 s;
 * a validade de 90 s no servidor cobre aba morta/celular em segundo plano.
 */
export function usePresencaChat(conversationId: string) {
  useEffect(() => {
    const url = `/api/whatsapp/conversations/${conversationId}/presenca`
    let ultimaInteracao = Date.now() // abrir a conversa conta como interação
    let presente = false
    let ultimoMove = 0

    const bater = () => {
      void fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{}',
        keepalive: true,
      }).catch(() => {})
    }
    const sair = () => {
      if (!presente) return
      presente = false
      const corpo = JSON.stringify({ saindo: true })
      if (!(navigator.sendBeacon && navigator.sendBeacon(url, new Blob([corpo], { type: 'text/plain' })))) {
        void fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: corpo, keepalive: true }).catch(() => {})
      }
    }
    const avaliar = () => {
      const ativa = presencaAtiva({
        visivel: document.visibilityState === 'visible',
        emFoco: document.hasFocus(),
        ultimaInteracaoMs: ultimaInteracao,
        agoraMs: Date.now(),
      })
      if (ativa) {
        presente = true
        bater()
      } else {
        sair()
      }
    }
    const interagiu = () => {
      const agora = Date.now()
      const voltouDoOcio = agora - ultimaInteracao >= BATIDA_MS
      ultimaInteracao = agora
      if (voltouDoOcio || !presente) avaliar()
    }
    const mover = () => {
      const agora = Date.now()
      if (agora - ultimoMove < 1000) return
      ultimoMove = agora
      interagiu()
    }

    avaliar()
    const timer = setInterval(avaliar, BATIDA_MS)
    const eventos: Array<[keyof WindowEventMap, EventListener]> = [
      ['pointerdown', interagiu], ['keydown', interagiu], ['touchstart', interagiu],
      ['wheel', mover], ['pointermove', mover],
    ]
    eventos.forEach(([e, f]) => window.addEventListener(e, f, { passive: true, capture: true }))
    window.addEventListener('focus', avaliar)
    window.addEventListener('blur', avaliar)
    window.addEventListener('pagehide', sair)
    document.addEventListener('visibilitychange', avaliar)
    // rolagem não borbulha: captura no documento
    document.addEventListener('scroll', mover, { passive: true, capture: true })

    return () => {
      clearInterval(timer)
      eventos.forEach(([e, f]) => window.removeEventListener(e, f, { capture: true }))
      window.removeEventListener('focus', avaliar)
      window.removeEventListener('blur', avaliar)
      window.removeEventListener('pagehide', sair)
      document.removeEventListener('visibilitychange', avaliar)
      document.removeEventListener('scroll', mover, { capture: true })
      sair()
    }
  }, [conversationId])
}
