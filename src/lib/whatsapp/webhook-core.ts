import type { PrismaClient } from '@prisma/client'
import type { WebhookPayload } from '@/lib/whatsapp/types'
import { statusSubstituiveis } from '@/lib/whatsapp/status-order'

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
  enviarBoasVindas: (conversationId: string, waId: string, anterior: ConversaAnterior) => Promise<void>
  incrementarNaoLidas: (conversationId: string) => Promise<void>
  enviarPush: (conversationId: string, nome: string, texto: string) => Promise<void>
  copiarMidia: (mediaId: string, mimeType: string) => Promise<unknown>
  transcreverAudio: (waMessageId: string, mediaId: string, mimeType: string) => Promise<unknown>
  responderComIA: (conversationId: string, waId: string, trigger: { type: string; waMessageId: string }) => Promise<void>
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
          await atualizarStatus(db, status.id, status.status)
        } catch (err) {
          resultado.falhas++
          console.error(`[webhook] Status ${status?.id} não gravado:`, err)
        }
      }))
    }
  }

  return resultado
}

async function processarMensagem(
  db: PrismaClient,
  msg: MensagemMeta,
  contatos: ContatoMeta[] | undefined,
  efeitos: EfeitosWebhook,
): Promise<'gravada' | 'repetida' | 'reacao'> {
  // Reação: atualiza a mensagem-alvo (idempotente), sem criar mensagem/conversa
  if (msg.type === 'reaction') {
    const alvo = msg.reaction?.message_id
    if (alvo) {
      await db.waMessage.updateMany({
        where: { wa_message_id: alvo },
        data: { reaction: msg.reaction?.emoji || null },
      })
    }
    return 'reacao'
  }

  // Já gravada (reenvio da Meta): não toca em nada
  const jaGravada = await db.waMessage.findUnique({
    where: { wa_message_id: msg.id },
    select: { id: true },
  })
  if (jaGravada) {
    console.log(`[webhook] Mensagem ${msg.id} já gravada — ignorada`)
    return 'repetida'
  }

  const waId = msg.from
  const name = contatos?.find((c) => c.wa_id === msg.from)?.profile?.name || waId

  const waContact = await db.waContact.upsert({
    where: { phone: waId },
    update: { name },
    create: { phone: waId, name, wa_id: waId },
  })

  // Estado anterior da conversa (para as boas-vindas)
  const existingConv = await db.waConversation.findUnique({
    where: { contact_id: waContact.id },
    select: { id: true, last_message_at: true, welcome_sent_at: true },
  })

  const messageTimestamp = msg.timestamp ? new Date(Number(msg.timestamp) * 1000) : new Date()
  // Só avança last_message_at (mensagens podem chegar fora de ordem)
  const lastMessageAt =
    !existingConv?.last_message_at || messageTimestamp > existingConv.last_message_at
      ? messageTimestamp
      : existingConv.last_message_at

  const waConversation = await db.waConversation.upsert({
    where: { contact_id: waContact.id },
    update: { status: 'open', last_message_at: lastMessageAt },
    create: { contact_id: waContact.id, status: 'open', last_message_at: lastMessageAt },
  })

  const { content, mediaId, mimeType } = conteudoDaMensagem(msg)
  // mediaUrl aponta para nosso proxy: busca da Meta sob demanda
  const mediaUrl = mediaId ? `/api/whatsapp/media/${mediaId}` : null

  // Cliente citou uma mensagem no WhatsApp dele
  let replyToId: string | undefined
  let replyToSnapshot: string | undefined
  if (msg.context?.id) {
    const quoted = await db.waMessage.findUnique({
      where: { wa_message_id: msg.context.id },
      select: { id: true, content: true, type: true },
    })
    if (quoted) {
      replyToId = quoted.id
      replyToSnapshot = (quoted.content || `[${quoted.type}]`).slice(0, 500)
    }
  }

  try {
    await db.waMessage.create({
      data: {
        wa_message_id: msg.id,
        conversation_id: waConversation.id,
        direction: 'inbound',
        type: msg.type,
        content,
        status: 'delivered',
        timestamp: messageTimestamp,
        mediaUrl,
        mediaId: mediaId || undefined,
        mimeType: mimeType || undefined,
        replyToId,
        replyToSnapshot,
      },
    })
  } catch (err) {
    // Outro reenvio simultâneo gravou primeiro: não repete os efeitos
    if (codigoPrisma(err) === 'P2002') {
      console.log(`[webhook] Mensagem ${msg.id} gravada por outro reenvio — ignorada`)
      return 'repetida'
    }
    throw err
  }

  // ── Efeitos: só para mensagem gravada agora; falha aqui não vira erro para a Meta ──
  const conversationId = waConversation.id

  if (mediaId && mimeType) {
    efeitos.depois(async () => {
      await efeitos.copiarMidia(mediaId, mimeType)
    })
  }

  // Boas-vindas antes da IA (evita disputa com o menu)
  try {
    await efeitos.enviarBoasVindas(conversationId, waId, existingConv)
  } catch (err) {
    console.error('[webhook] welcome message error:', err)
  }

  // Áudio é transcrito antes da IA (mesmo com a IA desligada, para a equipe ler)
  if (msg.type === 'text' || msg.type === 'image' || msg.type === 'audio') {
    const trigger = { type: msg.type, waMessageId: msg.id }
    efeitos.depois(async () => {
      try {
        if (msg.type === 'audio' && mediaId) {
          await efeitos.transcreverAudio(msg.id, mediaId, mimeType)
        }
        await efeitos.responderComIA(conversationId, waId, trigger)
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
async function atualizarStatus(db: PrismaClient, waMessageId: string, novo: string): Promise<void> {
  const substituiveis = statusSubstituiveis(novo)
  if (!substituiveis) return

  const ESPERAS_MS = [0, 500, 1000, 2000]
  for (const espera of ESPERAS_MS) {
    if (espera) await new Promise((r) => setTimeout(r, espera))
    const r = await db.waMessage.updateMany({
      where: { wa_message_id: waMessageId, status: { in: substituiveis } },
      data: { status: novo },
    })
    if (r.count > 0) return
    // Existe mas já está no mesmo status ou à frente: nada a fazer
    const existe = await db.waMessage.findUnique({
      where: { wa_message_id: waMessageId },
      select: { id: true },
    })
    if (existe) return
  }
  console.warn('[webhook] Status sem mensagem correspondente após retentativas', { waMessageId, novo })
}

function codigoPrisma(e: unknown): string | undefined {
  return typeof e === 'object' && e !== null && 'code' in e ? String((e as { code: unknown }).code) : undefined
}
