'use client'

import { useState, type ReactNode } from 'react'
import { Dialog } from 'radix-ui'
import { AlertCircle, AlertTriangle, CircleCheck, CircleX, Clock3, ClockAlert, Send, X, type LucideIcon } from 'lucide-react'
import { toast } from 'sonner'
import { cn } from '@/lib/utils'
import { diaEHora, valorEmReais } from '@/lib/pix/textos'
import type { CobrancaTela, EstadoTela } from '@/lib/pix/tela'
import type { ErroPix, ResultadoPix } from '../actions/pix'
import { PILULA } from './PixPilula'
import { usePix } from './PixContext'

/** Peças comuns às telas do Pix e da ficha. */

export const reais = (centavos: number) => `R$ ${valorEmReais(centavos)}`
export const quando = (iso: string) => diaEHora(new Date(iso))

export const principal = 'flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground disabled:opacity-40'
export const secundario = 'flex min-h-11 w-full items-center justify-center gap-2 whitespace-nowrap rounded-xl px-2 text-sm font-semibold text-primary hover:bg-muted disabled:opacity-40'
export const campo = 'mt-1.5 w-full rounded-xl border bg-card px-3.5 py-2.5 text-base outline-none focus:ring-2 focus:ring-primary/30 disabled:opacity-60'

export const MENSAGENS: Record<ErroPix, string> = {
  NAO_AUTORIZADO: 'Sem permissão para isso',
  CAMPOS_INVALIDOS: 'Confira os dados e tente de novo',
  MUITAS_TENTATIVAS: 'Muitas tentativas. Espere um minuto',
  NAO_ENCONTRADA: 'Cobrança não encontrada. Atualize a tela',
  ERRO_INTERNO: 'Não deu certo. Tente de novo',
  NAO_LIBERADA: 'A cobrança Pix não está liberada nesta conversa',
  JA_ABERTA: 'Já há um Pix aberto para este cliente',
  ID_EM_USO: 'Os dados mudaram. Toque em gerar de novo',
  INCERTO: 'O Mercado Pago não respondeu. Tente de novo: não vai gerar em dobro',
  RECUSADA: 'O Mercado Pago recusou. Confira o e-mail e o valor',
  NAO_PENDENTE: 'A situação deste Pix mudou. Confira antes de enviar',
  VERIFICACAO_PENDENTE: 'O Mercado Pago ainda não confirmou a situação. Tente daqui a pouco',
  FORA_DA_JANELA: 'Passaram 24 h: o cliente precisa escrever de novo',
  JA_ENVIADA: 'Este Pix já foi enviado',
  ENVIANDO: 'Este Pix já está sendo enviado',
  IA_ENVIANDO: 'A IA está respondendo agora. Espere alguns segundos',
  FALHA_META: 'O WhatsApp não aceitou o envio. Tente de novo',
  ENVIO_INCERTO: 'O WhatsApp demorou a responder. Veja na conversa se chegou antes de enviar de novo',
  NAO_CANCELADA: 'Não foi cancelado: a situação mudou no Mercado Pago',
}

export const SITUACAO: Record<EstadoTela, { rotulo: string; curto: string; Icone: LucideIcon; cor: string }> = {
  nao_enviado: { rotulo: 'Pix gerado, ainda não enviado', curto: 'Não enviado', Icone: Send, cor: 'bg-muted text-foreground' },
  envio_incerto: { rotulo: 'Envio sem confirmação', curto: 'Sem confirmação', Icone: AlertTriangle, cor: PILULA.pendente.cor },
  pendente: { rotulo: 'Aguardando pagamento', curto: 'Pendente', Icone: Clock3, cor: PILULA.pendente.cor },
  recebido: { rotulo: 'Pagamento confirmado', curto: 'Recebido', Icone: CircleCheck, cor: PILULA.recebido.cor },
  vencido: { rotulo: 'Pix vencido', curto: 'Vencido', Icone: ClockAlert, cor: 'bg-rose-100 text-rose-800' },
  cancelado: { rotulo: 'Cobrança cancelada', curto: 'Cancelado', Icone: CircleX, cor: 'bg-muted text-muted-foreground' },
  verificar: { rotulo: 'Verificação pendente', curto: 'Verificar', Icone: AlertTriangle, cor: PILULA.pendente.cor },
  conferir: { rotulo: 'Conferir no Mercado Pago', curto: 'Conferir', Icone: AlertTriangle, cor: PILULA.pendente.cor },
  falhou: { rotulo: 'Pix não gerado', curto: 'Não gerado', Icone: AlertCircle, cor: 'bg-muted text-muted-foreground' },
}
export function Situacao({ estado, curto }: { estado: EstadoTela; curto?: boolean }) {
  const s = SITUACAO[estado]
  return (
    <span className={cn('inline-flex h-6 shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2 text-xs font-semibold', s.cor)}>
      <s.Icone className="size-3.5" />{curto ? s.curto : s.rotulo}
    </span>
  )
}

