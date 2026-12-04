'use client'

import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { UserRound } from 'lucide-react'
import type { WaConversation } from '@prisma/client'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { WAB_RETOMADA } from '@/lib/whatsapp/realtime-retomada'
import type { ResponsavelEfetivo } from '@/lib/whatsapp/responsavel'
import { assumirConversaAction, passarConversaAction, type ResultadoAcaoResponsavel } from '../actions/responsavel'
import { useInboxData } from './InboxDataContext'

interface Props {
  conversationId: string
  responsavelInicial: ResponsavelEfetivo | null
  /** Quem da equipe viu (ids), calculado no servidor ao abrir. */
  viramInicial: string[]
  /** Valores crus do banco, para perceber mudança vinda do Realtime. */
  bruto: { responsavel_id: string | null; responsavel_desde: string | null }
}

const ERROS: Record<string, string> = {
  JA_TEM_RESPONSAVEL: 'Outra pessoa já assumiu esta conversa',
  SEM_PERMISSAO: 'Só o responsável ou ADMIN pode passar a conversa',
  DESTINO_INVALIDO: 'Essa pessoa não pode receber a conversa',
  MESMO_RESPONSAVEL: 'Essa pessoa já é a responsável',
  NAO_ENCONTRADA: 'Conversa não encontrada',
}

/**
 * Responsável pela conversa (etapa 6 da entrega A). Quem vale agora é calculado no servidor
 * (R16, pessoa desativada); aqui só exibe, assume e passa. O Realtime traz a coluna crua:
 * quando ela muda, busca de novo o valor calculado. Quem renderiza usa `key` com a conversa e o
 * valor do servidor, para recomeçar o estado ao navegar ou atualizar a página.
 */
