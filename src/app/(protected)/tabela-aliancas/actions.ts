'use server';

// Tabela de alianças: consulta para a equipe ativa; cotação só ADMIN+ (papel lido do banco).
import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { prisma } from '@/lib/prisma';
import { rateLimit } from '@/lib/rate-limit';
import { cotacaoAtual, mudarCotacaoCore, type CotacaoResult } from '@/lib/aliancas/cotacao';
import { montarTabela, type TabelaAliancas } from '@/lib/aliancas/tabela';

export async function mudarCotacao(input: unknown): Promise<CotacaoResult> {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return { success: false, code: 'NAO_AUTORIZADO' };
    const rl = await rateLimit(`mutacao:${user.id}`, 30);
    if (!rl.success) return { success: false, code: 'RATE_LIMIT', message: rl.message };
    const r = await mudarCotacaoCore(prisma, user.id, input);
    if (r.success) revalidatePath('/tabela-aliancas');
    return r;
}

/** Usada no chat, sem sair da conversa. */
export async function obterTabela(): Promise<TabelaAliancas | null> {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return null;
    const u = await prisma.user.findUnique({ where: { id: user.id }, select: { ativo: true } });
    if (!u?.ativo) return null;
    const c = await cotacaoAtual(prisma);
    return c ? montarTabela(c.valorCentavos) : null;
}
