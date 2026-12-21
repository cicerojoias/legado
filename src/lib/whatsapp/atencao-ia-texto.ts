/**
 * Tipos e textos de "Orçamento pendente" e "Precisa de você" (entrega C, etapa 7 — M12, M15g).
 * Sem imports de banco ou servidor para poder ser usado direto em componentes de tela.
 */

export type TipoAtencaoIa = 'orcamento' | 'precisa_de_voce'

export type AtencaoIa = {
  tipo: TipoAtencaoIa
  motivo: string
}

export function tipoAtencaoPorAssunto(assunto: string): TipoAtencaoIa {
  return assunto === 'orcamento_com_foto' ? 'orcamento' : 'precisa_de_voce'
}

export function classificarAtencaoIa(
  acao: string,
  assunto: string,
  motivo: string | null | undefined,
): AtencaoIa | null {
  if (acao !== 'acionar') return null
  return {
    tipo: tipoAtencaoPorAssunto(assunto),
    motivo: (motivo ?? '').trim(),
  }
}

export function rotuloAtencaoIa(tipo: TipoAtencaoIa): string {
  return tipo === 'orcamento' ? 'Orçamento pendente' : 'Precisa de você'
}
