'use client'

import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { ArrowRightLeft, Eye, UserRound } from 'lucide-react'
import { Popover } from 'radix-ui'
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
  const pessoas = [
    ...(responsavel ? [{ id: responsavel.id, responsavel: true }] : []),
    ...viram.filter((id) => id !== responsavel?.id).map((id) => ({ id, responsavel: false })),
  ].flatMap((b) => {
    const p = pessoa(b.id)
    return p ? [{ ...b, nome: p.nome, viu: viram.includes(b.id) }] : []
  })

  return (
    <>
      <div className={`flex min-w-0 flex-auto items-center text-xs text-muted-foreground ${responsavel ? 'gap-1.5' : 'shrink-0 gap-1'}`}>
        <UserRound className="size-4 shrink-0" aria-label="Responsável" />
        <span className="truncate font-semibold text-primary" title={responsavel?.nome ?? 'Sem responsável'}>
          {responsavel && <span className="hidden xl:inline text-muted-foreground">Responsável: </span>}
          {responsavel ? (responsavel.id === userId ? 'Você' : responsavel.nome) : (
            <>
              <span className="xl:hidden">Livre</span>
              <span className="hidden xl:inline">Sem responsável</span>
            </>
          )}
        </span>
        {pessoas.length > 0 && (
          <Popover.Root>
            <Popover.Trigger className="flex h-10 min-w-10 shrink-0 items-center justify-center gap-1 rounded-lg hover:bg-muted" aria-label="Quem assumiu e quem viu">
              <Eye className="size-4" />
              {pessoas.filter((b) => b.viu).length}
            </Popover.Trigger>
            <Popover.Portal>
              <Popover.Content collisionPadding={8} className="z-[60] max-w-[90vw] max-h-[50dvh] overflow-auto rounded-xl border bg-card p-2 shadow-lg" aria-label="Equipe">
                {pessoas.map((b) => (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => toast(`${b.nome}${b.responsavel ? ' é a pessoa responsável' : ''}${b.responsavel && b.viu ? ' e' : ''}${b.viu ? ' viu a conversa' : ''}`)}
                    className="flex min-h-10 w-full items-center gap-2 rounded-lg px-2 text-xs hover:bg-muted"
                  >
                    <span className="min-w-0 break-all font-semibold">{b.nome}</span>
                    {b.responsavel && 'Responsável'}
                    {b.viu && 'Viu'}
                  </button>
                ))}
              </Popover.Content>
            </Popover.Portal>
          </Popover.Root>
        )}
        {!responsavel && (
          <button
            type="button"
            disabled={enviando}
            onClick={() => aplicar(assumirConversaAction(conversationId), 'Você assumiu a conversa')}
            className="h-10 min-w-10 shrink-0 px-1 font-medium text-primary hover:underline disabled:opacity-50"
          >
            Assumir
          </button>
        )}
        {podePassar && destinos.length > 0 && (
          <button
            type="button"
            disabled={enviando}
            onClick={() => setPassarAberto(true)}
            className="flex h-10 min-w-10 shrink-0 items-center gap-1 border-l border-[#DEDACE] pl-2 font-semibold text-primary hover:underline disabled:opacity-50"
          >
            {responsavel && <ArrowRightLeft className="size-3.5" />}
            Passar
          </button>
        )}
      </div>

      <Dialog open={passarAberto} onOpenChange={setPassarAberto}>
        <DialogContent className="max-w-sm max-h-[85dvh] overflow-y-auto">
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
                className="w-full min-h-10 text-left px-3 py-2 rounded-md border text-sm hover:bg-muted disabled:opacity-50"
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
