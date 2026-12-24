import type { Prisma, PrismaClient } from '@prisma/client'
import type { WebhookPayload } from '@/lib/whatsapp/types'
import { statusSubstituiveis } from '@/lib/whatsapp/status-order'
import { recalcularAguardando } from '@/lib/whatsapp/aguardando'
import { travarConversa } from '@/lib/whatsapp/conversa-lock'
import { recuperarPixPeloStatus } from '@/lib/pix/envio'
import { recuperarEnvioPeloStatus } from '@/lib/whatsapp/envio-ia-status'
import { analisarDepoisDe } from '@/lib/whatsapp/marca-analise'
import { acharEAtualizarContato, acharOuCriarContato, type Identidade } from '@/lib/whatsapp/contato-core'
import { nomeDoContato, type Destinatario } from '@/lib/whatsapp/contato'

/**
 * Núcleo do webhook da Meta (T-R2.1 + T-R2.16), separado da rota para ser testado
 * contra um Postgres local sem chamar Meta, push, OpenAI nem R2.
 *
 * Regras:
 * - Lê todos os `entry` e `changes` do pacote, e as mensagens em sequência (duas do
 *   mesmo contato novo não disputam a criação do contato/conversa).
 * - A trava contra repetição é o `wa_message_id` único no banco: mensagem já gravada
 *   não refaz nada (nem reabre a conversa) e não repete boas-vindas, push, contador nem IA.
 * - `falhas > 0` quando alguma mensagem, reação ou status não foi gravado: a rota devolve
 *   erro e a Meta reenvia o pacote inteiro (o que já foi gravado é ignorado).
 * - Falha num efeito (boas-vindas, contador, push...) só vai para o log: reenviar o
 *   pacote não refaria o efeito, porque a mensagem já está gravada.
 */

type Value = WebhookPayload['entry'][number]['changes'][number]['value']
type MensagemMeta = NonNullable<Value['messages']>[number]
type ContatoMeta = NonNullable<Value['contacts']>[number]

export type ConversaAnterior = {
  id: string
  last_message_at: Date | null
  welcome_sent_at: Date | null
} | null

export interface EfeitosWebhook {
  /** Agenda trabalho para depois da resposta à Meta (`after` do Next na rota). */
  depois: (tarefa: () => Promise<void>) => void
  enviarBoasVindas: (conversationId: string, destino: Destinatario, anterior: ConversaAnterior) => Promise<void>
  incrementarNaoLidas: (conversationId: string) => Promise<void>
  enviarPush: (conversationId: string, nome: string, texto: string) => Promise<unknown>
  copiarMidia: (mediaId: string, mimeType: string) => Promise<unknown>
  transcreverAudio: (waMessageId: string, mediaId: string, mimeType: string) => Promise<unknown>
  responderComIA: (conversationId: string, destino: Destinatario, trigger: { type: string; waMessageId: string }) => Promise<void>
}

export interface ResultadoWebhook {
  gravadas: number
  repetidas: number
  falhas: number
}

export async function processarWebhook(
  db: PrismaClient,
  body: WebhookPayload,
  efeitos: EfeitosWebhook,
): Promise<ResultadoWebhook> {
  const resultado: ResultadoWebhook = { gravadas: 0, repetidas: 0, falhas: 0 }

  for (const entry of body.entry ?? []) {
    for (const change of entry?.changes ?? []) {
      const value = change?.value
      if (!value) continue

      for (const msg of value.messages ?? []) {
        try {
          const r = await processarMensagem(db, msg, value.contacts, efeitos)
          if (r === 'gravada') resultado.gravadas++
          else if (r === 'repetida') resultado.repetidas++
        } catch (err) {
          resultado.falhas++
          console.error(`[webhook] Mensagem ${msg?.id} não gravada:`, err)
        }
      }

      // Status em paralelo (cada um pode esperar alguns segundos pela mensagem)
      await Promise.all((value.statuses ?? []).map(async (status) => {
        try {
          if (status.status === 'failed' && status.errors?.length) {
            console.error('[webhook] Meta entrega falhou', {
              waMessageId: status.id,
              errors: JSON.stringify(status.errors),
            })
          }
          // sent -> delivered -> read, só para frente
          await atualizarStatus(db, status.id, status.status, status.recipient_user_id, status.biz_opaque_callback_data)
        } catch (err) {
          resultado.falhas++
          console.error(`[webhook] Status ${status?.id} não gravado:`, err)
        }
      }))
    }
  }

  return resultado
}

