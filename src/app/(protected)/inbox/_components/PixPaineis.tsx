'use client'

import { useRef, useState } from 'react'
import { ChevronRight, Clock3, Copy, Loader2, Pencil, QrCode, RefreshCw, Send } from 'lucide-react'
import { toast } from 'sonner'
import { cn } from '@/lib/utils'
import { nomeDoContato } from '@/lib/whatsapp/contato'
import { emailValido } from '@/lib/pix/pedido'
import { estaAberta, podeEnviar, type CobrancaTela } from '@/lib/pix/tela'
import { cancelarPixAction, entendiPixAction, enviarPixAction, gerarPixAction, verificarPixAction } from '../actions/pix'
import { useInsertText } from './InsertTextContext'
import { usePix, type BaseCobranca } from './PixContext'
import { useVoltarFecha } from './useVoltarFecha'
import { campo, Folha, MENSAGENS, principal, quando, reais, RESULTADO_DA_CONSULTA, secundario, Situacao, useAcaoPix } from './pix-ui'

/** Formulário e folha da cobrança. Formulário e conferência são a mesma camada para o botão voltar. */

const PEDIDO_EMAIL = 'Me passa seu e-mail, por favor? 😊 É para gerar o seu Pix pelo Mercado Pago.'
const SEM_JANELA = 'Passaram 24 h desde a última mensagem do cliente. Para enviar, ele precisa escrever de novo. Você ainda pode copiar o código.'
const Girando = () => <Loader2 className="size-4 animate-spin" />

export default function PixPaineis({ janelaFechada }: { janelaFechada: boolean }) {
  const { painel, dados, fecharPainel } = usePix()
  const cobranca = painel?.tipo === 'cobranca' ? dados?.cobrancas.find((c) => c.id === painel.id) : undefined
  useVoltarFecha(painel?.tipo === 'cobrar' || cobranca !== undefined, fecharPainel)
  if (painel?.tipo === 'cobrar') return <FormCobrar base={painel.base} janelaFechada={janelaFechada} />
  return cobranca ? <DetalheCobranca key={cobranca.id} c={cobranca} janelaFechada={janelaFechada} /> : null
}

