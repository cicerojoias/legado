import type { PixCobranca, Prisma, PrismaClient } from '@prisma/client'
import { ehEnvioAceito, registrarEnvioHumano } from '@/lib/whatsapp/aguardando'
import type { Destinatario } from '@/lib/whatsapp/contato'
import { travarConversa } from '@/lib/whatsapp/conversa-lock'
import { criarRascunhoHumano } from '@/lib/whatsapp/envio-automatico'
import { comCodigoAceito, metaRecusou, rastreioDoPix } from './envio'
import { lancarPixPago } from './lancamento'
import { ErroMercadoPago, type OrderPix, type TaxaPix } from './mercado-pago'
import { MODELO_CONFIRMACAO, textoDaConfirmacao, textoDoResumo, valorEmReais } from './textos'

/**
 * Cobrança Pix (docs/PLANO-PIX-WHATSAPP.md). Regras que não podem quebrar:
 * - a intenção é gravada antes de chamar o provedor, e toda repetição usa o mesmo `id`;
 * - só a consulta do pedido no provedor muda a situação. Aviso recebido, print ou mensagem do cliente não confirmam;
 * - pagamento e envio são separados: falha da Meta nunca altera a cobrança;
 * - pago vira uma entrada em Hoje na mesma gravação, uma vez só (`lancamento_id` único);
 * - envio incerto e aviso ao cliente nunca se repetem sozinhos.
 */
const MIN = 60_000
const HORA = 60 * MIN
const DIA = 24 * HORA
const JANELA_META_MS = 24 * HORA
/** Folga para a mensagem sair antes de a janela da Meta fechar. */
const FOLGA_JANELA_MS = MIN
/** Dois envios de até 15 s cada, com folga. */
const TRAVA_ENVIO_MS = 90_000
const AVISO_PRESO_MS = 2 * MIN
const ABERTAS = ['criando', 'pendente', 'revisar']

export type DepsPix = {
  criarOrder: (c: { id: string; valorCentavos: number; email: string }) => Promise<OrderPix>
  /** QR do balcão (balcao-core.ts). */
  criarQr: (c: { id: string; valorCentavos: number }) => Promise<OrderPix>
  lerOrder: (orderId: string) => Promise<OrderPix>
  cancelarOrder: (orderId: string, cobrancaId: string) => Promise<void>
  lerTaxa: (referencia: string) => Promise<TaxaPix | null>
  enviarTexto: (destino: Destinatario, texto: string, rastreio?: string) => Promise<string>
  enviarModelo: (destino: Destinatario, nome: string, idioma: string, params: string[], rastreio?: string) => Promise<string>
  /** Modelo fora das 24 h pode ter custo na Meta: só com liberação. */
  modeloLiberado: boolean
}

/** Piloto: ausente = ninguém emite; ids de conversa por vírgula = só elas; `todos` = todas. Conferir segue sempre ligado. */
export function emissaoLiberada(conversationId: string, valor = process.env.PIX_COBRANCA_CONVERSAS): boolean {
  const itens = (valor ?? '').split(',').map((i) => i.trim()).filter(Boolean)
  return (itens.length === 1 && itens[0].toLowerCase() === 'todos') || itens.includes(conversationId)
}

export const registrar = (tx: Prisma.TransactionClient, acao: string, c: { id: string; valor_centavos: number }, usuario_id: string | null, extra: object = {}) =>
  // Só ids, valor e situação: nada de e-mail, serviço, código ou nome.
  tx.log.create({ data: { acao, usuario_id, detalhe: JSON.stringify({ cobrancaId: c.id, valorCentavos: c.valor_centavos, ...extra }) } })

/**
 * As telas não recebem esta tabela pelo tempo real (é fechada ao navegador): o toque na conversa faz todas relerem.
 * Sempre fora da transação: limpar a conversa trava conversa → cobrança, e o contrário aqui daria impasse.
 */
const avisarTelas = (db: PrismaClient, conversationId: string | null) => conversationId
  ? db.waConversation.updateMany({ where: { id: conversationId }, data: { updated_at: new Date() } }).then(() => {}, () => {})
  : Promise.resolve()

// ── Emitir ───────────────────────────────────────────────────────────────────────────────────────────

