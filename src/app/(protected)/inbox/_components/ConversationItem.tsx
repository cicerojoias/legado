import type { ConversationWithPreview } from './types'
import Link from 'next/link'
import { cn, parseMessageTimestamp } from '@/lib/utils'
import { AlertCircle, BellOff, Check, CheckCheck, Clock, Sparkles } from 'lucide-react'
import { perfStart } from '@/lib/client-perf'
import { iniciaisDoContato, nomeDoContato } from '@/lib/whatsapp/contato'
import { rotuloAtencaoIa } from '@/lib/whatsapp/atencao-ia-texto'
import { setPendingChatPreview } from './chat-preview'
import { ehCodigoPix } from '@/lib/pix/textos'
import { pilulaDaLista } from '@/lib/pix/tela'
import { AguardandoBadge } from './AguardandoBadge'
import { AvatarContato } from './AvatarContato'
import { PixPilula } from './PixPilula'
import { useWabUnread } from '@/components/navigation/wab-unread-provider'

interface ConversationItemProps {
  conversation: ConversationWithPreview
  isActive?: boolean
  query?: string
}

// Classes literais para o compilador do Tailwind v4 não purgar
const TAG_COLOR_CLASSES: Record<string, { bg: string; text: string }> = {
  amber:  { bg: 'bg-amber-100',  text: 'text-amber-800'  },
  rose:   { bg: 'bg-rose-100',   text: 'text-rose-800'   },
  sky:    { bg: 'bg-sky-100',    text: 'text-sky-800'    },
  violet: { bg: 'bg-violet-100', text: 'text-violet-800' },
  orange: { bg: 'bg-orange-100', text: 'text-orange-800' },
  teal:   { bg: 'bg-teal-100',   text: 'text-teal-800'   },
  pink:   { bg: 'bg-pink-100',   text: 'text-pink-800'   },
  indigo: { bg: 'bg-indigo-100', text: 'text-indigo-800' },
  lime:   { bg: 'bg-lime-100',   text: 'text-lime-800'   },
  cyan:   { bg: 'bg-cyan-100',   text: 'text-cyan-800'   },
}

function TagBadge({ name, color }: { name: string; color: string }) {
  const colors = TAG_COLOR_CLASSES[color] ?? { bg: 'bg-muted', text: 'text-muted-foreground' }
  return (
    <span title={name} className={cn(
      'min-w-0 truncate rounded-full px-1.5 text-[10px] font-medium leading-4',
      colors.bg, colors.text
    )}>
      {name}
    </span>
  )
}

function formatTime(date: Date | string | null): string {
  if (!date) return ''
  const d = parseMessageTimestamp(date)
  const now = new Date()

  // Formatador para obter a data local no formato YYYY-MM-DD no fuso de Recife
  const fmt = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'America/Recife',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  })

  const dStr = fmt.format(d) // "YYYY-MM-DD"
  const nowStr = fmt.format(now) // "YYYY-MM-DD"

  if (dStr === nowStr) {
    return d.toLocaleTimeString('pt-BR', {
      hour: '2-digit',
      minute: '2-digit',
      timeZone: 'America/Recife',
    })
  }

  const yesterday = new Date(now)
  yesterday.setDate(yesterday.getDate() - 1)
  const yesterdayStr = fmt.format(yesterday)

  if (dStr === yesterdayStr) {
    return 'Ontem'
  }

  const diffTime = now.getTime() - d.getTime()
  const diffDays = diffTime / (1000 * 60 * 60 * 24)
  if (diffDays < 7 && diffDays >= 0) {
    return d.toLocaleDateString('pt-BR', {
      weekday: 'short',
      timeZone: 'America/Recife',
    })
  }

  return d.toLocaleDateString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    timeZone: 'America/Recife',
  })
}

