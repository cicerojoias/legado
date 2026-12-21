import { Prisma, type PrismaClient, type WaSugestao } from '@prisma/client'
import { cotacaoAtual } from '@/lib/aliancas/cotacao'
import { marcacoesParaIA } from '@/lib/loja/dias-core'
import { agoraEmRecife, janelaDoDia, type MarcacaoDia } from './agenda-loja'
import { ehEnvioAceito } from './aguardando'
import { MOTIVO_SEM_RESPOSTA, analisarConversa, decidirPorRegra, mensagensNovas, type ChamarIA, type DecisaoIA, type MensagemIA } from './ia-analise'
import { prometeVerificar } from './ia-conferencia'
import { chamarComTeto, custoDeTexto, custoMaximoDeTexto, situacaoDoGasto } from './ia-gasto'
import { registrarUsoDaIA } from './limite-por-pessoa'
import { analisarDepoisDe, analiseEmAndamento, tomadaEm } from './marca-analise'
import { criarMascara } from './mascara'
import { clienteOpenAI } from './openai-cliente'
import { criarPromessa } from './promessas'
import { aplicarAvaliacaoComPlacar, aplicarResultadoUsoNoPlacar, type ResultadoAvaliacao } from './placar'
import { compararInformacao } from './sugestao-texto'
import { transcricaoDoAudio } from './transcricao'

/**
 * Sugestões da IA para a equipe (M14, entrega C etapa 6). NADA daqui vai ao cliente: a pessoa usa, muda ou fecha.
 * - Portões, nesta ordem: chave `chave_sugestoes`, lista de teste (`IA_SUGESTOES_CONVERSAS`), teto do mês.
 * - Uma análise por vez em cada conversa: quem muda `analisar_em` para "tomada" faz a chamada (ver `marca-analise.ts`).
 * - Em `wa_sugestoes`, `mensagem_id` é a última mensagem do cliente sem resposta. O cartão só vale enquanto ela for essa.
 */

const MINUTO = 60_000
const JANELA_24H = 24 * 60 * MINUTO
/** Marca vencida há mais tempo que isto é ignorada: ao ligar a chave, nada de analisar o que ficou para trás. */
const MARCA_VELHA = 10 * MINUTO
const POR_RODADA = 5
/** A transcrição tenta duas vezes de 90 s, mais o download. */
const ESPERA_DO_AUDIO = 4 * MINUTO
const MENSAGENS_LIDAS = 60
/** Envio da equipe ainda a caminho da Meta: o cartão não deve voltar a aparecer nesse meio-tempo. */
const ENVIO_EM_CURSO = MINUTO
export const PEDIDOS_POR_HORA = 20
const MAX_TEXTO_ENVIADO = 2000

// ── Portões ──────────────────────────────────────────────────────────────────────────────────────────

/** `todos` = todas; ids de conversa separados por vírgula = só essas; ausente ou vazia = nenhuma. */
export function conversasLiberadas(valor = process.env.IA_SUGESTOES_CONVERSAS): 'todas' | string[] {
  const itens = (valor ?? '').split(',').map((i) => i.trim()).filter(Boolean)
  return itens.length === 1 && itens[0].toLowerCase() === 'todos' ? 'todas' : itens
}

const naLista = (lista: 'todas' | string[], id: string) => lista === 'todas' || lista.includes(id)

export async function chaveLigada(db: PrismaClient): Promise<boolean> {
  const ajustes = await db.waSettings.findUnique({ where: { id: 'singleton' }, select: { chave_sugestoes: true } })
  return ajustes?.chave_sugestoes === true && clienteOpenAI() !== null
}

export const ligadaPara = async (db: PrismaClient, conversationId: string) =>
  (await chaveLigada(db)) && naLista(conversasLiberadas(), conversationId)

const noTeto = async (db: PrismaClient, agora: Date) => (await situacaoDoGasto(db, agora)).nivel === 'teto'

// ── Leitura da conversa ──────────────────────────────────────────────────────────────────────────────

type Lida = MensagemIA & { id: string; em: Date }
type Contexto = {
  analisarEm: Date | null
  mensagens: Lida[]
  /** Mensagens do cliente sem resposta nem "Não precisa"/Finalizar depois delas. */
  novas: Lida[]
  dentroDas24h: boolean
  enviando: boolean
}