export type PedidoCobranca = {
  /** Gerado no navegador ao abrir a conferência: toque duplo e nova tentativa usam o mesmo. */
  id: string
  conversationId: string
  valorCentavos: number
  servico: string | null
  email: string
  salvarNaFicha: boolean
  /** O atendente viu que já existe cobrança aberta e quer outra mesmo assim. */
  outraMesmoAssim: boolean
}

export type ResultadoCriar =
  | { ok: true; cobranca: PixCobranca }
  | { ok: false; motivo: 'sem_conversa' | 'nao_liberada' | 'id_em_uso' | 'incerto' | 'recusada' }
  | { ok: false; motivo: 'ja_aberta'; abertas: PixCobranca[] }

export async function criarCobranca(
  db: PrismaClient, p: PedidoCobranca, usuarioId: string, deps: Pick<DepsPix, 'criarOrder' | 'lerOrder' | 'lerTaxa'>, agora = new Date(),
): Promise<ResultadoCriar> {
  if (!emissaoLiberada(p.conversationId)) return { ok: false, motivo: 'nao_liberada' }

  const intencao = await db.$transaction(async (tx): Promise<ResultadoCriar> => {
    // A trava da conversa põe dois atendentes em fila: o segundo vê a cobrança do primeiro.
    if (!(await travarConversa(tx, p.conversationId))) return { ok: false, motivo: 'sem_conversa' }
    const { contact_id } = await tx.waConversation.findUniqueOrThrow({ where: { id: p.conversationId }, select: { contact_id: true } })

    const mesma = await tx.pixCobranca.findUnique({ where: { id: p.id } })
    if (mesma) {
      const igual = mesma.conversation_id === p.conversationId && mesma.valor_centavos === p.valorCentavos
        && mesma.email_pagador === p.email && mesma.servico === p.servico
      return igual ? { ok: true, cobranca: mesma } : { ok: false, motivo: 'id_em_uso' }
    }
    if (!p.outraMesmoAssim) {
      const abertas = await tx.pixCobranca.findMany({ where: { contact_id, estado: { in: ABERTAS } }, orderBy: { created_at: 'desc' } })
      if (abertas.length) return { ok: false, motivo: 'ja_aberta', abertas }
    }
    const cobranca = await tx.pixCobranca.create({
      data: {
        id: p.id, contact_id, conversation_id: p.conversationId, valor_centavos: p.valorCentavos, servico: p.servico,
        email_pagador: p.email, criado_por: usuarioId, proxima_consulta_em: new Date(agora.getTime() + HORA),
      },
    })
    if (p.salvarNaFicha) {
      // Nunca troca um e-mail já guardado: isso é feito na própria ficha.
      await tx.waFicha.upsert({ where: { contact_id }, create: { contact_id, email: p.email, atualizado_por: usuarioId }, update: {} })
      await tx.waFicha.updateMany({ where: { contact_id, email: null }, data: { email: p.email, atualizado_por: usuarioId } })
    }
    await registrar(tx, 'PIX_CRIADO', cobranca, usuarioId)
    return { ok: true, cobranca }
  })
  if (!intencao.ok) return intencao
  const r = await emitirNoProvedor(db, intencao.cobranca, () => deps.criarOrder({ id: p.id, valorCentavos: p.valorCentavos, email: p.email }), deps, agora)
  if (r.ok && intencao.cobranca.estado === 'criando') await avisarTelas(db, p.conversationId)
  return r
}