export function ConversationItem({ conversation, isActive, query }: ConversationItemProps) {
  const { contact, messages, last_message_at, conversation_tags } = conversation
  const porConversa = useWabUnread()?.porConversa
  const unreadCount = porConversa ? (porConversa[conversation.id] ?? 0) : conversation.unreadCount
  const lastMsg = messages[0]
  const hasUnread = unreadCount > 0
  const initials = iniciaisDoContato(contact)

  const visibleTags = conversation_tags.slice(0, 2)
  const extraTags = conversation_tags.length - 2
  const atencao = conversation.atencaoIa ?? null
  const pix = pilulaDaLista(conversation.pix, Boolean(conversation.aguardando_desde), lastMsg)
  const pilula = pix && <PixPilula estado={pix.estado} valorCentavos={pix.valorCentavos} />
  const temEtiquetas = Boolean(conversation.aguardando_desde) || visibleTags.length > 0
  const falhou = lastMsg?.direction === 'outbound' && lastMsg.status === 'failed'
  const previa = !lastMsg ? 'Sem mensagens' : ehCodigoPix(lastMsg) ? (falhou ? 'Código Pix não enviado' : 'Código Pix') : lastMsg.content

  return (
    <Link
      href={`/inbox/${conversation.id}${query ? `?${query}` : ''}`}
      onClick={() => {
        perfStart('chat-open')
        setPendingChatPreview({ id: conversation.id, name: nomeDoContato(contact), initials })
      }}
      className={cn(
        'flex items-center gap-3 px-3 transition-colors active:bg-muted/80',
        atencao || pix ? 'min-h-19 py-[7px]' : 'h-19',
        isActive ? 'bg-primary/10' : 'hover:bg-muted/50'
      )}
    >
      {/* Avatar */}
      <AvatarContato iniciais={initials} />

      {/* Info */}
      <div className={cn('flex-1 min-w-0', atencao || pix ? 'min-h-[62px]' : 'h-[62px]')}>
        <div className="flex items-center justify-between gap-2">
          <p className={cn('text-sm truncate', hasUnread ? 'font-bold' : 'font-semibold')}>
            {nomeDoContato(contact)}
          </p>
          {Boolean(conversation.silencios?.length) && (
            <BellOff className="w-3.5 h-3.5 shrink-0 mr-auto text-muted-foreground" aria-label="Avisos silenciados" />
          )}
          <span className={cn('text-xs shrink-0', hasUnread ? 'text-green-600 font-medium' : 'text-muted-foreground')}>
            {formatTime(last_message_at)}
          </span>
        </div>
        <div className="flex min-h-5 items-center justify-between gap-1 mt-0.5">
          {pix?.noLugar ? pilula : (
            <div className="flex items-center gap-1 text-xs text-muted-foreground min-w-0">
              {lastMsg && lastMsg.direction === 'outbound' && (
                <span className="shrink-0 flex items-center">
                  {falhou ? (
                    <AlertCircle className="w-[14px] h-[14px] text-destructive" aria-label="Não enviada" />
                  ) : lastMsg.status === 'pending' ? (
                    <Clock className="w-[14px] h-[14px]" />
                  ) : lastMsg.status === 'read' ? (
                    <CheckCheck className="w-[14px] h-[14px] text-accent" />
                  ) : lastMsg.status === 'delivered' ? (
                    <CheckCheck className="w-[14px] h-[14px]" />
                  ) : (
                    <Check className="w-[14px] h-[14px]" />
                  )}
                </span>
              )}
              <span className={cn('truncate', hasUnread && 'text-foreground font-medium')}>
                {previa}
              </span>
            </div>
          )}
          {hasUnread && (
            <span className="shrink-0 min-w-[20px] h-5 bg-green-500 text-white text-[11px] font-bold rounded-full flex items-center justify-center px-1.5 leading-none">
              {unreadCount > 99 ? '99+' : unreadCount}
            </span>
          )}
        </div>

        {/* Com destaque da IA, o pagamento vem antes dele */}
        {pix && !pix.noLugar && atencao && <div className="mt-1 flex">{pilula}</div>}

        {/* Destaque da IA (etapa 7): linha própria para o motivo não ser cortado no celular */}
        {atencao && (
          <div
            title={atencao.motivo ? `${rotuloAtencaoIa(atencao.tipo)}: ${atencao.motivo}` : rotuloAtencaoIa(atencao.tipo)}
            className="mt-1 flex items-center gap-1 min-w-0 text-[11px] leading-4"
          >
            <span
              className={cn(
                'inline-flex shrink-0 items-center gap-1 rounded-full px-1.5 font-medium text-[10px] leading-4',
                atencao.tipo === 'orcamento'
                  ? 'bg-[#C79A34]/20 text-[#7A5C12]'
                  : 'bg-amber-100/90 text-amber-900',
              )}
            >
              <Sparkles className="size-2.5 shrink-0" />
              {rotuloAtencaoIa(atencao.tipo)}
            </span>
            {atencao.motivo && (
              <span className="min-w-0 truncate text-muted-foreground">{atencao.motivo}</span>
            )}
          </div>
        )}

        {/* Tags — máx 2 visíveis + chip +N */}
        {(temEtiquetas || (pix && !pix.noLugar && !atencao)) && (
          <div className={cn('mt-1 flex items-center gap-1', pix && !pix.noLugar && 'flex-wrap')}>
            {pix && !pix.noLugar && !atencao && pilula}
            {temEtiquetas && (
              <div className="flex min-w-0 max-w-full items-center gap-1 whitespace-nowrap overflow-hidden">
                {conversation.aguardando_desde && <AguardandoBadge desde={conversation.aguardando_desde} />}
                {visibleTags.map(ct => (
                  <TagBadge key={ct.tagId} name={ct.tag.name} color={ct.tag.color} />
                ))}
                {extraTags > 0 && (
                  <span className="shrink-0 text-[10px] text-muted-foreground font-medium">
                    +{extraTags}
                  </span>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </Link>
  )
}