async function processarReacao(db: PrismaClient, msg: MensagemMeta) {
  const waMessageId = msg.reaction?.message_id
  if (!waMessageId) return
  const emoji = msg.reaction?.emoji || null

  // Cada chave só entra se veio: `phone: undefined` no Prisma seria "qualquer contato".
  // Sem telefone, o cliente conhecido pode ainda não ter o ID guardado (meta_user_id null).
  const remetente: Prisma.WaContactWhereInput[] = []
  if (msg.from) remetente.push({ phone: msg.from })
  if (msg.from_user_id) remetente.push({ meta_user_id: msg.from_user_id })
  if (!msg.from) remetente.push({ meta_user_id: null })

  await db.$transaction(async (tx) => {
    const alvo = await tx.waMessage.findFirst({
      where: { wa_message_id: waMessageId, conversation: { contact: { OR: remetente } } },
      select: { id: true, conversation_id: true, direction: true },
    })
    if (!alvo || !(await travarConversa(tx, alvo.conversation_id))) return

    const { count } = await tx.waMessage.updateMany({
      where: {
        id: alvo.id,
        ...(emoji ? { OR: [{ reaction: null }, { reaction: { not: emoji } }] } : { reaction: { not: null } }),
      },
      data: { reaction: emoji, reaction_at: emoji && alvo.direction === 'outbound' ? new Date() : null },
    })
    if (count > 0 && alvo.direction === 'outbound') await recalcularAguardando(tx, alvo.conversation_id)
  })
}

async function processarMensagem(
  db: PrismaClient,
  msg: MensagemMeta,
  contatos: ContatoMeta[] | undefined,
  efeitos: EfeitosWebhook,
): Promise<'gravada' | 'repetida' | 'reacao' | 'id-trocado'> {
  if (msg.type === 'reaction') {
    await processarReacao(db, msg)
    return 'reacao'
  }

  const porIdMeta = { wa_message_id: msg.id }
  if (await db.waMessage.findUnique({ where: porIdMeta, select: { id: true } })) {
    return 'repetida'
  }

  const quem = identidadeDe(msg, contatos)

  // Só o ID mudou (sem telefone para mostrar): atualiza o contato, sem mensagem na conversa
  if (msg.type === 'system' && msg.system?.type === 'user_changed_user_id') {
    await db.$transaction((tx) => acharEAtualizarContato(tx, quem))
    return 'id-trocado'
  }

  const recebidoEm = new Date()
  const messageTimestamp = msg.timestamp ? new Date(Number(msg.timestamp) * 1000) : recebidoEm
  const { content, mediaId, mimeType } = conteudoDaMensagem(msg)
  const mediaUrl = mediaId ? `/api/whatsapp/media/${mediaId}` : null

  let gravacao: { conversationId: string; existingConv: ConversaAnterior; destino: Destinatario; name: string }
  try {
    gravacao = await db.$transaction(async (tx) => {
      // Serializa mensagens de um mesmo remetente, inclusive no primeiro contato.
      const contato = await acharOuCriarContato(tx, quem)
      const chave = { contact_id: contato.id }
      const anterior = await tx.waConversation.findUnique({ where: chave, select: { id: true } })
      if (anterior) await travarConversa(tx, anterior.id)

      const existingConv = await tx.waConversation.findUnique({
        where: chave,
        select: { id: true, last_message_at: true, welcome_sent_at: true },
      })
      const lastMessageAt = existingConv?.last_message_at && existingConv.last_message_at > messageTimestamp
        ? existingConv.last_message_at : messageTimestamp
      // M14: cada mensagem do cliente zera a espera de 1 min da IA. Aviso do sistema não é o cliente escrevendo.
      const marca = msg.type === 'system' ? {} : { analisar_em: analisarDepoisDe(recebidoEm) }
      const conversa = existingConv
        ? await tx.waConversation.update({
            where: { id: existingConv.id }, data: { status: 'open', last_message_at: lastMessageAt, ...marca },
          })
        : await tx.waConversation.create({
            data: { contact_id: contato.id, status: 'open', last_message_at: lastMessageAt, ...marca },
          })

      const citada = msg.context?.id ? await tx.waMessage.findFirst({
        where: { wa_message_id: msg.context.id, conversation_id: conversa.id },
        select: { id: true, content: true, type: true },
      }) : null

      await tx.waMessage.create({
        data: {
          wa_message_id: msg.id,
          conversation_id: conversa.id,
          direction: 'inbound',
          type: msg.type,
          content,
          status: 'delivered',
          timestamp: messageTimestamp,
          created_at: recebidoEm,
          mediaUrl,
          mediaId: mediaId || undefined,
          mimeType: mimeType || undefined,
          replyToId: citada?.id,
          replyToSnapshot: citada ? (citada.content || `[${citada.type}]`).slice(0, 500) : undefined,
        },
      })
      await recalcularAguardando(tx, conversa.id)
      return {
        conversationId: conversa.id,
        existingConv,
        destino: { phone: contato.phone, meta_user_id: contato.meta_user_id },
        name: nomeDoContato(contato),
      }
    })
  } catch (err) {
    // A transação que encontrou o ID duplicado já foi desfeita, incluindo contato e conversa.
    if (codigoPrisma(err) === 'P2002' && await db.waMessage.findUnique({
      where: porIdMeta, select: { id: true },
    })) return 'repetida'
    throw err
  }

  const { conversationId, existingConv, destino, name } = gravacao
  // ── Efeitos: só para mensagem gravada agora; falha aqui não vira erro para a Meta ──

  if (mediaId && mimeType) {
    efeitos.depois(async () => {
      await efeitos.copiarMidia(mediaId, mimeType)
    })
  }

  // Boas-vindas antes da IA (evita disputa com o menu). Aviso do sistema não é o cliente escrevendo.
  if (msg.type !== 'system') {
    try {
      await efeitos.enviarBoasVindas(conversationId, destino, existingConv)
    } catch (err) {
      console.error('[webhook] welcome message error:', err)
    }
  }

  // Áudio é transcrito antes da IA (mesmo com a IA desligada, para a equipe ler)
  if (msg.type === 'text' || msg.type === 'image' || msg.type === 'audio') {
    const trigger = { type: msg.type, waMessageId: msg.id }
    efeitos.depois(async () => {
      try {
        if (msg.type === 'audio' && mediaId) {
          await efeitos.transcreverAudio(msg.id, mediaId, mimeType)
        }
        await efeitos.responderComIA(conversationId, destino, trigger)
      } catch (err) {
        console.error('[webhook] ai-responder error:', err)
      }
    })
  }

  try {
    await efeitos.incrementarNaoLidas(conversationId)
  } catch (err) {
    console.error('[webhook] unread increment error:', err)
  }

  efeitos.depois(async () => {
    try {
      await efeitos.enviarPush(conversationId, name, content || '[Mídia]')
    } catch (err) {
      console.error('[webhook] push dispatch error:', err)
    }
  })

  return 'gravada'
}

