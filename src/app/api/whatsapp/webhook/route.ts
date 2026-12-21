import { NextRequest, NextResponse, after } from 'next/server'
import { prisma } from '@/lib/prisma'
import { WebhookPayload } from '@/lib/whatsapp/types'
import { validateSignature } from '@/lib/whatsapp/validate-signature'
import { processarWebhook, type ConversaAnterior, type EfeitosWebhook } from '@/lib/whatsapp/webhook-core'
import { dispatchPushForConversation } from '@/lib/whatsapp/push-dispatcher'
import { sincronizarNaoLidas } from '@/lib/whatsapp/unread-manager'
import { medirWhatsApp } from '@/lib/whatsapp/metricas'
import { sendTextMessage } from '@/lib/whatsapp/meta-client'
import { maybeRespondWithAI } from '@/lib/whatsapp/ai-responder'
import { transcribeInboundAudio } from '@/lib/whatsapp/audio-transcriber'
import { persistMediaToR2 } from '@/lib/whatsapp/media-uploader'
import type { Destinatario } from '@/lib/whatsapp/contato'

const WELCOME_WINDOW_MS = 7 * 24 * 60 * 60 * 1000 // 7 dias

/**
 * Envia mensagem de boas-vindas automática com guarda atômica anti-race-condition.
 * 
 * Executada sincronamente no fluxo principal do webhook (não via `after()`),
 * garantindo que `updateMany` e `sendTextMessage` aconteçam no mesmo contexto
 * de execução. A condição WHERE no `updateMany` resolve a disputa quando dois
 * webhooks concorrentes chegam simultaneamente: apenas um obtém count > 0 e
 * envia a mensagem; os demais veem count === 0 e abortam sem enviar.
 */
async function trySendWelcomeMessage(
  conversationId: string,
  destino: Destinatario,
  existingConv: ConversaAnterior,
): Promise<void> {
  const now = Date.now()
  const prevActivity = existingConv?.last_message_at
  const prevWelcome = existingConv?.welcome_sent_at

  // Janela de 7 dias sem atividade de nenhum dos lados
  const windowExpired = !prevActivity || (now - prevActivity.getTime() > WELCOME_WINDOW_MS)
  // Boas-vindas não foi enviada nessa janela
  const welcomeStale = !prevWelcome || (now - prevWelcome.getTime() > WELCOME_WINDOW_MS)

  if (!windowExpired || !welcomeStale) return

  const settings = await prisma.waSettings.findUnique({ where: { id: 'singleton' } })
  if (!settings?.welcome_enabled || !settings.welcome_message) return

  // Trava atômica: gravar welcome_sent_at ANTES de enviar
  const updated = await prisma.waConversation.updateMany({
    where: {
      id: conversationId,
      // Condição de guarda: welcome_sent_at ainda está fora da janela
      OR: [
        { welcome_sent_at: null },
        { welcome_sent_at: { lt: new Date(now - WELCOME_WINDOW_MS) } },
      ],
    },
    data: { welcome_sent_at: new Date(now) },
  })

  // Se count === 0, outro webhook ganhou a corrida — não envia
  if (updated.count === 0) {
    console.log(`[webhook] Welcome skipped for ${conversationId}: another webhook won the race`)
    return
  }

  const waMessageId = await sendTextMessage(destino, settings.welcome_message)
  await prisma.waMessage.create({
    data: {
      wa_message_id: waMessageId || undefined,
      conversation_id: conversationId,
      direction: 'outbound',
      type: 'text',
      content: settings.welcome_message,
      status: 'sent',
      timestamp: new Date(),
      automatica: 'boas_vindas', // R5: não limpa o selo; M22a: não invalida o número do menu
    },
  })
  console.log(`[webhook] Welcome message sent in ${conversationId}`)
}

const efeitos: EfeitosWebhook = {
  depois: (tarefa) => after(tarefa),
  enviarBoasVindas: trySendWelcomeMessage,
  incrementarNaoLidas: (conversationId) => sincronizarNaoLidas(prisma, conversationId),
  enviarPush: dispatchPushForConversation,
  copiarMidia: persistMediaToR2,
  transcreverAudio: transcribeInboundAudio,
  responderComIA: maybeRespondWithAI,
}

// GET: Verificação de Webhook (Facebook/Meta exige isso para validar o endpoint)
export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url)
  const mode = searchParams.get('hub.mode')
  const token = searchParams.get('hub.verify_token')
  const challenge = searchParams.get('hub.challenge')

  if (mode && token) {
    const verifyToken = process.env.WHATSAPP_VERIFY_TOKEN || process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN
    if (mode === 'subscribe' && token === verifyToken) {
      console.log('WEBHOOK_VERIFIED')
      return new Response(challenge, { status: 200 })
    } else {
      return new Response('Forbidden', { status: 403 })
    }
  }

  return new Response('Not Found', { status: 404 })
}

// POST: Recebimento de eventos (mensagens, status, etc)
export async function POST(req: NextRequest) {
  const inicio = performance.now()
  let resultadoMetrica: 'ok' | 'erro' | undefined
  try {
    // Só aceita o que a Meta assinou com o segredo do app (S2)
    const rawBody = await req.text()
    if (!validateSignature(rawBody, req.headers.get('x-hub-signature-256'))) {
      console.warn('[webhook] Assinatura inválida — requisição recusada')
      return NextResponse.json({ error: 'Invalid signature' }, { status: 401 })
    }

    const body = JSON.parse(rawBody) as WebhookPayload

    // Validar se é uma notificação do WhatsApp
    if (body.object !== 'whatsapp_business_account') {
      return NextResponse.json({ error: 'Not a WhatsApp webhook' }, { status: 404 })
    }

    resultadoMetrica = 'erro'
    const resultado = await processarWebhook(prisma, body, efeitos)

    // Algo não foi gravado: erro faz a Meta reenviar o pacote (o já gravado é ignorado)
    if (resultado.falhas > 0) {
      console.error('[webhook] Pacote com falha de gravação — Meta vai reenviar', resultado)
      return NextResponse.json({ error: 'Falha ao gravar' }, { status: 500 })
    }

    resultadoMetrica = 'ok'
    return NextResponse.json({ status: 'ok' })
  } catch (err) {
    console.error('Webhook Error:', err)
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 })
  } finally {
    medirWhatsApp('webhook', inicio, resultadoMetrica)
  }
}
