import type { Prisma, PrismaClient } from '@prisma/client'
import { marcacoesEntre } from '@/lib/loja/dias-core'
import { agoraEmRecife, instanteEmRecife, janelaParaLembretes, somarDias, type MarcacaoDia } from './agenda-loja'
import { ehEnvioAceito } from './aguardando'
import { entregar, liberarAviso, quandoFecha, reservarAviso, type EnviarPush } from './avisos'
import { travarConversa } from './conversa-lock'
import { temValor } from './valor-no-texto'
import { ehMensagemPix } from '@/lib/pix/textos'

/**
 * "Retomar contato" (R21, entrega C etapa 3): a equipe passou um preço, o cliente não respondeu e a janela
 * de 24 h da Meta está fechando. Só regras, sem IA. Entra na lista e gera UM push à equipe, em horário de
 * loja; uma pessoa decide e envia. Nada vai ao cliente. Lista e push saem da mesma função.
 */

const MIN_MS = 60 * 1000
const HORA_MS = 60 * MIN_MS
const JANELA_META_MS = 24 * HORA_MS
/** Avisa 2 h antes de a janela fechar. */
const ANTECEDENCIA_MS = 2 * HORA_MS
/** Tempo mínimo para o cliente responder; mensagem da equipe depois disso conta como já retomado. */
const ESPERA_MS = 2 * HORA_MS
/** Com a loja fechada na hora certa, avisa no expediente anterior, 1 h antes de fechar. */
const ANTES_DE_FECHAR_MIN = 60
/** Menos que isso até a janela fechar não dá tempo de agir: fica só na lista. */
const FOLGA_MINIMA_MS = 30 * MIN_MS

const CAMPOS = {
  id: true, direction: true, type: true, content: true, status: true, sent_by: true, forwarded: true,
  wa_message_id: true, timestamp: true, created_at: true, reaction: true, reaction_at: true,
  automatica: true,
} satisfies Prisma.WaMessageSelect

export type MensagemRetomar = Prisma.WaMessageGetPayload<{ select: typeof CAMPOS }>

const minutosDoDia = (d: Date) => {
  const { iso, hora, minuto } = agoraEmRecife(d)
  return { iso, minutos: hora * 60 + minuto }
}

function lojaAberta(d: Date, marcacoes: MarcacaoDia[]): boolean {
  const { iso, minutos } = minutosDoDia(d)
  const janela = janelaParaLembretes(iso, marcacoes)
  return Boolean(janela && minutos >= janela.abre && minutos < janela.fecha)
}

/**
 * Instante do push: 2 h antes de a janela fechar; se a loja estiver fechada (ou na última hora), o
 * expediente anterior, 1 h antes de fechar. Nunca antes de `naoAntesDe`: se isso cair com a loja fechada,
 * vale a próxima abertura. Null = não sobra horário de loja com folga antes de a janela fechar.
 */
export function instanteDoAviso(ultimaDoCliente: Date, naoAntesDe: Date, marcacoes: MarcacaoDia[] = []): Date | null {
  const vence = ultimaDoCliente.getTime() + JANELA_META_MS
  const alvo = minutosDoDia(new Date(vence - ANTECEDENCIA_MS))
  let quando = naoAntesDe
  for (let i = 0; i <= 2; i++) {
    const iso = somarDias(alvo.iso, -i)
    const janela = janelaParaLembretes(iso, marcacoes)
    if (!janela || (i === 0 && alvo.minutos < janela.abre)) continue
    const limite = Math.max(janela.abre, janela.fecha - ANTES_DE_FECHAR_MIN)
    const instante = instanteEmRecife(iso, i === 0 ? Math.min(alvo.minutos, limite) : limite)
    if (instante > quando) quando = instante
    break
  }
  if (!lojaAberta(quando, marcacoes)) {
    const { iso: hoje } = agoraEmRecife(quando)
    const abertura = [0, 1].flatMap((i) => {
      const iso = somarDias(hoje, i)
      const janela = janelaParaLembretes(iso, marcacoes)
      const abre = janela && instanteEmRecife(iso, janela.abre)
      return abre && abre > quando ? [abre] : []
    })[0]
    if (!abertura) return null
    quando = abertura
  }
  return quando.getTime() <= vence - FOLGA_MINIMA_MS ? quando : null
}