async function carregar(db: PrismaClient, conversationId: string, agora: Date): Promise<Contexto | null> {
  // Conversa antes das mensagens: mensagem que chegar no meio muda `analisar_em` e a tomada falha.
  const conversa = await db.waConversation.findUnique({
    where: { id: conversationId },
    select: { analisar_em: true, nao_precisa_em: true, finalizada_em: true },
  })
  if (!conversa) return null
  const linhas = await db.waMessage.findMany({
    where: { conversation_id: conversationId },
    orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
    take: MENSAGENS_LIDAS,
    select: {
      id: true, direction: true, type: true, content: true, status: true, sent_by: true, forwarded: true,
      wa_message_id: true, created_at: true, timestamp: true, automatica: true,
    },
  })
  const corte = Math.max(conversa.nao_precisa_em?.getTime() ?? 0, conversa.finalizada_em?.getTime() ?? 0)
  const mensagens = linhas.reverse()
    // Envio da equipe que falhou, foi apagado ou ainda não saiu não é resposta (mesma regra do selo).
    .filter((m) => m.direction === 'inbound' || ehEnvioAceito(m))
    .map((m): Lida => ({
      id: m.id, em: m.created_at, direction: m.direction, type: m.type, content: m.content,
      // Encaminhada também não conta como resposta, igual ao selo.
      sent_by: m.forwarded ? null : m.sent_by,
      automatica: m.automatica,
      resolvida: m.direction === 'inbound' && m.created_at.getTime() <= corte,
    }))
  const ultimaDoCliente = Math.max(0, ...linhas.filter((m) => m.direction === 'inbound').map((m) => m.timestamp.getTime()))
  return {
    analisarEm: conversa.analisar_em,
    mensagens,
    novas: mensagensNovas(mensagens),
    dentroDas24h: agora.getTime() - ultimaDoCliente < JANELA_24H,
    enviando: linhas.some((m) => m.direction === 'outbound' && m.status === 'pending' && !m.forwarded
      && agora.getTime() - m.created_at.getTime() < ENVIO_EM_CURSO),
  }
}

/** Áudio que chegou há pouco e ainda não virou texto: vale esperar em vez de mandar para a equipe. */
const audioVirandoTexto = (novas: Lida[], agora: Date) =>
  novas.some((m) => m.type === 'audio' && !transcricaoDoAudio(m.content) && agora.getTime() - m.em.getTime() < ESPERA_DO_AUDIO)

/** Se o banco falhar aqui, vale a regra segura da agenda (domingo e feriado só com a equipe). */
const lerMarcacoes = (db: PrismaClient, agora: Date) => marcacoesParaIA(db, agora).catch((err): MarcacaoDia[] => {
  console.error('[sugestoes] falha ao ler os dias da loja:', err instanceof Error ? err.message : 'desconhecida')
  return []
})

// ── Trava e geração ──────────────────────────────────────────────────────────────────────────────────

export type Tomada = { conversationId: string; ate: Date }

/** Só um vence: o UPDATE confere o valor que foi lido. */
async function tomar(db: PrismaClient, conversationId: string, lido: Date | null, agora: Date): Promise<Tomada | null> {
  const ate = tomadaEm(agora)
  const { count } = await db.waConversation.updateMany({ where: { id: conversationId, analisar_em: lido }, data: { analisar_em: ate } })
  return count === 1 ? { conversationId, ate } : null
}

const chamarIA = (db: PrismaClient, somar: (custo: number) => void): ChamarIA => async (pedido, opcoes) => {
  const openai = clienteOpenAI()
  if (!openai) return null
  const textos = [...pedido.messages.map((m) => String(m.content)), JSON.stringify(pedido.response_format)]
  const r = await chamarComTeto(db, {
    maximo: custoMaximoDeTexto(textos, pedido.max_completion_tokens ?? 0),
    chamar: () => openai.chat.completions.create(pedido, opcoes),
    custo: (resposta) => resposta.usage && custoDeTexto(resposta.usage),
  })
  if (!r.ok) return null
  somar(r.custo)
  return r.resultado
}

export type ResultadoGeracao = 'gravada' | 'sem_mensagem' | 'teto' | 'erro'

/**
 * Analisa a conversa tomada e grava a sugestão. Uma tentativa só: se a OpenAI falhar, grava "Precisa de você", para o
 * chat aberto de novo não pagar outra vez. No fim, o segundo UPDATE na conversa avisa as telas pelo tempo real.
 */
