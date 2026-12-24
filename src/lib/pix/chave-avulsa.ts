import { LOJA } from '@/lib/whatsapp/loja-info'

/** A chave Pix da loja é o próprio telefone do WhatsApp. Com cobrança aberta, ela não pode ser oferecida: seria outro pagamento, sem confirmação. */
const CHAVE = LOJA.whatsapp.replace(/\D/g, '')

export function ofereceChaveAvulsa(texto: string): boolean {
  return /chave\s+(?:d[eo]\s+)?pix/i.test(texto) || (/\bpix\b/i.test(texto) && texto.replace(/\D/g, '').includes(CHAVE))
}