/** Quem mandou. Na mensagem `system`, `from` é o telefone antigo e `system.*` traz os dados novos. */
function identidadeDe(msg: MensagemMeta, contatos: ContatoMeta[] | undefined): Identidade {
  if (msg.type === 'system') {
    const s = msg.system
    const trocou = s?.type === 'user_changed_number' || s?.type === 'user_changed_user_id'
    return {
      telefone: (trocou && s?.wa_id) || msg.from || undefined,
      metaUserId: s?.user_id || msg.from_user_id || undefined,
      telefoneAnterior: msg.from || undefined,
      metaUserIdAnterior: s?.previous_user_id || undefined,
    }
  }
  const { from, from_user_id: userId } = msg
  const contato = contatos?.find((c) => (userId && c.user_id === userId) || (from && c.wa_id === from))
  return {
    telefone: from || undefined,
    metaUserId: userId || contato?.user_id || undefined,
    nome: contato?.profile?.name || undefined,
    username: contato?.profile?.username || undefined,
  }
}

function conteudoDaMensagem(msg: MensagemMeta): { content: string; mediaId: string; mimeType: string } {
  let content = ''
  let mediaId = ''
  let mimeType = ''

  if (msg.type === 'text') {
    content = msg.text?.body || ''
  } else if (msg.type === 'image') {
    content = msg.image?.caption || '[Imagem]'
    mediaId = msg.image?.id || ''
    mimeType = msg.image?.mime_type || ''
  } else if (msg.type === 'audio') {
    content = '[Áudio]'
    mediaId = msg.audio?.id || ''
    mimeType = msg.audio?.mime_type || ''
  } else if (msg.type === 'video') {
    content = msg.video?.caption || '[Vídeo]'
    mediaId = msg.video?.id || ''
    mimeType = msg.video?.mime_type || ''
  } else if (msg.type === 'document') {
    content = msg.document?.filename || '[Documento]'
    mediaId = msg.document?.id || ''
    mimeType = msg.document?.mime_type || ''
  } else if (msg.type === 'sticker') {
    content = msg.sticker?.animated ? '[Figurinha animada]' : '[Figurinha]'
    mediaId = msg.sticker?.id || ''
    mimeType = msg.sticker?.mime_type || 'image/webp'
  } else if (msg.type === 'location') {
    const loc = msg.location
    content = JSON.stringify({
      lat: loc?.latitude,
      lng: loc?.longitude,
      name: loc?.name || '',
      address: loc?.address || '',
      url: loc?.url || '',
    })
  } else if (msg.type === 'contacts') {
    const first = msg.contacts?.[0]
    const name = first?.name?.formatted_name || first?.name?.first_name || ''
    content = JSON.stringify({ name, total: msg.contacts?.length ?? 1 })
  } else if (msg.type === 'order') {
    content = JSON.stringify({ count: msg.order?.product_items?.length ?? 0, text: msg.order?.text || '' })
  } else if (msg.type === 'interactive') {
    content = msg.interactive?.button_reply?.title
      || msg.interactive?.list_reply?.title
      || msg.interactive?.nfm_reply?.body
      || '[Interativo]'
  } else if (msg.type === 'button') {
    content = msg.button?.text || '[Botão]'
  } else if (msg.type === 'system') {
    content = msg.system?.body || '[Sistema]'
  } else if (msg.type === 'unsupported' || msg.type === 'unknown') {
    content = '[Mensagem não suportada]'
  }

  return { content, mediaId, mimeType }
}

