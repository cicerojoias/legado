/**
 * O que as telas sabem da cobrança Pix. Puro: usado no servidor e no navegador.
 * A cobrança do banco nunca vai inteira para o navegador: líquido, tarifa, ID do pedido e detalhe do provedor ficam no servidor.
 */

/**
 * - nao_enviado: código pronto, sem mensagem aceita pela Meta;
 * - envio_incerto: a Meta não respondeu ao envio do código, que pode ter chegado;
 * - verificar: não dá para afirmar a situação (emissão sem resposta ou prazo vencido sem resultado do provedor);
 * - conferir: valor ou situação não bate (`revisar` no banco), precisa de uma pessoa olhar no Mercado Pago.
 */
export type EstadoTela = 'nao_enviado' | 'envio_incerto' | 'pendente' | 'verificar' | 'recebido' | 'conferir' | 'vencido' | 'cancelado' | 'falhou'

export type CobrancaTela = {
  id: string
  estado: EstadoTela
  valorCentavos: number
  servico: string | null
  /** Só enquanto serve para enviar ou refazer a cobrança. */
  email: string | null
  /** Só com a cobrança aberta e dentro do prazo, para copiar. */
  codigo: string | null
  criadaEm: string
  expiraEm: string | null
  pagoEm: string | null
  /** Aparece na faixa da conversa até "Entendi". */
  naFaixa: boolean
  /** A última tentativa de mandar o código não foi aceita pela Meta. */
  envioFalhou: boolean
  enviando: boolean
  /** "Recebemos seu pagamento" ao cliente. */
  aviso: 'enviado' | 'nao_enviado' | 'incerto' | null
  /** A entrada criada sozinha está em Hoje (falso se a equipe a excluiu). */
  lancado: boolean
}

export type FichaTela = { nomePersonalizado: string | null; email: string | null; resumo: string | null }

export type PixDaConversa = { podeCobrar: boolean; cobrancas: CobrancaTela[]; ficha: FichaTela }

/** Resumo por linha da lista de conversas. */
export type PixDaLista = {
  /** Valor do Pix recebido mais recente ainda sem "Entendi". */
  recebidoCentavos: number | null
  /** Abertas; `mensagemId` só depois de a Meta aceitar o código. */
  abertas: { mensagemId: string | null; valorCentavos: number }[]
}

const ENVIO_EM_CURSO_MS = 90_000

type LinhaDoBanco = {
  id: string; estado: string; detalhe: string | null; valor_centavos: number; servico: string | null; email_pagador: string | null
  codigo: string | null; created_at: Date; expira_em: Date | null; pago_em: Date | null; visto_em: Date | null
  enviando_desde: Date | null; codigo_mensagem_id: string | null; aviso_estado: string | null
  codigo_mensagem: { status: string } | null; aviso_mensagem: { status: string } | null
  lancamento: { deletado_at: Date | null } | null
}

export function estadoDeTela(c: Pick<LinhaDoBanco, 'estado' | 'expira_em'>, codigoAceito: boolean, agora: Date, envioIncerto = false): EstadoTela {
  switch (c.estado) {
    case 'criando': return 'verificar'
    case 'pendente':
      if (c.expira_em && agora >= c.expira_em) return 'verificar'
      return codigoAceito ? 'pendente' : envioIncerto ? 'envio_incerto' : 'nao_enviado'
    case 'pago': return 'recebido'
    case 'vencido': case 'cancelado': case 'falhou': return c.estado
    default: return 'conferir'
  }
}

/** Vale o que aconteceu com a mensagem: a Meta pode aceitar e recusar depois. Sem ela (conversa limpa), o que foi gravado. */
function avisoAoCliente(c: LinhaDoBanco): CobrancaTela['aviso'] {
  if (c.aviso_estado === null || c.aviso_estado === 'enviando') return null
  if (c.aviso_mensagem?.status === 'pending') return 'incerto'
  const enviado = c.aviso_mensagem ? c.aviso_mensagem.status !== 'failed' : c.aviso_estado === 'enviado'
  return enviado ? 'enviado' : 'nao_enviado'
}

export function paraTela(c: LinhaDoBanco, codigoAceito: boolean, agora: Date): CobrancaTela {
  const enviando = c.enviando_desde !== null && agora.getTime() - c.enviando_desde.getTime() < ENVIO_EM_CURSO_MS
  const estado = estadoDeTela(c, codigoAceito, agora, !enviando && c.codigo_mensagem?.status === 'pending')
  return {
    id: c.id, estado, valorCentavos: c.valor_centavos, servico: c.servico,
    email: estado === 'recebido' || estado === 'cancelado' ? null : c.email_pagador,
    codigo: podeEnviar({ estado }) ? c.codigo : null,
    criadaEm: c.created_at.toISOString(),
    expiraEm: c.expira_em?.toISOString() ?? null,
    pagoEm: c.pago_em?.toISOString() ?? null,
    // Recusada na hora já foi avisada no formulário. Emissão que ficou sem resposta precisa aparecer.
    naFaixa: c.visto_em === null && estado !== 'cancelado' && (estado !== 'falhou' || c.detalhe === 'sem_resposta'),
    envioFalhou: estado === 'nao_enviado' && c.codigo_mensagem_id !== null && !enviando,
    enviando,
    aviso: estado === 'recebido' ? avisoAoCliente(c) : null,
    lancado: c.lancamento !== null && c.lancamento.deletado_at === null,
  }
}

/** Código válido: dá para enviar, copiar e cancelar. */
export const podeEnviar = (c: Pick<CobrancaTela, 'estado'>) => ['nao_enviado', 'envio_incerto', 'pendente'].includes(c.estado)

/** Ainda pode ser paga: a chave avulsa não deve ser oferecida junto. */
export const estaAberta = (c: Pick<CobrancaTela, 'estado'>) => podeEnviar(c) || c.estado === 'verificar' || c.estado === 'conferir'

const ORDEM: EstadoTela[] = ['recebido', 'conferir', 'verificar', 'envio_incerto', 'nao_enviado', 'pendente', 'vencido', 'falhou', 'cancelado']
/** Ordem da faixa: o que pede ação primeiro; no mesmo estado, a mais nova. */
export const daFaixa = (cobrancas: CobrancaTela[]) => cobrancas
  .filter((c) => c.naFaixa)
  .sort((a, b) => ORDEM.indexOf(a.estado) - ORDEM.indexOf(b.estado) || b.criadaEm.localeCompare(a.criadaEm))

type UltimaMensagem = { id: string; direction: string; status: string } | undefined
/**
 * Pílula da lista. `noLugar`: ocupa a linha da prévia; senão vai em linha separada, para não esconder a pergunta do cliente.
 * "Pix pendente" só vale enquanto o código for a última mensagem e a Meta tiver aceitado.
 */
export function pilulaDaLista(
  pix: PixDaLista | null | undefined, aguardando: boolean, ultima: UltimaMensagem,
): { estado: 'recebido' | 'pendente'; valorCentavos: number; noLugar: boolean } | null {
  if (!pix) return null
  if (pix.recebidoCentavos !== null) {
    return { estado: 'recebido', valorCentavos: pix.recebidoCentavos, noLugar: !aguardando && ultima?.direction !== 'inbound' }
  }
  if (!ultima || !['sent', 'delivered', 'read'].includes(ultima.status)) return null
  const pendente = pix.abertas.find((a) => a.mensagemId === ultima.id)
  return pendente ? { estado: 'pendente', valorCentavos: pendente.valorCentavos, noLugar: true } : null
}
