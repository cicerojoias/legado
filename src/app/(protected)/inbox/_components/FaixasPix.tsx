'use client'

import type { WaMessage } from '@prisma/client'
import { AlertCircle, ChevronRight, FileClock, Loader2, Pencil } from 'lucide-react'
import { toast } from 'sonner'
import { cn } from '@/lib/utils'
import { emailNoTexto } from '@/lib/pix/pedido'
import { valorEmReais } from '@/lib/pix/textos'
import type { CobrancaTela, EstadoTela } from '@/lib/pix/tela'
import { entendiPixAction, verificarPixAction } from '../actions/pix'
import { usePix } from './PixContext'
import { quando, RESULTADO_DA_CONSULTA, SITUACAO, useAcaoPix } from './pix-ui'

/** Faixa acima da caixa de mensagem. Continua à vista depois das 24 h. */

const COR: Partial<Record<EstadoTela, { fundo: string; tinta: string }>> = {
  pendente: { fundo: 'bg-[#FFF4E8]', tinta: 'text-[#8A3F00]' },
  envio_incerto: { fundo: 'bg-[#FFF4E8]', tinta: 'text-[#8A3F00]' },
  recebido: { fundo: 'bg-[#E4F3E7]', tinta: 'text-[#206743]' },
  verificar: { fundo: 'bg-[#FFF4E8]', tinta: 'text-[#8A3F00]' },
  conferir: { fundo: 'bg-[#FFF4E8]', tinta: 'text-[#8A3F00]' },
}
const NEUTRA = { fundo: 'bg-muted/40', tinta: 'text-foreground' }
const acao = 'flex min-h-10 shrink-0 items-center justify-center rounded-full bg-primary px-4 text-xs font-semibold text-primary-foreground disabled:opacity-50'
/** Com mais do que isto, a faixa mostra só a primeira e "Ver mais". */
const MAX_NA_FAIXA = 2
/** O relógio do aparelho pode estar adiantado em relação ao da Meta. */
const FOLGA_MS = 2 * 60_000

export function FaixasPix({ mensagens }: { mensagens: WaMessage[] }) {
  const { faixa, rascunho, dados, abrirFicha, abrirPainel } = usePix()
  const preparo = rascunho && dados?.podeCobrar ? rascunho : null
  const total = faixa.length + (preparo ? 1 : 0)
  if (total === 0) return null

  // E-mail respondido pelo cliente depois do pedido: só sugestão, quem confirma é o atendente.
  const sugerido = preparo && mensagens.findLast((m) => m.direction === 'inbound' && m.type === 'text'
    && new Date(m.timestamp).getTime() > preparo.desde - FOLGA_MS && emailNoTexto(m.content))
  const email = sugerido ? emailNoTexto(sugerido.content) : null
  const recolhida = total > MAX_NA_FAIXA
  const visiveis = recolhida ? faixa.slice(0, 1) : faixa

  return (
    <div data-faixas className="shrink-0">
      {visiveis.map((c) => <Faixa key={c.id} c={c} />)}
      {preparo && (!recolhida || visiveis.length === 0) && (
        <div data-faixa="rascunho" className={cn('flex items-center gap-1 border-t py-1 pr-2', NEUTRA.fundo)}>
          <button type="button" onClick={() => abrirPainel({ tipo: 'cobrar', base: preparo })} className="flex min-h-10 min-w-0 flex-1 items-center gap-2 pl-3 text-left">
            <Pencil className="size-4 shrink-0 text-muted-foreground" />
            <span className="min-w-0 flex-1 leading-tight">
              <span className="block truncate text-[13px] font-semibold">Cobrança em preparo</span>
              <span className="flex min-w-0 flex-wrap items-center gap-x-1.5 text-xs text-muted-foreground">
                <span data-valor className="shrink-0 font-semibold tabular-nums text-foreground">R$ {valorEmReais(preparo.valorCentavos)}</span>
                <span className="min-w-0 truncate">{email ?? 'falta o e-mail'}</span>
              </span>
            </span>
          </button>
          <button type="button" onClick={() => abrirPainel({ tipo: 'cobrar', base: { ...preparo, email: email ?? undefined } })} className={acao}>{email ? 'Usar e-mail' : 'Continuar'}</button>
        </div>
      )}
      {recolhida && (
        <button type="button" onClick={() => abrirFicha('pix')} className="flex min-h-10 w-full items-center gap-2 border-t bg-muted/40 px-3 text-left text-xs font-semibold text-primary">
          <FileClock className="size-4" /> Ver mais {total - 1} cobranças <ChevronRight className="ml-auto size-4" />
        </button>
      )}
    </div>
  )
}