/** Uma ação por vez; a cobrança devolvida atualiza faixa, folha e histórico juntos. */
export function useAcaoPix() {
  const { aplicarCobranca } = usePix()
  const [ocupado, setOcupado] = useState(false)
  async function executar(acao: () => Promise<ResultadoPix>, aoDarCerto?: (c: CobrancaTela) => void): Promise<ResultadoPix | null> {
    if (ocupado) return null
    setOcupado(true)
    try {
      const r = await acao()
      if (r.cobranca) aplicarCobranca(r.cobranca)
      if (r.success) aoDarCerto?.(r.cobranca)
      // Envio que falhou já aparece na própria folha: o aviso flutuante só cobriria os botões.
      else if (!(r.code === 'FALHA_META' && r.cobranca?.envioFalhou) && !(r.code === 'ENVIO_INCERTO' && r.cobranca?.estado === 'envio_incerto')) toast.error(MENSAGENS[r.code])
      return r
    } catch {
      toast.error('Sem conexão. Tente de novo')
      return null
    } finally {
      setOcupado(false)
    }
  }
  return { ocupado, executar }
}

/** Resultado de "Verificar" em palavras. */
export const RESULTADO_DA_CONSULTA: Partial<Record<EstadoTela, string>> = {
  recebido: 'Pagamento confirmado', vencido: 'O Pix venceu sem pagamento', cancelado: 'Este Pix está cancelado',
  pendente: 'Ainda aguardando pagamento', nao_enviado: 'O Pix está pronto para enviar', envio_incerto: 'Ainda sem confirmação do envio', conferir: 'Confira esta cobrança no Mercado Pago', falhou: 'O Pix não foi gerado',
}

/** Folha que sobe de baixo, igual a Ações e Orçamento. */
export function Folha({ fechar, titulo, sub, children, rodape }: {
  fechar: () => void; titulo: string; sub?: string; children: ReactNode; rodape: ReactNode
}) {
  return (
    <Dialog.Root open onOpenChange={(a) => { if (!a) fechar() }}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[70] bg-black/60" />
        <Dialog.Content
          data-folha
          onOpenAutoFocus={(e) => e.preventDefault()}
          aria-describedby={undefined}
          className="fixed bottom-0 left-0 right-0 z-[71] flex max-h-[90dvh] flex-col rounded-t-2xl bg-background shadow-2xl outline-none md:left-auto md:max-w-md"
        >
          <div className="flex shrink-0 justify-center pb-1 pt-3"><div className="h-1 w-10 rounded-full bg-muted-foreground/30" /></div>
          <div className="flex shrink-0 items-center gap-2 border-b px-4 pb-2">
            <div className="min-w-0 flex-1">
              <Dialog.Title className="text-base font-semibold">{titulo}</Dialog.Title>
              {sub && <p className="truncate text-xs text-muted-foreground">{sub}</p>}
            </div>
            <Dialog.Close aria-label="Fechar" className="-mr-2 grid size-10 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-muted"><X className="size-5" /></Dialog.Close>
          </div>
          <div data-corpo className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4">{children}</div>
          <div data-rodape className="shrink-0 space-y-1 border-t bg-background px-4 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-3">{rodape}</div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
