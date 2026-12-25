'use client'

import { useEffect, useState } from 'react'
import dynamic from 'next/dynamic'
import { useRouter } from 'next/navigation'
import { ChevronRight } from 'lucide-react'
import { toast } from 'sonner'
import { qrNaTela, useQrPix } from '@/hooks/use-qr-pix'
import { qrEmAberto, semCategoria, type QrTela } from '@/lib/pix/balcao'

const QrPixTela = dynamic(() => import('./qr-pix').then((m) => m.QrPixTela), { ssr: false })

export function CartaoPixBalcao({ inicial }: { inicial: QrTela }) {
  const [tela, setTela] = useState<QrTela | null>(null)
  return (
    <>
      {/* Com a tela aberta, é ela que consulta. */}
      {!tela && <Cartao inicial={inicial} aoAbrir={setTela} />}
      {tela && <QrPixTela key={tela.id} inicial={tela} aoTrocar={setTela} aoFechar={() => setTela(null)} />}
    </>
  )
}

function Cartao({ inicial, aoAbrir }: { inicial: QrTela; aoAbrir: (qr: QrTela) => void }) {
  const router = useRouter()
  const { qr, falha, fim } = useQrPix(inicial)
  const valor = `R$ ${(qr.valorCentavos / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`

  useEffect(() => {
    if (qr.estado === inicial.estado) return
    if (qr.estado === 'pago' && qrNaTela.id === null) toast.success(`Pix de ${valor} confirmado e registrado em Hoje.`)
    if (!qrEmAberto(qr)) router.refresh()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [qr.estado])

  if (!qrEmAberto(qr) && qr.estado !== 'conferir') return null
  return (
    <button
      type="button"
      onClick={() => aoAbrir({ ...qr, restanteMs: qr.estado === 'aguardando' ? Math.max(1, fim - Date.now()) : qr.restanteMs })}
      className="mx-4 mt-3 flex min-h-14 items-center justify-between gap-3 rounded-2xl bg-[#FFE2C4] px-4 py-2.5 text-left text-[#6f3300] active:scale-[0.98] transition-transform"
    >
      <span className="min-w-0">
        <span className="block font-semibold">{qr.estado === 'conferir' ? 'Conferir Pix' : 'QR aberto'} · {valor}</span>
        <span className="block truncate text-sm">
          {qr.estado === 'conferir' ? 'Valor ou situação diferente do esperado' : falha ? 'Sem confirmação no momento' : `Aguardando pagamento · ${semCategoria(qr.descricao)}`}
        </span>
      </span>
      <span className="flex shrink-0 items-center font-semibold">Abrir<ChevronRight className="h-4 w-4" /></span>
    </button>
  )
}
