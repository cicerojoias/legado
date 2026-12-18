'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Tags, X } from 'lucide-react'
import { Popover } from 'radix-ui'
import { cn } from '@/lib/utils'
import { assignTag, removeTag } from '../actions/tag-conversation'
import type { WaTag } from '@prisma/client'
import type { TagWithMeta } from './types'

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

const TAG_DOT_CLASSES: Record<string, string> = {
  amber:  'bg-amber-400',
  rose:   'bg-rose-400',
  sky:    'bg-sky-400',
  violet: 'bg-violet-400',
  orange: 'bg-orange-400',
  teal:   'bg-teal-400',
  pink:   'bg-pink-400',
  indigo: 'bg-indigo-400',
  lime:   'bg-lime-400',
  cyan:   'bg-cyan-400',
}

interface ConversationTagPanelProps {
  conversationId: string
  currentTags:    TagWithMeta[]
  availableTags:  WaTag[]
}

export function ConversationTagPanel({ conversationId, currentTags, availableTags }: ConversationTagPanelProps) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [isPending, startTransition] = useTransition()
  const appliedTagIds = new Set(currentTags.map(ct => ct.tagId))
  const tagsToAdd = availableTags.filter(t => !appliedTagIds.has(t.id))

  function handleAssign(tagId: string) {
    setOpen(false)
    startTransition(async () => {
      await assignTag(conversationId, tagId)
      router.refresh()
    })
  }

  function handleRemove(tagId: string) {
    startTransition(async () => {
      await removeTag(conversationId, tagId)
      router.refresh()
    })
  }

  if (currentTags.length === 0 && availableTags.length === 0) return null

  const firstTag = currentTags[0]?.tag
  const firstColors = firstTag && TAG_COLOR_CLASSES[firstTag.color]

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger
        className="flex h-10 min-w-10 max-w-[32%] items-center justify-center rounded-lg text-primary hover:bg-muted xl:max-w-[48%]"
        aria-label={`Etiquetas da conversa (${currentTags.length})`}
      >
        {firstTag ? (
          <span className={cn(
            'flex min-w-0 items-center gap-1 rounded-full px-2 py-1 text-[11px] font-medium',
            firstColors?.bg ?? 'bg-muted', firstColors?.text ?? 'text-primary'
          )}>
            <span className="truncate">{firstTag.name}</span>
            {currentTags.length > 1 && (
              <>
                <span className="shrink-0 xl:hidden">+{currentTags.length - 1}</span>
                <span className="hidden truncate xl:block">
                  · {currentTags.slice(1).map(({ tag }) => tag.name).join(' · ')}
                </span>
              </>
            )}
          </span>
        ) : (
          <Tags className="size-4" />
        )}
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content align="end" collisionPadding={8} aria-label="Etiquetas" className="z-[60] max-h-[50dvh] w-56 overflow-auto rounded-xl border bg-card p-2 shadow-lg">
          {currentTags.map(({ tagId, tag }) => {
            const colors = TAG_COLOR_CLASSES[tag.color]
            return (
              <div key={tagId} className="flex items-center justify-between pl-2 text-xs">
                <span className={cn('rounded-full px-2 py-1 break-all', colors?.bg, colors?.text)}>{tag.name}</span>
                <button
                  onClick={() => handleRemove(tagId)}
                  disabled={isPending}
                  className="grid size-10 shrink-0 place-items-center rounded-lg hover:bg-muted disabled:opacity-40"
                  aria-label={`Remover tag ${tag.name}`}
                >
                  <X className="size-4" />
                </button>
              </div>
            )
          })}
          {tagsToAdd.length > 0 && <p className="px-2 py-1 text-xs font-semibold text-muted-foreground">Adicionar etiqueta</p>}
          {tagsToAdd.map(t => (
            <button
              key={t.id}
              onClick={() => handleAssign(t.id)}
              disabled={isPending}
              className="flex min-h-10 w-full items-center gap-2 rounded-lg px-2 text-left text-xs break-all hover:bg-muted disabled:opacity-40"
            >
              <span className={cn('size-2.5 shrink-0 rounded-full', TAG_DOT_CLASSES[t.color] ?? 'bg-muted-foreground')} />
              {t.name}
            </button>
          ))}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  )
}
