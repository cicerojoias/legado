'use client'

import { useEffect, useState } from 'react'
import { parseMessageTimestamp } from '@/lib/utils'

export function AguardandoBadge({ desde }: { desde: Date | string }) {
  const [agora, setAgora] = useState<number | null>(null)

  useEffect(() => {
    const atualizar = () => setAgora(Date.now())
    atualizar()
    const minuto = window.setInterval(atualizar, 60_000)
    return () => window.clearInterval(minuto)
  }, [])

  const minutos = agora === null ? null : Math.max(
    0, Math.floor((agora - parseMessageTimestamp(desde).getTime()) / 60_000),
  )
  const tempo = minutos === null || !Number.isFinite(minutos) ? '' : minutos < 60
    ? `há ${minutos} min`
    : minutos < 1440 ? `há ${Math.floor(minutos / 60)} h` : `há ${Math.floor(minutos / 1440)} d`

  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-1.5 text-[10px] font-medium leading-4 text-amber-900">
      Aguardando{tempo && <span className="font-normal">{tempo}</span>}
    </span>
  )
}
