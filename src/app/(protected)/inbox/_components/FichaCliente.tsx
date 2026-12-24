'use client'

import { useState, type ReactNode } from 'react'
import { useRouter } from 'next/navigation'
import { Dialog } from 'radix-ui'
import { ArrowLeft, ChevronDown, History, Loader2, NotebookPen, Pencil, Plus, Trash2, UserRound, type LucideIcon } from 'lucide-react'
import { toast } from 'sonner'
import { cn } from '@/lib/utils'
import { iniciaisDoContato, nomeDoContato, telefoneOuUsuario } from '@/lib/whatsapp/contato'
import { emailValido, type CampoFicha } from '@/lib/pix/pedido'
import type { FichaTela } from '@/lib/pix/tela'
import { createConversationNote, deleteConversationNote, updateConversationNote } from '../actions/notes'
import { salvarFichaAction } from '../actions/pix'
import { AvatarContato } from './AvatarContato'
import { usePix, type SecaoFicha } from './PixContext'
import { LinhaCobranca } from './PixPaineis'
import { campo, MENSAGENS, quando } from './pix-ui'
import type { ConversationNoteWithAuthor } from './types'
import { useVoltarFecha } from './useVoltarFecha'

/** Ficha do cliente: dados, observações internas (só a equipe vê) e histórico de Pix. */

const CAMPO_DA_TELA: Record<CampoFicha, keyof FichaTela> = { nome: 'nomePersonalizado', email: 'email', resumo: 'resumo' }

