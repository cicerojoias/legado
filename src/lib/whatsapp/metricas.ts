import { metric } from '@vercel/functions'

type Operacao = 'leitura' | 'webhook' | 'texto' | 'midia' | 'modelo' | 'nao_precisa'

export function medirWhatsApp(operacao: Operacao, inicio: number, resultado: 'ok' | 'erro' | undefined) {
  if (!resultado || process.env.WHATSAPP_CUSTOM_METRICS !== '1') return

  const atributos = { operacao, resultado }
  metric('whatsapp.operacao', 1, atributos)
  metric('whatsapp.operacao_ms', performance.now() - inicio, atributos)
}