function FormCobrar({ base, janelaFechada }: { base?: BaseCobranca; janelaFechada: boolean }) {
  const { conversationId, contato, dados, rascunho, guardarRascunho, abrirPainel, fecharPainel, fecharFicha, aplicarCobranca, aplicarFicha, recarregar } = usePix()
  const { requestInsert } = useInsertText()
  const daFicha = dados?.ficha.email ?? ''
  const [valor, setValor] = useState(base?.valorCentavos ?? 0)
  const [servico, setServico] = useState(base?.servico ?? '')
  const [email, setEmail] = useState(base?.email || daFicha)
  const [salvar, setSalvar] = useState(true)
  const [gerando, setGerando] = useState(false)
  const [abertas, setAbertas] = useState<CobrancaTela[] | null>(null)
  // Sem resposta do provedor, a cobrança pode existir: os campos travam e a nova tentativa usa o mesmo ID, que não duplica.
  const [incerto, setIncerto] = useState(false)
  const id = useRef<string | null>(null)
  const emailLimpo = email.trim().toLowerCase()
  const outroEmail = Boolean(daFicha) && emailLimpo !== daFicha
  const jaAberta = dados?.cobrancas.find(estaAberta)

  /** Qualquer mudança é outro pedido. */
  const mudar = <T,>(guardar: (v: T) => void) => (v: T) => { guardar(v); id.current = null; setAbertas(null) }

  async function gerar(outraMesmoAssim: boolean) {
    if (gerando) return
    setGerando(true)
    id.current ??= crypto.randomUUID()
    try {
      const r = await gerarPixAction({ id: id.current, conversationId, valorCentavos: valor, servico, email: emailLimpo, salvarNaFicha: salvar && !daFicha, outraMesmoAssim })
      if (r.success) {
        aplicarCobranca(r.cobranca)
        if (salvar && !daFicha) aplicarFicha({ email: emailLimpo })
        guardarRascunho(null)
        abrirPainel({ tipo: 'cobranca', id: r.cobranca.id })
        return
      }
      if (r.code === 'JA_ABERTA') { setAbertas(r.abertas ?? []); setIncerto(false); return }
      const semResposta = r.code === 'INCERTO' || r.code === 'ERRO_INTERNO'
      setIncerto(semResposta)
      // A cobrança já está registrada: aparece na faixa como "Verificação pendente" mesmo se a pessoa fechar.
      if (r.code === 'INCERTO') { guardarRascunho(null); recarregar() }
      if (!semResposta && r.code !== 'MUITAS_TENTATIVAS') id.current = null
      if (!semResposta) toast.error(MENSAGENS[r.code])
    } catch {
      setIncerto(true)
    } finally {
      setGerando(false)
    }
  }

  function pedirEmail() {
    guardarRascunho({ valorCentavos: valor, servico })
    fecharPainel()
    fecharFicha()
    requestInsert(PEDIDO_EMAIL, undefined, true)
  }

  const travado = gerando || incerto
  return (
    <Folha
      fechar={fecharPainel} titulo="Cobrar Pix" sub={`Para ${nomeDoContato(contato)}`}
      rodape={abertas ? (
        <>
          <p className="pb-1 text-center text-xs text-[#8A3F00]">Já há um Pix aberto para este cliente. Se gerar outro, os dois podem ser pagos.</p>
          <button type="button" disabled={gerando} className={principal} onClick={() => void gerar(true)}>{gerando ? <Girando /> : `Gerar outro de ${reais(valor)}`}</button>
          <button type="button" disabled={gerando} className={secundario} onClick={() => setAbertas(null)}>Voltar</button>
        </>
      ) : emailLimpo === '' ? (
        <>
          <button type="button" disabled={!valor || janelaFechada} className={principal} onClick={pedirEmail}><Pencil className="size-4" /> Escrever pedido de e-mail</button>
          <p className="text-center text-xs text-muted-foreground">
            {janelaFechada ? 'Passaram 24 h: o cliente precisa escrever de novo. Se já souber o e-mail, digite acima.' : 'Vai para a caixa de mensagem. Você revisa e envia.'}
          </p>
        </>
      ) : (
        <>
          {/* No rodapé para ficar sempre à vista, mesmo com o teclado aberto ou a folha rolada. */}
          {incerto && <p role="alert" data-erro className="pb-1 text-center text-xs text-[#8A3F00]">O Mercado Pago não respondeu. Tente de novo com os mesmos dados: não vai gerar em dobro.</p>}
          <button type="button" disabled={gerando || !valor || !emailValido(emailLimpo)} className={principal} onClick={() => void gerar(false)}>
            {gerando ? <><Girando /> Gerando…</> : !valor ? 'Informe o valor' : incerto ? 'Tentar de novo' : `Gerar Pix de ${reais(valor)}`}
          </button>
        </>
      )}
    >
      {abertas ? (
        <div className="divide-y rounded-xl border bg-card">
          {abertas.map((c) => <LinhaCobranca key={c.id} c={c} abrir={() => abrirPainel({ tipo: 'cobranca', id: c.id })} />)}
        </div>
      ) : (
        <>
          {!incerto && jaAberta && (
            <button type="button" onClick={() => abrirPainel({ tipo: 'cobranca', id: jaAberta.id })} className="mb-4 flex min-h-11 w-full items-center gap-2 rounded-xl bg-[#FFF4E8] px-3 py-2 text-left text-xs">
              <Clock3 className="size-4 shrink-0 text-[#8A3F00]" />
              <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">Já há um Pix aberto: <b className="font-semibold tabular-nums">{reais(jaAberta.valorCentavos)}</b>{jaAberta.servico && `, ${jaAberta.servico}`}</span>
              <span className="shrink-0 font-semibold text-primary">Ver</span>
            </button>
          )}
          <div className="space-y-4">
            <label className="block text-sm font-medium">Valor
              <input inputMode="numeric" aria-label="Valor da cobrança" disabled={travado} value={valor ? reais(valor) : ''} placeholder="R$ 0,00"
                onChange={(e) => mudar(setValor)(Math.min(Number(e.target.value.replace(/\D/g, '').slice(0, 8)), 10_000_000))}
                className={cn(campo, 'text-2xl font-semibold tabular-nums')} />
            </label>
            <label className="block text-sm font-medium">Serviço ou produto <span className="font-normal text-muted-foreground">(opcional)</span>
              <input value={servico} maxLength={80} disabled={travado} onChange={(e) => mudar(setServico)(e.target.value)} className={campo} />
            </label>
            <div>
              <label className="block text-sm font-medium">E-mail de quem vai pagar
                <input type="email" inputMode="email" autoCapitalize="none" autoComplete="off" disabled={travado} value={email} placeholder="nome@exemplo.com"
                  onChange={(e) => mudar(setEmail)(e.target.value.trim())} className={campo} />
              </label>
              {!daFicha && emailValido(emailLimpo) && (
                <label className="mt-1 flex min-h-11 items-center gap-2.5 text-sm">
                  <input type="checkbox" checked={salvar} disabled={travado} onChange={(e) => mudar(setSalvar)(e.target.checked)} className="size-5 accent-primary" /> Salvar na ficha do cliente
                </label>
              )}
              {outroEmail && emailLimpo !== '' && <p className="mt-1.5 text-xs text-muted-foreground [overflow-wrap:anywhere]">Vale só para esta cobrança. A ficha continua com {daFicha}.</p>}
            </div>
            <p className="flex items-center gap-1.5 text-xs text-muted-foreground"><Clock3 className="size-3.5" /> Válido por 72 horas após gerar</p>
          </div>
          {rascunho && !travado && (
            <button type="button" className={cn(secundario, 'mt-2 text-muted-foreground')} onClick={() => { guardarRascunho(null); fecharPainel() }}>Descartar cobrança em preparo</button>
          )}
        </>
      )}
    </Folha>
  )
}

