import OpenAI, { toFile } from 'openai'
import { prisma } from '@/lib/prisma'
import { downloadMediaBuffer } from './meta-client'
import { comTranscricao } from './transcricao'

// gpt-transcribe: US$0,0045/min (28/11/2026). Os modelos whisper-1 e *-4o-transcribe são desligados em 26/02/2027.
const TRANSCRIBE_MODEL = 'gpt-transcribe'
const MAX_AUDIO_BYTES = 25 * 1024 * 1024 // limite da API

const EXTENSAO: Record<string, string> = {
  'audio/ogg': 'ogg',
  'audio/opus': 'ogg',
  'audio/mpeg': 'mp3',
  'audio/mp3': 'mp3',
  'audio/mp4': 'm4a',
  'audio/m4a': 'm4a',
  'audio/aac': 'm4a',
  'audio/wav': 'wav',
  'audio/webm': 'webm',
}

let client: OpenAI | null = null

/**
 * Transcreve um áudio recebido e grava o texto no `content` da mensagem (uma vez só).
 * Roda mesmo com a IA desligada, para a equipe ler no Inbox. Falha não quebra nada:
 * a mensagem continua como "[Áudio]".
 */
export async function transcribeInboundAudio(waMessageId: string, mediaId: string, mimeType: string): Promise<boolean> {
  const apiKey = process.env.OPENAI_API_KEY
  if (!apiKey) return false
  client ??= new OpenAI({ apiKey })

  try {
    const buffer = await downloadMediaBuffer(mediaId)
    if (buffer.length === 0 || buffer.length > MAX_AUDIO_BYTES) {
      console.warn(`[transcriber] áudio fora do limite (${buffer.length} bytes) — ${waMessageId}`)
      return false
    }

    const baseMime = mimeType.split(';')[0].trim().toLowerCase()
    const ext = EXTENSAO[baseMime] ?? 'ogg'
    const result = await client.audio.transcriptions.create({
      model: TRANSCRIBE_MODEL,
      file: await toFile(buffer, `audio.${ext}`, { type: baseMime }),
      language: 'pt',
    })

    const texto = result.text?.trim()
    if (!texto) return false

    await prisma.waMessage.update({
      where: { wa_message_id: waMessageId },
      data: { content: comTranscricao(texto) },
    })
    console.log(`[transcriber] áudio transcrito (${buffer.length} bytes, ${texto.length} caracteres) — ${waMessageId}`)
    return true
  } catch (err) {
    console.error(`[transcriber] falha ao transcrever ${waMessageId}:`, err)
    return false
  }
}
