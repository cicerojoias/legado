'use client'

import { useEffect, useMemo, useRef, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import qrcode from 'qrcode-generator'
import { toast } from 'sonner'
import { Check, Loader2, X } from 'lucide-react'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { cancelarQrAction, entendiQrAction, novoQrAction, type ErroQr } from '@/app/(protected)/hoje/pix-actions'
import { useVoltarFecha } from '@/app/(protected)/inbox/_components/useVoltarFecha'
import { qrNaTela, useQrPix, type FalhaQr } from '@/hooks/use-qr-pix'
import { qrEmAberto, semCategoria, type QrTela } from '@/lib/pix/balcao'
import { cn } from '@/lib/utils'

/** QR Pix do balcão em tela cheia, virada para o cliente. Muda sozinha quando o provedor confirma. */

export const reais = (centavos: number) => (centavos / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2 })

export const MENSAGEM_ERRO_QR: Record<ErroQr, string> = {
  NAO_AUTORIZADO: 'Sua sessão terminou. Entre de novo no app.',
  CAMPOS_INVALIDOS: 'Confira o valor e a descrição.',
  MUITAS_TENTATIVAS: 'Muitas tentativas. Espere um minuto.',
  NAO_LIBERADA: 'A cobrança com QR Code não está liberada para você.',
  NAO_ENCONTRADA: 'Cobrança não encontrada.',
  INCERTO: 'O Mercado Pago demorou a responder. Toque de novo para tentar.',
  RECUSADA: 'O Mercado Pago não aceitou esta cobrança. Confira o valor.',
  ENCERRADA: 'Esta cobrança já foi encerrada. Veja em Hoje se ela foi paga antes de cobrar de novo.',
  NAO_CANCELADA: 'Não deu para cancelar. O cliente pode estar pagando agora.',
  ERRO_INTERNO: 'Algo deu errado. Tente de novo.',
}

const AVISO: Record<Exclude<FalhaQr, null>, [string, string]> = {
  rede: ['Sem internet.', 'Não dá para confirmar agora. Espere a conexão voltar antes de entregar.'],
  provedor: ['O Mercado Pago não respondeu.', 'Vou continuar tentando. Espere a confirmação antes de entregar.'],
  sessao: ['Sua sessão terminou.', 'Entre de novo no app para ver a confirmação. Não entregue antes.'],
}

const BOTAO = 'w-full min-h-12 rounded-2xl border border-border bg-card px-4 font-semibold active:scale-[0.98] transition-transform disabled:opacity-60'
const PRINCIPAL = 'w-full min-h-14 rounded-2xl bg-primary px-4 text-lg font-bold text-primary-foreground active:scale-[0.98] transition-transform disabled:opacity-60'

/** Desenhado no aparelho: o código nunca vai para serviço de imagem. Preto no branco, com a margem que os leitores pedem. */
function DesenhoQr({ codigo, menor }: { codigo: string; menor: boolean }) {
  const { lado, caminho } = useMemo(() => {
    const q = qrcode(0, 'M')
    q.addData(codigo)
    q.make()
    const n = q.getModuleCount()
    let d = ''
    for (let l = 0; l < n; l++) for (let c = 0; c < n; c++) if (q.isDark(l, c)) d += `M${c + 4} ${l + 4}h1v1h-1z`
    return { lado: n + 8, caminho: d }
  }, [codigo])
  return (
    <svg data-qr={codigo} role="img" aria-label="QR Code do Pix" viewBox={`0 0 ${lado} ${lado}`} shapeRendering="crispEdges" className={cn('aspect-square shrink-0', menor ? 'w-[min(100%,36dvh,22rem)]' : 'w-[min(100%,42dvh,22rem)]')}>
      <rect width={lado} height={lado} fill="#fff" />
      <path d={caminho} fill="#000" />
    </svg>
  )
}

/** Evita que a tela apague com o cliente lendo. Sem suporte, segue sem. */
function useTelaAcesa(ligada: boolean) {
  useEffect(() => {
    if (!ligada || !('wakeLock' in navigator)) return
    let trava: WakeLockSentinel | null = null, vivo = true
    const pedir = () => {
      if (document.hidden) return
      navigator.wakeLock.request('screen').then((t) => { if (vivo) trava = t; else void t.release() }).catch(() => {})
    }
    pedir()
    document.addEventListener('visibilitychange', pedir)
    return () => { vivo = false; document.removeEventListener('visibilitychange', pedir); trava?.release().catch(() => {}) }
  }, [ligada])
}