/** Linha do histórico e da lista de abertas. */
export function LinhaCobranca({ c, abrir }: { c: CobrancaTela; abrir: () => void }) {
  return (
    <button type="button" data-cobranca={c.id} onClick={abrir} className="flex min-h-14 w-full items-center gap-2 px-3 py-2 text-left">
      <span className="min-w-0 flex-1">
        <span data-valor className="block text-sm font-semibold tabular-nums">{reais(c.valorCentavos)}</span>
        <span className="block truncate text-xs text-muted-foreground">{quando(c.criadaEm)}{c.servico && ` · ${c.servico}`}</span>
      </span>
      <Situacao estado={c.estado} curto /><ChevronRight className="size-4 shrink-0 text-muted-foreground" />
    </button>
  )
}

const EXPLICACAO: Partial<Record<CobrancaTela['estado'], string>> = {
  nao_enviado: 'Vão duas mensagens: o resumo e, depois, só o código.',
  envio_incerto: 'O WhatsApp demorou a responder e o código pode ter chegado. Veja na conversa ou pergunte ao cliente antes de enviar de novo. O código é o mesmo: não cobra em dobro.',
  verificar: 'Não deu para confirmar com o Mercado Pago. Reenviar e gerar outro no lugar deste ficam bloqueados até verificar.',
  conferir: 'O valor ou a situação não bateu com a cobrança. Confira no Mercado Pago antes de entregar.',
  falhou: 'O Mercado Pago não gerou este Pix. Nada foi enviado ao cliente.',
}

