import { mensagemErroWhatsApp } from '@/lib/whatsapp/errors'
import { createClient as createAdminClient } from '@supabase/supabase-js'
import { prisma } from '@/lib/prisma'
import { createClient } from '@/lib/supabase/server'
import { rateLimit } from '@/lib/rate-limit'
import { AVISO_IA_ENVIANDO, criarRascunhoHumano } from '@/lib/whatsapp/envio-automatico'
import {
  sendTextMessage,
  sendMediaByMediaId,
  downloadMediaBuffer,
  uploadMediaToMeta,
} from '@/lib/whatsapp/meta-client'

const MAX_MESSAGES = 10
const MAX_CONVERSATIONS = 10

export async function POST(req: Request) {
  // ── Auth ───────────────────────────────────────────────────────────────────
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 })

  // ── Rate limit ────────────────────────────────────────────────────────────
  const rl = await rateLimit(`forward:${user.id}`, 20, 15)
  if (!rl.success) return Response.json({ error: rl.message }, { status: 429 })

  // ── Parse body ────────────────────────────────────────────────────────────
  let body: { messageIds?: string[]; conversationIds?: string[] }
  try { body = await req.json() }
  catch { return Response.json({ error: 'Body inválido' }, { status: 400 }) }

  const { messageIds, conversationIds } = body
  if (!messageIds?.length || !conversationIds?.length) {
    return Response.json({ error: 'messageIds e conversationIds são obrigatórios' }, { status: 400 })
  }
  if (messageIds.length > MAX_MESSAGES) {
    return Response.json({ error: `Máximo de ${MAX_MESSAGES} mensagens por encaminhamento` }, { status: 400 })
  }
  if (conversationIds.length > MAX_CONVERSATIONS) {
    return Response.json({ error: `Máximo de ${MAX_CONVERSATIONS} conversas` }, { status: 400 })
  }

  // ── Carregar mensagens e conversas ────────────────────────────────────────
  const [messages, conversations] = await Promise.all([
    prisma.waMessage.findMany({
      where: { id: { in: messageIds } },
      orderBy: { timestamp: 'asc' },
    }),
    prisma.waConversation.findMany({
      where: { id: { in: conversationIds } },
      include: { contact: true },
    }),
  ])

  if (conversations.length === 0) {
    return Response.json({ error: 'Nenhuma conversa encontrada' }, { status: 404 })
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!
  const storagePrefix = `${supabaseUrl}/storage/v1/object/public/whatsapp-media/`

  let forwarded = 0
  const errors: Array<{ conversationId: string; error: string }> = []

  for (const conversation of conversations) {
    const destino = conversation.contact

    for (const msg of messages) {
      if (msg.type === 'deleted') continue
      // Sem mídia acessível (nem texto, nem mediaId, nem arquivo nosso em outbound/): pular antes de gravar.
      const storagePath = msg.mediaUrl?.startsWith(storagePrefix) ? msg.mediaUrl.slice(storagePrefix.length) : null
      if (msg.type !== 'text' && !msg.mediaId && !storagePath?.startsWith('outbound/')) continue

      let draftId: string | null = null
      try {
        // Etapa 10 (T-R2.4): grava "enviando" com a conversa travada antes da Meta; se a IA estiver enviando, não encaminha por cima.
        const rascunho = await criarRascunhoHumano(prisma, {
          conversation_id: conversation.id,
          direction: 'outbound',
          type: msg.type,
          content: msg.content,
          mimeType: msg.mimeType,
          mediaUrl: msg.type === 'text' ? null : msg.mediaUrl ?? null,
          status: 'pending',
          sent_by: user.id,
          timestamp: new Date(),
          forwarded: true,
        })
        if (!rascunho.ok) {
          errors.push({ conversationId: conversation.id, error: rascunho.motivo === 'ia_enviando' ? AVISO_IA_ENVIANDO : 'Conversa não encontrada.' })
          continue
        }
        draftId = rascunho.mensagem.id

        let waMessageId = ''

        // ── Texto ──────────────────────────────────────────────────────────
        if (msg.type === 'text') {
          waMessageId = await sendTextMessage(destino, msg.content ?? '')

        // ── Mídia inbound (tem mediaId da Meta) ────────────────────────────
        } else if (msg.mediaId) {
          const caption = msg.content && !['[Imagem]', '[Vídeo]', '[Documento]', '[Áudio]'].includes(msg.content)
            ? msg.content
            : undefined

          try {
            waMessageId = await sendMediaByMediaId(destino, msg.mediaId, msg.mimeType ?? 'application/octet-stream', caption)
          } catch {
            // Fallback: mediaId pode ter expirado (~30d) → baixar e re-fazer upload
            const buffer = await downloadMediaBuffer(msg.mediaId)
            const ext = msg.mimeType?.split('/')[1] ?? 'bin'
            const newId = await uploadMediaToMeta(buffer, msg.mimeType ?? 'application/octet-stream', `media.${ext}`)
            waMessageId = await sendMediaByMediaId(destino, newId, msg.mimeType ?? 'application/octet-stream', caption)
          }
        // ── Mídia outbound (URL no Supabase Storage; só outbound/, nunca servir inbound por aqui) ──
        } else if (storagePath) {
          const adminSupabase = createAdminClient(supabaseUrl, process.env.SUPABASE_SERVICE_ROLE_KEY!)
          const { data: blobData, error: dlErr } = await adminSupabase.storage
            .from('whatsapp-media')
            .download(storagePath)

          if (dlErr || !blobData) throw new Error(`Falha ao baixar mídia: ${dlErr?.message}`)

          const buffer = Buffer.from(await blobData.arrayBuffer())
          const fileName = storagePath.split('/').pop() ?? 'media'
          const metaMediaId = await uploadMediaToMeta(buffer, msg.mimeType!, fileName)

          const caption = msg.content && !['[Imagem]', '[Vídeo]', '[Documento]', '[Áudio]'].includes(msg.content)
            ? msg.content
            : undefined

          waMessageId = await sendMediaByMediaId(destino, metaMediaId, msg.mimeType!, caption)
        }

        // ── Persistir no banco (a bolha encaminhada reusa a URL da original) ──
        await prisma.waMessage.update({
          where: { id: draftId },
          data: { wa_message_id: waMessageId || undefined, status: 'sent' },
        })

        await prisma.waConversation.update({
          where: { id: conversation.id },
          data: { last_message_at: new Date() },
        })

        forwarded++
      } catch (err) {
        const errMsg = err instanceof Error ? err.message : String(err)
        console.error('[forward] erro:', { conversationId: conversation.id, msgId: msg.id, err: errMsg })
        errors.push({ conversationId: conversation.id, error: mensagemErroWhatsApp(err, 'Falha ao encaminhar.') })
        if (draftId) await prisma.waMessage.update({ where: { id: draftId }, data: { status: 'failed' } }).catch(() => {})
      }
    }
  }

  return Response.json({ forwarded, errors })
}