export type EpisodioRetomar = {
  /** Última mensagem do cliente: identifica o episódio, então dois preços seguidos dão um push só. */
  episodio: string
  vence: Date
  /** Quando entra na lista. */
  entra: Date
  /** Quando sai o push; null = só lista. */
  avisar: Date | null
}

/** Puro: a conversa tem preço da equipe sem retorno do cliente, com a janela ainda aberta? */
export function avaliarEpisodio(
  mensagens: MensagemRetomar[],
  cortes: { naoPrecisaEm?: Date | null; finalizadaEm?: Date | null },
  agora: Date,
  marcacoes: MarcacaoDia[] = [],
): EpisodioRetomar | null {
  const ordem = [...mensagens].sort((a, b) => a.created_at.getTime() - b.created_at.getTime())
  const cliente = ordem.findLast((m) => m.direction === 'inbound')
  if (!cliente) return null
  const vence = new Date(cliente.timestamp.getTime() + JANELA_META_MS)
  if (vence <= agora) return null

  const daEquipe = ordem.filter((m) => m.created_at > cliente.created_at
    && ehEnvioAceito(m) && m.sent_by && m.sent_by !== 'ai' && !m.forwarded)
  // Cobrança Pix enviada: o preço já foi aceito, então não é orçamento parado.
  if (daEquipe.some(ehMensagemPix)) return null
  const primeiro = daEquipe.find((m) => temValor(m.content))
  if (!primeiro) return null
  const desde = primeiro.created_at.getTime()
  if ([cortes.naoPrecisaEm, cortes.finalizadaEm].some((c) => c && c.getTime() >= desde)) return null
  // 👍 do cliente depois do preço, em qualquer mensagem nossa, vale como resposta.
  if (ordem.some((m) => m.direction === 'outbound' && m.reaction?.startsWith('👍') && m.reaction_at && m.reaction_at.getTime() >= desde)) return null

  const avisar = instanteDoAviso(cliente.timestamp, new Date(desde + ESPERA_MS), marcacoes)
  // Sem horário para o push: entra já perto do fim, e o prazo para "já retomado" encolhe.
  const entra = avisar ?? new Date(Math.max(desde, Math.min(desde + ESPERA_MS, vence.getTime() - ANTECEDENCIA_MS)))
  const retomadoApos = avisar ? desde + ESPERA_MS : Math.max(entra.getTime(), desde + FOLGA_MINIMA_MS)
  if (daEquipe.some((m) => m.created_at.getTime() >= retomadoApos)) return null
  return { episodio: cliente.id, vence, entra, avisar }
}

export type ParaRetomar = EpisodioRetomar & { id: string; nome: string }

/** Conversas na lista "Retomar" agora, a que fecha antes primeiro. Com selo "Aguardando" não entra. */
export async function conversasParaRetomar(
  db: Pick<PrismaClient, 'waConversation' | 'lojaDiaEspecial'>,
  agora: Date,
  ids?: string[],
): Promise<ParaRetomar[]> {
  const desde = new Date(agora.getTime() - JANELA_META_MS)
  const conversas = await db.waConversation.findMany({
    where: {
      ...(ids ? { id: { in: ids } } : {}),
      status: { not: 'resolved' },
      aguardando_desde: null,
      last_message_at: { gt: desde },
      AND: [
        { messages: { some: { direction: 'inbound', timestamp: { gt: desde } } } },
        { messages: { some: { direction: 'outbound', timestamp: { gt: desde }, sent_by: { not: null } } } },
      ],
    },
    select: {
      id: true, nao_precisa_em: true, finalizada_em: true,
      contact: { select: { name: true } },
      messages: { where: { timestamp: { gt: desde } }, select: CAMPOS },
    },
  })
  if (conversas.length === 0) return []
  const hoje = agoraEmRecife(agora).iso
  const marcacoes = await marcacoesEntre(db, somarDias(hoje, -3), somarDias(hoje, 2))
  return conversas.flatMap((c) => {
    const ep = avaliarEpisodio(c.messages, { naoPrecisaEm: c.nao_precisa_em, finalizadaEm: c.finalizada_em }, agora, marcacoes)
    return ep && ep.entra <= agora ? [{ ...ep, id: c.id, nome: c.contact.name?.trim() || 'Cliente' }] : []
  }).sort((a, b) => a.vence.getTime() - b.vence.getTime())
}

