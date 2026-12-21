'use client'

import { useCallback, useEffect, useState } from 'react'
import { BellRing, Check, X } from 'lucide-react'
import { toast } from 'sonner'
import { cn } from '@/lib/utils'
import { WAB_RETOMADA } from '@/lib/whatsapp/realtime-retomada'
import type { Prazo } from '@/lib/whatsapp/promessas'
import {
  ajustarPromessaAction, criarPromessaAction, fecharPromessaAction, listarPromessasAction,
  type PromessaTela, type ResultadoPromessa,
} from '../actions/promessas'

/**
 * Promessas e "Me lembrar" (M9, entrega B etapa 7). Fica acima da caixa de mensagem.
 * Abre o seletor pelo evento `wab-me-lembrar` (menu de ações); a sugestão por texto cria direto e manda
 * `wab-promessas` com a lista nova. Só aparece no navegador (lista carregada depois de montar).
 */

export const EVENTO_ME_LEMBRAR = 'wab-me-lembrar'
export const EVENTO_PROMESSAS = 'wab-promessas'

const OPCOES: { prazo: Prazo; rotulo: string }[] = [
  { prazo: { tipo: 'aviso2h' }, rotulo: '2 h de loja' },
  { prazo: { tipo: 'amanha' }, rotulo: 'Amanhã cedo' },
  { prazo: { tipo: 'umDia' }, rotulo: '1 dia' },
]

const ERROS: Record<string, string> = {
  NAO_AUTORIZADO: 'Sem permissão para isso',
  PRAZO_INVALIDO: 'Data inválida (escolha um dia depois de hoje)',
  JA_FECHADA: 'Essa promessa já foi fechada',
  NAO_ENCONTRADA: 'Promessa não encontrada',
}

function quando(iso: string) {
  return new Intl.DateTimeFormat('pt-BR', {
    timeZone: 'America/Recife', weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit',
  }).format(new Date(iso)).replace(',', '')
}