export default function FichaCliente() {
  const { conversationId, contato, notas, dados, ficha: aberta, fecharFicha, abrirPainel, aplicarFicha } = usePix()
  const [secao, setSecao] = useState<SecaoFicha | null>(aberta?.secao ?? null)
  useVoltarFecha(true, fecharFicha)

  const f = dados?.ficha
  const pix = dados?.cobrancas ?? []
  const pendentes = pix.filter((c) => c.estado === 'pendente').length
  const alternar = (s: SecaoFicha) => setSecao((atual) => (atual === s ? null : s))

  async function salvar(campoDaFicha: CampoFicha, valor: string): Promise<boolean> {
    try {
      const r = await salvarFichaAction(conversationId, { campo: campoDaFicha, valor })
      if (!r.success) { toast.error(MENSAGENS[r.code]); return false }
      aplicarFicha({ [CAMPO_DA_TELA[campoDaFicha]]: r.valor })
      // A lista ao lado guarda o contato e não recebe a tabela dele pelo tempo real.
      if (campoDaFicha === 'nome') {
        window.dispatchEvent(new CustomEvent('wab-conversation-update', { detail: { id: conversationId, contact: { ...contato, nome_personalizado: r.valor } } }))
      }
      return true
    } catch {
      toast.error('Sem conexão. Tente de novo')
      return false
    }
  }

  return (
    <Dialog.Root open onOpenChange={(a) => { if (!a) fecharFicha() }}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[60] bg-black/40 max-md:hidden" />
        <Dialog.Content data-ficha onOpenAutoFocus={(e) => e.preventDefault()} aria-describedby={undefined}
          className="fixed inset-0 z-[60] flex flex-col bg-background outline-none md:left-auto md:w-[420px] md:border-l">
          <div className="flex shrink-0 items-center gap-1 border-b bg-[#FAF8F2] px-1 pb-1.5 pt-[calc(0.375rem+env(safe-area-inset-top))]">
            <Dialog.Close aria-label="Voltar para a conversa" className="grid size-10 place-items-center rounded-full text-muted-foreground"><ArrowLeft className="size-5" /></Dialog.Close>
            <Dialog.Title className="text-[15px] font-semibold text-primary">Ficha do cliente</Dialog.Title>
          </div>
          <div className="min-h-0 flex-1 space-y-2.5 overflow-y-auto overscroll-contain p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
            <div className="flex items-center gap-3 px-1 pb-2 pt-1">
              <AvatarContato iniciais={iniciaisDoContato(contato)} tamanho="gg" />
              <div className="min-w-0">
                <p data-nome-ficha className="break-words text-lg font-semibold leading-tight">{nomeDoContato(contato)}</p>
                <p className="text-sm text-muted-foreground">{telefoneOuUsuario(contato)}</p>
              </div>
            </div>
            <Secao id="dados" titulo="Dados do cliente" resumo={!f ? 'Carregando…' : f.email ?? 'Sem e-mail'} Icone={UserRound} aberta={secao === 'dados'} alternar={alternar}>
              {f && (
                <div className="divide-y">
                  <Editavel rotulo="Nome personalizado" valor={f.nomePersonalizado ?? ''} vazio="Usa o nome do WhatsApp" max={80} salvar={(v) => salvar('nome', v)} />
                  <Editavel rotulo="Nome no WhatsApp" valor={contato.name ?? ''} vazio="Não informado" />
                  <Editavel rotulo="E-mail" valor={f.email ?? ''} vazio="Não informado" tipo="email" max={254} salvar={(v) => salvar('email', v)} />
                </div>
              )}
            </Secao>
            <Secao id="notas" titulo="Observações internas" resumo={notas.length ? `${notas.length} ${notas.length === 1 ? 'anotação' : 'anotações'}` : 'Nenhuma anotação'} Icone={NotebookPen} aberta={secao === 'notas'} alternar={alternar}>
              {f && (
                <div className="mt-3 rounded-xl bg-[#F8F3E4] px-3">
                  <Editavel longo rotulo="Informações importantes" valor={f.resumo ?? ''} vazio="Nada registrado" max={1000} salvar={(v) => salvar('resumo', v)} />
                </div>
              )}
              <Anotacoes conversationId={conversationId} notas={notas} />
            </Secao>
            <Secao id="pix" titulo="Histórico de Pix" resumo={!dados ? 'Carregando…' : pix.length ? `${pix.length} ${pix.length === 1 ? 'cobrança' : 'cobranças'}${pendentes ? `, ${pendentes} aguardando` : ''}` : 'Nenhuma cobrança'} Icone={History} aberta={secao === 'pix'} alternar={alternar}>
              <div className="-mx-3 divide-y">{pix.map((c) => <LinhaCobranca key={c.id} c={c} abrir={() => abrirPainel({ tipo: 'cobranca', id: c.id })} />)}</div>
            </Secao>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

function Secao({ id, titulo, resumo, Icone, aberta, alternar, children }: {
  id: SecaoFicha; titulo: string; resumo: string; Icone: LucideIcon; aberta: boolean; alternar: (s: SecaoFicha) => void; children: ReactNode
}) {
  return (
    <section data-secao={id} className="rounded-2xl border bg-card">
      <button type="button" aria-expanded={aberta} onClick={() => alternar(id)} className="flex min-h-15 w-full items-center gap-3 px-3 py-2 text-left">
        <span className="grid size-9 shrink-0 place-items-center rounded-full bg-primary/10 text-primary"><Icone className="size-4.5" /></span>
        <span className="min-w-0 flex-1"><span className="block text-sm font-semibold">{titulo}</span><span className="block truncate text-xs text-muted-foreground">{resumo}</span></span>
        <ChevronDown className={cn('size-4 shrink-0 text-muted-foreground', aberta && 'rotate-180')} />
      </button>
      {aberta && <div className="border-t px-3 pb-3">{children}</div>}
    </section>
  )
}

/** Cancelar e Salvar de qualquer edição da ficha. */
function Botoes({ cancelar, salvar, salvando, desligado }: { cancelar: () => void; salvar: () => void; salvando: boolean; desligado?: boolean }) {
  return (
    <div className="mt-2 flex justify-end gap-1">
      <button type="button" disabled={salvando} onClick={cancelar} className="min-h-10 px-4 text-sm font-medium text-muted-foreground">Cancelar</button>
      <button type="button" disabled={salvando || desligado} onClick={salvar} className="grid min-h-10 min-w-20 place-items-center rounded-full bg-primary px-5 text-sm font-semibold text-primary-foreground disabled:opacity-40">
        {salvando ? <Loader2 className="size-4 animate-spin" /> : 'Salvar'}
      </button>
    </div>
  )
}
const icone = '-mr-1 grid size-10 shrink-0 place-items-center rounded-full text-primary hover:bg-muted disabled:opacity-40'

function Editavel({ rotulo, valor, vazio, salvar, longo, tipo, max }: {
  rotulo: string; valor: string; vazio: string; salvar?: (v: string) => Promise<boolean>; longo?: boolean; tipo?: 'email'; max?: number
}) {
  const [texto, setTexto] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)
  const Campo = longo ? 'textarea' : 'input'
  if (texto !== null && salvar) {
    const invalido = tipo === 'email' && texto.trim() !== '' && !emailValido(texto)
    const gravar = async () => {
      if (texto.trim() === valor) return setTexto(null)
      setSalvando(true)
      const ok = await salvar(texto.trim())
      setSalvando(false)
      if (ok) setTexto(null) // se falhar, o que a pessoa digitou continua na tela
    }
    return (
      <div className="py-2.5">
        <label className="text-xs text-muted-foreground">{rotulo}
          <Campo autoFocus value={texto} maxLength={max} rows={longo ? 3 : undefined} type={longo ? undefined : tipo ?? 'text'} autoCapitalize={tipo && 'none'}
            onChange={(e) => setTexto(e.target.value)} className={cn(campo, 'resize-none text-foreground')} />
        </label>
        {invalido && <p className="mt-1 text-xs text-destructive">E-mail incompleto</p>}
        <Botoes cancelar={() => setTexto(null)} salvar={() => void gravar()} salvando={salvando} desligado={invalido} />
      </div>
    )
  }
  return (
    <div className="flex items-center gap-2 py-2.5">
      <div className="min-w-0 flex-1"><p className="text-xs text-muted-foreground">{rotulo}</p><p className={cn('whitespace-pre-wrap text-sm [overflow-wrap:anywhere]', !valor && 'text-muted-foreground')}>{valor || vazio}</p></div>
      {salvar && <button type="button" onClick={() => setTexto(valor)} aria-label={`Editar ${rotulo.toLowerCase()}`} className={icone}><Pencil className="size-4" /></button>}
    </div>
  )
}

const RECENTES = 2

function Anotacoes({ conversationId, notas }: { conversationId: string; notas: ConversationNoteWithAuthor[] }) {
  const router = useRouter()
  const [todas, setTodas] = useState(false)
  /** `id: null` = anotação nova. */
  const [edicao, setEdicao] = useState<{ id: string | null; texto: string } | null>(null)
  const [excluindo, setExcluindo] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)
  const recentes = [...notas].reverse()
  const visiveis = todas ? recentes : recentes.slice(0, RECENTES)

  async function executar(acao: Promise<{ success: boolean }>) {
    setSalvando(true)
    try {
      if (!(await acao).success) throw new Error()
      setEdicao(null)
      setExcluindo(null)
      router.refresh()
    } catch {
      toast.error('Não foi possível salvar a anotação')
    } finally {
      setSalvando(false)
    }
  }
  const editor = edicao && (
    <div className="pb-2">
      <textarea autoFocus aria-label={edicao.id ? 'Editar anotação' : 'Nova anotação'} value={edicao.texto} maxLength={2000} rows={3}
        onChange={(e) => setEdicao({ ...edicao, texto: e.target.value })} className={cn(campo, 'mt-0 resize-none')} />
      <Botoes cancelar={() => setEdicao(null)} salvando={salvando} desligado={!edicao.texto.trim()}
        salvar={() => void executar(edicao.id ? updateConversationNote(conversationId, edicao.id, edicao.texto.trim()) : createConversationNote(conversationId, edicao.texto.trim()))} />
    </div>
  )

  return (
    <>
      <div className="mt-2 flex items-center justify-between">
        <p className="text-sm font-semibold">Anotações da equipe</p>
        <button type="button" disabled={edicao !== null} onClick={() => setEdicao({ id: null, texto: '' })} className="flex min-h-10 items-center gap-1 px-2 text-sm font-semibold text-primary disabled:opacity-40"><Plus className="size-4" />Nova</button>
      </div>
      {edicao?.id === null && editor}
      <div className="divide-y">
        {visiveis.map((n) => {
          const editada = new Date(n.updated_at).getTime() - new Date(n.created_at).getTime() > 1000
          return (
            <div key={n.id} data-nota className="py-2.5">
              {edicao?.id === n.id ? editor : (
                <div className="flex items-start gap-1">
                  <div className="min-w-0 flex-1">
                    <p className="text-xs text-muted-foreground">{quando(new Date(n.created_at).toISOString())} · {n.author?.nome ?? n.author?.email ?? 'Usuário'}{editada && ' · editada'}</p>
                    <p className="whitespace-pre-wrap text-sm [overflow-wrap:anywhere]">{n.content}</p>
                  </div>
                  <button type="button" disabled={salvando || edicao !== null} onClick={() => setEdicao({ id: n.id, texto: n.content })} aria-label="Editar anotação" className={icone}><Pencil className="size-4" /></button>
                  <button type="button" disabled={salvando} onClick={() => setExcluindo(n.id)} aria-label="Excluir anotação" className={cn(icone, 'text-destructive')}><Trash2 className="size-4" /></button>
                </div>
              )}
              {excluindo === n.id && (
                <div className="flex items-center justify-end gap-1">
                  <span className="mr-auto text-xs text-muted-foreground">Excluir esta anotação?</span>
                  <button type="button" disabled={salvando} onClick={() => setExcluindo(null)} className="min-h-10 px-3 text-sm font-medium text-muted-foreground">Não</button>
                  <button type="button" disabled={salvando} onClick={() => void executar(deleteConversationNote(conversationId, n.id))} className="min-h-10 px-3 text-sm font-semibold text-destructive">Excluir</button>
                </div>
              )}
            </div>
          )
        })}
      </div>
      {!todas && notas.length > RECENTES && <button type="button" onClick={() => setTodas(true)} className="min-h-10 w-full text-sm font-semibold text-primary">Ver anteriores ({notas.length - RECENTES})</button>}
    </>
  )
}
