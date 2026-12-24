'use client'

import { useState, useRef, useLayoutEffect, useCallback, useEffect } from 'react'
import { Send, Calculator, Paperclip, QrCode, Mic, MicOff, X, FileText, Image as ImageIcon, Images, Sparkles } from 'lucide-react'
import { DropdownMenu } from 'radix-ui'
import { toast } from 'sonner'
import { parecePromessa, prazoSugerido } from '@/lib/whatsapp/promessa-texto'
import { temValorEmReais } from '@/lib/whatsapp/sugestao-texto'
import { avisarLembreteCriado, sugerirLembrete } from './PromessasCard'
import { useInsertText } from './InsertTextContext'
import { conferirCotacaoAction } from '../actions/sugestoes'
import { PortfolioDialog } from './PortfolioDialog'
import { juntarLegenda, LEGENDA_MAX } from '@/lib/whatsapp/portfolio-texto'
import { TemplateMenu } from './TemplateMenu'
import { usePixOpcional } from './PixContext'
import { Template } from './templates'
import { perfStart, perfEnd } from '@/lib/client-perf'
import { useInboxData } from './InboxDataContext'
import type { WaMessage } from '@prisma/client'

interface ReplyContext {
  id: string
  content: string
  direction: string
}

interface MessageInputProps {
  conversationId: string
  onMessageSent?: () => void
  replyTo?: ReplyContext | null
  onClearReply?: () => void
  onOpenAssistente?: () => void
  /** Cotação do ouro quando o chat abriu (R10). Undefined = não deu para ler: não confere. */
  cotacaoAoAbrir?: number | null
}

// Tipos MIME aceitos no seletor de arquivo.
// video/quicktime (.mov): formato que o iPhone grava — a Meta não aceita como "video",
// então o servidor envia como documento (cliente recebe como arquivo anexo).
const ACCEPTED_MIME = 'image/jpeg,image/png,image/webp,audio/mpeg,audio/mp4,video/mp4,video/quicktime,application/pdf'

// Limites oficiais da Meta Cloud API por tipo (validar cedo evita upload inteiro + erro no fim)
const META_SIZE_LIMITS_MB: Record<string, number> = {
  image: 5,
  audio: 16,
  video: 16,
  document: 100,
}

function getSizeLimitMB(mimeType: string): number {
  if (mimeType.startsWith('image/')) return META_SIZE_LIMITS_MB.image
  if (mimeType.startsWith('audio/')) return META_SIZE_LIMITS_MB.audio
  if (mimeType === 'video/mp4') return META_SIZE_LIMITS_MB.video
  // video/quicktime vai como documento (100MB), PDFs também
  return META_SIZE_LIMITS_MB.document
}

type UploadState = 'idle' | 'uploading' | 'preview'

interface MediaPreview {
  url: string       // URL pública no Supabase (depois do upload)
  mimeType: string
  fileName: string
}

const ESPERA_COTACAO_MS = 4000

/** No celular (tela de toque), o teclado não deve abrir sozinho sem toque na caixa. */
const temMousePreciso = () =>
  typeof window !== 'undefined' &&
  window.matchMedia('(pointer: fine) and (hover: hover)').matches

const reais = (centavos: number | null) =>
  centavos === null ? 'sem valor' : (centavos / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })

const menuItemClass = 'flex min-h-11 cursor-pointer items-center gap-3 rounded-lg px-3 text-sm outline-none focus:bg-muted'

