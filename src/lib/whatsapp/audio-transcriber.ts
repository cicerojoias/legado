import { toFile } from 'openai'
import type { PrismaClient } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { chamarComTeto, custoDeAudio, segundosEstimadosDoAudio } from './ia-gasto'
import { downloadMediaBuffer } from './meta-client'
import { clienteOpenAI } from './openai-cliente'
import { ligadaPara } from './sugestoes'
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

export type ChamarTranscricao = (args: {
  buffer: Buffer
  mimeType: string
  ext: string
  segundos: number
}) => Promise<string | null>

/**
 * Transcreve um buffer de áudio já em memória, respeitando limite de tamanho, duração e teto mensal (R3).
 * Retorna o texto limpo ou `null` quando ignorado, no teto ou se falhar.
 */
export async function transcreverBuffer(
  db: PrismaClient,
  buffer: Buffer,
  mimeType: string,
  identificador: string,
  chamar?: ChamarTranscricao,
): Promise<string | null> {
  if (buffer.length === 0 || buffer.length > MAX_AUDIO_BYTES) {
    console.warn(`[transcriber] áudio fora do limite (${buffer.length} bytes) — ${identificador}`)
    return null
  }

  const segundos = segundosEstimadosDoAudio(buffer)
  if (segundos > MAX_SEGUNDOS) {
    console.warn(`[transcriber] áudio longo demais (cerca de ${Math.round(segundos / 60)} min) — ${identificador}`)
    return null
  }

  const baseMime = mimeType.split(';')[0].trim().toLowerCase()
  const ext = EXTENSAO[baseMime] ?? 'ogg'

  if (chamar) {
    const texto = await chamar({ buffer, mimeType: baseMime, ext, segundos })
    return texto?.trim() || null
  }

  const openai = clienteOpenAI()
  if (!openai) return null

  const chamada = await chamarComTeto(db, {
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
    console.warn(`[transcriber] teto do mês da IA: áudio sem transcrição — ${identificador}`)
    return null
  }

  return chamada.resultado.text?.trim() || null
}

/**
 * Transcreve um áudio recebido e grava o texto no `content` da mensagem (uma vez só).
 * Roda mesmo com a IA desligada, para a equipe ler no Inbox. Falha não quebra nada:
 * a mensagem continua como "[Áudio]". No teto do mês da IA (R3) nem chama a OpenAI.
 */
export async function transcribeInboundAudio(waMessageId: string, mediaId: string, mimeType: string): Promise<boolean> {
  if (!clienteOpenAI()) return false

  try {
    const buffer = await downloadMediaBuffer(mediaId)
    const texto = await transcreverBuffer(prisma, buffer, mimeType, waMessageId)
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

/**
 * Transcreve um áudio enviado pela equipe (decisão 8, etapa 8). Reusa o buffer já baixado no `send-media`,
 * respeita `chave_sugestoes` + `IA_SUGESTOES_CONVERSAS` + teto mensal (R3) e grava em `wa_messages.content`.
 * Nunca lança erro: devolve o texto transcrito ou `null`.
 */
export async function transcreverAudioEnviado(
  params: { messageId: string; conversationId: string; buffer: Buffer; mimeType: string },
  deps: { db?: PrismaClient; chamar?: ChamarTranscricao; ignorarPortao?: boolean } = {},
): Promise<string | null> {
  const db = deps.db ?? prisma
  try {
    if (!deps.ignorarPortao && !(await ligadaPara(db, params.conversationId))) return null
    const texto = await transcreverBuffer(db, params.buffer, params.mimeType, `out:${params.messageId}`, deps.chamar)
    if (!texto) return null

    await db.waMessage.updateMany({
      where: { id: params.messageId, direction: 'outbound', type: 'audio' },
      data: { content: comTranscricao(texto) },
    })
    console.log(`[transcriber] áudio enviado transcrito (${params.buffer.length} bytes, ${texto.length} caracteres) — ${params.messageId}`)
    return texto
  } catch (err) {
    console.error(`[transcriber] falha ao transcrever áudio enviado ${params.messageId}:`, err instanceof Error ? err.message : 'desconhecido')
    return null
  }
}
