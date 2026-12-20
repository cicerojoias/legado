import type { PrismaClient } from '@prisma/client'

/** Chaves da IA (R14). Só ADMIN+ muda; quem envia confere a chave a cada envio. */
export const CHAVES_IA = ['chave_sugestoes', 'chave_envio_automatico', 'chave_aviso_fechado'] as const
export type ChaveIA = (typeof CHAVES_IA)[number]

/**
 * Chaves que já podem ser LIGADAS. Decisão do Richard (19/12/2026): cada uma só entra aqui quando a função dela
 * for publicada, com ok dele; senão alguém liga hoje e a IA começaria a responder clientes meses depois.
 * Desligar é sempre permitido.
 */
export const CHAVES_LIBERADAS: readonly ChaveIA[] = ['chave_sugestoes']

export type ResultadoChave = 'mudou' | 'igual' | 'nao_liberada'

export async function mudarChave(
  db: PrismaClient,
  { chave, ligada, usuarioId }: { chave: ChaveIA; ligada: boolean; usuarioId: string },
  liberadas: readonly ChaveIA[] = CHAVES_LIBERADAS,
): Promise<ResultadoChave> {
  if (ligada && !liberadas.includes(chave)) return 'nao_liberada'
  return db.$transaction(async (tx) => {
    // Só grava (e registra) se o valor mudar de fato, mesmo com dois toques ao mesmo tempo.
    const { count } = await tx.waSettings.updateMany({ where: { id: 'singleton', [chave]: !ligada }, data: { [chave]: ligada } })
    if (count === 0) return 'igual'
    await tx.log.create({
      data: { acao: 'WA_CHAVE_IA', detalhe: JSON.stringify({ chave, antes: !ligada, depois: ligada }), usuario_id: usuarioId },
    })
    return 'mudou'
  })
}
