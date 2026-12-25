'use client'

import { useEffect, useRef, useState } from 'react'
import dynamic from 'next/dynamic'
import { useRouter } from 'next/navigation'
import { ChevronRight } from 'lucide-react'
import { toast } from 'sonner'
import { qrNaTela, useQrPix } from '@/hooks/use-qr-pix'
import { qrEmAberto, semCategoria, type QrTela } from '@/lib/pix/balcao'

const QrPixTela = dynamic(() => import('./qr-pix').then((m) => m.QrPixTela), { ssr: false })

/**
 * A tela aberta mora aqui, fora da lista: quando o QR é pago ele sai da lista do servidor,
 * e a confirmação não pode sumir da frente do cliente. Por isso fica montado mesmo com a lista vazia.
 */
export function FaixasPixBalcao({ itens }: { itens: QrTela[] }) {
  const [tela, setTela] = useState<QrTela | null>(null)
  const anteriores = useRef(itens)
  const avisados = useRef(new Set<string>())

  const avisarPago = (qr: QrTela) => {
    // Com um QR na tela, aviso de outro pagamento confundiria quem está atendendo.
    if (qrNaTela.id !== null || avisados.current.has(qr.id)) return
    avisados.current.add(qr.id)
    toast.success(`Pix de ${emReais(qr)} confirmado e registrado em Hoje.`)
  }

  // Saiu da lista antes de a faixa saber o resultado: pergunta, porque sumir também pode ser cancelamento.
  useEffect(() => {
    const sumiram = anteriores.current.filter((a) => qrEmAberto(a) && !itens.some((i) => i.id === a.id))
    anteriores.current = itens
    if (qrNaTela.id !== null) return
    for (const { id } of sumiram) {
      if (avisados.current.has(id)) continue
      fetch(`/api/pix/balcao/${id}`, { cache: 'no-store' })
        .then((r) => (r.ok && !r.redirected ? r.json() as Promise<{ qr: QrTela }> : null))
        .then((d) => { if (d?.qr.estado === 'pago') avisarPago(d.qr) })
        .catch(() => {})
    }
  }, [itens])

  return (
    <>
      {/* Com a tela aberta, é ela que consulta o próprio QR. */}
      {itens.filter((i) => i.id !== tela?.id).map((i) => <Faixa key={`${i.id}-${i.estado}`} inicial={i} aoAbrir={setTela} aoPagar={avisarPago} />)}
      {tela && <QrPixTela key={tela.id} inicial={tela} aoTrocar={setTela} aoFechar={() => setTela(null)} />}
    </>
  )
}

const emReais = (qr: QrTela) => `R$ ${(qr.valorCentavos / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`

function Faixa({ inicial, aoAbrir, aoPagar }: { inicial: QrTela; aoAbrir: (qr: QrTela) => void; aoPagar: (qr: QrTela) => void }) {
  const router = useRouter()
  const { qr, falha, fim } = useQrPix(inicial)
  const valor = emReais(qr)

  useEffect(() => {
    if (qr.estado === inicial.estado) return
    if (qr.estado === 'pago') aoPagar(qr)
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