function DetalheCobranca({ c, janelaFechada }: { c: CobrancaTela; janelaFechada: boolean }) {
  const { conversationId, contato, dados, abrirPainel, fecharPainel, fecharFicha } = usePix()
  const { ocupado, executar } = useAcaoPix()
  const [cancelando, setCancelando] = useState(false)
  const nome = nomeDoContato(contato)
  const parado = ocupado || c.enviando

  const enviar = (reenviar: boolean) => void executar(
    () => enviarPixAction(conversationId, c.id, reenviar),
    () => { fecharPainel(); fecharFicha(); toast.success(reenviar ? 'Pix reenviado' : 'Pix enviado') },
  )
  const verificar = () => void executar(() => verificarPixAction(conversationId, c.id), (n) => toast(RESULTADO_DA_CONSULTA[n.estado]))
  const entendi = () => void executar(() => entendiPixAction(conversationId, c.id), fecharPainel)
  async function copiar() {
    try {
      await navigator.clipboard.writeText(c.codigo!)
      toast.success('Código copiado')
    } catch {
      toast.error('Não foi possível copiar')
    }
  }

  if (cancelando && podeEnviar(c)) return (
    <Folha fechar={fecharPainel} titulo="Cancelar esta cobrança?" rodape={<>
      <button type="button" disabled={ocupado} className={cn(principal, 'bg-destructive')} onClick={() => void executar(() => cancelarPixAction(conversationId, c.id), () => { fecharPainel(); toast.success('Cobrança cancelada') })}>
        {ocupado ? <Girando /> : 'Sim, cancelar cobrança'}
      </button>
      <button type="button" disabled={ocupado} className={secundario} onClick={() => setCancelando(false)}>Voltar</button>
    </>}>
      <p className="text-sm [overflow-wrap:anywhere]"><b data-valor className="font-semibold tabular-nums">{reais(c.valorCentavos)}</b>{c.servico && `, ${c.servico}`}, para {nome}.</p>
      <p className="mt-2 text-sm text-muted-foreground">O código para de funcionar. Se o cliente já tiver pago, o pagamento é mantido.</p>
    </Folha>
  )

  const linhas = [
    ['Cliente', nome],
    c.servico && ['Serviço', c.servico],
    c.estado === 'nao_enviado' && c.email && ['E-mail', c.email],
    c.estado === 'recebido' ? c.pagoEm && ['Recebido', quando(c.pagoEm)] : c.expiraEm && [c.estado === 'vencido' ? 'Venceu em' : 'Válido até', quando(c.expiraEm)],
    c.aviso && ['Aviso ao cliente', { enviado: 'Enviado', nao_enviado: 'Não enviado', incerto: 'Sem confirmação' }[c.aviso]],
  ].filter((l): l is string[] => Array.isArray(l))

  const tirarAviso = c.naFaixa && <button type="button" disabled={ocupado} className={secundario} onClick={entendi}>Tirar o aviso da conversa</button>
  const rodape = podeEnviar(c) ? (
    <>
      {c.envioFalhou && <p role="alert" data-erro className="pb-1 text-center text-xs text-destructive">O WhatsApp não aceitou o código. O cliente ainda não pode pagar.</p>}
      {janelaFechada && <p data-sem-janela className="pb-1 text-center text-xs text-[#8A3F00]">{SEM_JANELA}</p>}
      <button type="button" disabled={janelaFechada || parado} className={principal} onClick={() => enviar(c.estado === 'pendente')}>
        {parado ? <><Girando /> Enviando…</> : <><Send className="size-4" /> {c.estado === 'pendente' ? 'Reenviar Pix' : c.envioFalhou ? 'Tentar enviar de novo' : c.estado === 'envio_incerto' ? 'Enviar de novo' : 'Enviar pelo WhatsApp'}</>}
      </button>
      <div className="flex">
        <button type="button" disabled={!c.codigo} className={secundario} onClick={() => void copiar()}><Copy className="size-4" /> Copiar código</button>
        <button type="button" disabled={parado} className={cn(secundario, 'text-destructive')} onClick={() => setCancelando(true)}>Cancelar Pix</button>
      </div>
    </>
  ) : c.estado === 'vencido' || c.estado === 'falhou' ? (
    <>
      {dados?.podeCobrar && (
        <button type="button" disabled={ocupado} className={principal} onClick={() => abrirPainel({ tipo: 'cobrar', base: { valorCentavos: c.valorCentavos, servico: c.servico ?? '', email: c.email ?? undefined } })}>
          <QrCode className="size-4" /> Gerar novo Pix
        </button>
      )}
      {tirarAviso || <button type="button" className={secundario} onClick={fecharPainel}>Fechar</button>}
    </>
  ) : c.estado === 'verificar' || c.estado === 'conferir' ? (
    <>
      <button type="button" disabled={ocupado} className={principal} onClick={verificar}>{ocupado ? <Girando /> : <RefreshCw className="size-4" />} Verificar de novo</button>
      {c.estado === 'conferir' && tirarAviso}
    </>
  ) : c.estado === 'recebido' && c.naFaixa ? (
    <button type="button" disabled={ocupado} className={principal} onClick={entendi}>{ocupado ? <Girando /> : 'Entendi'}</button>
  ) : <button type="button" className={secundario} onClick={fecharPainel}>Fechar</button>

  return (
    <Folha fechar={fecharPainel} titulo={c.estado === 'nao_enviado' ? 'Conferir e enviar' : 'Detalhes da cobrança'} rodape={rodape}>
      <div className="flex flex-col items-center gap-2 pb-4">
        <p data-valor className="text-3xl font-bold tabular-nums tracking-tight">{reais(c.valorCentavos)}</p>
        <Situacao estado={c.estado} />
      </div>
      <dl className="divide-y rounded-xl border bg-card text-sm">
        {linhas.map(([a, b]) => (
          <div key={a} className="flex justify-between gap-4 px-3.5 py-3"><dt className="shrink-0 text-muted-foreground">{a}</dt><dd className="min-w-0 text-right font-medium [overflow-wrap:anywhere]">{b}</dd></div>
        ))}
      </dl>
      {c.estado === 'recebido' && c.lancado && <p data-lancado className="mt-3 text-center text-sm font-medium text-[#206743]">Já registrado em Hoje. Não precisa anotar.</p>}
      {!c.envioFalhou && EXPLICACAO[c.estado] && <p className="mt-3 text-center text-xs text-muted-foreground">{EXPLICACAO[c.estado]}</p>}
    </Folha>
  )
}
