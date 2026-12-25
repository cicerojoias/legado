import { sendTemplateMessage, sendTextMessage } from '@/lib/whatsapp/meta-client'
import type { DepsPix } from './cobranca-core'
import { cancelarOrder, criarOrderPix, criarOrderQr, lerOrder, lerTaxa } from './mercado-pago'

/** Ligações reais da cobrança. Os testes usam simuladas. */
export const depsPix = (): DepsPix => ({
  criarOrder: criarOrderPix,
  criarQr: criarOrderQr,
  lerOrder,
  cancelarOrder,
  lerTaxa,
  enviarTexto: (destino, texto, rastreio) => sendTextMessage(destino, texto, undefined, rastreio),
  enviarModelo: sendTemplateMessage,
  modeloLiberado: process.env.PIX_AVISO_FORA_24H === '1',
})
