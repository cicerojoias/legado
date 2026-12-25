'use server'

import { z } from 'zod'
import { prisma } from '@/lib/prisma'
import { rateLimit } from '@/lib/rate-limit'
import { exigirGerente } from '@/lib/whatsapp/inbox-auth'
import { cancelarCobranca, criarCobranca, dispensarCobranca, enviarCobranca, reconciliar } from '@/lib/pix/cobranca-core'
import { depsPix } from '@/lib/pix/deps'
import { ErroMercadoPago } from '@/lib/pix/mercado-pago'
import { FichaSchema, PedidoPixSchema, type EdicaoFicha, type PedidoPix } from '@/lib/pix/pedido'
import type { CobrancaTela } from '@/lib/pix/tela'
import { cobrancaDoCliente, lerParaTela, podeCobrar, salvarFicha } from '@/lib/pix/tela-dados'

/**
 * Cobrança Pix e ficha do cliente. GERENTE+ com papel e `ativo` lidos do banco. A cobrança é sempre conferida contra o
 * cliente da conversa: um ID de outra pessoa não abre, não envia e não cancela nada.
 */

export type ErroPix =
  | 'NAO_AUTORIZADO' | 'CAMPOS_INVALIDOS' | 'MUITAS_TENTATIVAS' | 'NAO_ENCONTRADA' | 'ERRO_INTERNO'
  | 'NAO_LIBERADA' | 'JA_ABERTA' | 'ID_EM_USO' | 'INCERTO' | 'RECUSADA'
  | 'NAO_PENDENTE' | 'VERIFICACAO_PENDENTE' | 'FORA_DA_JANELA' | 'JA_ENVIADA' | 'ENVIANDO' | 'IA_ENVIANDO' | 'FALHA_META' | 'ENVIO_INCERTO' | 'NAO_CANCELADA'

export type ResultadoPix =
  | { success: true; cobranca: CobrancaTela }
  | { success: false; code: ErroPix; cobranca?: CobrancaTela; abertas?: CobrancaTela[] }

const erro = (code: ErroPix, cobranca?: CobrancaTela): ResultadoPix => ({ success: false, code, cobranca })
const ids = z.object({ conversationId: z.uuid(), cobrancaId: z.uuid() })
const naTela = async (id: string) => (await lerParaTela(prisma, [id])).at(0)

/** Por pessoa e por tipo: conferir várias vezes não pode impedir de cobrar. */
const dentroDoLimite = (tipo: string, usuarioId: string, porMinuto: number) => rateLimit(`pix-${tipo}:${usuarioId}`, porMinuto, 1).success

async function executar(nome: string, acao: () => Promise<ResultadoPix>): Promise<ResultadoPix> {
  try {
    return await acao()
  } catch (e) {
    console.error(`[pix] ${nome}:`, e instanceof Error ? e.name : 'erro')
    return erro('ERRO_INTERNO')
  }
}

/** Confere usuário, formato, limite e dono da cobrança antes de qualquer ação sobre ela. */
async function comCobranca(
  nome: string, porMinuto: number, conversationId: string, cobrancaId: string,
  acao: (usuarioId: string, c: NonNullable<Awaited<ReturnType<typeof cobrancaDoCliente>>>) => Promise<ResultadoPix>,
): Promise<ResultadoPix> {
  const usuario = await exigirGerente()
  if (!usuario) return erro('NAO_AUTORIZADO')
  if (!ids.safeParse({ conversationId, cobrancaId }).success) return erro('CAMPOS_INVALIDOS')
  if (!dentroDoLimite(nome, usuario.id, porMinuto)) return erro('MUITAS_TENTATIVAS')
  return executar(nome, async () => {
    const c = await cobrancaDoCliente(prisma, conversationId, cobrancaId)
    return c ? acao(usuario.id, c) : erro('NAO_ENCONTRADA')
  })
}

async function emitir(p: z.output<typeof PedidoPixSchema>, usuarioId: string): Promise<ResultadoPix> {
  if (!podeCobrar(p.conversationId)) return erro('NAO_LIBERADA')
  const r = await criarCobranca(prisma, p, usuarioId, depsPix())
  if (r.ok) {
    const cobranca = await naTela(r.cobranca.id)
    return cobranca ? { success: true, cobranca } : erro('NAO_ENCONTRADA')
  }
  if (r.motivo === 'ja_aberta') return { success: false, code: 'JA_ABERTA', abertas: await lerParaTela(prisma, r.abertas.map((a) => a.id)) }
  const codigos = { sem_conversa: 'NAO_ENCONTRADA', nao_liberada: 'NAO_LIBERADA', id_em_uso: 'ID_EM_USO', incerto: 'INCERTO', recusada: 'RECUSADA' } as const
  return erro(codigos[r.motivo])
}

