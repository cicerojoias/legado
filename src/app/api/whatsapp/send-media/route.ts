import { after } from 'next/server'
import { createClient as createAdminClient } from '@supabase/supabase-js'
import { prisma } from '@/lib/prisma'
import { createClient } from '@/lib/supabase/server'
import { rateLimit } from '@/lib/rate-limit'
import { uploadMediaToMeta, sendMediaByMediaId } from '@/lib/whatsapp/meta-client'
import { getWhatsAppMediaType } from '@/lib/whatsapp/mime-utils'
import { WhatsAppError } from '@/lib/whatsapp/errors'
import { registrarEnvioHumano } from '@/lib/whatsapp/aguardando'
import { AVISO_IA_ENVIANDO, criarRascunhoHumano } from '@/lib/whatsapp/envio-automatico'
import { registrarUsoDaSugestao } from '@/lib/whatsapp/sugestoes'
import { transcreverAudioEnviado } from '@/lib/whatsapp/audio-transcriber'
import { detectarPromessaEnviada } from '@/lib/whatsapp/promessas-ia'

/** Dá folga para o `after()` transcrever áudio enviado e detectar promessa sem cortar o processo. */
export const maxDuration = 300

// â”€â”€ Constantes de seguranÃ§a â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

// Apenas formatos aceitos pela Meta WhatsApp Cloud API para ENVIO.
// audio/webm NÃƒO estÃ¡ aqui: Meta aceita o upload mas rejeita a entrega.
// O cliente converte webmâ†’ogg antes de enviar (ver audio-converter.ts).
const ALLOWED_MIME = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'audio/mpeg',
  'audio/mp4',
  'audio/ogg',
  'video/mp4',
  'video/quicktime', // .mov do iPhone — Meta não aceita como "video", vai como documento
  'application/pdf',
])

// Limites oficiais da Meta Cloud API por tipo de mÃ­dia (bytes)
const META_SIZE_LIMITS: Record<string, number> = {
  image:    5  * 1024 * 1024,  //   5 MB
  audio:    16 * 1024 * 1024,  //  16 MB
  video:    16 * 1024 * 1024,  //  16 MB
  document: 100 * 1024 * 1024, // 100 MB
}

// â”€â”€ Handler â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