/** Chama o provedor para uma intenção já gravada. Vale para o WhatsApp e para o balcão. */
export async function emitirNoProvedor(
  db: PrismaClient, intencao: PixCobranca, criar: () => Promise<OrderPix>, deps: Pick<DepsPix, 'lerOrder' | 'lerTaxa'>, agora: Date,
): Promise<Exclude<ResultadoCriar, { motivo: 'ja_aberta' }>> {
  if (intencao.estado === 'falhou') return { ok: false, motivo: 'recusada' }
  if (intencao.estado !== 'criando') return { ok: true, cobranca: intencao }
  const p = { id: intencao.id, valorCentavos: intencao.valor_centavos }

  try {
    // Pedido já existe, mas veio sem código: repetir a emissão devolveria a mesma resposta vazia. Consulta.
    if (intencao.order_id) return await emPreparo(db, p.id, deps, agora)
    const o = await criar()
    if (o.totalCentavos !== p.valorCentavos || o.referencia !== p.id) throw new ErroMercadoPago(422, 'resposta_divergente')
    if (!o.codigo || !o.expiraEm) {
      await db.pixCobranca.updateMany({ where: { id: p.id, estado: 'criando' }, data: { order_id: o.id, proxima_consulta_em: new Date(agora.getTime() + MIN) } })
      return await emPreparo(db, p.id, deps, agora)
    }
    await db.pixCobranca.updateMany({
      where: { id: p.id, estado: 'criando' },
      data: { estado: 'pendente', order_id: o.id, codigo: o.codigo, expira_em: o.expiraEm, proxima_consulta_em: new Date(agora.getTime() + 2 * MIN) },
    })
    return { ok: true, cobranca: await db.pixCobranca.findUniqueOrThrow({ where: { id: p.id } }) }
  } catch (e) {
    if (!(e instanceof ErroMercadoPago)) throw e
    console.error('[pix] emissão não concluída', { cobrancaId: p.id, status: e.status, codigo: e.codigo })
    // Incerta fica em "criando": tentar de novo repete o mesmo id. Ninguém viu o código, então não há como ser paga.
    if (e.incerto) {
      // Toque duplo: esta tentativa pode ter falhado e a outra, concluído.
      const atual = await db.pixCobranca.findUniqueOrThrow({ where: { id: p.id } })
      return atual.codigo ? { ok: true, cobranca: atual } : { ok: false, motivo: 'incerto' }
    }
    await db.pixCobranca.updateMany({ where: { id: p.id, estado: 'criando' }, data: { estado: 'falhou', detalhe: e.codigo, proxima_consulta_em: null } })
    return { ok: false, motivo: 'recusada' }
  }
}

async function emPreparo(db: PrismaClient, id: string, deps: Pick<DepsPix, 'lerOrder' | 'lerTaxa'>, agora: Date): Promise<Exclude<ResultadoCriar, { motivo: 'ja_aberta' }>> {
  const c = await reconciliar(db, id, deps, agora)
  if (c?.codigo) return { ok: true, cobranca: c }
  return { ok: false, motivo: c?.estado === 'criando' ? 'incerto' : 'recusada' }
}

// ── Conferir no provedor ─────────────────────────────────────────────────────────────────────────────

type Leitura = { estado: 'pendente' | 'pago' | 'vencido' | 'cancelado' | 'falhou' | 'revisar'; detalhe: string }

/** Puro: o que o pedido do provedor diz sobre a nossa cobrança. O desconhecido vai para revisão, nunca para pago. */
export function interpretar(c: Pick<PixCobranca, 'id' | 'valor_centavos' | 'expira_em'>, o: OrderPix, agora: Date): Leitura {
  const detalhe = `${o.status}/${o.detalhe}`.slice(0, 120)
  if (o.referencia !== c.id || o.totalCentavos !== c.valor_centavos || (o.moeda !== null && o.moeda !== 'BRL')) {
    return { estado: 'revisar', detalhe: `divergente ${detalhe}` }
  }
  const venceu = [o.detalhe, o.pagamentoStatus, o.pagamentoDetalhe].includes('expired')
  switch (o.status) {
    case 'processed': {
      const integral = o.detalhe === 'accredited' && o.moeda === 'BRL' && o.pagoCentavos === c.valor_centavos
      return { estado: integral ? 'pago' : 'revisar', detalhe }
    }
    case 'created': case 'processing': case 'action_required':
      return { estado: 'pendente', detalhe }
    case 'expired':
      return { estado: 'vencido', detalhe }
    case 'canceled': case 'cancelled':
      return { estado: venceu || (c.expira_em !== null && agora >= c.expira_em) ? 'vencido' : 'cancelado', detalhe }
    case 'failed':
      return { estado: venceu ? 'vencido' : 'falhou', detalhe }
    default:
      return { estado: 'revisar', detalhe }
  }
}