export async function gerarSugestao(db: PrismaClient, tomada: Tomada): Promise<ResultadoGeracao> {
  const { conversationId } = tomada
  try {
    const agora = new Date()
    const ctx = await carregar(db, conversationId, agora)
    const ultima = ctx?.novas.at(-1)
    if (!ctx || !ultima || !ctx.dentroDas24h) return 'sem_mensagem'
    const [marcacoes, cotacao] = await Promise.all([lerMarcacoes(db, agora), cotacaoAtual(db)])
    const cotacaoCentavos = cotacao?.valorCentavos ?? null

    let custo = 0
    let decisao: Omit<DecisaoIA, 'uso'> | null
    try {
      decisao = await analisarConversa(chamarIA(db, (c) => { custo += c }), { mensagens: ctx.mensagens, now: agora, marcacoes, cotacaoCentavos })
    } catch (err) {
      console.error('[sugestoes] falha na OpenAI:', err instanceof Error ? err.message : 'desconhecida')
      decisao = {
        acao: 'acionar', assunto: 'fora_da_base', item: 'nenhum', texto: '', motivo: MOTIVO_SEM_RESPOSTA,
        abrePendencia: false, origem: 'trava', problemas: [],
      }
    }
    if (!decisao) return 'teto'

    await db.waSugestao.create({
      data: {
        conversation_id: conversationId, mensagem_id: ultima.id,
        acao: decisao.acao, origem: decisao.origem, assunto: decisao.assunto, item: decisao.item,
        texto: decisao.texto || null, motivo: decisao.motivo.slice(0, 300) || null, barrado: decisao.barrado ?? null,
        abre_pendencia: decisao.abrePendencia, problemas: decisao.problemas,
        cotacao_centavos: cotacaoCentavos, custo_micro_reais: custo,
        // A hora do que foi dito à IA, não a da gravação: é ela que diz se o cartão envelheceu.
        created_at: agora,
      },
    })
    return 'gravada'
  } catch (err) {
    // Conversa limpa ou excluída durante a análise: não há onde gravar.
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2003') return 'sem_mensagem'
    console.error('[sugestoes] erro ao gerar:', err instanceof Error ? err.message : 'desconhecido')
    return 'erro'
  } finally {
    // Só solta se ainda for dela: mensagem nova do cliente durante a análise já gravou outra hora.
    await db.waConversation.updateMany({ where: { id: conversationId, analisar_em: tomada.ate }, data: { analisar_em: null } })
      .catch((err) => console.error('[sugestoes] falha ao soltar a conversa:', err instanceof Error ? err.message : 'desconhecida'))
  }
}

export type ResultadoRodada = { vencidas: number; geradas: number; adiadas: number }

/** Tarefa de 1 min: roda depois dos avisos e nunca os atrasa. Rodadas sobrepostas não repetem conversa. */
export async function processarSugestoes(db: PrismaClient, agora: Date): Promise<ResultadoRodada> {
  const r: ResultadoRodada = { vencidas: 0, geradas: 0, adiadas: 0 }
  if (!(await chaveLigada(db))) return r
  const lista = conversasLiberadas()
  if (lista !== 'todas' && lista.length === 0) return r
  if (await noTeto(db, agora)) return r

  const vencidas = await db.waConversation.findMany({
    where: {
      analisar_em: { lte: agora, gt: new Date(agora.getTime() - MARCA_VELHA) },
      ...(lista === 'todas' ? {} : { id: { in: lista } }),
    },
    orderBy: { analisar_em: 'asc' },
    take: POR_RODADA,
    select: { id: true, analisar_em: true },
  })
  r.vencidas = vencidas.length

  await Promise.allSettled(vencidas.map(async ({ id, analisar_em }) => {
    const ctx = await carregar(db, id, agora)
    if (ctx && audioVirandoTexto(ctx.novas, agora)) {
      await db.waConversation.updateMany({ where: { id, analisar_em }, data: { analisar_em: analisarDepoisDe(agora) } })
      r.adiadas++
      return
    }
    const tomada = await tomar(db, id, analisar_em, agora)
    if (tomada && (await gerarSugestao(db, tomada)) === 'gravada') r.geradas++
  })).then((feitas) => {
    for (const f of feitas) if (f.status === 'rejected') console.error('[sugestoes] erro na rodada:', f.reason instanceof Error ? f.reason.message : 'desconhecido')
  })
  return r
}

// ── Tela ─────────────────────────────────────────────────────────────────────────────────────────────

export type CartaoSugestao = {
  id: string
  acao: 'responder' | 'acionar'
  assunto: string
  texto: string
  motivo: string
  avaliacao: 'boa' | 'ruim' | null
  cotacaoCentavos: number | null
}
export type EstadoSugestao = {
  /** Desligada (chave, lista de teste ou sem chave da OpenAI): a tela não mostra nada. */
  ligada: boolean
  cartao: CartaoSugestao | null
  gerando: boolean
  podeSugerir: boolean
  /** A última análise concluiu que não precisa responder. */
  semResposta: boolean
}
const DESLIGADA: EstadoSugestao = { ligada: false, cartao: null, gerando: false, podeSugerir: false, semResposta: false }