export function MessageInput({ conversationId, onMessageSent, replyTo, onClearReply, onOpenAssistente, cotacaoAoAbrir }: MessageInputProps) {
  const { userId } = useInboxData()
  const [text, setText] = useState('')
  const textSendLockRef = useRef(false)
  const mediaSendLockRef = useRef(false)
  // Guarda se a caixa estava focada antes de o toque no botão Enviar tirar o foco (celular).
  const estavaFocadoAoEnviarRef = useRef(false)
  // Sugestão da IA que está na caixa: vai junto no envio, só para registro (R8) e lembrete (R6).
  const sugestaoRef = useRef<string | null>(null)
  const cotacaoVistaRef = useRef(cotacaoAoAbrir)
  const conferindoValorRef = useRef(false)
  const [conferindoValor, setConferindoValor] = useState(false)

  // Injeta texto gerado pelo OrcamentoModal no textarea
  const { pendingText, pendingSugestao, pendingJuntar, clearPendingText, soltarSugestao, setOrcamentoOpen } = useInsertText()
  const pix = usePixOpcional()
  useEffect(() => {
    if (!pendingText) return
    if (pendingSugestao) {
      setText((atual) => (atual.trim() ? `${atual.trimEnd()}\n\n${pendingText}` : pendingText))
      sugestaoRef.current = pendingSugestao.id
      // Com texto da pessoa na caixa, vale a cotação mais antiga: o valor dela pode ser de antes.
      if (!textareaRef.current?.value.trim()) cotacaoVistaRef.current = pendingSugestao.cotacaoCentavos
    } else if (pendingJuntar) {
      setText((atual) => (atual.includes(pendingText) ? atual : atual.trim() ? `${atual.trimEnd()}\n\n${pendingText}` : pendingText))
    } else {
      setText(pendingText)
      sugestaoRef.current = null
    }
    clearPendingText()
    if (temMousePreciso()) {
      setTimeout(() => textareaRef.current?.focus({ preventScroll: true }), 50)
    }
  }, [pendingText, pendingSugestao, pendingJuntar, clearPendingText])

  // Caixa esvaziada sem enviar: a sugestão não está mais ali e o cartão volta. No envio, a referência já foi tirada antes.
  useEffect(() => {
    if (text.trim() || !sugestaoRef.current) return
    sugestaoRef.current = null
    soltarSugestao()
  }, [text, soltarSugestao])

  // Upload de arquivo
  const [uploadState, setUploadState] = useState<UploadState>('idle')
  const [mediaPreview, setMediaPreview] = useState<MediaPreview | null>(null)
  const [portfolioOpen, setPortfolioOpen] = useState(false)
  // O que está na caixa agora, para o envio perceber mudança durante a conferência da cotação.
  const rascunhoRef = useRef({ text, mediaPreview, replyTo })
  useEffect(() => { rascunhoRef.current = { text, mediaPreview, replyTo } }, [text, mediaPreview, replyTo])
  const fileInputRef = useRef<HTMLInputElement>(null)

  // Gravação de áudio
  const [recording, setRecording] = useState(false)
  const [recordSeconds, setRecordSeconds] = useState(0)
  const mediaRecorderRef = useRef<MediaRecorder | null>(null)
  const audioChunksRef = useRef<Blob[]>([])
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null)

  const textareaRef = useRef<HTMLTextAreaElement>(null)

  // Templates: detecta quando o texto começa com "/"
  const showTemplateMenu = text.startsWith('/') && !recording && !mediaPreview
  const templateQuery = showTemplateMenu ? text.slice(1) : ''

  function handleTemplateSelect(template: Template) {
    setText(template.content)
    sugestaoRef.current = null
    soltarSugestao()
    setTimeout(() => textareaRef.current?.focus({ preventScroll: true }), 0)
  }

  // Auto-resize do textarea
  useLayoutEffect(() => {
    const el = textareaRef.current
    if (el) {
      el.style.height = 'auto'
      const newHeight = Math.min(el.scrollHeight + 2, 140)
      el.style.height = `${newHeight}px`
      el.style.overflowY = el.scrollHeight > 140 ? 'auto' : 'hidden'
    }
  }, [text])

  // ── Upload de arquivo para Supabase via signed URL ─────────────────────────
  async function handleFileSelected(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!e.target) return
    // Reset para permitir selecionar o mesmo arquivo novamente
    ;(e.target as HTMLInputElement).value = ''
    if (file) await carregarArquivo(file)
  }

  /** Sobe o arquivo e abre a prévia na caixa. Devolve false se falhar (o aviso já foi mostrado). */
  async function carregarArquivo(file: File, signal?: AbortSignal): Promise<boolean> {
    const limitMB = getSizeLimitMB(file.type)
    if (file.size > limitMB * 1024 * 1024) {
      toast.error(`Arquivo muito grande. O WhatsApp aceita no máximo ${limitMB}MB para este tipo de arquivo.`)
      return false
    }

    setUploadState('uploading')
    try {
      // 1. Pedir Signed URL de upload ao nosso backend
      const sigRes = await fetch('/api/storage/signed-url', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mimeType: file.type, fileName: file.name }),
        signal,
      })
      if (!sigRes.ok) {
        const { error } = await sigRes.json().catch(() => ({}))
        throw new Error(error ?? 'Não foi possível iniciar o envio.')
      }
      const { uploadUrl, publicUrl } = (await sigRes.json()) as { uploadUrl: string; publicUrl: string }

      // 2. Upload direto para o Supabase (sem passar pelo nosso servidor)
      const putRes = await fetch(uploadUrl, {
        method: 'PUT',
        headers: { 'Content-Type': file.type },
        body: file,
        signal,
      })
      if (!putRes.ok) throw new Error('Falha ao carregar o arquivo. Verifique sua conexão.')

      setMediaPreview({ url: publicUrl, mimeType: file.type, fileName: file.name })
      setUploadState('preview')
      return true
    } catch (err) {
      console.error(err)
      toast.error(signal?.aborted ? 'A foto demorou demais para carregar. Tente de novo.' : err instanceof Error ? err.message : 'Erro ao fazer upload do arquivo.')
      setUploadState('idle')
      return false
    }
  }

  // ── Foto do portfólio: mesmo upload do anexo, na qualidade original ────────
  async function usarFotoPortfolio(fotoUrl: string, legenda: string): Promise<boolean> {
    const signal = AbortSignal.timeout(30_000)
    let file: File
    try {
      const res = await fetch(fotoUrl, { signal })
      if (!res.ok) throw new Error(`foto do site respondeu ${res.status}`)
      const blob = await res.blob()
      if (!['image/jpeg', 'image/png', 'image/webp'].includes(blob.type)) throw new Error(`formato ${blob.type}`)
      file = new File([blob], `portfolio.${blob.type.split('/')[1]}`, { type: blob.type })
    } catch (err) {
      console.error('[portfolio]', err)
      toast.error('Não foi possível baixar a foto do site. Tente de novo.')
      return false
    }
    if (!(await carregarArquivo(file, signal))) return false
    setText((atual) => juntarLegenda(atual, legenda))
    return true
  }

  // ── Cancelar preview de mídia ──────────────────────────────────────────────
  function cancelMedia() {
    setMediaPreview(null)
    setUploadState('idle')
  }

  // ── Gravação de áudio via MediaRecorder API ────────────────────────────────
  const startRecording = useCallback(async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      // Ordem de preferência:
      //   1. ogg/opus — Firefox: grava OGG nativo, zero conversão necessária
      //   2. webm/opus — Chrome: grava WebM válido com Opus, converte para OGG
      //   3. mp4 — Safari/iOS último: Chrome Android reporta suporte mas grava conteúdo inválido
      const preferredMimes = ['audio/ogg;codecs=opus', 'audio/webm;codecs=opus', 'audio/mp4']
      const selectedMime = preferredMimes.find((m) => MediaRecorder.isTypeSupported(m)) ?? 'audio/webm'
      const recorder = new MediaRecorder(stream, { mimeType: selectedMime })
      audioChunksRef.current = []
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) audioChunksRef.current.push(e.data)
      }
      recorder.start(200) // coleta chunks a cada 200ms
      mediaRecorderRef.current = recorder
      setRecording(true)
      setRecordSeconds(0)
      timerRef.current = setInterval(() => setRecordSeconds((s) => s + 1), 1000)
    } catch {
      toast.error('Permissão de microfone negada')
    }
  }, [])

  const stopRecording = useCallback(() => {
    const recorder = mediaRecorderRef.current
    if (!recorder) return
    if (timerRef.current) clearInterval(timerRef.current)

    recorder.onstop = async () => {
      // Normalizar: remove parâmetros de codec (ex: "audio/ogg;codecs=opus" → "audio/ogg")
      const rawMime = recorder.mimeType || 'audio/webm'
      const baseMime = rawMime.split(';')[0].trim()

      // Parar todas as tracks do stream para liberar o microfone
      recorder.stream.getTracks().forEach((t) => t.stop())

      setUploadState('uploading')
      setRecording(false)

      try {
        let finalBlob = new Blob(audioChunksRef.current, { type: baseMime })
        let finalMime = baseMime

        // Detectar se o blob gravado precisa de conversão para OGG Opus.
        //
        // Problema: Chrome Android declara suporte a "audio/mp4" via isTypeSupported()
        // mas o arquivo gravado não é um MP4 válido — Meta rejeita com código 131053.
        // Solução: verificar magic bytes reais do blob antes de decidir o fluxo.
        //
        // OGG Opus nativo (Firefox): primeiros 4 bytes = "OggS" (0x4F 0x67 0x67 0x53) → OK sem converter
        // MP4 válido (Safari):        bytes 4-7 = "ftyp" (0x66 0x74 0x79 0x70) → OK sem converter
        // Qualquer outra coisa:       converter para OGG Opus via WebCodecs
        const header = new Uint8Array(await finalBlob.slice(0, 8).arrayBuffer())
        const isNativeOgg = header[0] === 0x4F && header[1] === 0x67 && header[2] === 0x67 && header[3] === 0x53
        const isValidMp4 = header[4] === 0x66 && header[5] === 0x74 && header[6] === 0x79 && header[7] === 0x70
        const needsConversion = !isNativeOgg && !isValidMp4

        if (needsConversion) {
          const { convertToOggOpus, isAudioConversionSupported } = await import('@/lib/audio-converter')
          if (!isAudioConversionSupported()) {
            throw new Error('Este navegador não suporta gravação de áudio. Use o aplicativo WhatsApp para enviar áudios.')
          }
          finalBlob = await convertToOggOpus(finalBlob)
          finalMime = 'audio/ogg'

          // Validar que o OGG produzido tem magic bytes corretos ("OggS")
          const outHeader = new Uint8Array(await finalBlob.slice(0, 4).arrayBuffer())
          const isValidOgg = outHeader[0] === 0x4F && outHeader[1] === 0x67 && outHeader[2] === 0x67 && outHeader[3] === 0x53
          if (!isValidOgg || finalBlob.size < 200) {
            throw new Error('Falha ao converter áudio. Tente gravar novamente.')
          }
        } else if (isNativeOgg) {
          finalMime = 'audio/ogg'
        }

        const ext = finalMime.includes('mp4') ? 'mp4' : finalMime.includes('ogg') ? 'ogg' : 'webm'
        const fileName = `audio-${Date.now()}.${ext}`
        const file = new File([finalBlob], fileName, { type: finalMime })

        const sigRes = await fetch('/api/storage/signed-url', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ mimeType: finalMime, fileName }),
        })
        if (!sigRes.ok) {
          const { error } = await sigRes.json().catch(() => ({}))
          throw new Error(error ?? 'Não foi possível iniciar o envio do áudio.')
        }
        const { uploadUrl, publicUrl } = (await sigRes.json()) as { uploadUrl: string; publicUrl: string }

        const putRes = await fetch(uploadUrl, {
          method: 'PUT',
          headers: { 'Content-Type': finalMime },
          body: file,
        })
        if (!putRes.ok) throw new Error('Falha ao carregar o áudio. Verifique sua conexão.')

        setMediaPreview({ url: publicUrl, mimeType: finalMime, fileName })
        setUploadState('preview')
      } catch (err) {
        toast.error(err instanceof Error ? err.message : 'Erro ao processar áudio gravado.')
        setUploadState('idle')
      }
    }
    recorder.stop()
  }, [])

  /**
   * R10: se a cotação do ouro mudou desde que o chat abriu, avisa uma vez e para; tocar em enviar de novo envia.
   * Confere antes de a bolha aparecer. Sem resposta a tempo, o envio segue: nunca impede a equipe de escrever.
   */
  async function pararPelaCotacao(): Promise<boolean> {
    const vista = cotacaoVistaRef.current
    if (vista === undefined || !temValorEmReais(text)) return false
    conferindoValorRef.current = true
    setConferindoValor(true)
    const r = await Promise.race([
      conferirCotacaoAction(vista).catch(() => null),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), ESPERA_COTACAO_MS)),
    ])
    conferindoValorRef.current = false
    setConferindoValor(false)
    if (!r?.mudou) return false
    cotacaoVistaRef.current = r.atual
    toast.warning('A cotação do ouro mudou', {
      description: `Era ${reais(vista)} quando você abriu a conversa e agora é ${reais(r.atual)}. Confira o valor e toque em enviar de novo.`,
      duration: 10000,
      // Embaixo, o aviso cobriria o botão de enviar, que é o próximo toque.
      position: 'top-center',
    })
    return true
  }

  function focarAposEnvio(manterFoco: boolean) {
    if (!manterFoco) return
    setTimeout(() => textareaRef.current?.focus({ preventScroll: true }), 0)
  }

  // ── Envio (texto ou mídia) ─────────────────────────────────────────────────
  async function handleSend(forcouFoco = false) {
    if (conferindoValorRef.current) return
    // Captura antes do await da cotação para não perder se o teclado já estava aberto.
    const manterFoco = temMousePreciso() || forcouFoco || estavaFocadoAoEnviarRef.current || document.activeElement === textareaRef.current
    estavaFocadoAoEnviarRef.current = false
    // A Meta não entrega legenda em áudio: o texto fica na caixa, para enviar depois.
    const ehAudio = mediaPreview?.mimeType.startsWith('audio/') ?? false
    if (!ehAudio && (await pararPelaCotacao())) return
    const agora = rascunhoRef.current
    if (agora.text !== text || agora.mediaPreview !== mediaPreview || agora.replyTo !== replyTo) {
      toast.info('A mensagem mudou enquanto o valor era conferido. Confira e toque em enviar.', { position: 'top-center' })
      return
    }
    const sugestaoId = ehAudio ? undefined : sugestaoRef.current ?? undefined
    // Se há mídia em preview, enviar como mensagem de mídia
    if (mediaPreview && uploadState === 'preview') {
      if (mediaSendLockRef.current) return
      if (!ehAudio && text.trim().length > LEGENDA_MAX) {
        toast.error(`A legenda passou de ${LEGENDA_MAX} caracteres. Encurte o texto para enviar.`)
        return
      }
      const previewSnapshot = mediaPreview
      const captionSnapshot = ehAudio ? '' : text
      mediaSendLockRef.current = true
      setMediaPreview(null)
      setUploadState('idle')
      if (!ehAudio) {
        sugestaoRef.current = null
        setText('')
      }
      focarAposEnvio(manterFoco)
      setTimeout(() => { mediaSendLockRef.current = false }, 0)
      try {
        const res = await fetch('/api/whatsapp/send-media', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            conversationId,
            mediaUrl: previewSnapshot.url,
            mimeType: previewSnapshot.mimeType,
            caption: captionSnapshot.trim() || undefined,
            sugestaoId,
          }),
        })
        if (!res.ok) {
          const { error } = await res.json().catch(() => ({}))
          throw new Error(error ?? 'Erro ao enviar mídia.')
        }
        onMessageSent?.()
        const { lembrete } = await res.json().catch(() => ({}))
        if (lembrete) avisarLembreteCriado(conversationId)
      } catch (err) {
        setMediaPreview((current) => current ?? previewSnapshot)
        setUploadState((current) => (current === 'idle' ? 'preview' : current))
        if (!ehAudio) devolverTexto(captionSnapshot, sugestaoId)
        toast.error(err instanceof Error ? err.message : 'Erro ao enviar mídia.')
      } finally {
        mediaSendLockRef.current = false
      }
      return
    }

    // Caso contrário, enviar texto
    const trimmed = text.trim()
    if (!trimmed) return
    if (textSendLockRef.current) return
    textSendLockRef.current = true
    sugestaoRef.current = null
    setText('')
    focarAposEnvio(manterFoco)
    setTimeout(() => { textSendLockRef.current = false }, 0)
    // Envio otimista: a bolha aparece na hora com id gerado aqui; o servidor grava com o
    // mesmo id, então o INSERT do realtime é deduplicado pelo ChatWindow e pela lista.
    const clientId = crypto.randomUUID()
    const nowIso = new Date().toISOString()
    const replySnapshot = replyTo ? replyTo.content.slice(0, 500) : undefined
    const optimistic = {
      id: clientId,
      conversation_id: conversationId,
      wa_message_id: null,
      direction: 'outbound',
      type: 'text',
      content: trimmed,
      mediaUrl: null,
      mediaId: null,
      mimeType: null,
      status: 'pending',
      sent_by: userId || null,
      timestamp: nowIso,
      created_at: nowIso,
      replyToId: replyTo?.id ?? null,
      replyToSnapshot: replySnapshot ?? null,
      reaction: null,
      forwarded: false,
    } as unknown as WaMessage

    // Chaves por mensagem: envios em sequência não sobrescrevem a medição um do outro
    perfStart(`send-bubble:${clientId}`)
    perfStart(`send-confirm:${clientId}`)
    window.dispatchEvent(new CustomEvent('wab-new-message', { detail: optimistic }))
    const replyToId = replyTo?.id
    onClearReply?.()
    onMessageSent?.()

    let aviso: string | null = null
    try {
      const res = await fetch('/api/whatsapp/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          clientId,
          conversationId,
          text: trimmed,
          replyToId,
          replyToSnapshot: replySnapshot,
          sugestaoId,
        }),
      })
      if (!res.ok) {
        // 409: a IA está enviando nesta conversa agora (etapa 10); a resposta do servidor explica.
        if (res.status === 409) aviso = (await res.json().catch(() => ({}))).error ?? null
        throw new Error('Falha ao enviar')
      }
      perfEnd(`send-confirm:${clientId}`, 'envio: confirmação do servidor', res.headers.get('server-timing') ?? undefined)
      // M9: texto que parece promessa só sugere o lembrete (1 toque); nada é criado sozinho.
      // Sugestão da IA com "Vou verificar pra você" já voltou com o lembrete criado (R6).
      const { lembrete } = await res.json().catch(() => ({}))
      if (lembrete) avisarLembreteCriado(conversationId)
      else if (parecePromessa(trimmed)) sugerirLembrete(conversationId, trimmed, { tipo: prazoSugerido(trimmed) })
    } catch {
      window.dispatchEvent(new CustomEvent('wab-message-update', {
        detail: {
          id: clientId,
          conversation_id: conversationId,
          status: 'failed',
          mediaUrl: null,
          reaction: null,
          type: 'text',
          content: trimmed,
        },
      }))
      devolverTexto(trimmed, sugestaoId)
      toast.error(aviso ?? 'Erro ao enviar mensagem')
    } finally {
      textSendLockRef.current = false
    }
  }

  /** Envio que falhou: o texto volta para a caixa, se ela seguir vazia, com a sugestão de onde veio. */
  function devolverTexto(texto: string, sugestaoId: string | undefined) {
    if (textareaRef.current?.value.trim()) return
    setText(texto)
    sugestaoRef.current = texto.trim() ? sugestaoId ?? null : null
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      // Ignora auto-repetição da tecla e Enter de confirmação do IME (teclados móveis)
      if (e.repeat || e.nativeEvent.isComposing) return
      handleSend(true)
    }
  }

  const canSend = !!mediaPreview || !!text.trim()
  const isUploading = uploadState === 'uploading'

  return (
    <div className="border-t bg-background relative">
      {/* Barra de citação (reply) */}
      {replyTo && (
        <div className="flex items-start gap-2 px-4 pt-2 pb-1">
          <div className="flex-1 rounded-xl bg-muted/60 border border-l-4 border-l-primary px-3 py-2 min-w-0">
            <p className="text-xs font-semibold text-primary mb-0.5">
              {replyTo.direction === 'inbound' ? 'Cliente' : 'Você'}
            </p>
            <p className="text-xs text-muted-foreground line-clamp-2 break-words">
              {replyTo.content || '[Mídia]'}
            </p>
          </div>
          <button
            onClick={onClearReply}
            className="mt-1 size-10 shrink-0 rounded-full bg-muted flex items-center justify-center hover:bg-muted/80 transition-colors"
            aria-label="Cancelar resposta"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Preview da mídia selecionada */}
      {mediaPreview && (
        <div className="flex items-center gap-2 px-4 pt-2 pb-1">
          <div className="flex items-center gap-2 min-w-0 flex-1 rounded-xl bg-muted/60 border px-3 py-2 text-sm">
            {mediaPreview.mimeType.startsWith('image/') ? (
              <>
                <ImageIcon className="w-4 h-4 text-blue-500 shrink-0" />
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={mediaPreview.url} alt="Pré-visualização da imagem" className="h-12 w-12 rounded object-cover" />
              </>
            ) : mediaPreview.mimeType.startsWith('audio/') ? (
              <>
                <Mic className="w-4 h-4 text-emerald-500 shrink-0" />
                <div className="min-w-0">
                  <span className="text-xs text-muted-foreground block">Áudio gravado — pronto para enviar</span>
                  <span className="text-[11px] text-muted-foreground/80 block leading-snug">
                    Vai inteiro para a OpenAI virar texto. Evite CPF, telefone ou dados sensíveis.
                  </span>
                </div>
              </>
            ) : mediaPreview.mimeType === 'video/quicktime' ? (
              <>
                <FileText className="w-4 h-4 text-orange-500 shrink-0" />
                <span className="text-xs text-muted-foreground truncate">Vídeo do iPhone — o cliente recebe como arquivo</span>
              </>
            ) : (
              <>
                <FileText className="w-4 h-4 text-orange-500 shrink-0" />
                <span className="truncate text-muted-foreground max-w-[180px]">{mediaPreview.fileName}</span>
              </>
            )}
          </div>
          <button
            onClick={cancelMedia}
            aria-label="Remover anexo"
            className="size-10 shrink-0 rounded-full bg-muted flex items-center justify-center hover:bg-muted/80 transition-colors"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Barra de gravação de áudio */}
      {recording && (
        <div className="px-4 pt-2 pb-1 space-y-1">
          <div className="flex items-center gap-2 min-w-0 rounded-xl bg-red-500/10 border border-red-500/30 px-3 py-2">
            <span className="w-2 h-2 rounded-full bg-red-500 animate-pulse" />
            <span className="text-sm text-red-600 font-medium">
              Gravando... {String(Math.floor(recordSeconds / 60)).padStart(2, '0')}:{String(recordSeconds % 60).padStart(2, '0')}
            </span>
          </div>
          <p className="text-[11px] text-muted-foreground px-1 leading-snug">
            Áudios enviados vão inteiros para a OpenAI virar texto. Evite falar CPF, telefone ou dados sensíveis.
          </p>
        </div>
      )}

      {/* Menu de templates */}
      {showTemplateMenu && (
        <TemplateMenu
          query={templateQuery}
          pixAberto={pix?.temAberta ?? false}
          onSelect={handleTemplateSelect}
          onClose={() => setText('')}
        />
      )}

      {/* Input principal */}
      <div className="flex items-end gap-1 px-2 py-2">
        {/* Input oculto para seleção de arquivo */}
        <input
          ref={fileInputRef}
          type="file"
          accept={ACCEPTED_MIME}
          className="hidden"
          onChange={handleFileSelected}
        />

        {/* Botão Assistente IA */}
        <button
          onClick={onOpenAssistente}
          disabled={recording || isUploading || !!mediaPreview}
          className="shrink-0 size-10 rounded-full flex items-center justify-center text-muted-foreground hover:bg-purple-500/10 hover:text-purple-500 transition-colors disabled:opacity-30 cursor-pointer"
          title="Assistente IA"
        >
          <Sparkles className="w-[18px] h-[18px]" />
        </button>

        <DropdownMenu.Root>
          <DropdownMenu.Trigger
            disabled={recording || isUploading || !!mediaPreview}
            className="grid size-10 shrink-0 place-items-center rounded-full text-primary hover:bg-muted disabled:opacity-30"
            title="Anexos e orçamento"
          >
            <Paperclip className="size-5" />
          </DropdownMenu.Trigger>
          <DropdownMenu.Portal>
            <DropdownMenu.Content side="top" align="start" sideOffset={8} collisionPadding={8} className="z-[60] min-w-44 rounded-xl border bg-card p-1 shadow-lg">
              <DropdownMenu.Item className={menuItemClass} onSelect={() => fileInputRef.current?.click()}>
                <Paperclip className="size-4 text-primary" />
                Anexar arquivo
              </DropdownMenu.Item>
              <DropdownMenu.Item className={menuItemClass} onSelect={() => setPortfolioOpen(true)}>
                <Images className="size-4 text-primary" />
                Portfólio
              </DropdownMenu.Item>
              <DropdownMenu.Item className={menuItemClass} onSelect={() => setOrcamentoOpen(true)}>
                <Calculator className="size-4 text-primary" />
                Orçamento
              </DropdownMenu.Item>
              {pix?.dados?.podeCobrar && (
                <DropdownMenu.Item className={menuItemClass} onSelect={() => pix.abrirPainel({ tipo: 'cobrar', base: pix.rascunho ?? undefined })}>
                  <QrCode className="size-4 text-primary" />
                  Cobrar Pix
                </DropdownMenu.Item>
              )}
            </DropdownMenu.Content>
          </DropdownMenu.Portal>
        </DropdownMenu.Root>
        <PortfolioDialog open={portfolioOpen} onOpenChange={setPortfolioOpen} onUsar={usarFotoPortfolio} />

        {/* Textarea de texto */}
        <textarea
          ref={textareaRef}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={mediaPreview && !mediaPreview.mimeType.startsWith('audio/') ? 'Legenda (opcional)...' : 'Mensagem...'}
          rows={1}
          disabled={recording}
          readOnly={conferindoValor}
          className="min-w-0 flex-1 resize-none rounded-2xl border bg-muted/40 px-3 py-2.5 text-base md:text-sm outline-none focus:ring-2 focus:ring-primary/30 max-h-[140px] leading-5 hover:cursor-text [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden disabled:opacity-50"
        />

        {/* Botão de microfone (toggle gravar / parar) */}
        {!canSend && !isUploading && (
          <button
            onClick={recording ? stopRecording : startRecording}
            className={`shrink-0 w-10 h-10 rounded-full flex items-center justify-center transition-all active:scale-95 cursor-pointer ${
              recording
                ? 'bg-red-500 text-white hover:bg-red-600 animate-pulse'
                : 'bg-muted/60 text-muted-foreground hover:bg-muted hover:text-foreground'
            }`}
            title={recording ? 'Parar gravação' : 'Gravar áudio'}
          >
            {recording ? <MicOff className="w-[18px] h-[18px]" /> : <Mic className="w-[18px] h-[18px]" />}
          </button>
        )}

        {/* Botão enviar (aparece quando há texto ou mídia pronta) */}
        {(canSend || isUploading) && (
          <button
            onPointerDown={() => {
              estavaFocadoAoEnviarRef.current = document.activeElement === textareaRef.current
            }}
            onMouseDown={(e) => {
              if (document.activeElement === textareaRef.current) e.preventDefault()
            }}
            onClick={() => handleSend()}
            disabled={!canSend || isUploading || conferindoValor}
            className="shrink-0 w-10 h-10 rounded-full bg-primary text-primary-foreground flex items-center justify-center disabled:opacity-40 transition-opacity active:scale-95 cursor-pointer hover:bg-primary/90"
            title="Enviar"
          >
            {isUploading || conferindoValor ? (
              <span className="w-4 h-4 border-2 border-white/40 border-t-white rounded-full animate-spin" />
            ) : (
              <Send className="w-4 h-4" />
            )}
          </button>
        )}
      </div>
    </div>
  )
}
