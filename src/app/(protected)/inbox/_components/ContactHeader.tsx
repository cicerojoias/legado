'use client'

import { useRouter } from 'next/navigation'
import { ArrowLeft, BellOff, MoreVertical, Undo2 } from 'lucide-react'
import { toast } from 'sonner'
import { useEffect, useState } from 'react'
import { naoPrecisaDeResposta, naoPrecisaRetomar, pausarIa, retomarIa } from '../actions/conversation'
import { reativarAvisos, silenciar } from '../actions/silencio'
import { PRAZOS_DE_SILENCIO, type PrazoDeSilencio } from '@/lib/whatsapp/silencio-prazos'
import { getContactInitials } from '@/lib/utils'
import { nomeDoContato, telefoneOuUsuario } from '@/lib/whatsapp/contato'
import type { WaContact, WaConversation } from '@prisma/client'
import type { TagWithMeta } from './types'
import { ConversationTagPanel } from './ConversationTagPanel'
import { ConversationActionsModal } from './ConversationActionsModal'
import { SearchChatModal } from './SearchChatModal'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { useSelectionState } from './SelectionContext'
import { SelectionHeaderOverlay } from './SelectionHeaderOverlay'
import { OrcamentoModal } from './OrcamentoModal'
import { TabelaAliancasButton } from './TabelaAliancasButton'
import { useInsertText } from './InsertTextContext'
import { perfStart } from '@/lib/client-perf'
import { useInboxData } from './InboxDataContext'
import { useWabUnread } from '@/components/navigation/wab-unread-provider'
import { ResponsavelConversa } from './ResponsavelConversa'
import { desfazerFinalizacaoAction, finalizarConversaAction, type ResultadoAcaoFinalizar } from '../actions/finalizar'
import type { ResponsavelEfetivo } from '@/lib/whatsapp/responsavel'

interface ContactHeaderProps {
  contact:       WaContact
  conversation:  WaConversation
  showBackButton?: boolean
  currentTags?:  TagWithMeta[]
  /** Quem vale agora, calculado no servidor (etapa 6). */
  responsavel?:  ResponsavelEfetivo | null
  /** Ids de quem da equipe viu a conversa (etapa 7), calculado no servidor. */
  viram?:        string[]
  /** Silêncios valendo nesta conversa (etapa 8b). */
  silencios?:    { user_id: string; ate: Date | null }[]
}