/** Dia, saudação da hora e situação da loja: se um deles mudou, "boa noite, já fechamos" ficou velho. */
function momento(em: Date, marcacoes: MarcacaoDia[]): string {
  const { iso, hora, minuto } = agoraEmRecife(em)
  const saudacao = hora < 5 || hora >= 18 ? 'noite' : hora < 12 ? 'dia' : 'tarde'
  const janela = janelaDoDia(iso, marcacoes)
  const min = hora * 60 + minuto
  const loja = !janela ? 'sem horário' : min < janela.abre ? 'antes de abrir' : min < janela.fecha ? 'aberta' : 'já fechou'
  return `${iso}|${saudacao}|${loja}`
}

export async function envelheceu(db: PrismaClient, s: Pick<WaSugestao, 'acao' | 'created_at' | 'cotacao_centavos'>, agora: Date): Promise<boolean> {
  // "Precisa de você" não cita hora nem valor: continua valendo.
  if (s.acao !== 'responder') return false
  const [marcacoes, cotacao, mexidas] = await Promise.all([
    lerMarcacoes(db, agora), cotacaoAtual(db),
    // `momento` usa as marcações de agora dos dois lados: dia marcado, mudado ou apagado depois só aparece no registro.
    db.log.count({ where: { acao: { in: ['LOJA_DIA_MARCADO', 'LOJA_DIA_ALTERADO', 'LOJA_DIA_APAGADO'] }, created_at: { gt: s.created_at } } }),
  ])
  return mexidas > 0 || momento(s.created_at, marcacoes) !== momento(agora, marcacoes) || (cotacao?.valorCentavos ?? null) !== s.cotacao_centavos
}

/**
 * O que o chat mostra agora. Se o texto envelheceu, esconde e toma a conversa para refazer: quem chama roda
 * `gerarSugestao(tomada)` depois de responder à tela.
 */
export async function abrirSugestao(
  db: PrismaClient,
  { conversationId, usuarioId, visivel, agora = new Date() }: { conversationId: string; usuarioId: string; visivel: boolean; agora?: Date },
): Promise<{ estado: EstadoSugestao; tomada: Tomada | null }> {
  if (!(await ligadaPara(db, conversationId))) return { estado: DESLIGADA, tomada: null }
  const vazio: EstadoSugestao = { ...DESLIGADA, ligada: true }
  const ctx = await carregar(db, conversationId, agora)
  const ultima = ctx?.novas.at(-1)
  if (!ctx || !ultima || !ctx.dentroDas24h || ctx.enviando) return { estado: vazio, tomada: null }

  if (analiseEmAndamento(ctx.analisarEm, agora)) return { estado: { ...vazio, gerando: true }, tomada: null }

  const s = await db.waSugestao.findFirst({
    where: { conversation_id: conversationId, mensagem_id: ultima.id, tipo: 'resposta' },
    orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
  })
  if (!s || s.fechada_em || s.usada_em) return { estado: { ...vazio, podeSugerir: true }, tomada: null }
  if (s.acao === 'ignorar') return { estado: { ...vazio, semResposta: true, podeSugerir: s.origem !== 'regra' }, tomada: null }

  if (await envelheceu(db, s, agora)) {
    const tomada = (await noTeto(db, agora)) ? null : await tomar(db, conversationId, ctx.analisarEm, agora)
    return { estado: { ...vazio, gerando: tomada !== null, podeSugerir: tomada === null }, tomada }
  }

  if (visivel && !s.vista_em) {
    await db.waSugestao.updateMany({ where: { id: s.id, vista_em: null }, data: { vista_em: agora, vista_por: usuarioId } })
  }
  const cartao: CartaoSugestao = {
    id: s.id, acao: s.acao as CartaoSugestao['acao'], assunto: s.assunto, texto: s.texto ?? '', motivo: s.motivo ?? '',
    avaliacao: s.avaliacao as CartaoSugestao['avaliacao'], cotacaoCentavos: s.cotacao_centavos,
  }
  return { estado: { ...vazio, cartao, podeSugerir: s.origem === 'trava' }, tomada: null }
}

export type ErroPedido = 'desligada' | 'teto' | 'sem_mensagem' | 'audio' | 'limite'