export async function gerarPixAction(pedido: PedidoPix): Promise<ResultadoPix> {
  const usuario = await exigirGerente()
  if (!usuario) return erro('NAO_AUTORIZADO')
  const dados = PedidoPixSchema.safeParse(pedido)
  if (!dados.success) return erro('CAMPOS_INVALIDOS')
  if (!dentroDoLimite('gerar', usuario.id, 10)) return erro('MUITAS_TENTATIVAS')
  return executar('gerar', () => emitir(dados.data, usuario.id))
}

/** `reenviar` = a pessoa pediu para mandar tudo de novo. Sem isso, só sai o que ainda não foi aceito pela Meta. */
export async function enviarPixAction(conversationId: string, cobrancaId: string, reenviar: boolean): Promise<ResultadoPix> {
  return comCobranca('enviar', 10, conversationId, cobrancaId, async (usuarioId) => {
    const r = await enviarCobranca(prisma, cobrancaId, usuarioId, reenviar === true, depsPix())
    const cobranca = await naTela(cobrancaId)
    if (r.ok) return cobranca ? { success: true, cobranca } : erro('NAO_ENCONTRADA')
    const codigos = {
      nao_encontrada: 'NAO_ENCONTRADA', sem_conversa: 'NAO_ENCONTRADA', nao_pendente: 'NAO_PENDENTE', verificacao_pendente: 'VERIFICACAO_PENDENTE',
      fora_da_janela: 'FORA_DA_JANELA', ja_enviada: 'JA_ENVIADA', enviando: 'ENVIANDO', ia_enviando: 'IA_ENVIANDO', falha_meta: 'FALHA_META', envio_incerto: 'ENVIO_INCERTO',
    } as const
    return erro(codigos[r.motivo], cobranca)
  })
}

export async function cancelarPixAction(conversationId: string, cobrancaId: string): Promise<ResultadoPix> {
  return comCobranca('cancelar', 10, conversationId, cobrancaId, async (usuarioId) => {
    const r = await cancelarCobranca(prisma, cobrancaId, usuarioId, depsPix())
    const cobranca = await naTela(cobrancaId)
    if (r.ok && cobranca) return { success: true, cobranca }
    return erro(r.motivo === 'nao_cancelada' ? 'NAO_CANCELADA' : r.motivo === 'nao_encontrada' ? 'NAO_ENCONTRADA' : 'VERIFICACAO_PENDENTE', cobranca)
  })
}

export async function verificarPixAction(conversationId: string, cobrancaId: string): Promise<ResultadoPix> {
  return comCobranca('verificar', 20, conversationId, cobrancaId, async (usuarioId, c) => {
    // Emissão sem resposta não tem pedido para consultar: repetir com o mesmo ID traz a mesma cobrança, sem criar outra.
    if (c.estado === 'criando' && !c.order_id && c.email_pagador) {
      const r = await emitir({
        id: c.id, conversationId: c.conversation_id ?? conversationId, valorCentavos: c.valor_centavos, servico: c.servico,
        email: c.email_pagador, salvarNaFicha: false, outraMesmoAssim: true,
      }, usuarioId)
      return r.success || r.code !== 'INCERTO' ? r : erro('VERIFICACAO_PENDENTE', await naTela(cobrancaId))
    }
    let consultou = true
    try {
      await reconciliar(prisma, cobrancaId, depsPix())
    } catch (e) {
      if (!(e instanceof ErroMercadoPago)) throw e
      consultou = false
    }
    const cobranca = await naTela(cobrancaId)
    if (!cobranca) return erro('NAO_ENCONTRADA')
    return consultou && cobranca.estado !== 'verificar' ? { success: true, cobranca } : erro('VERIFICACAO_PENDENTE', cobranca)
  })
}

/** "Entendi": recolhe o aviso para toda a equipe. Não responde o cliente nem mexe no selo "Aguardando". */
export async function entendiPixAction(conversationId: string, cobrancaId: string): Promise<ResultadoPix> {
  return comCobranca('entendi', 30, conversationId, cobrancaId, async (usuarioId) => {
    await dispensarCobranca(prisma, cobrancaId, usuarioId)
    const cobranca = await naTela(cobrancaId)
    return cobranca ? { success: true, cobranca } : erro('NAO_ENCONTRADA')
  })
}

export async function salvarFichaAction(conversationId: string, edicao: EdicaoFicha): Promise<{ success: true; valor: string | null } | { success: false; code: ErroPix }> {
  const usuario = await exigirGerente()
  if (!usuario) return { success: false, code: 'NAO_AUTORIZADO' }
  const dados = FichaSchema.safeParse(edicao)
  if (!z.uuid().safeParse(conversationId).success || !dados.success) return { success: false, code: 'CAMPOS_INVALIDOS' }
  if (!dentroDoLimite('ficha', usuario.id, 30)) return { success: false, code: 'MUITAS_TENTATIVAS' }
  try {
    return (await salvarFicha(prisma, conversationId, usuario.id, dados.data))
      ? { success: true, valor: dados.data.valor } : { success: false, code: 'NAO_ENCONTRADA' }
  } catch (e) {
    console.error('[pix] ficha:', e instanceof Error ? e.name : 'erro')
    return { success: false, code: 'ERRO_INTERNO' }
  }
}
