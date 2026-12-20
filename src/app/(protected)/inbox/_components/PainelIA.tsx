'use client'

import { useEffect, useState, useTransition } from 'react'
import { Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { Switch } from '@/components/ui/switch'
import { cn } from '@/lib/utils'
import { carregarPainelIA, mudarChaveIA, type PainelIA as Dados } from '../actions/ia'

type Chave = Dados['chaves'][number]['chave']

const TEXTOS: Record<Chave, { nome: string; explica: string }> = {
  chave_sugestoes: { nome: 'Sugestões para a equipe', explica: 'A IA sugere uma resposta e a equipe decide se usa.' },
  chave_envio_automatico: { nome: 'Resposta automática', explica: 'A IA responde o cliente sozinha nos assuntos liberados.' },
  chave_aviso_fechado: { nome: 'Aviso de loja fechada', explica: 'Avisa o cliente que escreve fora do horário.' },
}

const reais = (centavos: number) => (centavos / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })

export function PainelIA() {
  const [dados, setDados] = useState<Dados | null>(null)
  const [erro, setErro] = useState(false)
  const [salvando, startTransition] = useTransition()

  useEffect(() => {
    let ativo = true
    carregarPainelIA()
      .then((d) => { if (ativo) { setDados(d); setErro(!d) } })
      .catch(() => { if (ativo) setErro(true) })
    return () => { ativo = false }
  }, [])

  function mudar(chave: Chave, ligada: boolean) {
    startTransition(async () => {
      const r = await mudarChaveIA(chave, ligada).catch(() => ({ success: false, message: 'Sem conexão. Tente novamente.' }))
      if (!r.success) { toast.error(r.message ?? 'Erro ao salvar.'); return }
      setDados((d) => d && { ...d, chaves: d.chaves.map((c) => c.chave === chave ? { ...c, ligada } : c) })
    })
  }

  if (erro) return <p className="px-4 py-8 text-sm text-center text-muted-foreground">Não foi possível carregar. Feche e abra de novo.</p>
  if (!dados) return <div className="flex justify-center py-12"><Loader2 className="w-5 h-5 animate-spin text-muted-foreground" /></div>

  const { gasto, chaves } = dados
  const parte = gasto.tetoCentavos > 0 ? Math.min(100, (gasto.usadoCentavos / gasto.tetoCentavos) * 100) : 100

  return (
    <div className="overflow-y-auto px-4 py-4 space-y-6">
      <section className="space-y-2">
        <div className="flex items-baseline justify-between gap-3">
          <p className="text-sm font-medium">Gasto do mês</p>
          <p className="text-sm tabular-nums">{reais(gasto.usadoCentavos)} de {reais(gasto.tetoCentavos)}</p>
        </div>
        <div className="h-2 rounded-full bg-muted overflow-hidden" role="progressbar" aria-label="Gasto da IA no mês" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(parte)}>
          <div
            className={cn('h-full rounded-full', gasto.nivel === 'teto' ? 'bg-destructive' : gasto.nivel === 'oitenta' ? 'bg-amber-500' : 'bg-primary')}
            style={{ width: `${parte}%` }}
          />
        </div>
        <p className="text-xs text-muted-foreground leading-relaxed">
          {gasto.nivel === 'teto'
            ? 'Limite atingido: o Assistente, as sugestões e o texto dos áudios voltam no dia 1º. Mensagens e avisos seguem normais.'
            : 'Valor estimado do Assistente, das sugestões e do texto dos áudios. No limite, a IA para até o dia 1º; mensagens e avisos continuam.'}
        </p>
      </section>

      <section className="space-y-4 pb-2">
        {chaves.map(({ chave, ligada, liberada }) => (
          <div key={chave} className="flex items-start justify-between gap-4">
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium">
                {TEXTOS[chave].nome}
                {!liberada && <span className="ml-2 text-[11px] font-medium px-2 py-0.5 rounded-full bg-muted text-muted-foreground">Em breve</span>}
              </p>
              <p className="text-xs text-muted-foreground mt-1 leading-relaxed">{TEXTOS[chave].explica}</p>
            </div>
            <Switch
              checked={ligada}
              disabled={salvando || (!liberada && !ligada)}
              onCheckedChange={(v) => mudar(chave, v)}
              aria-label={TEXTOS[chave].nome}
            />
          </div>
        ))}
      </section>
    </div>
  )
}
