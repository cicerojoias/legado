'use client'

import { useEffect, useRef, useState } from 'react'
import { qrEmAberto, type QrTela } from '@/lib/pix/balcao'

const INTERVALO_MS = 3_000

/** `rede`: aparelho sem conexão. `provedor`: o Mercado Pago não respondeu. `sessao`: precisa entrar de novo. */
export type FalhaQr = 'rede' | 'provedor' | 'sessao' | null

/** QR aberto em tela cheia neste aparelho: aviso de outro pagamento por cima dele levaria a entregar a peça errada. */
export const qrNaTela = { id: null as string | null }

/** Acompanha um QR em aberto. Para no resultado final e com o app em segundo plano; ao voltar, consulta na hora. */
export function useQrPix(inicial: QrTela) {
  const [qr, setQr] = useState(inicial)
  const [falha, setFalha] = useState<FalhaQr>(null)
  // Hora do aparelho em que a duração recebida termina.
  const [fim, setFim] = useState(() => Date.now() + inicial.restanteMs)
  const estado = useRef(inicial.estado)

  const aplicar = (novo: QrTela) => {
    estado.current = novo.estado
    setQr(novo)
    setFim(Date.now() + novo.restanteMs)
  }

  useEffect(() => {
    let vivo = true, timer: ReturnType<typeof setTimeout> | undefined, consultando = false
    const agendar = () => { clearTimeout(timer); if (vivo && qrEmAberto({ estado: estado.current }) && !document.hidden) timer = setTimeout(consultar, INTERVALO_MS) }
    async function consultar() {
      if (consultando || !vivo || !qrEmAberto({ estado: estado.current })) return
      consultando = true
      try {
        const r = await fetch(`/api/pix/balcao/${inicial.id}`, { cache: 'no-store', signal: AbortSignal.timeout(20_000) })
        if (!vivo) return
        if (r.redirected || r.status === 403) setFalha('sessao')
        else if (!r.ok) setFalha('provedor')
        else {
          const d = await r.json() as { qr: QrTela; respondeu: boolean }
          // Cancelada na tela durante a consulta: a resposta atrasada não reabre.
          if (vivo && qrEmAberto({ estado: estado.current })) { aplicar(d.qr); setFalha(d.respondeu ? null : 'provedor') }
        }
      } catch {
        if (vivo) setFalha('rede')
      } finally {
        consultando = false
        agendar()
      }
    }
    const aoVoltar = () => { if (document.hidden) clearTimeout(timer); else void consultar() }
    const semRede = () => setFalha('rede')
    document.addEventListener('visibilitychange', aoVoltar)
    window.addEventListener('online', consultar)
    window.addEventListener('offline', semRede)
    agendar()
    return () => {
      vivo = false
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', aoVoltar)
      window.removeEventListener('online', consultar)
      window.removeEventListener('offline', semRede)
    }
    // Um QR por montagem: quem troca de cobrança troca a `key`.
  }, [inicial.id])

  return { qr, falha, fim, aplicar }
}
