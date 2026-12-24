import { NextRequest, NextResponse, after } from 'next/server'
import { prisma } from '@/lib/prisma'
import { processarAbertura, processarJanela24h, processarLembretes } from '@/lib/whatsapp/avisos'
import { processarPromessas } from '@/lib/whatsapp/promessas'
import { processarRetomar } from '@/lib/whatsapp/retomar'
import { chaveLigada, conversasLiberadas, envelheceu, processarSugestoes } from '@/lib/whatsapp/sugestoes'
import { processarSugestoesFinalizar } from '@/lib/whatsapp/sugestao-finalizar'
import { processarEnviosSimulados } from '@/lib/whatsapp/placar'
import { conversasComEnvioAuto, processarEnviosAutomaticos } from '@/lib/whatsapp/envio-automatico'
import { sendTextMessage } from '@/lib/whatsapp/meta-client'
import { processarAvisosDeConsumo } from '@/lib/whatsapp/consumo-avisos'
import { dispatchPushResumoDiario } from '@/lib/whatsapp/push-dispatcher'
import { sendPush } from '@/lib/whatsapp/push-client'
import { dispatchLembreteDiasLoja } from '@/lib/loja/lembrete'
import { processarCobrancas } from '@/lib/pix/cobranca-core'
import { depsPix } from '@/lib/pix/deps'
import { mercadoPagoConfigurado } from '@/lib/pix/mercado-pago'

/** A rota responde depois dos avisos; a IA segue no `after`: até 5 conversas juntas, 40 s cada no pior caso. */
export const maxDuration = 300
/** Folga antes do corte da função (partida a frio e o próprio `after`). */
const PRAZO_FOLGA_MS = 30_000

/**
 * Cron de 1 min (pg_cron no Supabase; entrega B, R4). Idempotente: tudo passa pela reserva atômica de
 * `wa_avisos`, então rodar duas vezes ou junto com /api/cron/daily-summary não duplica nada.
 * Segurança: Authorization Bearer com CRON_SECRET. Cada parte roda isolada: falha numa não derruba as outras.
 */
export async function POST(req: NextRequest) {
  const cronSecret = process.env.CRON_SECRET
  if (!cronSecret || req.headers.get('authorization') !== `Bearer ${cronSecret}`) {
    console.warn('[cron/avisos] Tentativa não autorizada de acesso')
    return NextResponse.json({ error: 'Não autorizado' }, { status: 401 })
  }

  const agora = new Date()
  const executar = async <T,>(nome: string, fn: () => Promise<T>): Promise<T | { erro: true }> => {
    try {
      return await fn()
    } catch (error) {
      console.error(`[cron/avisos] Erro em ${nome}:`, error instanceof Error ? error.message : 'desconhecido')
      return { erro: true }
    }
  }

  const lembretes = await executar('lembretes', () =>
    processarLembretes(prisma, agora, (a, payload) => sendPush(a.endpoint, a.p256dh, a.auth, payload)))
  const janela = await executar('janela de 24 h', () =>
    processarJanela24h(prisma, agora, (a, payload) => sendPush(a.endpoint, a.p256dh, a.auth, payload)))
  const promessas = await executar('promessas', () =>
    processarPromessas(prisma, agora, (a, payload) => sendPush(a.endpoint, a.p256dh, a.auth, payload)))
  const abertura = await executar('abertura da loja', () =>
    processarAbertura(prisma, agora, (a, payload) => sendPush(a.endpoint, a.p256dh, a.auth, payload)))
  const retomar = await executar('retomar contato', () =>
    processarRetomar(prisma, agora, (a, payload) => sendPush(a.endpoint, a.p256dh, a.auth, payload)))
  const consumo = await executar('consumo do mês', () =>
    processarAvisosDeConsumo(prisma, agora, (a, payload) => sendPush(a.endpoint, a.p256dh, a.auth, payload)))
  const resumo = await executar('resumo', () => dispatchPushResumoDiario())
  const diasLoja = await executar('dias da loja', () => dispatchLembreteDiasLoja(prisma, agora))

  // M14 e decisão 9: só depois de todos os avisos, para a OpenAI lenta nunca atrasar um lembrete.
  after(async () => {
    // Pix antes da IA: confirmação de pagamento não espera a OpenAI.
    if (mercadoPagoConfigurado()) {
      const pix = await executar('cobranças Pix', () => processarCobrancas(prisma, new Date(), depsPix()))
      if ('conferidas' in pix && (pix.erros > 0 || pix.avisos > 0)) console.log('[cron/avisos] pix', pix)
    }
    const r = await executar('sugestões da IA', () => processarSugestoes(prisma, new Date()))
    if ('vencidas' in r && r.vencidas > 0) console.log('[cron/avisos] sugestões', r)
    const fin = await executar('sugestões de finalizar', () => processarSugestoesFinalizar(prisma, new Date()))
    if ('avaliadas' in fin && fin.avaliadas > 0) console.log('[cron/avisos] finalizar', fin)
    const m11 = await executar('envios simulados M11', () =>
      processarEnviosSimulados(prisma, new Date(), { chaveLigada, conversasLiberadas, envelheceu }))
    if ('marcadas' in m11 && m11.marcadas > 0) console.log('[cron/avisos] m11', m11)
    // Etapa 10: envio automático (só com a chave ligada, as listas de teste e um assunto liberado).
    const auto = await executar('envio automático', () => processarEnviosAutomaticos(prisma, new Date(), {
      chaveLigada, conversasLiberadas, envelheceu,
      conversasEnvio: () => conversasComEnvioAuto(),
      enviarTexto: (destino, texto, rastreio) => sendTextMessage(destino, texto, undefined, rastreio),
      enviarPush: (a, payload) => sendPush(a.endpoint, a.p256dh, a.auth, payload),
      // Conta desde o início do POST: sugestões, finalizar e M11 já gastaram parte do tempo da função.
      prazo: new Date(agora.getTime() + maxDuration * 1000 - PRAZO_FOLGA_MS),
    }))
    if ('avaliadas' in auto && (auto.avaliadas > 0 || auto.presas > 0 || auto.reavisadas > 0 || auto.semTempo)) console.log('[cron/avisos] envio automático', auto)
  })

  return NextResponse.json({ success: true, lembretes, janela, promessas, abertura, retomar, consumo, resumo, diasLoja, timestamp: agora.toISOString() })
}

/** Teste manual só em desenvolvimento. */
export async function GET(req: NextRequest) {
  if (process.env.NODE_ENV !== 'development') {
    return NextResponse.json({ error: 'Método não permitido em produção' }, { status: 405 })
  }
  return POST(req)
}
