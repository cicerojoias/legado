/** Textos da cobrança Pix, aprovados em docs/PLANO-PIX-WHATSAPP.md. Sem dependência de servidor. */

const FUSO = 'America/Recife'

/** 1234567 -> "12.345,67". Sem Intl: igual no servidor e no navegador. */
export function valorEmReais(centavos: number): string {
  const reais = String(Math.trunc(centavos / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, '.')
  return `${reais},${String(centavos % 100).padStart(2, '0')}`
}

/** "27/12 às 15h30", sempre no horário de Recife. */
export function diaEHora(d: Date): string {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('pt-BR', { timeZone: FUSO, day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
      .formatToParts(d).map((x) => [x.type, x.value]),
  )
  return `${p.day}/${p.month} às ${p.hour}h${p.minute}`
}

export function textoDoResumo(c: { valorCentavos: number; servico: string | null; expiraEm: Date }): string {
  return [
    '*Cícero Joias* 💚', '',
    c.servico ? `Segue o Pix para pagamento: ${c.servico}.` : 'Segue o Pix para pagamento.', '',
    `💰 Valor: *R$ ${valorEmReais(c.valorCentavos)}*`,
    `🕐 Válido até ${diaEHora(c.expiraEm)}.`, '',
    'Copie o código abaixo e cole na opção Pix Copia e Cola do seu banco. 😊',
  ].join('\n')
}

/** Igual ao modelo aprovado na Meta em 24/12/2026: dentro e fora das 24 h o cliente lê o mesmo texto. */
export const MODELO_CONFIRMACAO = { nome: 'confirmacao_pix_recebido', idioma: 'pt_BR' } as const
export const textoDaConfirmacao = (centavos: number) =>
  `*Cícero Joias 💚*\n\nRecebemos seu pagamento de *R$ ${valorEmReais(centavos)}* via Pix.\n\nAgradecemos pela confiança! 😊`

/** Marca das mensagens de cobrança em `WaMessage.automatica`: não são preço em aberto nem pedem retorno. */
export const ehMensagemPix = (m: { automatica?: string | null }) => m.automatica?.startsWith('pix_') === true

const FORMATO_DO_CODIGO = /^000201[^\n]{20,700}6304[0-9A-F]{4}$/i
/** Mensagem só com o Pix Copia e Cola. O código pode ter espaços (nome da loja) e endereço que pareceria um link. */
export const ehCodigoPix = (m: { automatica?: string | null; content: string | null }) =>
  Boolean(m.content) && (m.automatica === 'pix_codigo' || FORMATO_DO_CODIGO.test(m.content!.trim()))