/**
 * Aplica um status da Meta sem nunca regredir (read não volta a delivered/sent).
 * Se a mensagem ainda não existe com esse wa_message_id (o status chegou antes de
 * o envio gravar o ID), tenta de novo por alguns segundos em vez de perder o tique.
 */
async function atualizarStatus(
  db: PrismaClient,
  waMessageId: string,
  novo: string,
  metaUserId: string | undefined,
  rastreio?: string,
): Promise<void> {
  const substituiveis = statusSubstituiveis(novo)
  if (!substituiveis) return

  // Envio automático da IA que a função não chegou a gravar (caiu depois do "ok" da Meta): o rastreio completa.
  // Depois segue o caminho normal, que agora acha a mensagem pelo wa_message_id e guarda o ID do cliente.
  await recuperarEnvioPeloStatus(db, rastreio, waMessageId, novo)
  await recuperarPixPeloStatus(db, rastreio, waMessageId, novo)

  const ESPERAS_MS = [0, 500, 1000, 2000]
  for (const espera of ESPERAS_MS) {
    if (espera) await new Promise((r) => setTimeout(r, espera))
    const mensagem = await db.waMessage.findUnique({
      where: { wa_message_id: waMessageId },
      select: {
        id: true, direction: true, conversation_id: true,
        conversation: { select: { contact: { select: { id: true, meta_user_id: true } } } },
      },
    })
    if (!mensagem) continue

    const contato = mensagem.conversation.contact
    if (metaUserId && !contato.meta_user_id) await guardarIdDaMeta(db, contato.id, metaUserId)

    const where = { id: mensagem.id, status: { in: substituiveis } }
    if (novo === 'failed' && mensagem.direction === 'outbound') {
      await db.$transaction(async (tx) => {
        if (!(await travarConversa(tx, mensagem.conversation_id))) return
        const { count } = await tx.waMessage.updateMany({ where, data: { status: novo } })
        if (count > 0) await recalcularAguardando(tx, mensagem.conversation_id)
      })
    } else {
      await db.waMessage.updateMany({ where, data: { status: novo } })
    }
    return
  }
  console.warn('[webhook] Status sem mensagem correspondente após retentativas', { waMessageId, novo })
}

/** O status do que a equipe envia já traz o ID do cliente: guarda antes de o telefone parar de vir. */
async function guardarIdDaMeta(db: PrismaClient, contactId: string, metaUserId: string): Promise<void> {
  try {
    await db.waContact.updateMany({ where: { id: contactId, meta_user_id: null }, data: { meta_user_id: metaUserId } })
  } catch (err) {
    // P2002: outro contato já tem esse ID. Não atrapalha o status.
    if (codigoPrisma(err) !== 'P2002') console.error('[webhook] ID da Meta não guardado:', codigoPrisma(err) ?? 'erro')
  }
}

function codigoPrisma(e: unknown): string | undefined {
  return typeof e === 'object' && e !== null && 'code' in e ? String((e as { code: unknown }).code) : undefined
}
