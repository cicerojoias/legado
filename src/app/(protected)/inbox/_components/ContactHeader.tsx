'use client'

import { useRouter } from 'next/navigation'
import { ArrowLeft, MoreVertical } from 'lucide-react'
import { toast } from 'sonner'
import { useEffect, useState } from 'react'
import { activateIaWithCatchUpAction, getIaActivationPreview, naoPrecisaDeResposta, toggleIaAtiva } from '../actions/conversation'
import { getContactInitials } from '@/lib/utils'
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
import { ResponsavelConversa } from './ResponsavelConversa'
import { desfazerFinalizacaoAction, finalizarConversaAction, type ResultadoAcaoFinalizar } from '../actions/finalizar'
import type { ResponsavelEfetivo } from '@/lib/whatsapp/responsavel'

type AiActivationPreview = {
  pendingCount: number
  windowStart: string
  lastOutboundAt: string | null
  snippets: Array<{
    id: string
    content: string | null
    timestamp: string
  }>
}

interface ContactHeaderProps {
  contact:       WaContact
  conversation:  WaConversation
  showBackButton?: boolean
  currentTags?:  TagWithMeta[]
  /** Quem vale agora, calculado no servidor (etapa 6). */
  responsavel?:  ResponsavelEfetivo | null
  /** Ids de quem da equipe viu a conversa (etapa 7), calculado no servidor. */
  viram?:        string[]
}

