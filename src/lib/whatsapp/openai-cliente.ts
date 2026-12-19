import OpenAI from 'openai'

let cliente: OpenAI | null = null

/**
 * Cliente da OpenAI, criado só ao usar (T-R2.7): sem chave, desliga só a IA e devolve null.
 * `maxRetries: 0` de propósito: cada tentativa é paga e precisa da própria reserva (`chamarComTeto`).
 */
export function clienteOpenAI(): OpenAI | null {
  const apiKey = process.env.OPENAI_API_KEY
  if (!apiKey) return null
  cliente ??= new OpenAI({ apiKey, maxRetries: 0 })
  return cliente
}