function Faixa({ c }: { c: CobrancaTela }) {
  const { conversationId, abrirPainel } = usePix()
  const { ocupado, executar } = useAcaoPix()
  const s = SITUACAO[c.estado]
  const { fundo, tinta } = c.envioFalhou ? { ...NEUTRA, tinta: 'text-destructive' } : COR[c.estado] ?? NEUTRA
  const Icone = c.envioFalhou ? AlertCircle : s.Icone
  const titulo = c.enviando ? 'Enviando o Pix…' : c.envioFalhou ? 'O Pix não foi enviado' : c.estado === 'nao_enviado' ? 'Pix ainda não enviado' : s.rotulo
  const detalhe = c.estado === 'recebido' ? c.pagoEm && quando(c.pagoEm)
    : [c.servico, c.estado === 'pendente' && c.expiraEm && `até ${quando(c.expiraEm)}`].filter(Boolean).join(' · ')
  const abrir = () => abrirPainel({ tipo: 'cobranca', id: c.id })
  const girando = <Loader2 className="size-4 animate-spin" />

  return (
    <div data-faixa={c.estado} className={cn('flex items-center gap-1 border-t py-1 pr-2', fundo)}>
      <button type="button" onClick={abrir} className="flex min-h-10 min-w-0 flex-1 items-center gap-2 pl-3 text-left">
        <Icone className={cn('size-4 shrink-0', tinta)} />
        <span className="min-w-0 flex-1 leading-tight">
          <span className="flex items-baseline justify-between gap-2 text-[13px] font-semibold">
            <span className="truncate">{titulo}</span>
            {c.estado === 'pendente' && <span data-valor className="shrink-0 tabular-nums">R$ {valorEmReais(c.valorCentavos)}</span>}
          </span>
          <span className="flex min-w-0 flex-wrap items-center gap-x-1.5 text-xs text-muted-foreground">
            {c.estado !== 'pendente' && <span data-valor className="shrink-0 font-semibold tabular-nums text-foreground">R$ {valorEmReais(c.valorCentavos)}</span>}
            {detalhe && <span className="min-w-0 truncate">{detalhe}</span>}
            {c.estado === 'recebido' && c.lancado && <span data-lancado className="shrink-0 font-medium text-foreground">Já em Hoje</span>}
            {c.estado === 'recebido' && <span className="shrink-0 font-medium text-primary underline underline-offset-2">Ver detalhes</span>}
          </span>
        </span>
        {c.estado === 'pendente' && <ChevronRight className="size-4 shrink-0 text-muted-foreground" />}
      </button>
      {c.estado === 'recebido' ? (
        <button type="button" disabled={ocupado} onClick={() => void executar(() => entendiPixAction(conversationId, c.id))} className={acao}>{ocupado ? girando : 'Entendi'}</button>
      ) : c.estado === 'verificar' ? (
        <button type="button" disabled={ocupado} onClick={() => void executar(() => verificarPixAction(conversationId, c.id), (n) => toast(RESULTADO_DA_CONSULTA[n.estado]))} className={acao}>{ocupado ? girando : 'Verificar'}</button>
      ) : c.estado !== 'pendente' && (
        <button type="button" onClick={abrir} className={acao}>{c.estado === 'nao_enviado' ? 'Revisar' : 'Ver'}</button>
      )}
    </div>
  )
}