/** Duas consultas podem terminar fora de ordem: encerrada não volta a pendente. Pagamento de última hora sempre vale. */
function podeMudar(c: PixCobranca, para: Leitura['estado']): boolean {
  if (para === 'revisar') return true
  if (para === 'pago') return c.estado !== 'pago' && !(c.estado === 'revisar' && c.pago_em !== null)
  return c.estado === 'criando' || c.estado === 'pendente' || (c.estado === 'revisar' && c.pago_em === null)
}

function proximaConsulta(c: PixCobranca, estado: string, agora: Date, semTaxa: boolean): Date | null {
  const em = (ms: number) => new Date(agora.getTime() + ms)
  if (estado === 'pendente' || estado === 'criando') {
    if (!c.expira_em) return em(agora.getTime() - c.created_at.getTime() < HORA ? MIN : HORA)
    const expira = c.expira_em.getTime()
    if (agora.getTime() >= expira) return em(agora.getTime() - expira < 24 * HORA ? 5 * MIN : HORA)
    const idade = agora.getTime() - c.created_at.getTime()
    return new Date(Math.min(agora.getTime() + (c.origem === 'balcao' ? MIN : idade < HORA ? 2 * MIN : idade < 24 * HORA ? 10 * MIN : 30 * MIN), expira + MIN))
  }
  // Uma conferência a mais depois de encerrar, para pagamento registrado no último instante.
  if ((estado === 'vencido' || estado === 'cancelado') && c.estado !== estado) return em(HORA)
  if (estado === 'pago') {
    const desde = agora.getTime() - (c.pago_em ?? agora).getTime()
    if (semTaxa && desde < DIA) return em(10 * MIN)
    // Devolução depois de pago: se o aviso do provedor não chegar, esta conferência diária mostra.
    return desde < 30 * DIA ? em(DIA) : null
  }
  if (estado === 'revisar' && agora.getTime() - c.created_at.getTime() < 30 * 24 * HORA) return em(6 * HORA)
  return null
}