export async function POST(req: Request) {
  // 1. AutenticaÃ§Ã£o
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 })

  // 2. Rate limit: 30 envios / 15 min por usuÃ¡rio (igual Ã s mutations financeiras)
  const rl = await rateLimit(`send-media:${user.id}`, 30, 15)
  if (!rl.success) return Response.json({ error: rl.message }, { status: 429 })

  // 3. Parse do body
  let body: { conversationId?: string; mediaUrl?: string; mimeType?: string; caption?: string; sugestaoId?: string }
  try {
    body = await req.json()
  } catch {
    return Response.json({ error: 'Body invÃ¡lido' }, { status: 400 })
  }

  const { conversationId, mediaUrl, mimeType, caption, sugestaoId } = body

  if (!conversationId || !mediaUrl || !mimeType) {
    return Response.json({ error: 'conversationId, mediaUrl e mimeType sÃ£o obrigatÃ³rios' }, { status: 400 })
  }

  // 4. Validar MIME type contra allowlist (previne Content-Type injection no multipart para Meta)
  if (!ALLOWED_MIME.has(mimeType)) {
    return Response.json({ error: 'Tipo de arquivo nÃ£o suportado pelo WhatsApp.' }, { status: 400 })
  }

  // 5. SSRF Guard: garantir que mediaUrl pertence ao nosso Supabase Storage
  //    Nunca fazer fetch() com URL arbitrÃ¡ria do cliente â€” usa SDK com path validado
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
  if (!supabaseUrl) {
    console.error('[send-media] NEXT_PUBLIC_SUPABASE_URL nÃ£o configurada')
    return Response.json({ error: 'ConfiguraÃ§Ã£o de servidor invÃ¡lida' }, { status: 500 })
  }

  const expectedPrefix = `${supabaseUrl}/storage/v1/object/public/whatsapp-media/`
  if (!mediaUrl.startsWith(expectedPrefix)) {
    return Response.json({ error: 'URL de mÃ­dia invÃ¡lida' }, { status: 400 })
  }

  // 6. Extrair e validar storagePath (deve ser outbound/ â€” nunca inbound/)
  const storagePath = mediaUrl.slice(expectedPrefix.length)
  if (!storagePath.startsWith('outbound/')) {
    return Response.json({ error: 'Path de mÃ­dia invÃ¡lido' }, { status: 400 })
  }

  // 7. Buscar conversa + contato
  const conversation = await prisma.waConversation.findUnique({
    where: { id: conversationId },
    include: { contact: true },
  })
  if (!conversation) {
    return Response.json({ error: 'Conversa nÃ£o encontrada' }, { status: 404 })
  }

  // 8. Determinar waType para validaÃ§Ã£o de tamanho
  const waType = getWhatsAppMediaType(mimeType)
  let draftId: string | null = null

  try {
    // 9. Download do buffer via Supabase SDK (service role â€” nunca fetch arbitrÃ¡rio)
    const adminSupabase = createAdminClient(
      supabaseUrl,
      process.env.SUPABASE_SERVICE_ROLE_KEY!
    )

    const { data: blobData, error: downloadError } = await adminSupabase.storage
      .from('whatsapp-media')
      .download(storagePath)

    if (downloadError || !blobData) {
      console.error('[send-media] Falha ao baixar do Storage:', downloadError?.message)
      throw new WhatsAppError(
        'INTERNAL_ERROR',
        'NÃ£o foi possÃ­vel recuperar o arquivo. Tente enviar novamente.'
      )
    }

    // 10. Validar tamanho do buffer contra limites da Meta (file-uploads skill: SET SIZE LIMITS)
    const buffer = Buffer.from(await blobData.arrayBuffer())
    const sizeLimit = META_SIZE_LIMITS[waType]
    if (buffer.length > sizeLimit) {
      const sizeText = waType === 'image' ? 'imagens' : waType === 'audio' ? 'Ã¡udios' : waType === 'video' ? 'vÃ­deos' : 'documentos'
      throw new WhatsAppError(
        'SIZE_EXCEEDED',
        `Arquivo muito grande. O WhatsApp aceita no mÃ¡ximo ${sizeLimit / 1024 / 1024}MB para ${sizeText}.`
      )
    }

    // 11. Upload para Meta e envio atÃ´mico (media_id expira â€” usar imediatamente)
    const now = new Date()
    const displayContent =
      waType === 'image' ? '[Imagem]' :
      waType === 'audio' ? '[Áudio]'  :
      waType === 'video' ? '[Vídeo]'  : '[Arquivo]'

    // Com a conversa travada: se a IA estiver enviando agora (etapa 10), recusa em vez de responder por cima.
    const rascunho = await criarRascunhoHumano(prisma, {
      conversation_id: conversationId,
      direction: 'outbound',
      type: waType,
      content: caption ?? displayContent,
      mediaUrl,
      mimeType,
      status: 'pending',
      sent_by: user.id,
      timestamp: now,
    })
    if (!rascunho.ok) {
      return rascunho.motivo === 'ia_enviando'
        ? Response.json({ error: AVISO_IA_ENVIANDO }, { status: 409 })
        : Response.json({ error: 'Conversa não encontrada' }, { status: 404 })
    }
    const draft = rascunho.mensagem
    draftId = draft.id

    await prisma.waConversation.updateMany({
      where: { id: conversationId, OR: [{ last_message_at: null }, { last_message_at: { lt: now } }] },
      data: { last_message_at: now },
    })

    const fileName = storagePath.split('/').pop() ?? 'media'
    const mediaId = await uploadMediaToMeta(buffer, mimeType, fileName)
    const waMessageId = await sendMediaByMediaId(
      conversation.contact,
      mediaId,
      mimeType,
      caption,
      fileName
    )

    const message = await registrarEnvioHumano(prisma, conversationId, draft.id, {
      wa_message_id: waMessageId || undefined,
      status: 'sent',
    })
    console.log('[send-media] ok', { conversationId, mimeType, waMessageId })

    // Sugestão da IA enviada como legenda: mesmo registro do envio de texto, sem derrubar o que já saiu
    const { lembrete } = await registrarUsoDaSugestao(prisma, {
      // A Meta não entrega legenda em áudio: o cliente não recebeu o texto.
      sugestaoId: waType === 'audio' ? undefined : sugestaoId, conversationId, usuarioId: user.id, textoEnviado: caption ?? '',
    })

    // Etapa 8 (decisão 8 + M9): transcreve áudio enviado e busca promessa fora da resposta do envio.
    if (waType === 'audio') {
      after(async () => {
        const texto = await transcreverAudioEnviado({ messageId: draft.id, conversationId, buffer, mimeType })
        if (texto) {
          await detectarPromessaEnviada(prisma, { conversationId, texto, autorId: user.id, origemAudio: true })
        }
      })
    }

    return Response.json({ message, lembrete })
  } catch (error: unknown) {
    if (draftId) {
      await registrarEnvioHumano(prisma, conversationId, draftId, { status: 'failed' }).catch(() => {})
    }
    if (error instanceof WhatsAppError) {
      return Response.json(error.toJSON(), { status: error.statusCode })
    }

    const msg = error instanceof Error ? error.message : String(error)
    console.error('[send-media] Erro desconhecido:', msg)

    // Erros da Meta API tÃªm "Meta Media" na mensagem
    if (msg.includes('Meta Media')) {
      const waError = new WhatsAppError(
        'UPLOAD_FAILED',
        'O WhatsApp recusou o envio. Verifique o arquivo e tente novamente.'
      )
      return Response.json(waError.toJSON(), { status: waError.statusCode })
    }

    // Generic error para o cliente
    return Response.json(
      { error: 'Erro interno ao enviar. Tente novamente em instantes.' },
      { status: 500 }
    )
  }
}