export function ResponsavelConversa({ conversationId, responsavelInicial, viramInicial, bruto }: Props) {
  const { userId, role, equipe } = useInboxData()
  const [responsavel, setResponsavel] = useState(responsavelInicial)
  const [viram, setViram] = useState(viramInicial)
  const [enviando, setEnviando] = useState(false)
  const [passarAberto, setPassarAberto] = useState(false)
  const brutoRef = useRef(bruto)
  const podeAdmin = role === 'ADMIN' || role === 'SUPER_ADMIN'

  useEffect(() => {
    let controller: AbortController | undefined
    async function buscar() {
      controller?.abort()
      const atual = new AbortController()
      controller = atual
      try {
        const res = await fetch(`/api/whatsapp/conversations/${conversationId}/responsavel`, { cache: 'no-store', signal: atual.signal })
        if (!res.ok) return
        const dados = await res.json() as { responsavel: ResponsavelEfetivo | null }
        if (!atual.signal.aborted) setResponsavel(dados.responsavel)
      } catch {
        // mantém o que está na tela
      }
    }
    function aoMudarConversa(e: Event) {
      const linha = (e as CustomEvent<Partial<WaConversation> & { id: string }>).detail
      if (linha?.id !== conversationId || linha.responsavel_id === undefined) return
      const desde = linha.responsavel_desde ? String(linha.responsavel_desde) : null
      const anterior = brutoRef.current
      if (linha.responsavel_id === anterior.responsavel_id && desde === anterior.responsavel_desde) return
      brutoRef.current = { responsavel_id: linha.responsavel_id ?? null, responsavel_desde: desde }
      void buscar()
    }
    // A própria leitura chega pelo Realtime (cada um só recebe a sua linha): entra na hora.
    // A dos outros aparece ao abrir a conversa de novo (T-R2.22).
    function aoLer(e: Event) {
      const linha = (e as CustomEvent<{ userId?: string; conversationId?: string; lastReadAt?: string }>).detail
      if (!linha || linha.conversationId !== conversationId || linha.userId !== userId || !linha.lastReadAt) return
      if (new Date(linha.lastReadAt).getTime() <= 0) return
      setViram((atual) => atual.includes(userId) ? atual : [...atual, userId])
    }
    window.addEventListener('wab-conversation-update', aoMudarConversa)
    window.addEventListener('wab-conversation-read-update', aoLer)
    window.addEventListener(WAB_RETOMADA, buscar)
    return () => {
      controller?.abort()
      window.removeEventListener('wab-conversation-update', aoMudarConversa)
      window.removeEventListener('wab-conversation-read-update', aoLer)
      window.removeEventListener(WAB_RETOMADA, buscar)
    }
  }, [conversationId, userId])

  async function aplicar(acao: Promise<ResultadoAcaoResponsavel>, sucesso: string) {
    setEnviando(true)
    try {
      const r = await acao
      if (r.responsavel !== undefined) setResponsavel(r.responsavel)
      if (r.success) toast.success(sucesso)
      else toast.error(ERROS[r.code] ?? 'Não foi possível atualizar o responsável')
    } catch {
      toast.error('Não foi possível atualizar o responsável')
    } finally {
      setEnviando(false)
    }
  }

  const podePassar = Boolean(responsavel && (responsavel.id === userId || podeAdmin)) || (!responsavel && podeAdmin)
  const destinos = equipe.filter((p) => p.id !== responsavel?.id)
  const pessoa = (id: string) => equipe.find((p) => p.id === id)
  // Responsável primeiro (destacado), depois quem viu, na ordem de leitura.
  const bolinhas = [
    ...(responsavel ? [{ id: responsavel.id, responsavel: true }] : []),
    ...viram.filter((id) => id !== responsavel?.id).map((id) => ({ id, responsavel: false })),
  ].flatMap((b) => {
    const p = pessoa(b.id)
    return p ? [{ ...b, nome: p.nome, iniciais: p.iniciais, viu: viram.includes(b.id) }] : []
  })

  return (
    <>
      {/* Quebra a linha quando falta espaço (celular), em vez de cortar o nome. */}
      <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-muted-foreground mt-0.5">
        <UserRound className="w-3 h-3 shrink-0" />
        <span className="whitespace-nowrap">
          {responsavel ? <>Responsável: <span className="font-medium text-foreground">{responsavel.id === userId ? 'você' : responsavel.nome}</span></> : 'Sem responsável'}
        </span>
        {bolinhas.length > 0 && (
          <span className="flex items-center -space-x-1 ml-0.5" aria-label="Quem assumiu e quem viu">
            {bolinhas.map((b) => (
              <button
                type="button"
                key={b.id}
                title={`${b.nome}${b.responsavel ? ' (responsável)' : ''}${b.viu ? ' · viu' : ''}`}
                onClick={() => toast(`${b.nome}${b.responsavel ? ' é a pessoa responsável' : ''}${b.responsavel && b.viu ? ' e' : ''}${b.viu ? ' viu a conversa' : ''}`)}
                className={b.responsavel
                  ? 'w-5 h-5 rounded-full bg-[#C79A34] text-white ring-2 ring-card flex items-center justify-center text-[9px] font-semibold'
                  : 'w-5 h-5 rounded-full bg-primary/15 text-primary ring-2 ring-card flex items-center justify-center text-[9px] font-semibold'}
              >
                {b.iniciais}
              </button>
            ))}
          </span>
        )}
        {!responsavel && (
          <button
            type="button"
            disabled={enviando}
            onClick={() => aplicar(assumirConversaAction(conversationId), 'Você assumiu a conversa')}
            className="ml-1 font-medium text-primary hover:underline disabled:opacity-50"
          >
            Assumir
          </button>
        )}
        {podePassar && destinos.length > 0 && (
          <button
            type="button"
            disabled={enviando}
            onClick={() => setPassarAberto(true)}
            className="ml-1 font-medium text-primary hover:underline disabled:opacity-50"
          >
            Passar
          </button>
        )}
      </div>

      <Dialog open={passarAberto} onOpenChange={setPassarAberto}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Passar a conversa</DialogTitle>
            <DialogDescription>
              {responsavel && responsavel.id !== userId
                ? `Hoje com ${responsavel.nome}. A passagem fica registrada.`
                : 'A passagem fica registrada.'}
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-2">
            {destinos.map((p) => (
              <button
                key={p.id}
                type="button"
                disabled={enviando}
                onClick={async () => {
                  await aplicar(passarConversaAction(conversationId, p.id), p.id === userId ? 'Você assumiu a conversa' : `Conversa passada para ${p.nome}`)
                  setPassarAberto(false)
                }}
                className="w-full text-left px-3 py-2 rounded-md border text-sm hover:bg-muted disabled:opacity-50"
              >
                {p.id === userId ? `${p.nome} (você)` : p.nome}
              </button>
            ))}
          </div>
        </DialogContent>
      </Dialog>
    </>
  )
}
