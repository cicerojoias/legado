import { toFile } from 'openai'
import { prisma } from '@/lib/prisma'
import { chamarComTeto, custoDeAudio, segundosEstimadosDoAudio } from './ia-gasto'
import { downloadMediaBuffer } from './meta-client'
import { clienteOpenAI } from './openai-cliente'
import { comTranscricao } from './transcricao'

// gpt-transcribe: US$0,0045/min (28/11/2026). Os modelos whisper-1 e *-4o-transcribe são desligados em 26/02/2027.
const TRANSCRIBE_MODEL = 'gpt-transcribe'
const MAX_AUDIO_BYTES = 25 * 1024 * 1024 // limite da API
// Um áudio de horas gastaria boa parte do teto do mês sozinho. 10 min custam cerca de R$0,27.
const MAX_SEGUNDOS = 10 * 60 + 5
const TEMPO_LIMITE_MS = 90_000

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

/**
 * Transcreve um áudio recebido e grava o texto no `content` da mensagem (uma vez só).
 * Roda mesmo com a IA desligada, para a equipe ler no Inbox. Falha não quebra nada:
 * a mensagem continua como "[Áudio]". No teto do mês da IA (R3) nem chama a OpenAI.
 */
export async function transcribeInboundAudio(waMessageId: string, mediaId: string, mimeType: string): Promise<boolean> {
  const openai = clienteOpenAI()
  if (!openai) return false

  try {
    const buffer = await downloadMediaBuffer(mediaId)
    if (buffer.length === 0 || buffer.length > MAX_AUDIO_BYTES) {
      console.warn(`[transcriber] áudio fora do limite (${buffer.length} bytes) — ${waMessageId}`)
      return false
    }

    const segundos = segundosEstimadosDoAudio(buffer)
    if (segundos > MAX_SEGUNDOS) {
      console.warn(`[transcriber] áudio longo demais (cerca de ${Math.round(segundos / 60)} min) — ${waMessageId}`)
      return false
    }

    const baseMime = mimeType.split(';')[0].trim().toLowerCase()
    const ext = EXTENSAO[baseMime] ?? 'ogg'
    const chamada = await chamarComTeto(prisma, {
      maximo: custoDeAudio(segundos),
      tentativas: 2, // ninguém tenta de novo depois: uma falha passageira deixaria o áudio sem texto
      chamar: async () => openai.audio.transcriptions.create({
        model: TRANSCRIBE_MODEL,
        file: await toFile(buffer, `audio.${ext}`, { type: baseMime }),
        language: 'pt',
      }, { timeout: TEMPO_LIMITE_MS }),
      custo: (r) => r.usage?.type === 'duration' ? custoDeAudio(r.usage.seconds) : undefined,
    })
    if (!chamada.ok) {
      console.warn(`[transcriber] teto do mês da IA: áudio sem transcrição — ${waMessageId}`)
      return false
    }

    const texto = chamada.resultado.text?.trim()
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
