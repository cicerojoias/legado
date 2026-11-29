import { prisma } from '@/lib/prisma';
import { marcacoesParaIA } from '@/lib/loja/dias-core';
import type { MarcacaoDia } from '@/lib/whatsapp/agenda-loja';

/**
 * Marcações da equipe para a agenda da IA (1 consulta leve por resposta).
 * Se o banco falhar, devolve vazio: a IA cai nas regras padrão seguras (domingo "vou confirmar",
 * feriado fechado) em vez de deixar de responder.
 */
export async function carregarMarcacoesIA(now: Date = new Date()): Promise<MarcacaoDia[]> {
    try {
        return await marcacoesParaIA(prisma, now);
    } catch (e) {
        console.error('[dias-da-loja] falha ao ler marcações para a IA; usando regras padrão', e);
        return [];
    }
}