export function ContactHeader({ contact, conversation, showBackButton, currentTags = [], responsavel = null, viram = [] }: ContactHeaderProps) {
  const router = useRouter()
  const { role, tags, userId, equipe } = useInboxData()
  const availableTags = role !== 'OPERADOR' ? tags : []
  // R17: limpar/excluir conversa só ADMIN+ (a rota confere no banco)
  const podeApagar = role === 'ADMIN' || role === 'SUPER_ADMIN'
  const [resolving, setResolving] = useState(false)
  const [actionsOpen, setActionsOpen] = useState(false)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [dialogType, setDialogType] = useState<'clear' | 'delete' | null>(null)
  const [orcamentoOpen, setOrcamentoOpen] = useState(false)
  const [searchOpen, setSearchOpen] = useState(false)
  const [iaAtiva, setIaAtiva] = useState(conversation.ia_ativa)
  const [togglingIa, setTogglingIa] = useState(false)
  const [aiPreviewOpen, setAiPreviewOpen] = useState(false)
  const [aiPreview, setAiPreview] = useState<AiActivationPreview | null>(null)
  const [previewLoading, setPreviewLoading] = useState(false)
  const [aguardando, setAguardando] = useState(Boolean(conversation.aguardando_desde))
  const [dispensando, setDispensando] = useState(false)
  // M5a: finalizar atendimento (etapa 8)
  const [finalizada, setFinalizada] = useState({ status: conversation.status, por: conversation.finalizada_por })
  const [finalizando, setFinalizando] = useState(false)
  const [pendencia, setPendencia] = useState<{ desde: string; confirmacao: string } | null>(null)

  // Dados novos do servidor (outra conversa ou refresh) substituem o estado local, sem efeito.
  const chaveServidor = `${conversation.id}|${String(conversation.aguardando_desde)}|${conversation.status}|${conversation.finalizada_por}`
  const [chaveVista, setChaveVista] = useState(chaveServidor)
  if (chaveVista !== chaveServidor) {
    setChaveVista(chaveServidor)
    setAguardando(Boolean(conversation.aguardando_desde))
    setFinalizada({ status: conversation.status, por: conversation.finalizada_por })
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
      const { success } = await naoPrecisaDeResposta(conversation.id)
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
  const { requestInsert } = useInsertText()

  async function handleToggleIa() {
    if (!iaAtiva) {
      setPreviewLoading(true)
      try {
        const result = await getIaActivationPreview(conversation.id)
        if (!result.success) {
          toast.error('Erro ao preparar a ativação da IA')
          return
        }

        setAiPreview(result)
        setAiPreviewOpen(true)
      } finally {
        setPreviewLoading(false)
      }
      return
    }

    setTogglingIa(true)
    setIaAtiva((prev) => !prev) // otimista
    const result = await toggleIaAtiva(conversation.id)
    if (result.success) {
      toast.success(result.ia_ativa ? 'IA ativada nesta conversa' : 'IA desativada')
      setIaAtiva(result.ia_ativa)
    } else {
      setIaAtiva((prev) => !prev) // reverter
      toast.error('Erro ao alterar IA')
    }
    setTogglingIa(false)
  }

  async function handleConfirmAiActivation() {
    setTogglingIa(true)
    try {
      const result = await activateIaWithCatchUpAction(conversation.id)
      if (result.success) {
        setIaAtiva(result.ia_ativa)
        setAiPreviewOpen(false)
        router.refresh()
        toast.success(
          result.sentCount > 0
            ? `IA ativada e ${result.sentCount} mensagem(ns) enviada(s)`
            : result.pendingCount > 0
              ? 'IA ativada, mas não foi possível responder todas as pendências'
            : 'IA ativada nesta conversa'
        )
      } else {
        toast.error('Erro ao ativar IA')
      }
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

  const initials = getContactInitials(contact.name, contact.phone)

  // Modo seleção: renderiza overlay no lugar do header normal
  if (active) {
    return (
      <SelectionHeaderOverlay
        contactName={contact.name ?? contact.phone}
      />
    )
  }

  return (
    <>
      <div className="flex items-center gap-3 px-4 py-3 border-b bg-card shrink-0">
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
            className="md:hidden p-1 -ml-1 text-muted-foreground"
            aria-label="Voltar"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
        )}

        {/* Avatar */}
        <div className="w-9 h-9 rounded-full bg-primary/20 flex items-center justify-center text-primary font-semibold text-sm shrink-0">
          {initials}
        </div>

        {/* Info */}
        <div className="flex-1 min-w-0">
          <p className="font-semibold text-sm truncate">
            {contact.name ?? contact.phone}
          </p>
          <p className="text-xs text-muted-foreground">
            {contact.name ? contact.phone : ''}
          </p>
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
          {estaFinalizada && (
            <p className="flex flex-wrap items-center gap-x-1.5 text-xs text-muted-foreground mt-0.5">
              <span className="whitespace-nowrap">Atendimento finalizado{quemFinalizou ? ` por ${quemFinalizou}` : ''}</span>
              {podeDesfazer && (
                <button
                  type="button"
                  disabled={finalizando}
                  onClick={() => void handleDesfazer()}
                  className="font-medium text-primary hover:underline disabled:opacity-50"
                >
                  Desfazer
                </button>
              )}
            </p>
          )}
          {availableTags.length > 0 && (
            <ConversationTagPanel
              conversationId={conversation.id}
              currentTags={currentTags}
              availableTags={availableTags}
            />
          )}
        </div>

        <TabelaAliancasButton />

        {/* Ações — três pontinhos */}
        <button
          onClick={() => setActionsOpen(true)}
          className="w-8 h-8 flex items-center justify-center rounded-full text-muted-foreground hover:bg-muted transition-colors"
          title="Ações"
        >
          <MoreVertical className="w-4 h-4" />
        </button>
      </div>

      <ConversationActionsModal
        open={actionsOpen}
        onClose={() => setActionsOpen(false)}
        iaAtiva={iaAtiva}
        togglingIa={togglingIa || previewLoading}
        onToggleIa={handleToggleIa}
        onOrcamento={() => setOrcamentoOpen(true)}
        onClear={podeApagar ? () => { setDialogType('clear'); setDialogOpen(true) } : undefined}
        onDelete={podeApagar ? () => { setDialogType('delete'); setDialogOpen(true) } : undefined}
        onSearch={() => setSearchOpen(true)}
        onNaoPrecisa={aguardando && !dispensando ? handleNaoPrecisa : undefined}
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

      <AlertDialog open={aiPreviewOpen} onOpenChange={setAiPreviewOpen}>
        <AlertDialogContent className="max-h-[calc(100vh-1rem)] max-w-[calc(100vw-1rem)] overflow-y-auto rounded-2xl p-4 sm:max-w-lg">
          <AlertDialogHeader className="items-start text-left">
            <AlertDialogTitle>Ativar IA e responder pendências?</AlertDialogTitle>
            <AlertDialogDescription className="text-sm leading-relaxed">
              A IA vai considerar apenas mensagens das últimas 36 horas, usando o contexto das últimas 15-20 mensagens.
              Se houver mensagens pendentes, ela responderá em mensagens curtas e mais humanas antes de seguir no automático.
            </AlertDialogDescription>
          </AlertDialogHeader>

          <div className="space-y-3">
            <div className="rounded-2xl border bg-muted/30 px-3 py-3">
              <p className="text-xs uppercase tracking-wide text-muted-foreground">Pendências encontradas</p>
              <p className="mt-1 text-sm font-medium">
                {aiPreview?.pendingCount ?? 0} mensagem(ns) sem resposta
              </p>
              <p className="text-xs text-muted-foreground">
                Janela de 36h · ativação visual antes do primeiro envio
              </p>
            </div>

            {aiPreview && aiPreview.snippets.length > 0 ? (
              <div className="max-h-52 space-y-2 overflow-y-auto pr-1">
                {aiPreview.snippets.map((snippet) => (
                  <div key={snippet.id} className="rounded-xl border bg-background px-3 py-2">
                    <p className="text-[11px] text-muted-foreground">
                      {new Date(snippet.timestamp).toLocaleString('pt-BR', {
                        day: '2-digit',
                        month: '2-digit',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </p>
                    <p className="mt-1 text-sm whitespace-pre-wrap">
                      {snippet.content ?? '[Sem conteúdo]'}
                    </p>
                  </div>
                ))}
              </div>
            ) : (
              <div className="rounded-xl border border-dashed bg-muted/20 px-3 py-3 text-sm text-muted-foreground">
                Não há pendências para responder agora. A IA ficará ativa para as próximas mensagens.
              </div>
            )}
          </div>

          <AlertDialogFooter className="mt-2">
            <AlertDialogCancel disabled={togglingIa}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              variant="default"
              onClick={(e) => {
                e.preventDefault()
                handleConfirmAiActivation()
              }}
              disabled={togglingIa}
            >
              {togglingIa ? 'Ativando...' : aiPreview?.pendingCount ? 'Ativar e responder' : 'Ativar IA'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <SearchChatModal
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        conversationId={conversation.id}
        contactName={contact.name ?? contact.phone}
      />
    </>
  )
}