/** "Sugerir agora". `tomada` nula com `ok` = outra análise desta conversa já está rodando. */
export async function pedirSugestao(
  db: PrismaClient,
  { conversationId, usuarioId, agora = new Date() }: { conversationId: string; usuarioId: string; agora?: Date },
): Promise<{ ok: true; tomada: Tomada | null } | { ok: false; erro: ErroPedido }> {
  if (!(await ligadaPara(db, conversationId))) return { ok: false, erro: 'desligada' }
  if (await noTeto(db, agora)) return { ok: false, erro: 'teto' }
  const ctx = await carregar(db, conversationId, agora)
  if (!ctx || ctx.novas.length === 0 || !ctx.dentroDas24h) return { ok: false, erro: 'sem_mensagem' }
  if (analiseEmAndamento(ctx.analisarEm, agora)) return { ok: true, tomada: null }
  if (audioVirandoTexto(ctx.novas, agora)) return { ok: false, erro: 'audio' }
  // O que se resolve por regra não custa nada e não conta no limite da pessoa.
  if (!decidirPorRegra(ctx.mensagens)
    && !(await registrarUsoDaIA(db, { acao: 'WA_SUGESTAO_PEDIDA', usuarioId, porHora: PEDIDOS_POR_HORA, agora }))) {
    return { ok: false, erro: 'limite' }
  }
  return { ok: true, tomada: await tomar(db, conversationId, ctx.analisarEm, agora) }
}

/** 👍, 👎 ou nada (tocar de novo desfaz). Atualiza o placar M15k/R8 na mesma transação. */
export async function avaliarSugestao(
  db: PrismaClient,
  { id, conversationId, usuarioId, avaliacao }: { id: string; conversationId: string; usuarioId: string; avaliacao: 'boa' | 'ruim' | null },
): Promise<ResultadoAvaliacao> {
  return aplicarAvaliacaoComPlacar(db, { id, conversationId, usuarioId, avaliacao })
}

/** O × fecha para todos: o toque na conversa avisa as outras telas abertas. */
export async function fecharSugestao(
  db: PrismaClient, { id, conversationId, usuarioId }: { id: string; conversationId: string; usuarioId: string },
): Promise<boolean> {
  const agora = new Date()
  const { count } = await db.waSugestao.updateMany({
    where: { id, conversation_id: conversationId, fechada_em: null }, data: { fechada_em: agora, fechada_por: usuarioId },
  })
  if (count === 1) await db.waConversation.updateMany({ where: { id: conversationId }, data: { updated_at: agora } })
  return count === 1
}

/**
 * Depois de a mensagem sair: marca a sugestão como usada, guarda se a informação mudou (R8) e, se o texto enviado
 * promete verificar, cria o lembrete de 2 h de loja (R6). Uma vez por sugestão. Nunca derruba o envio, que já aconteceu.
 */
export async function registrarUsoDaSugestao(
  db: PrismaClient,
  { sugestaoId, conversationId, usuarioId, textoEnviado }: { sugestaoId: unknown; conversationId: string; usuarioId: string; textoEnviado: string },
): Promise<{ lembrete: boolean }> {
  if (typeof sugestaoId !== 'string' || !sugestaoId) return { lembrete: false }
  try {
    const s = await db.waSugestao.findFirst({
      where: { id: sugestaoId, conversation_id: conversationId, acao: 'responder', usada_em: null }, select: { texto: true },
    })
    const comparacao = s?.texto ? compararInformacao(s.texto, textoEnviado) : 'outro_texto'
    if (comparacao === 'outro_texto') return { lembrete: false }
    const resultado = comparacao === 'incerto' ? null : comparacao
    const agora = new Date()
    const atualizou = await db.$transaction(async (tx) => {
      const { count } = await tx.waSugestao.updateMany({
        where: { id: sugestaoId, usada_em: null },
        data: {
          usada_em: agora, usada_por: usuarioId, resultado,
          // Etapa 10 (decisão 1): no erro, guarda o que a equipe mandou, mascarado, para a revisão ADMIN+.
          ...(resultado === 'erro' ? { texto_enviado: criarMascara().mascarar(textoEnviado).slice(0, MAX_TEXTO_ENVIADO) } : {}),
        },
      })
      if (count === 0) return false
      await aplicarResultadoUsoNoPlacar(tx, { sugestaoId, resultado, agora })
      return true
    })
    if (!atualizou || !prometeVerificar(textoEnviado)) return { lembrete: false }
    const r = await criarPromessa(db, {
      conversationId, autorId: usuarioId, prazo: { tipo: 'aviso2h' }, origem: 'ia', trecho: textoEnviado.slice(0, 200),
    })
    return { lembrete: r.ok }
  } catch (err) {
    console.error('[sugestoes] uso não registrado:', err instanceof Error ? err.message : 'desconhecido')
    return { lembrete: false }
  }
}
