'use client'

import { Fragment, useMemo, useState } from 'react'
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { cn } from '@/lib/utils'
import { separarLinks } from '@/lib/whatsapp/links-no-texto'

/** O WhatsApp do cliente mostra *texto* em negrito; aqui também, sem os asteriscos. */
const comNegrito = (texto: string) => texto.split(/(?<![\p{L}\d*])\*(\S(?:[^*\n]*\S)?)\*(?![\p{L}\d*])/gu)
  .map((p, i) => (i % 2 ? <strong key={i} className="font-semibold">{p}</strong> : p))

/** Texto da mensagem com links clicáveis: o site da loja abre direto, os outros pedem confirmação. */
export function TextoComLinks({ texto, selecionando }: { texto: string; selecionando: boolean }) {
  const pedacos = useMemo(() => separarLinks(texto), [texto])
  const [externo, setExterno] = useState<{ href: string; host: string } | null>(null)

  return (
    <>
      {pedacos.map((p, i) => p.href ? (
        <a
          key={i}
          href={p.href}
          target="_blank"
          rel="noopener noreferrer"
          draggable={false}
          // Selecionando mensagens, o toque marca a bolha em vez de abrir o link.
          className={cn('underline underline-offset-2 [-webkit-touch-callout:none]', selecionando && 'pointer-events-none')}
          onClick={(e) => {
            if (selecionando) { e.preventDefault(); return }
            if (p.daLoja) return
            e.preventDefault()
            setExterno({ href: p.href!, host: p.host! })
          }}
          // No toque, segurar o link seleciona a mensagem; sem isto o menu do navegador abriria junto.
          onContextMenu={(e) => {
            if ((e.nativeEvent as PointerEvent).pointerType === 'touch') e.preventDefault()
          }}
        >
          {p.texto}
        </a>
      ) : <Fragment key={i}>{comNegrito(p.texto)}</Fragment>)}

      {externo && (
        <AlertDialog open onOpenChange={(aberto) => { if (!aberto) setExterno(null) }}>
          <AlertDialogContent className="rounded-2xl">
            <AlertDialogHeader>
              <AlertDialogTitle>Abrir este link?</AlertDialogTitle>
              <AlertDialogDescription>Ele leva para fora do site da loja. Abra só se confiar no endereço.</AlertDialogDescription>
            </AlertDialogHeader>
            <div className="min-w-0 rounded-xl border bg-card px-3 py-2 text-sm">
              <p className="font-semibold break-all">{externo.host}</p>
              <p className="mt-0.5 max-h-24 overflow-y-auto text-xs break-all text-muted-foreground">{externo.href}</p>
            </div>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancelar</AlertDialogCancel>
              <AlertDialogAction asChild>
                <a href={externo.href} target="_blank" rel="noopener noreferrer">Abrir link</a>
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      )}
    </>
  )
}