function Relogio({ fim }: { fim: number }) {
  const [agora, setAgora] = useState(() => Date.now())
  useEffect(() => { const t = setInterval(() => setAgora(Date.now()), 500); return () => clearInterval(t) }, [])
  const s = Math.max(0, Math.ceil((fim - agora) / 1000))
  return <span className="tabular-nums">{Math.floor(s / 60)}:{String(s % 60).padStart(2, '0')}</span>
}

type Props = {
  inicial: QrTela
  /** `aberto`: fechou com o QR ainda valendo. `refazer`: volta ao formulário com os dados. `fim`: terminou. */
  aoFechar: (motivo: 'aberto' | 'refazer' | 'fim') => void
  aoTrocar: (novo: QrTela) => void
  aoPagar?: () => void
  aoNova?: () => void
}

export function QrPixTela({ inicial, aoFechar, aoTrocar, aoPagar, aoNova }: Props) {
  const router = useRouter()
  const { qr, falha, fim, aplicar } = useQrPix(inicial)
  const [perguntando, setPerguntando] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const [ocupado, iniciar] = useTransition()
  const novoId = useRef<string | null>(null)
  const emAberto = qrEmAberto(qr)
  useTelaAcesa(emAberto)

  const fechar = () => { aoFechar(emAberto ? 'aberto' : 'fim'); router.refresh() }
  useVoltarFecha(true, fechar)

  useEffect(() => {
    qrNaTela.id = inicial.id
    toast.dismiss()
    return () => { if (qrNaTela.id === inicial.id) qrNaTela.id = null }
  }, [inicial.id])

  const pago = qr.estado === 'pago'
  useEffect(() => {
    if (!pago) return
    navigator.vibrate?.(200)
    aoPagar?.()
    router.refresh()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pago])

  const cancelar = () => iniciar(async () => {
    setErro(null)
    const r = await cancelarQrAction(qr.id).catch(() => ({ success: false as const, code: 'ERRO_INTERNO' as const, qr: undefined }))
    setPerguntando(false)
    if (r.success) { aoFechar('refazer'); router.refresh(); return }
    if (r.qr) aplicar(r.qr)
    if (!r.qr || qrEmAberto(r.qr)) setErro(MENSAGEM_ERRO_QR[r.code])
  })
  const refazer = () => iniciar(async () => {
    setErro(null)
    novoId.current ??= crypto.randomUUID()
    const r = await novoQrAction(novoId.current, qr.id).catch(() => ({ success: false as const, code: 'INCERTO' as const }))
    if (r.success) { aoTrocar(r.qr); return }
    if (r.code !== 'INCERTO') novoId.current = null
    setErro(MENSAGEM_ERRO_QR[r.code])
  })
  const entendi = () => iniciar(async () => { await entendiQrAction(qr.id).catch(() => {}); fechar() })

  const valor = <p className="text-[2.75rem] font-bold leading-none tracking-tight tabular-nums">R$ {reais(qr.valorCentavos)}</p>
  const alerta = erro && <p role="alert" className="w-full rounded-xl bg-rose-50 px-4 py-3 text-left text-sm font-medium text-rose-800">{erro}</p>

  return (
    <Dialog open onOpenChange={(aberto) => { if (!aberto) fechar() }}>
      <DialogContent
        showCloseButton={false}
        onInteractOutside={(e) => e.preventDefault()}
        className={cn(
          'inset-0 flex h-dvh w-full max-w-none translate-x-0 translate-y-0 flex-col items-center gap-3 overflow-y-auto rounded-none border-0 p-5 text-center',
          'pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1.25rem,env(safe-area-inset-bottom))]',
          'md:inset-auto md:top-1/2 md:left-1/2 md:h-auto md:min-h-[38rem] md:max-h-[95dvh] md:max-w-md md:-translate-x-1/2 md:-translate-y-1/2 md:rounded-3xl',
          emAberto ? 'bg-white' : pago ? 'bg-primary text-primary-foreground' : 'bg-background',
        )}
      >
        {emAberto && (
          <>
            <div className="flex w-full items-center justify-between">
              <DialogTitle className="text-base font-semibold text-primary">Cícero Joias</DialogTitle>
              <button type="button" onClick={fechar} aria-label="Fechar" className="-mr-2 flex h-11 w-11 items-center justify-center text-primary"><X className="h-6 w-6" /></button>
            </div>
            {valor}
            {qr.codigo ? (
              <>
                <DialogDescription className="text-[15px]">Abra o app do seu banco e leia o código</DialogDescription>
                <DesenhoQr codigo={qr.codigo} menor={falha !== null || perguntando} />
              </>
            ) : (
              <DialogDescription className="flex flex-1 flex-col items-center justify-center gap-4 text-base text-foreground">
                <Loader2 className="h-10 w-10 animate-spin text-primary" />
                {qr.restanteMs > 0 ? 'Preparando o código…' : 'O tempo acabou. Conferindo se o pagamento entrou…'}
              </DialogDescription>
            )}
            <div aria-live="polite" className="w-full">
              {falha ? (
                <p className="rounded-xl bg-[#FFE2C4] px-4 py-3 text-left text-[15px] text-[#6f3300]"><b>{AVISO[falha][0]}</b> {AVISO[falha][1]}</p>
              ) : qr.codigo && (
                <p className="flex items-center justify-center gap-2.5 text-lg font-semibold text-primary">
                  <span className="h-3 w-3 rounded-full bg-accent motion-safe:animate-pulse" />Aguardando pagamento
                </p>
              )}
            </div>
            {qr.codigo && !falha && <p className="text-[15px] text-muted-foreground">Vale por <Relogio fim={fim} /></p>}
            <div className="mt-auto grid w-full gap-2.5 pt-1">
              {alerta}
              {perguntando ? (
                <>
                  <p className="text-[15px] font-medium">Cancelar esta cobrança?</p>
                  <div className="grid grid-cols-2 gap-2.5">
                    <button type="button" className={BOTAO} disabled={ocupado} onClick={() => setPerguntando(false)}>Não</button>
                    <button type="button" className={cn(BOTAO, 'border-0 bg-destructive text-white')} disabled={ocupado} onClick={cancelar}>{ocupado ? 'Cancelando…' : 'Sim, cancelar'}</button>
                  </div>
                </>
              ) : <button type="button" className={BOTAO} onClick={() => { setErro(null); setPerguntando(true) }}>Cancelar cobrança</button>}
            </div>
          </>
        )}

        {pago && (
          <>
            <div className="my-auto grid justify-items-center gap-4 py-2">
              <span className="grid h-24 w-24 place-items-center rounded-full bg-accent text-primary"><Check className="h-14 w-14" strokeWidth={3} /></span>
              <DialogTitle className="text-[1.75rem] leading-tight font-bold">Pagamento confirmado</DialogTitle>
              {valor}
              <DialogDescription className="text-base text-primary-foreground/80">{semCategoria(qr.descricao)}</DialogDescription>
              {qr.lancado && <p className="rounded-xl bg-white/12 px-4 py-3 font-semibold">Já registrado em Hoje. Não precisa anotar.</p>}
            </div>
            <div className="grid w-full gap-2.5">
              <button type="button" className={cn(PRINCIPAL, 'bg-background text-primary')} onClick={fechar}>Pronto</button>
              {aoNova && <button type="button" className={cn(BOTAO, 'border-white/40 bg-transparent')} onClick={() => { aoNova(); router.refresh() }}>Nova cobrança</button>}
            </div>
          </>
        )}

        {!emAberto && !pago && (
          <>
            <div className="my-auto grid justify-items-center gap-4 py-2">
              <DialogTitle className="text-[1.75rem] leading-tight font-bold">
                {qr.estado === 'vencido' ? 'O QR venceu' : qr.estado === 'cancelado' ? 'Cobrança cancelada' : qr.estado === 'falhou' ? 'A cobrança não foi criada' : 'Confira antes de entregar'}
              </DialogTitle>
              {valor}
              {qr.estado === 'conferir'
                ? <DialogDescription className="rounded-xl bg-[#FFE2C4] px-4 py-3 text-left text-[15px] text-[#6f3300]">O Mercado Pago respondeu com um valor ou uma situação diferente do esperado. {qr.lancado ? 'O lançamento em Hoje continua lá.' : 'Nada foi registrado.'} Chame o Cícero ou o Richard para conferir.</DialogDescription>
                : <DialogDescription className="text-base">Nenhum pagamento foi recebido e nada foi registrado.</DialogDescription>}
            </div>
            <div className="grid w-full gap-2.5">
              {alerta}
              {qr.estado === 'vencido' && <button type="button" className={PRINCIPAL} disabled={ocupado} onClick={refazer}>{ocupado ? 'Gerando…' : 'Gerar novo QR'}</button>}
              {qr.estado === 'conferir'
                ? <button type="button" className={PRINCIPAL} disabled={ocupado} onClick={entendi}>Entendi</button>
                : <button type="button" className={BOTAO} disabled={ocupado} onClick={() => { aoFechar('refazer'); router.refresh() }}>Voltar</button>}
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}
