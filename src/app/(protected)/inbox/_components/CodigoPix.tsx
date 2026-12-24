import { QrCode } from 'lucide-react'

/** A equipe vê uma linha; o cliente recebe o código puro, em mensagem própria. */
export function CodigoPix({ codigo }: { codigo: string }) {
  return (
    <span data-codigo className="flex items-center gap-2 text-sm">
      <QrCode className="size-4 shrink-0" />
      <span className="min-w-0">
        <span className="block font-medium">Código Pix</span>
        <span className="block truncate text-xs opacity-70">{codigo.slice(0, 8)}…{codigo.slice(-4)}</span>
      </span>
    </span>
  )
}