export function ContactHeader({ contact, conversation, showBackButton, currentTags = [], responsavel = null, viram = [], silencios = [] }: ContactHeaderProps) {
  const router = useRouter()
  const { role, tags, userId, equipe } = useInboxData()
  const availableTags = role !== 'OPERADOR' ? tags : []
  // R17: limpar/excluir conversa só ADMIN+ (a rota confere no banco)
  const podeApagar = role === 'ADMIN' || role === 'SUPER_ADMIN'
  const [resolving, setResolving] = useState(false)
  const [actionsOpen, setActionsOpen] = useState(false)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [dialogType, setDialogType] = useState<'clear' | 'delete' | null>(null)
  const [searchOpen, setSearchOpen] = useState(false)
  const [iaPausada, setIaPausada] = useState(Boolean(conversation.ia_pausada_em))
  const [togglingIa, setTogglingIa] = useState(false)
  // Etapa 8b: o meu silêncio nesta conversa
  const meu = silencios.find((s) => s.user_id === userId)
  const [silencio, setSilencio] = useState<{ ate: Date | null } | null>(meu ? { ate: meu.ate } : null)
  const [aguardando, setAguardando] = useState(Boolean(conversation.aguardando_desde))
  const [dispensando, setDispensando] = useState(false)
  // R21: na lista Retomar a conversa não tem selo, mas também aceita "Não precisa"
  const emRetomar = useWabUnread()?.retomar?.includes(conversation.id) ?? false
  // M5a: finalizar atendimento (etapa 8)
  const [finalizada, setFinalizada] = useState({ status: conversation.status, por: conversation.finalizada_por })
  const [finalizando, setFinalizando] = useState(false)
  const [pendencia, setPendencia] = useState<{ desde: string; confirmacao: string } | null>(null)

  // Dados novos do servidor (outra conversa ou refresh) substituem o estado local, sem efeito.
  const chaveServidor = `${conversation.id}|${String(conversation.aguardando_desde)}|${conversation.status}|${conversation.finalizada_por}|${String(conversation.ia_pausada_em)}|${meu ? String(meu.ate) : 'sem'}`
  const [chaveVista, setChaveVista] = useState(chaveServidor)
  if (chaveVista !== chaveServidor) {
    setChaveVista(chaveServidor)
    setAguardando(Boolean(conversation.aguardando_desde))
    setFinalizada({ status: conversation.status, por: conversation.finalizada_por })
    setIaPausada(Boolean(conversation.ia_pausada_em))
    setSilencio(meu ? { ate: meu.ate } : null)
  }

  useEffect(() => {
    function atualizar(e: Event) {
      const { id, aguardando_desde, status, finalizada_por } = (e as CustomEvent<Partial<WaConversation>>).detail
      if (id !== conversation.id) return
      if (aguardando_desde !== undefined) setAguardando(Boolean(aguardando_desde))
      if (status !== undefined) setFinalizada({ status, por: finalizada_por ?? null })
    }
    window.addEventListener('wab-conversation-update', atualizar)
    return () => window.removeEventListener('wab-conversation-update', atualizar)
  }, [conversation.id])

  async function handleNaoPrecisa() {
    if (dispensando) return
    setDispensando(true)
    try {
      const { success } = await (aguardando ? naoPrecisaDeResposta : naoPrecisaRetomar)(conversation.id)
      if (!success) throw new Error('Falha ao dispensar')
      toast.success('Marcada como não precisa de resposta')
    } catch {
      toast.error('Não foi possível atualizar a conversa')
    } finally {
      setDispensando(false)
    }
  }

  const ERROS_FINALIZAR: Record<string, string> = {
    SEM_PERMISSAO: 'Só o responsável ou ADMIN pode fazer isso',
    JA_FINALIZADA: 'Esta conversa já foi finalizada',
    JA_REABERTA: 'O cliente escreveu de novo e a conversa já reabriu',
  }

  async function aplicarFinalizar(acao: Promise<ResultadoAcaoFinalizar>, sucesso: string, comDesfazer: boolean) {
    setFinalizando(true)
    try {
      const r = await acao
      if (r.success) {
        setPendencia(null)
        router.refresh()
        if (comDesfazer) {
          toast.success(sucesso, { duration: 10000, action: { label: 'Desfazer', onClick: () => void handleDesfazer() } })
        } else {
          toast.success(sucesso)
        }
      } else if (r.code === 'PENDENCIA') {
        setPendencia({ desde: r.aguardandoDesde, confirmacao: r.confirmacao })
      } else {
        setPendencia(null)
        toast.error(ERROS_FINALIZAR[r.code] ?? 'Não foi possível atualizar a conversa')
      }
    } catch {
      toast.error('Não foi possível atualizar a conversa')
    } finally {
      setFinalizando(false)
    }
  }

  function handleFinalizar(confirmacao?: string) {
    if (finalizando) return
    void aplicarFinalizar(finalizarConversaAction(conversation.id, confirmacao), 'Atendimento finalizado', true)
  }

  async function handleDesfazer() {
    await aplicarFinalizar(desfazerFinalizacaoAction(conversation.id), 'Finalização desfeita', false)
  }

  const estaFinalizada = finalizada.status === 'resolved'
  const podeDesfazer = estaFinalizada && (finalizada.por === userId || role === 'ADMIN' || role === 'SUPER_ADMIN')
  const quemFinalizou = finalizada.por === userId ? 'você' : equipe.find((p) => p.id === finalizada.por)?.nome

  const { active } = useSelectionState()
  const { requestInsert, orcamentoOpen, setOrcamentoOpen } = useInsertText()

  async function handleSilencio(prazo: PrazoDeSilencio | null) {
    try {
      const r = prazo ? await silenciar(conversation.id, prazo) : await reativarAvisos(conversation.id)
      if (!r.success) throw new Error()
      setSilencio(prazo ? { ate: r.ate } : null)
      toast.success(!prazo ? 'Avisos reativados'
        : prazo === 'sempre' ? 'Conversa silenciada' : `Conversa silenciada por ${PRAZOS_DE_SILENCIO[prazo].rotulo}`)
      router.refresh()
    } catch {
      toast.error('Não foi possível alterar os avisos')
    }
  }

  async function handleToggleIa() {
    if (togglingIa) return
    const pausar = !iaPausada
    setTogglingIa(true)
    setIaPausada(pausar) // otimista
    try {
      const result = pausar ? await pausarIa(conversation.id) : await retomarIa(conversation.id)
      if (result.success) {
        toast.success(result.pausada ? 'IA pausada nesta conversa' : 'IA retomada nesta conversa')
      } else {
        setIaPausada(!pausar) // reverter
        toast.error(result.code === 'NAO_AUTORIZADO' ? 'Sem permissão para isso' : 'Não foi possível alterar a IA')
      }
    } catch {
      setIaPausada(!pausar)
      toast.error('Não foi possível alterar a IA')
    } finally {
      setTogglingIa(false)
    }
  }

  async function handleConfirmDelete() {
    if (!dialogType) return
    setResolving(true)
    try {
      const res = await fetch(`/api/whatsapp/conversations/${conversation.id}?action=${dialogType}`, {
        method: 'DELETE',
      })
      if (res.status === 403) {
        toast.error('Só ADMIN pode limpar ou excluir conversas')
        return
      }
      if (!res.ok) throw new Error()
      
      if (dialogType === 'delete') {
         toast.success('Conversa excluída com sucesso')
         router.push('/inbox')
      } else {
         toast.success('Mensagens apagadas com sucesso')
         router.refresh()
      }
    } catch {
      toast.error('Erro ao realizar a operação')
    } finally {
      setResolving(false)
      setDialogOpen(false)
    }
  }

  const statusFinalizado = `Atendimento finalizado${quemFinalizou ? ` por ${quemFinalizou}` : ''}`
  const initials = getContactInitials(contact.name, contact.phone)

  // Modo seleção: renderiza overlay no lugar do header normal
  if (active) {
    return (
      <SelectionHeaderOverlay
        contactName={nomeDoContato(contact)}
      />
    )
  }

  return (
    <>
      <div className="flex flex-wrap items-center gap-x-1 px-1 pt-2 md:px-3 border-b bg-[#FAF8F2] text-primary shrink-0">
        {/* Botão voltar — só no mobile */}
        {showBackButton && (
          <button
            onClick={() => {
              perfStart('chat-back')
              if (window.history.length <= 1) {
                router.push('/inbox')
              } else {
                router.back()
              }
            }}
            className="md:hidden size-10 grid place-items-center text-muted-foreground"
            aria-label="Voltar"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
        )}

        {/* Avatar */}
        <div className="size-9 mr-[3px] rounded-full bg-primary flex items-center justify-center text-primary-foreground font-semibold text-sm shrink-0">
          {initials}
        </div>

        {/* Info */}
        <div className="flex-1 min-w-0">
          <p className="flex items-center gap-1.5 font-semibold text-[15px] leading-5">
            <span className="truncate" title={nomeDoContato(contact)}>{nomeDoContato(contact)}</span>
            {silencio && <BellOff className="w-3.5 h-3.5 shrink-0 text-muted-foreground" aria-label="Avisos silenciados" />}
          </p>
          <p className="flex h-4 items-center gap-1 text-xs text-muted-foreground">
            {contact.name && <span className="truncate">{telefoneOuUsuario(contact)}</span>}
            {estaFinalizada && (
              <span className="truncate font-medium text-primary" title={statusFinalizado}>
                Finalizado{quemFinalizou && <span className="hidden xl:inline"> por {quemFinalizou}</span>}
              </span>
            )}
          </p>
        </div>

        <TabelaAliancasButton />

        {/* Ações — três pontinhos */}
        <button
          onClick={() => setActionsOpen(true)}
          className="size-10 flex items-center justify-center rounded-full text-muted-foreground hover:bg-muted transition-colors"
          title="Ações"
        >
          <MoreVertical className="w-4 h-4" />
        </button>

        <div className="mt-[5px] flex w-full items-center gap-1 border-t border-[#DEDACE] pl-2 pr-4">
          <ResponsavelConversa
            key={`${conversation.id}:${responsavel?.id ?? ''}:${viram.join(',')}`}
            conversationId={conversation.id}
            responsavelInicial={responsavel}
            viramInicial={viram}
            bruto={{
              responsavel_id: conversation.responsavel_id,
              responsavel_desde: conversation.responsavel_desde ? new Date(conversation.responsavel_desde).toISOString() : null,
            }}
          />
          {podeDesfazer && (
            <button
              type="button"
              disabled={finalizando}
              onClick={() => void handleDesfazer()}
              className="flex h-10 min-w-10 shrink-0 items-center justify-center gap-1 text-xs font-medium hover:underline disabled:opacity-50"
              title={`${statusFinalizado}. Desfazer`}
              aria-label={`Desfazer finalização. ${statusFinalizado}`}
            >
              <Undo2 className="size-4" />
              <span className="hidden xl:inline">Desfazer</span>
            </button>
          )}
          {availableTags.length > 0 && (
            <ConversationTagPanel
              conversationId={conversation.id}
              currentTags={currentTags}
              availableTags={availableTags}
            />
          )}
        </div>
      </div>

      <ConversationActionsModal
        open={actionsOpen}
        onClose={() => setActionsOpen(false)}
        iaPausada={iaPausada}
        togglingIa={togglingIa}
        onToggleIa={handleToggleIa}
        silencio={silencio}
        onSilencio={handleSilencio}
        onOrcamento={() => setOrcamentoOpen(true)}
        onClear={podeApagar ? () => { setDialogType('clear'); setDialogOpen(true) } : undefined}
        onDelete={podeApagar ? () => { setDialogType('delete'); setDialogOpen(true) } : undefined}
        onSearch={() => setSearchOpen(true)}
        onNaoPrecisa={(aguardando || emRetomar) && !dispensando ? handleNaoPrecisa : undefined}
        onFinalizar={!estaFinalizada && !finalizando ? () => handleFinalizar() : undefined}
      />

      <OrcamentoModal
        open={orcamentoOpen}
        onClose={() => setOrcamentoOpen(false)}
        onInsert={(text) => { requestInsert(text); setOrcamentoOpen(false) }}
      />

      <AlertDialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {dialogType === 'delete' ? 'Excluir conversa inteira?' : 'Limpar apenas mensagens?'}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {dialogType === 'delete' 
                ? 'Esta ação apagará a conversa inteira e TODAS as suas mensagens do seu painel e do banco de dados. O contato não será avisado, mas o histórico sumirá para você. Essa operação não pode ser desfeita.'
                : 'Esta ação apagará apenas o histórico de mensagens desta conversa do seu painel. A conversa em si continuará aberta na lista. Essa operação não pode ser desfeita.'}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={resolving}>Cancelar</AlertDialogCancel>
            <AlertDialogAction 
              variant="destructive" 
              onClick={(e) => {
                e.preventDefault()
                handleConfirmDelete()
              }}
              disabled={resolving}
            >
              Sim, {dialogType === 'delete' ? 'Excluir Chat' : 'Limpar Mensagens'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={pendencia !== null} onOpenChange={(aberto) => { if (!aberto) setPendencia(null) }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Cliente aguardando resposta</AlertDialogTitle>
            <AlertDialogDescription suppressHydrationWarning>
              {pendencia && `Há mensagem do cliente sem resposta desde ${new Date(pendencia.desde).toLocaleString('pt-BR', { timeZone: 'America/Recife', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}. `}
              Finalizar mesmo assim? O cliente não recebe nada e a conversa reabre se ele escrever de novo.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={finalizando}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => {
                e.preventDefault()
                if (pendencia) handleFinalizar(pendencia.confirmacao)
              }}
              disabled={finalizando}
            >
              Finalizar mesmo assim
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <SearchChatModal
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        conversationId={conversation.id}
        contactName={nomeDoContato(contact)}
      />
    </>
  )
}