export type ResultadoRetomar = { candidatas: number; avisadas: number; liberadas: number; aparelhos: number }

const chave = (v: ParaRetomar) => `retomar:${v.id}:${v.episodio}`

/** Um push por episódio, à equipe toda, só com a loja aberta. Idempotente pela reserva em `wa_avisos`. */
export async function processarRetomar(db: PrismaClient, agora: Date, enviar: EnviarPush): Promise<ResultadoRetomar> {
  const resultado: ResultadoRetomar = { candidatas: 0, avisadas: 0, liberadas: 0, aparelhos: 0 }
  const hoje = agoraEmRecife(agora).iso
  if (!lojaAberta(agora, await marcacoesEntre(db, hoje, hoje))) return resultado

  const buscar = async (ids?: string[]) =>
    (await conversasParaRetomar(db, agora, ids)).filter((v) => v.avisar && v.avisar <= agora)
  const candidatas = await buscar()
  resultado.candidatas = candidatas.length
  const reservadas: ParaRetomar[] = []
  for (const v of candidatas) {
    if (await reservarAviso(db, { chave: chave(v), tipo: 'retomar', conversaId: v.id, agora })) reservadas.push(v)
  }
  if (reservadas.length === 0) return resultado

  // Reconferido antes de enviar: respondeu, retomaram, "Não precisa" ou finalizada no meio do caminho.
  const aindaValem = new Map((await buscar(reservadas.map((v) => v.id))).map((v) => [v.id, v.episodio]))
  const validas: ParaRetomar[] = []
  for (const v of reservadas) {
    if (aindaValem.get(v.id) === v.episodio) validas.push(v)
    else {
      await liberarAviso(db, chave(v))
      resultado.liberadas++
    }
  }
  if (validas.length === 0) return resultado

  const entregas = await entregar(db, agora, enviar, validas, {
    chave,
    soResponsavel: () => false,
    respeitaSilencio: true,
    todosSilenciaram: 'avisa-todos', // decisão 6
    montar: (lista, unreadCount) => montarPush(lista, unreadCount, agora),
  })
  for (const { chegou } of entregas) {
    if (chegou === 0) {
      resultado.liberadas++
      continue
    }
    resultado.avisadas++
    resultado.aparelhos += chegou
  }
  return resultado
}

/** `lista` vem ordenada: a primeira é a que fecha antes. */
function montarPush(lista: ParaRetomar[], unreadCount: number, agora: Date) {
  const base = { icon: '/icon-192.png', badge: '/notification-badge-v2.png', type: 'wa-retomar', unreadCount }
  if (lista.length === 1) {
    const [v] = lista
    return {
      ...base,
      title: `Retomar contato: ${v.nome}`,
      body: `Recebeu o preço e não respondeu. Dá para escrever até ${quandoFecha(v.vence, agora)}.`,
      conversationId: v.id,
      url: `/inbox/${v.id}`,
    }
  }
  const nomes = lista.slice(0, 3).map((v) => v.nome).join(', ')
  const resto = lista.length > 3 ? ` e mais ${lista.length - 3}` : ''
  return {
    ...base,
    title: `Retomar contato: ${lista.length} clientes`,
    body: `${nomes}${resto}. Receberam o preço e não responderam. O primeiro prazo é ${quandoFecha(lista[0].vence, agora)}.`,
    url: '/inbox?filter=retomar',
  }
}

/**
 * "Não precisa" na lista Retomar. Só sem selo: se o cliente escreveu enquanto a pessoa tocava no botão, a
 * mensagem nova continua "Aguardando" (a conversa já saiu da lista sozinha).
 */
export async function dispensarRetomar(db: PrismaClient, conversationId: string, agora: Date = new Date()): Promise<boolean> {
  return db.$transaction(async (tx) => {
    if (!(await travarConversa(tx, conversationId))) return false
    await tx.waConversation.updateMany({
      where: { id: conversationId, aguardando_desde: null },
      data: { nao_precisa_em: agora, analisar_em: null },
    })
    return true
  })
}
