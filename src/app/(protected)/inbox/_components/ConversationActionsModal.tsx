'use client'

import { useState, useEffect } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, motion } from 'framer-motion'
import { X, Eraser, Trash2, Receipt, Bot, Search, Check, CircleCheckBig, BellRing, BellOff, Bell } from 'lucide-react'
import { cn } from '@/lib/utils'
import { PRAZOS_DE_SILENCIO, type PrazoDeSilencio } from '@/lib/whatsapp/silencio-prazos'

interface ConversationActionsModalProps {
  open:        boolean
  onClose:     () => void
  iaPausada:   boolean
  togglingIa:  boolean
  onToggleIa:  () => void
  /** Meu silêncio nesta conversa (etapa 8b); null = avisos ligados. */
  silencio:    { ate: Date | null } | null
  onSilencio:  (prazo: PrazoDeSilencio | null) => void
  onOrcamento: () => void
  /** Só ADMIN+ (R17): sem as funções, os botões de limpar/excluir não aparecem */
  onClear?:    () => void
  onDelete?:   () => void
  onSearch:    () => void
  onNaoPrecisa?: () => void
  /** M5a: sem a função (já finalizada), o botão não aparece */
  onFinalizar?: () => void
}

export function ConversationActionsModal({
  open,
  onClose,
  iaPausada,
  togglingIa,
  onToggleIa,
  silencio,
  onSilencio,
  onOrcamento,
  onClear,
  onDelete,
  onSearch,
  onNaoPrecisa,
  onFinalizar,
}: ConversationActionsModalProps) {
  const [mounted, setMounted] = useState(false)
  useEffect(() => { setMounted(true) }, [])
  const [escolhendoPrazo, setEscolhendoPrazo] = useState(false)
  // Reabrir o menu volta ao começo.
  const [abertoAntes, setAbertoAntes] = useState(open)
  if (abertoAntes !== open) {
    setAbertoAntes(open)
    setEscolhendoPrazo(false)
  }

  if (!mounted) return null

  return createPortal(
    <AnimatePresence>
      {open && (
        <>
          <motion.div
            key="conv-actions-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.25 }}
            className="fixed inset-0 z-[60] bg-black/60"
            onClick={onClose}
          />

          <motion.div
            key="conv-actions-sheet"
            initial={{ y: '100%' }}
            animate={{ y: 0 }}
            exit={{ y: '100%' }}
            transition={{ type: 'spring', damping: 30, stiffness: 300 }}
            className="fixed bottom-0 left-0 right-0 z-[61] rounded-t-2xl bg-background shadow-2xl max-h-[90dvh] overflow-y-auto overscroll-contain md:max-w-md md:left-auto"
          >
            {/* Handle */}
            <div className="flex justify-center pt-3 pb-1">
              <div className="w-10 h-1 rounded-full bg-muted-foreground/30" />
            </div>

            {/* Header */}
            <div className="flex items-center gap-2 px-4 py-3">
              <p className="flex-1 text-base font-semibold">Ações</p>
              <button
                onClick={onClose}
                className="size-10 flex items-center justify-center rounded-full text-muted-foreground hover:bg-muted transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="border-t" />

            {/* Actions */}
            <div className="py-2">
              {/* Pausar / Retomar IA (R1, T-R2.3) */}
              <button
                onClick={() => { onToggleIa(); onClose() }}
                disabled={togglingIa}
                className="w-full flex items-center gap-3 px-4 py-3 hover:bg-muted/50 transition-colors text-left disabled:opacity-40"
              >
                <div className={cn(
                  'w-9 h-9 rounded-full flex items-center justify-center shrink-0',
                  iaPausada ? 'bg-amber-500/10' : 'bg-muted'
                )}>
                  <Bot className={cn('w-4 h-4', iaPausada ? 'text-amber-600' : 'text-muted-foreground')} />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium">
                    {iaPausada ? 'Retomar IA' : 'Pausar IA'}
                  </p>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    {iaPausada ? 'A IA está pausada nesta conversa' : 'A IA não vai atuar nesta conversa'}
                  </p>
                </div>
                <span className={cn(
                  'shrink-0 text-[10px] font-semibold px-2 py-0.5 rounded-full',
                  iaPausada ? 'bg-amber-500/15 text-amber-700' : 'bg-muted text-muted-foreground'
                )}>
                  {iaPausada ? 'PAUSADA' : 'ATIVA'}
                </span>
              </button>

              {/* Silenciar (etapa 8b): só para mim */}
              <button
                onClick={() => {
                  if (silencio) { onSilencio(null); onClose() } else setEscolhendoPrazo((v) => !v)
                }}
                aria-expanded={silencio ? undefined : escolhendoPrazo}
                className="w-full flex items-center gap-3 px-4 py-3 hover:bg-muted/50 transition-colors text-left"
              >
                <span className="w-9 h-9 rounded-full bg-muted flex items-center justify-center shrink-0">
                  {silencio
                    ? <Bell className="w-4 h-4 text-muted-foreground" />
                    : <BellOff className="w-4 h-4 text-muted-foreground" />}
                </span>
                <span className="flex-1 min-w-0">
                  <span className="block text-sm font-medium">{silencio ? 'Reativar avisos' : 'Silenciar avisos'}</span>
                  <span className="block text-xs text-muted-foreground mt-0.5">
                    {!silencio ? 'Só para você' : silencio.ate
                      ? `Silenciada até ${new Date(silencio.ate).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: 'America/Recife' })}`
                      : 'Silenciada até você reativar'}
                  </span>
                </span>
              </button>
              {escolhendoPrazo && !silencio && (
                <div className="px-4 pb-3 pl-16">
                  <div className="flex flex-wrap gap-2">
                    {(Object.keys(PRAZOS_DE_SILENCIO) as PrazoDeSilencio[]).map((prazo) => (
                      <button
                        key={prazo}
                        onClick={() => { onSilencio(prazo); onClose() }}
                        className="rounded-full border px-4 min-h-10 text-sm font-medium hover:bg-muted transition-colors"
                      >
                        {PRAZOS_DE_SILENCIO[prazo].rotulo}
                      </button>
                    ))}
                  </div>
                  <p className="text-xs text-muted-foreground mt-2">
                    O aviso da janela de 24 h e suas promessas continuam chegando.
                  </p>
                </div>
              )}

              {/* Orçamento */}
              <button
                onClick={() => { onOrcamento(); onClose() }}
                className="w-full flex items-center gap-3 px-4 py-3 hover:bg-muted/50 transition-colors text-left"
              >
                <div className="w-9 h-9 rounded-full bg-primary/10 flex items-center justify-center shrink-0">
                  <Receipt className="w-4 h-4 text-primary" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium">Criar orçamento</p>
                  <p className="text-xs text-muted-foreground mt-0.5">Gerar mensagem de orçamento pronto</p>
                </div>
              </button>

              {/* Me lembrar (M9): abre o seletor de prazo acima da caixa de mensagem */}
              <button
                onClick={() => { window.dispatchEvent(new CustomEvent('wab-me-lembrar')); onClose() }}
                className="w-full flex items-center gap-3 px-4 py-3 hover:bg-muted/50 transition-colors text-left"
              >
                <div className="w-9 h-9 rounded-full bg-amber-500/10 flex items-center justify-center shrink-0">
                  <BellRing className="w-4 h-4 text-amber-600" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium">Me lembrar</p>
                  <p className="text-xs text-muted-foreground mt-0.5">Lembrete de retorno ao cliente</p>
                </div>
              </button>

              {/* Buscar no chat */}
              <button
                onClick={() => { onSearch(); onClose() }}
                className="w-full flex items-center gap-3 px-4 py-3 hover:bg-muted/50 transition-colors text-left"
              >
                <div className="w-9 h-9 rounded-full bg-accent/15 flex items-center justify-center shrink-0">
                  <Search className="w-4 h-4 text-accent" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium">Buscar no chat</p>
                  <p className="text-xs text-muted-foreground mt-0.5">Localizar palavras-chave nesta conversa</p>
                </div>
              </button>

              {onNaoPrecisa && (
                <button
                  onClick={() => { onNaoPrecisa(); onClose() }}
                  className="w-full flex items-center gap-3 px-4 py-3 hover:bg-muted/50 transition-colors text-left"
                >
                  <span className="w-9 h-9 rounded-full bg-muted flex items-center justify-center shrink-0">
                    <Check className="w-4 h-4 text-muted-foreground" />
                  </span>
                  <span className="text-sm font-medium">Não precisa</span>
                </button>
              )}

              {onFinalizar && (
                <button
                  onClick={() => { onFinalizar(); onClose() }}
                  className="w-full flex items-center gap-3 px-4 py-3 hover:bg-muted/50 transition-colors text-left"
                >
                  <span className="w-9 h-9 rounded-full bg-primary/10 flex items-center justify-center shrink-0">
                    <CircleCheckBig className="w-4 h-4 text-primary" />
                  </span>
                  <span className="flex-1 min-w-0">
                    <span className="block text-sm font-medium">Finalizar atendimento</span>
                    <span className="block text-xs text-muted-foreground mt-0.5">Só para a equipe; o cliente não recebe nada</span>
                  </span>
                </button>
              )}

              {onClear && onDelete && (
                <>
                <div className="mx-4 border-t my-1" />

                {/* Limpar mensagens */}
                <button
                  onClick={() => { onClear(); onClose() }}
                  className="w-full flex items-center gap-3 px-4 py-3 hover:bg-amber-500/5 transition-colors text-left"
                >
                  <div className="w-9 h-9 rounded-full bg-amber-500/10 flex items-center justify-center shrink-0">
                    <Eraser className="w-4 h-4 text-amber-600" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-amber-700">Limpar mensagens</p>
                    <p className="text-xs text-muted-foreground mt-0.5">Apaga o histórico desta conversa</p>
                  </div>
                </button>

                {/* Excluir conversa */}
                <button
                  onClick={() => { onDelete(); onClose() }}
                  className="w-full flex items-center gap-3 px-4 py-3 hover:bg-red-500/5 transition-colors text-left"
                >
                  <div className="w-9 h-9 rounded-full bg-red-500/10 flex items-center justify-center shrink-0">
                    <Trash2 className="w-4 h-4 text-red-600" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-red-600">Excluir conversa</p>
                    <p className="text-xs text-muted-foreground mt-0.5">Remove a conversa e todas as mensagens</p>
                  </div>
                </button>
                </>
              )}
            </div>

            <div className="h-4" />
          </motion.div>
        </>
      )}
    </AnimatePresence>,
    document.body
  )
}
