import { Prisma, type PrismaClient } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { COTACAO_MAX_CENTAVOS, COTACAO_MIN_CENTAVOS, contextoAliancas } from './tabela';

export const CotacaoSchema = z.object({
    valorCentavos: z.number().int().min(COTACAO_MIN_CENTAVOS).max(COTACAO_MAX_CENTAVOS),
    /** id da cotação que estava na tela: se outra pessoa mudou antes, recusa em vez de sobrescrever */
    baseId: z.string().min(1).nullable(),
});

export type CotacaoAtual = { id: string; valorCentavos: number; por: string | null; em: Date };
export type CotacaoResult =
    | { success: true }
    | { success: false; code: 'NAO_AUTORIZADO' | 'CAMPOS_INVALIDOS' | 'CONFLITO_CONCORRENTE' | 'RATE_LIMIT' | 'ERRO_INTERNO'; message?: string };

const ORDEM = [{ created_at: 'desc' as const }, { id: 'desc' as const }];

export async function cotacaoAtual(db: PrismaClient): Promise<CotacaoAtual | null> {
    const c = await db.cotacaoOuro.findFirst({ orderBy: ORDEM, include: { autor: { select: { nome: true } } } });
    return c ? { id: c.id, valorCentavos: c.valor_centavos, por: c.autor?.nome ?? null, em: c.created_at } : null;
}

/** Só acrescenta (o histórico fica). O papel é lido do banco dentro da transação. */
export async function mudarCotacaoCore(db: PrismaClient, userId: string, input: unknown): Promise<CotacaoResult> {
    const parsed = CotacaoSchema.safeParse(input);
    if (!parsed.success) return { success: false, code: 'CAMPOS_INVALIDOS', message: 'Informe um valor entre R$ 100 e R$ 5.000.' };
    const { valorCentavos, baseId } = parsed.data;
    try {
        return await db.$transaction(
            async (tx): Promise<CotacaoResult> => {
                const u = await tx.user.findUnique({ where: { id: userId }, select: { ativo: true, role: true } });
                if (!u?.ativo || (u.role !== 'ADMIN' && u.role !== 'SUPER_ADMIN')) return { success: false, code: 'NAO_AUTORIZADO' };
                const antes = await tx.cotacaoOuro.findFirst({ orderBy: ORDEM });
                if ((antes?.id ?? null) !== baseId) return { success: false, code: 'CONFLITO_CONCORRENTE' };
                if (antes?.valor_centavos === valorCentavos) return { success: true };
                await tx.cotacaoOuro.create({ data: { valor_centavos: valorCentavos, criado_por: userId } });
                await tx.log.create({
                    data: {
                        acao: 'COTACAO_OURO_ALTERADA',
                        detalhe: JSON.stringify({ antes: antes?.valor_centavos ?? null, depois: valorCentavos }),
                        usuario_id: userId,
                    },
                });
                return { success: true };
            },
            { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
        );
    } catch (e) {
        if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2034') return { success: false, code: 'CONFLITO_CONCORRENTE' };
        console.error('[cotacao] erro inesperado', e);
        return { success: false, code: 'ERRO_INTERNO' };
    }
}

/** Para a IA: se o banco falhar, ela não informa valor (nunca usa um preço velho). */
export async function carregarContextoAliancas(): Promise<string> {
    try {
        return contextoAliancas((await cotacaoAtual(prisma))?.valorCentavos ?? null);
    } catch (e) {
        console.error('[cotacao] falha ao ler para a IA', e);
        return contextoAliancas(null);
    }
}
