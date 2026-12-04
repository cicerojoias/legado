import { metric } from '@vercel/functions'

type Operacao = 'leitura' | 'webhook' | 'envio' | 'nao_precisa' | 'nao_lidas'

export function medirWhatsApp(operacao: Operacao, inicio: number, resultado: 'ok' | 'erro' | undefined) {
  if (!resultado || process.env.WHATSAPP_CUSTOM_METRICS !== '1') return

  const atributos = { operacao, resultado }
  try {
    metric('whatsapp.operacao', 1, atributos)
    metric('whatsapp.operacao_ms', performance.now() - inicio, atributos)
  } catch {
    // Uma falha de telemetria não pode alterar o resultado da operação.
  }
}
