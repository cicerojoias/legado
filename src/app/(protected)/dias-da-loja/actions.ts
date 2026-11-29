'use server';

// Dias da loja (domingo e feriados) — docs/PLANO-CALENDARIO-LOJA.md
// GERENTE, ADMIN e SUPER_ADMIN (papel lido do banco, nunca do cliente).
// Cadeia: Auth → Rate limit → ativo + papel → [núcleo: Zod → $transaction(Serializable) → log] → revalidate
// A lógica fica em src/lib/loja/dias-core.ts (testável sem Supabase).

import { createClient } from '@/lib/supabase/server';
import { prisma } from '@/lib/prisma';
import { revalidatePath } from 'next/cache';
import { rateLimit } from '@/lib/rate-limit';
import {
    apagarDiaCore,
    marcarDiaCore,
    type AutorizadoDia,
    type DiaLojaResult,
} from '@/lib/loja/dias-core';

const MUTACAO_MAX_RPM = 30;

async function autorizarGerente(): Promise<{ ok: true; auth: AutorizadoDia } | { ok: false; result: DiaLojaResult }> {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return { ok: false, result: { success: false, code: 'NAO_AUTORIZADO' } };

    const rl = await rateLimit(`mutacao:${user.id}`, MUTACAO_MAX_RPM);
    if (!rl.success) return { ok: false, result: { success: false, code: 'RATE_LIMIT', message: rl.message } };

    const dbUser = await prisma.user.findUnique({
        where: { id: user.id },
        select: { ativo: true, role: true },
    });
    if (!dbUser || !dbUser.ativo) return { ok: false, result: { success: false, code: 'USUARIO_INATIVO' } };
    if (dbUser.role !== 'GERENTE' && dbUser.role !== 'ADMIN' && dbUser.role !== 'SUPER_ADMIN') {
        return { ok: false, result: { success: false, code: 'NAO_AUTORIZADO' } };
    }
    return { ok: true, auth: { userId: user.id } };
}

function revalidar() {
    revalidatePath('/hoje');
    revalidatePath('/dias-da-loja');
}

async function executar(operacao: (auth: AutorizadoDia) => Promise<DiaLojaResult>): Promise<DiaLojaResult> {
    const a = await autorizarGerente();
    if (!a.ok) return a.result;
    const resultado = await operacao(a.auth);
    if (resultado.success) revalidar();
    return resultado;
}

export async function marcarDia(input: unknown): Promise<DiaLojaResult> {
    return executar((auth) => marcarDiaCore(prisma, auth, input));
}

export async function apagarDia(input: unknown): Promise<DiaLojaResult> {
    return executar((auth) => apagarDiaCore(prisma, auth, input));
}