export function PromessasCard({ conversationId }: { conversationId: string }) {
  const [promessas, setPromessas] = useState<PromessaTela[]>([])
  // null = fechado; 'nova' = criar; id = ajustar essa promessa
  const [seletor, setSeletor] = useState<string | null>(null)
  const [data, setData] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const [vistoEm, setVistoEm] = useState(0)

  const aplicar = useCallback((r: ResultadoPromessa, ok?: string) => {
    if (r.success) {
      setPromessas(r.promessas)
      setVistoEm(Date.now())
      setSeletor(null)
      setData('')
      if (ok) toast.success(ok)
    } else {
      toast.error(ERROS[r.code] ?? 'Não foi possível salvar')
    }
  }, [])

  useEffect(() => {
    let vivo = true
    let timer: ReturnType<typeof setTimeout> | undefined
    const carregar = () => {
      listarPromessasAction(conversationId).then((r) => {
        if (vivo && r.success) { setPromessas(r.promessas); setVistoEm(Date.now()) }
      }).catch(() => {})
    }
    const agendar = () => {
      clearTimeout(timer)
      timer = setTimeout(carregar, 500)
    }
    const aoMudarConversa = (e: Event) => {
      if ((e as CustomEvent<{ id?: string }>).detail?.id === conversationId) agendar()
    }
    carregar()
    const abrir = () => setSeletor('nova')
    const atualizar = (e: Event) => {
      const d = (e as CustomEvent<{ conversationId: string; promessas: PromessaTela[] }>).detail
      if (d?.conversationId === conversationId) { setPromessas(d.promessas); setVistoEm(Date.now()) }
    }
    window.addEventListener(EVENTO_ME_LEMBRAR, abrir)
    window.addEventListener(EVENTO_PROMESSAS, atualizar)
    window.addEventListener('wab-conversation-update', aoMudarConversa)
    window.addEventListener(WAB_RETOMADA, carregar)
    return () => {
      vivo = false
      clearTimeout(timer)
      window.removeEventListener(EVENTO_ME_LEMBRAR, abrir)
      window.removeEventListener(EVENTO_PROMESSAS, atualizar)
      window.removeEventListener('wab-conversation-update', aoMudarConversa)
      window.removeEventListener(WAB_RETOMADA, carregar)
    }
  }, [conversationId])

  async function escolher(prazo: Prazo) {
    if (ocupado || !seletor) return
    setOcupado(true)
    try {
      const r = seletor === 'nova'
        ? await criarPromessaAction(conversationId, prazo, 'botao')
        : await ajustarPromessaAction(seletor, prazo)
      aplicar(r, seletor === 'nova' ? 'Lembrete criado' : 'Prazo ajustado')
    } catch {
      toast.error('Não foi possível salvar')
    } finally {
      setOcupado(false)
    }
  }

  async function fechar(id: string, como: 'cumprida' | 'cancelada') {
    if (ocupado) return
    setOcupado(true)
    try {
      aplicar(await fecharPromessaAction(id, como), como === 'cumprida' ? 'Promessa cumprida' : 'Lembrete cancelado')
    } catch {
      toast.error('Não foi possível salvar')
    } finally {
      setOcupado(false)
    }
  }

  if (promessas.length === 0 && !seletor) return null

  return (
    <div className="border-t bg-amber-50/70 px-3 py-2 space-y-1.5 text-sm">
      {promessas.map((p) => {
        const vencida = new Date(p.venceEm).getTime() <= vistoEm
        return (
          <div key={p.id} className="flex items-center gap-2">
            <BellRing className={cn('w-4 h-4 shrink-0', vencida ? 'text-rose-600' : 'text-amber-600')} />
            <button
              onClick={() => setSeletor(seletor === p.id ? null : p.id)}
              className="flex-1 min-w-0 text-left"
              title="Ajustar prazo"
            >
              <span className={cn('font-medium', vencida && 'text-rose-700')}>
                {vencida ? 'Venceu' : 'Lembrar'} {quando(p.venceEm)}
              </span>
              {p.trecho && <span className="text-muted-foreground truncate block text-xs">“{p.trecho}”</span>}
            </button>
            <button
              onClick={() => fechar(p.id, 'cumprida')}
              disabled={ocupado}
              className="shrink-0 flex items-center gap-1 rounded-full bg-primary text-primary-foreground px-3 py-1 text-xs font-medium disabled:opacity-50"
            >
              <Check className="w-3.5 h-3.5" /> Feito
            </button>
            <button
              onClick={() => fechar(p.id, 'cancelada')}
              disabled={ocupado}
              className="shrink-0 p-1 rounded-full text-muted-foreground hover:bg-muted disabled:opacity-50"
              aria-label="Cancelar lembrete"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )
      })}

      {seletor && (
        <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
          <span className="text-xs text-muted-foreground w-full">
            {seletor === 'nova' ? 'Me lembrar em:' : 'Novo prazo:'}
          </span>
          {OPCOES.map((o) => (
            <button
              key={o.prazo.tipo}
              onClick={() => escolher(o.prazo)}
              disabled={ocupado}
              className="rounded-full border border-amber-300 bg-background px-3 py-1 text-xs font-medium disabled:opacity-50"
            >
              {o.rotulo}
            </button>
          ))}
          <input
            type="date"
            value={data}
            onChange={(e) => setData(e.target.value)}
            className="rounded-full border border-amber-300 bg-background px-2 py-0.5 text-xs"
            aria-label="Escolher data"
          />
          {data && (
            <button
              onClick={() => escolher({ tipo: 'data', data })}
              disabled={ocupado}
              className="rounded-full bg-primary text-primary-foreground px-3 py-1 text-xs font-medium disabled:opacity-50"
            >
              Ok
            </button>
          )}
          <button onClick={() => { setSeletor(null); setData('') }} className="ml-auto text-xs text-muted-foreground">
            Fechar
          </button>
        </div>
      )}
    </div>
  )
}

/** O servidor já criou o lembrete (sugestão da IA que promete verificar, R6): mostra na conversa e avisa. */
export function avisarLembreteCriado(conversationId: string) {
  toast.success('Lembrete criado: 2 h de loja para voltar a falar com o cliente')
  listarPromessasAction(conversationId).then((r) => {
    if (r.success) window.dispatchEvent(new CustomEvent(EVENTO_PROMESSAS, { detail: { conversationId, promessas: r.promessas } }))
  }).catch(() => {})
}

/** Sugestão depois de enviar texto que parece promessa: 1 toque cria o lembrete com o prazo sugerido. */
export function sugerirLembrete(conversationId: string, texto: string, prazo: Prazo) {
  toast('Parece uma promessa ao cliente', {
    description: prazo.tipo === 'amanha' ? 'Lembrar amanhã cedo?' : 'Lembrar em 2 h de loja?',
    duration: 10000,
    action: {
      label: 'Me lembrar',
      onClick: async () => {
        try {
          const r = await criarPromessaAction(conversationId, prazo, 'texto', texto.slice(0, 200))
          if (!r.success) { toast.error(ERROS[r.code] ?? 'Não foi possível criar o lembrete'); return }
          window.dispatchEvent(new CustomEvent(EVENTO_PROMESSAS, { detail: { conversationId, promessas: r.promessas } }))
          toast.success('Lembrete criado (dá para ajustar o prazo acima da mensagem)')
        } catch {
          toast.error('Não foi possível criar o lembrete')
        }
      },
    },
  })
}
