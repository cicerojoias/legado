'use client'

import { useEffect, useState, useTransition } from 'react'
import { ChevronDown, ChevronUp, Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { Switch } from '@/components/ui/switch'
import { cn } from '@/lib/utils'
import type { ExemploPlacar, ResumoPlacarAssunto } from '@/lib/whatsapp/placar'
import { carregarExemplosPlacar, carregarPainelIA, mudarAssuntoIA, mudarChaveIA, type PainelIA as Dados } from '../actions/ia'

type Chave = Dados['chaves'][number]['chave']

const TEXTOS: Record<Chave, { nome: string; explica: string }> = {
  chave_sugestoes: { nome: 'Sugestões para a equipe', explica: 'A IA sugere uma resposta e a equipe decide se usa.' },
  chave_envio_automatico: { nome: 'Resposta automática', explica: 'A IA responde o cliente sozinha nos assuntos liberados.' },
  chave_aviso_fechado: { nome: 'Aviso de loja fechada', explica: 'Avisa o cliente que escreve fora do horário.' },
}

const reais = (centavos: number) => (centavos / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })

const fmtData = (iso: string) =>
  new Intl.DateTimeFormat('pt-BR', {
    timeZone: 'America/Recife',
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(iso))

function SeloStatus({ status, seguidos, meta }: { status: ResumoPlacarAssunto['status']; seguidos: number; meta: number }) {
  if (status === 'bloqueado') {
    return <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-rose-100 text-rose-800">Bloqueado</span>
  }
  if (status === 'liberado') {
    return <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-emerald-600 text-white">Liberado</span>
  }
  if (status === 'pronto_revisao') {
    return <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800">Pronto p/ revisão</span>
  }
  return <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-muted text-muted-foreground tabular-nums">{seguidos}/{meta}</span>
}

export function PainelIA() {
  const [dados, setDados] = useState<Dados | null>(null)
  const [erro, setErro] = useState(false)
  const [salvando, startTransition] = useTransition()
  const [aberto, setAberto] = useState<string | null>(null)
  const [exemplos, setExemplos] = useState<Record<string, ExemploPlacar[] | 'carregando' | 'erro'>>({})
  // Liberar e desbloquear pedem um segundo toque (confirmação sem janela do navegador).
  const [confirmando, setConfirmando] = useState<string | null>(null)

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

  function acaoAssunto(assunto: string, acao: 'liberar' | 'bloquear' | 'desbloquear') {
    const chave = `${assunto}:${acao}`
    if (acao !== 'bloquear' && confirmando !== chave) { setConfirmando(chave); return }
    setConfirmando(null)
    startTransition(async () => {
      const r = await mudarAssuntoIA(assunto, acao).catch(() => ({ success: false, message: 'Sem conexão. Tente novamente.', placar: undefined }))
      if (!r.success || !r.placar) { toast.error(r.message ?? 'Erro ao salvar.'); return }
      const placar = r.placar
      setDados((d) => d && { ...d, placar })
      toast.success(acao === 'liberar' ? 'Assunto liberado.' : acao === 'bloquear' ? 'Assunto bloqueado.' : 'Assunto desbloqueado: volta a contar do zero.')
    })
  }

  function alternarAssunto(assunto: string) {
    if (aberto === assunto) { setAberto(null); return }
    setAberto(assunto)
    if (exemplos[assunto] && exemplos[assunto] !== 'erro') return
    setExemplos((prev) => ({ ...prev, [assunto]: 'carregando' }))
    carregarExemplosPlacar(assunto)
      .then((lista) => setExemplos((prev) => ({ ...prev, [assunto]: lista ?? 'erro' })))
      .catch(() => setExemplos((prev) => ({ ...prev, [assunto]: 'erro' })))
  }

  if (erro) return <p className="px-4 py-8 text-sm text-center text-muted-foreground">Não foi possível carregar. Feche e abra de novo.</p>
  if (!dados) return <div className="flex justify-center py-12"><Loader2 className="w-5 h-5 animate-spin text-muted-foreground" /></div>

  const { gasto, chaves, placar, meta } = dados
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
        {meta && (
          <p className="text-xs text-muted-foreground leading-relaxed">
            Mensagens enviadas na Meta no mês: <span className="tabular-nums font-medium text-foreground">{meta.enviadas} / {meta.limite}</span>.
            {meta.enviadas >= meta.limite ? ' Limite atingido: a IA não responde sozinha até o dia 1º.' : ' No limite, a IA para de responder sozinha até o dia 1º.'}
          </p>
        )}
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

      <section className="space-y-3 border-t pt-4 pb-2">
        <div>
          <p className="text-sm font-medium">Placar por assunto</p>
          <p className="text-xs text-muted-foreground mt-0.5 leading-relaxed">
            Meta: 5 acertos seguidos para sua revisão. A IA só responde sozinha nos assuntos liberados e com a Resposta automática ligada. Toque num assunto para ver exemplos, quem marcou e liberar ou bloquear.
          </p>
        </div>

        <div className="space-y-2">
          {placar.map((item) => {
            const expandido = aberto === item.assunto
            const lista = exemplos[item.assunto]
            return (
              <div key={item.assunto} className="rounded-xl border bg-background overflow-hidden">
                <button
                  type="button"
                  onClick={() => alternarAssunto(item.assunto)}
                  className="w-full px-3 py-2.5 flex items-center justify-between gap-2 text-left hover:bg-muted/40"
                  aria-expanded={expandido}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-medium">{item.rotulo}</span>
                      <SeloStatus status={item.status} seguidos={item.acertosSeguidos} meta={item.meta} />
                    </div>
                    <p className="text-[11px] text-muted-foreground mt-1 tabular-nums">
                      {item.acertos} acerto{item.acertos === 1 ? '' : 's'} · {item.erros} erro{item.erros === 1 ? '' : 's'} · {item.enviariaTotal} teria enviado
                    </p>
                  </div>
                  {expandido ? <ChevronUp className="size-4 shrink-0 text-muted-foreground" /> : <ChevronDown className="size-4 shrink-0 text-muted-foreground" />}
                </button>

                {expandido && (
                  <div className="border-t bg-muted/20 px-3 py-2.5 space-y-2">
                    {item.status === 'bloqueado' && (
                      <p className="text-[11px] text-rose-700 leading-relaxed">
                        Bloqueado após erro ou 👎. Se nenhum exemplo abaixo mostrar erro, o 👎 pode ter sido desfeito depois de 15 s ou veio de conversa limpa.
                      </p>
                    )}

                    {item.status === 'pronto_revisao' && (
                      <BotaoAssunto
                        texto={confirmando === `${item.assunto}:liberar` ? 'Toque de novo para liberar' : 'Liberar resposta automática'}
                        explica="A IA passa a responder sozinha só as mensagens que chegarem depois. Revise os exemplos abaixo antes."
                        onClick={() => acaoAssunto(item.assunto, 'liberar')}
                        disabled={salvando}
                      />
                    )}
                    {item.status === 'liberado' && (
                      <BotaoAssunto
                        texto="Bloquear agora"
                        explica="A IA para de responder sozinha neste assunto na hora; as sugestões continuam."
                        onClick={() => acaoAssunto(item.assunto, 'bloquear')}
                        disabled={salvando}
                        perigo
                      />
                    )}
                    {item.status === 'bloqueado' && (
                      <BotaoAssunto
                        texto={confirmando === `${item.assunto}:desbloquear` ? 'Toque de novo para desbloquear' : 'Desbloquear'}
                        explica="Volta a contar do zero: precisa de 5 acertos seguidos e da sua revisão para liberar."
                        onClick={() => acaoAssunto(item.assunto, 'desbloquear')}
                        disabled={salvando}
                      />
                    )}

                    {lista === 'carregando' && (
                      <div className="flex justify-center py-4"><Loader2 className="size-4 animate-spin text-muted-foreground" /></div>
                    )}
                    {lista === 'erro' && (
                      <p className="text-xs text-muted-foreground py-2">Não foi possível carregar os exemplos.</p>
                    )}
                    {Array.isArray(lista) && lista.length === 0 && (
                      <p className="text-xs text-muted-foreground py-2">Nenhuma marcação ainda neste assunto.</p>
                    )}
                    {Array.isArray(lista) && lista.map((ex) => (
                      <div key={ex.id} className="rounded-lg border bg-background p-2.5 space-y-1.5 text-xs">
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <span className="text-muted-foreground tabular-nums" suppressHydrationWarning>
                            {fmtData(ex.criadoEm)} · {ex.origem === 'regra' ? 'Regra' : 'IA'}
                          </span>
                          <div className="flex items-center gap-1 flex-wrap">
                            {ex.avaliacao === 'boa' && <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800">👍</span>}
                            {ex.avaliacao === 'ruim' && <span className="px-1.5 py-0.5 rounded bg-rose-100 text-rose-800">👎</span>}
                            {ex.resultado === 'acerto' && <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700">Acerto</span>}
                            {ex.resultado === 'erro' && <span className="px-1.5 py-0.5 rounded bg-rose-50 text-rose-700">Erro</span>}
                            {ex.enviariaEm && !ex.enviadaPelaIa && <span className="px-1.5 py-0.5 rounded bg-amber-50 text-amber-800">Teria enviado</span>}
                            {ex.enviadaPelaIa && <span className="px-1.5 py-0.5 rounded bg-emerald-600 text-white">Enviada pela IA</span>}
                          </div>
                        </div>
                        {ex.item && ex.item !== 'nenhum' && (
                          <p className="text-[11px] text-muted-foreground">Base: {ex.item}</p>
                        )}
                        {ex.texto && (
                          <p className="whitespace-pre-wrap break-words leading-relaxed">{ex.texto}</p>
                        )}
                        {ex.textoEnviado && (
                          <p className="whitespace-pre-wrap break-words leading-relaxed border-l-2 border-rose-300 pl-2 text-muted-foreground">
                            <span className="font-medium text-foreground">Equipe mandou: </span>{ex.textoEnviado}
                          </p>
                        )}
                        {(ex.avaliadaPorNome || ex.usadaPorNome) && (
                          <p className="text-[11px] text-muted-foreground">
                            {ex.avaliadaPorNome ? `Avaliou: ${ex.avaliadaPorNome}` : ''}
                            {ex.avaliadaPorNome && ex.usadaPorNome ? ' · ' : ''}
                            {ex.usadaPorNome ? `Usou: ${ex.usadaPorNome}` : ''}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      </section>
    </div>
  )
}

function BotaoAssunto({ texto, explica, onClick, disabled, perigo }: {
  texto: string
  explica: string
  onClick: () => void
  disabled: boolean
  perigo?: boolean
}) {
  return (
    <div className="space-y-1 pb-1">
      <button
        type="button"
        onClick={onClick}
        disabled={disabled}
        className={cn(
          'w-full rounded-lg px-3 py-2 text-sm font-medium disabled:opacity-60',
          perigo ? 'bg-rose-600 text-white hover:bg-rose-700' : 'bg-primary text-primary-foreground hover:bg-primary/90',
        )}
      >
        {texto}
      </button>
      <p className="text-[11px] text-muted-foreground leading-relaxed">{explica}</p>
    </div>
  )
}
