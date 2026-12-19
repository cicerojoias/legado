/**
 * Reconhece preço numa mensagem escrita pela equipe (R21, decidido em 19/12/2026): "R$ 120" ou valor com
 * centavos ("120,00", "1.250,00"). Número solto ("fica 120") não conta. Regra fixa, sem IA: lê só o texto.
 */
const COM_CIFRAO = /R\$\s*\d/i
// Dois dígitos ou mais antes da vírgula e nenhuma medida depois ("12,50 g" e "10,00mm" não são preço).
const COM_CENTAVOS = /(?<![\d.,])(?:\d{1,3}(?:\.\d{3})+|\d{2,}),\d{2}(?!\d|,\d)(?!\s*(?:mm|cm|m|metros?|g|gr|gramas?|kg|mil[ée]simos?|%)(?![\p{L}\d]))/iu
// Pagamento em andamento ou peça pronta: o preço já foi aceito.
const JA_COMBINADO = /comprovante|\brecebemos\b|\brecebid[oa]\b|\bchave\s+(?:do\s+)?pix\b|\bsinal\s+de\b|\b(?:est[áa]|t[áa]|ficou|ficaram|est[ãa]o)\s+pront[oa]s?(?![\p{L}])/iu

/** Só o formato do preço. O selo "Aguardando" usa este: "ok" depois de "sinal de 50,00" também pede retorno. */
export function temFormatoDePreco(texto: string | null | undefined): boolean {
  return Boolean(texto) && (COM_CIFRAO.test(texto!) || COM_CENTAVOS.test(texto!))
}

/** Preço ainda em aberto, para o "Retomar contato": deixa de fora pagamento e peça pronta. */
export function temValor(texto: string | null | undefined): boolean {
  return temFormatoDePreco(texto) && !JA_COMBINADO.test(texto!)
}