/** Consulta o provedor e aplica a mudança uma vez só. Lança `ErroMercadoPago` se a consulta falhar. */
export async function reconciliar(
  db: PrismaClient, id: string, deps: Pick<DepsPix, 'lerOrder' | 'lerTaxa'>, agora = new Date(),
): Promise<PixCobranca | null> {
  const antes = await db.pixCobranca.findUnique({ where: { id } })
  if (!antes?.order_id) return antes
  let order: OrderPix
  try {
    order = await deps.lerOrder(antes.order_id)
  } catch (e) {
    await db.pixCobranca.updateMany({ where: { id, proxima_consulta_em: { not: null } }, data: { proxima_consulta_em: new Date(agora.getTime() + 5 * MIN) } })
    throw e
  }
  const lido = interpretar(antes, order, agora)
  // Tarifa é informação: sem ela o pagamento vale do mesmo jeito.
  const taxa = lido.estado === 'pago' && antes.liquido_centavos === null ? await deps.lerTaxa(id).catch(() => null) : null

  const { salva, mudou } = await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM public.pix_cobrancas WHERE id = ${id} FOR UPDATE`
    const c = await tx.pixCobranca.findUniqueOrThrow({ where: { id } })
    const codigo = c.codigo ?? order.codigo
    const expira_em = c.expira_em ?? order.expiraEm
    // Sem código ou vencimento ainda não há o que enviar: segue em preparo.
    const incompleta = lido.estado === 'pendente' && (!codigo || !expira_em)
    const muda = c.estado !== lido.estado && !incompleta && podeMudar(c, lido.estado)
    const estado = muda ? lido.estado : c.estado
    const pago_em = taxa?.aprovadoEm ?? agora
    const lancamento_id = muda && estado === 'pago' ? await lancarPixPago(tx, c, pago_em, order.meio) : null
    const salva = await tx.pixCobranca.update({
      where: { id },
      data: {
        codigo, expira_em,
        ...(muda ? { estado, detalhe: lido.detalhe } : {}),
        ...(muda && estado === 'pago' ? { pago_em, lancamento_id, pago_centavos: order.pagoCentavos, visto_em: null, visto_por: null } : {}),
        // Devolução ou divergência depois do "Entendi" precisa voltar a aparecer.
        ...(muda && estado === 'revisar' ? { visto_em: null, visto_por: null } : {}),
        ...(taxa && c.liquido_centavos === null ? { liquido_centavos: taxa.liquidoCentavos, taxa_centavos: taxa.taxaCentavos } : {}),
        proxima_consulta_em: proximaConsulta({ ...c, expira_em }, estado, agora, !taxa && c.liquido_centavos === null),
      },
    })
    if (muda) await registrar(tx, `PIX_${estado.toUpperCase()}`, c, null, { de: c.estado, provedor: lido.detalhe, ...(lancamento_id ? { lancamentoId: lancamento_id, meio: order.meio } : {}) })
    return { salva, mudou: muda }
  })
  if (mudou) await avisarTelas(db, salva.conversation_id)
  return salva
}

// ── Enviar ───────────────────────────────────────────────────────────────────────────────────────────

/** A janela conta da última mensagem do cliente (horário da Meta). */
export async function janelaAberta(db: PrismaClient, conversationId: string, agora = new Date()): Promise<boolean> {
  const ultima = await db.waMessage.findFirst({
    where: { conversation_id: conversationId, direction: 'inbound', type: { not: 'system' } },
    orderBy: { timestamp: 'desc' }, select: { timestamp: true },
  })
  return ultima !== null && agora.getTime() - ultima.timestamp.getTime() < JANELA_META_MS - FOLGA_JANELA_MS
}

export type ResultadoEnviar =
  | { ok: true; cobranca: PixCobranca }
  | { ok: false; motivo: 'nao_encontrada' | 'sem_conversa' | 'nao_pendente' | 'verificacao_pendente' | 'fora_da_janela' | 'ja_enviada' | 'enviando' | 'ia_enviando' | 'falha_meta' | 'envio_incerto'; cobranca: PixCobranca | null }

/**
 * Manda o resumo e depois só o código. Confere antes no provedor: paga, vencida ou cancelada não sai. Se o resumo já
 * tinha saído e o código falhou, manda só o código. `reenviar` é a escolha da pessoa de mandar tudo de novo.
 */
export async function enviarCobranca(
  db: PrismaClient, id: string, usuarioId: string, reenviar: boolean,
  deps: Pick<DepsPix, 'lerOrder' | 'lerTaxa' | 'enviarTexto'>, agora = new Date(),
): Promise<ResultadoEnviar> {
  let c: PixCobranca | null
  try {
    c = await reconciliar(db, id, deps, agora)
  } catch (e) {
    if (!(e instanceof ErroMercadoPago)) throw e
    return { ok: false, motivo: 'verificacao_pendente', cobranca: await db.pixCobranca.findUnique({ where: { id } }) }
  }
  if (!c) return { ok: false, motivo: 'nao_encontrada', cobranca: null }
  if (c.estado !== 'pendente' || !c.codigo || !c.expira_em) return { ok: false, motivo: 'nao_pendente', cobranca: c }
  // Prazo passou e o provedor ainda diz pendente: espera o resultado final.
  if (agora >= c.expira_em) return { ok: false, motivo: 'verificacao_pendente', cobranca: c }
  const conversationId = c.conversation_id
  if (!conversationId) return { ok: false, motivo: 'sem_conversa', cobranca: c }
  if (!(await janelaAberta(db, conversationId, agora))) return { ok: false, motivo: 'fora_da_janela', cobranca: c }

  const { count } = await db.pixCobranca.updateMany({
    where: { id, estado: 'pendente', OR: [{ enviando_desde: null }, { enviando_desde: { lt: new Date(agora.getTime() - TRAVA_ENVIO_MS) } }] },
    data: { enviando_desde: agora },
  })
  if (count === 0) return { ok: false, motivo: 'enviando', cobranca: c }

  try {
    const atual = await db.pixCobranca.findUniqueOrThrow({
      where: { id },
      include: { resumo_mensagem: true, codigo_mensagem: true, contact: { select: { phone: true, meta_user_id: true } } },
    })
    const destino = atual.contact
    if (!destino) return { ok: false, motivo: 'sem_conversa', cobranca: c }
    const jaTemCodigo = (await comCodigoAceito(db, [atual])).has(id)
    if (jaTemCodigo && !reenviar) return { ok: false, motivo: 'ja_enviada', cobranca: c }
    const faltaSoOCodigo = !reenviar && atual.resumo_mensagem !== null && ehEnvioAceito(atual.resumo_mensagem)

    // Reenvio que falha não pode apagar o código que o cliente já recebeu e ainda pode pagar.
    const partes = [
      ...(faltaSoOCodigo ? [] : [{ automatica: 'pix_resumo', campo: 'resumo_mensagem_id', soSeAceita: false, texto: textoDoResumo({ valorCentavos: c.valor_centavos, servico: c.servico, expiraEm: c.expira_em }) }]),
      { automatica: 'pix_codigo', campo: 'codigo_mensagem_id', soSeAceita: jaTemCodigo, texto: c.codigo },
    ]
    for (const parte of partes) {
      const r = await enviarParte(db, { conversationId, cobrancaId: id, usuarioId, destino, ...parte }, deps.enviarTexto)
      if (r !== 'ok') return { ok: false, motivo: r, cobranca: await db.pixCobranca.findUnique({ where: { id } }) }
    }
    return { ok: true, cobranca: await db.pixCobranca.findUniqueOrThrow({ where: { id } }) }
  } finally {
    await db.pixCobranca.updateMany({ where: { id, enviando_desde: agora }, data: { enviando_desde: null } })
  }
}

async function enviarParte(
  db: PrismaClient,
  p: { conversationId: string; cobrancaId: string; usuarioId: string; destino: Destinatario; automatica: string; campo: string; soSeAceita: boolean; texto: string },
  enviar: DepsPix['enviarTexto'],
): Promise<'ok' | 'sem_conversa' | 'ia_enviando' | 'falha_meta' | 'envio_incerto'> {
  const quando = new Date()
  const rascunho = await criarRascunhoHumano(db, {
    conversation_id: p.conversationId, direction: 'outbound', type: 'text', content: p.texto, status: 'pending',
    sent_by: p.usuarioId, automatica: p.automatica, timestamp: quando,
  })
  if (!rascunho.ok) return rascunho.motivo
  const mensagemId = rascunho.mensagem.id
  // Ligada antes do envio: se a função cair, a tela mostra o que ficou pela metade.
  const ligar = () => db.pixCobranca.update({ where: { id: p.cobrancaId }, data: { [p.campo]: mensagemId } })
  if (!p.soSeAceita) await ligar()
  await subirConversa(db, p.conversationId, quando)

  let waMessageId: string
  try {
    waMessageId = await enviar(p.destino, p.texto, rastreioDoPix(mensagemId))
    if (!waMessageId) throw new Error('Meta não devolveu o ID')
  } catch (e) {
    console.error('[pix] envio falhou', { cobrancaId: p.cobrancaId, parte: p.automatica, erro: e instanceof Error ? e.message.slice(0, 200) : 'erro' })
    if (metaRecusou(e)) {
      await registrarEnvioHumano(db, p.conversationId, mensagemId, { status: 'failed' }).catch(() => {})
      return 'falha_meta'
    }
    // Sem resposta: fica "enviando" e o status da Meta completa. Pode já ter completado durante a espera.
    if (!(await foiAceita(db, mensagemId))) return 'envio_incerto'
    if (p.soSeAceita) await ligar()
    return 'ok'
  }
  // Fora do try: se o banco falhar aqui, a mensagem já saiu e não pode virar "falhou".
  await registrarEnvioHumano(db, p.conversationId, mensagemId, { status: 'sent', wa_message_id: waMessageId })
  if (p.soSeAceita) await ligar()
  return 'ok'
}

const foiAceita = async (db: PrismaClient, id: string) => {
  const m = await db.waMessage.findUnique({ where: { id }, select: { direction: true, type: true, wa_message_id: true, status: true } })
  return m !== null && ehEnvioAceito(m)
}

const subirConversa = (db: PrismaClient, id: string, quando: Date) => db.waConversation.updateMany({
  where: { id, OR: [{ last_message_at: null }, { last_message_at: { lt: quando } }] }, data: { last_message_at: quando },
})

// ── Cancelar e dispensar ─────────────────────────────────────────────────────────────────────────────

export type ResultadoCancelar = { ok: boolean; motivo?: 'nao_encontrada' | 'em_preparo' | 'verificacao_pendente' | 'nao_cancelada'; cobranca: PixCobranca | null }

/** Só diz "cancelada" depois de o provedor confirmar. Se pagaram antes, vira paga, sem estorno. */
export async function cancelarCobranca(
  db: PrismaClient, id: string, usuarioId: string, deps: Pick<DepsPix, 'lerOrder' | 'lerTaxa' | 'cancelarOrder'>, agora = new Date(),
): Promise<ResultadoCancelar> {
  const c = await db.pixCobranca.findUnique({ where: { id } })
  if (!c) return { ok: false, motivo: 'nao_encontrada', cobranca: null }
  if (!c.order_id) return { ok: false, motivo: 'em_preparo', cobranca: c }
  if (c.estado !== 'pendente') return { ok: c.estado === 'cancelado', ...(c.estado === 'cancelado' ? {} : { motivo: 'nao_cancelada' as const }), cobranca: c }
  try {
    // Erro no pedido não decide nada: a consulta logo abaixo diz o que valeu.
    await deps.cancelarOrder(c.order_id, id).catch((e) => {
      if (!(e instanceof ErroMercadoPago)) throw e
      console.warn('[pix] cancelamento', { cobrancaId: id, status: e.status, codigo: e.codigo })
    })
    const depois = await reconciliar(db, id, deps, agora)
    if (depois?.estado !== 'cancelado') {
      return { ok: false, motivo: depois?.estado === 'pendente' ? 'verificacao_pendente' : 'nao_cancelada', cobranca: depois }
    }
    const cobranca = await db.$transaction(async (tx) => {
      const { count } = await tx.pixCobranca.updateMany({ where: { id, estado: 'cancelado', cancelado_por: null }, data: { cancelado_por: usuarioId } })
      if (count) await registrar(tx, 'PIX_CANCELADO_POR', c, usuarioId)
      return tx.pixCobranca.findUniqueOrThrow({ where: { id } })
    })
    return { ok: true, cobranca }
  } catch (e) {
    if (!(e instanceof ErroMercadoPago)) throw e
    return { ok: false, motivo: 'verificacao_pendente', cobranca: await db.pixCobranca.findUnique({ where: { id } }) }
  }
}

/** "Entendi": recolhe o aviso da equipe. Não responde o cliente nem mexe no selo da conversa. */
export async function dispensarCobranca(db: PrismaClient, id: string, usuarioId: string, agora = new Date()): Promise<boolean> {
  const { count } = await db.pixCobranca.updateMany({
    where: { id, visto_em: null, estado: { in: ['pago', 'vencido', 'cancelado', 'falhou', 'revisar'] } },
    data: { visto_em: agora, visto_por: usuarioId },
  })
  if (count > 0) await avisarTelas(db, (await db.pixCobranca.findUnique({ where: { id }, select: { conversation_id: true } }))?.conversation_id ?? null)
  return count > 0
}

// ── Aviso ao cliente ─────────────────────────────────────────────────────────────────────────────────

/** "Recebemos seu pagamento", uma vez por cobrança. Não conta como resposta da equipe: `sent_by` nulo e marca própria. */
export async function avisarCliente(
  db: PrismaClient, id: string, deps: Pick<DepsPix, 'enviarTexto' | 'enviarModelo' | 'modeloLiberado'>, agora = new Date(),
): Promise<'enviado' | 'falhou' | 'fora_da_janela' | 'nada'> {
  const { count } = await db.pixCobranca.updateMany({ where: { id, origem: 'whatsapp', estado: 'pago', aviso_estado: null }, data: { aviso_estado: 'enviando' } })
  if (count === 0) return 'nada'
  const fechar = async (aviso_estado: 'enviado' | 'falhou' | 'fora_da_janela') => {
    await db.pixCobranca.update({ where: { id }, data: { aviso_estado } })
    return aviso_estado
  }
  const c = await db.pixCobranca.findUniqueOrThrow({ where: { id }, include: { contact: { select: { phone: true, meta_user_id: true } } } })
  const conversationId = c.conversation_id
  const destino = c.contact
  if (!conversationId || !destino) return fechar('fora_da_janela')
  const aberta = await janelaAberta(db, conversationId, agora)
  if (!aberta && !deps.modeloLiberado) return fechar('fora_da_janela')

  const quando = new Date()
  const texto = textoDaConfirmacao(c.valor_centavos)
  const mensagem = await db.$transaction(async (tx) => {
    if (!(await travarConversa(tx, conversationId))) return null
    const m = await tx.waMessage.create({
      data: { conversation_id: conversationId, direction: 'outbound', type: 'text', content: texto, status: 'pending', automatica: 'pix_confirmado', timestamp: quando },
    })
    await tx.pixCobranca.update({ where: { id }, data: { aviso_mensagem_id: m.id } })
    return m
  })
  if (!mensagem) return fechar('fora_da_janela')
  await subirConversa(db, conversationId, quando)

  let waMessageId: string
  try {
    waMessageId = aberta
      ? await deps.enviarTexto(destino, texto, rastreioDoPix(mensagem.id))
      : await deps.enviarModelo(destino, MODELO_CONFIRMACAO.nome, MODELO_CONFIRMACAO.idioma, [valorEmReais(c.valor_centavos)], rastreioDoPix(mensagem.id))
    if (!waMessageId) throw new Error('Meta não devolveu o ID')
  } catch (e) {
    console.error('[pix] aviso ao cliente falhou', { cobrancaId: id, erro: e instanceof Error ? e.message.slice(0, 200) : 'erro' })
    if (metaRecusou(e)) await registrarEnvioHumano(db, conversationId, mensagem.id, { status: 'failed' }).catch(() => {})
    // Sem resposta, a mensagem fica "enviando": a tela diz "sem confirmação" até o status da Meta chegar.
    return fechar(!metaRecusou(e) && await foiAceita(db, mensagem.id) ? 'enviado' : 'falhou')
  }
  await registrarEnvioHumano(db, conversationId, mensagem.id, { status: 'sent', wa_message_id: waMessageId })
  return fechar('enviado')
}

// ── Tarefa de 1 min ──────────────────────────────────────────────────────────────────────────────────

const POR_RODADA = 20
const JUNTAS = 5

/** Rede de segurança do aviso do Mercado Pago: confere o que está na hora e manda as confirmações que faltam. */
export async function processarCobrancas(db: PrismaClient, agora: Date, deps: DepsPix) {
  const r = { conferidas: 0, erros: 0, avisos: 0 }
  const naHora = await db.pixCobranca.findMany({
    where: { proxima_consulta_em: { lte: agora } }, orderBy: { proxima_consulta_em: 'asc' }, take: POR_RODADA, select: { id: true, order_id: true },
  })
  for (let i = 0; i < naHora.length; i += JUNTAS) {
    await Promise.all(naHora.slice(i, i + JUNTAS).map(async ({ id, order_id }) => {
      try {
        // Ficou uma hora sem resposta da emissão: o código nunca apareceu para ninguém.
        if (!order_id) await db.pixCobranca.updateMany({ where: { id, estado: 'criando' }, data: { estado: 'falhou', detalhe: 'sem_resposta', proxima_consulta_em: null } })
        else await reconciliar(db, id, deps, agora)
        r.conferidas++
      } catch (e) {
        r.erros++
        console.error('[pix] conferência falhou', { cobrancaId: id, erro: e instanceof ErroMercadoPago ? e.codigo : 'erro' })
      }
    }))
  }
  // A função caiu no meio do aviso: pode ter saído, então não repete.
  await db.pixCobranca.updateMany({ where: { aviso_estado: 'enviando', updated_at: { lt: new Date(agora.getTime() - AVISO_PRESO_MS) } }, data: { aviso_estado: 'falhou' } })
  const semAviso = await db.pixCobranca.findMany({
    where: { origem: 'whatsapp', estado: 'pago', aviso_estado: null, updated_at: { gt: new Date(agora.getTime() - 24 * HORA) } }, take: 10, select: { id: true },
  })
  for (const { id } of semAviso) if ((await avisarCliente(db, id, deps, agora)) === 'enviado') r.avisos++
  return r
}
