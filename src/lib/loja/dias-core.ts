// Núcleo dos dias da loja (domingo e feriados marcados pela equipe) — docs/PLANO-CALENDARIO-LOJA.md.
// Sem Supabase nem Next: recebe o cliente do banco e o usuário já autorizado (GERENTE+), para poder
// ser testado contra um Postgres local. Quem autentica e checa o papel é dias-da-loja/actions.ts.
//
// SEGURANÇA (repositório público): nada aqui guarda nem escreve o horário habitual de domingo.
// A IA lê só data/aberto/abre/fecha (marcacoesParaIA); observação e quem marcou nunca vão ao prompt.

import { Prisma, type PrismaClient } from '@prisma/client';
import { z } from 'zod';
import { dataUTCParaIso, dataValida, isoParaDataUTC } from '@/lib/financeiro/parcelas';
import {
    agoraEmRecife,
    diasPendentesDeMarcacao,
    exigeHorarioCompleto,
    hhmmParaTexto,
    somarDias,
    type DiaPendente,
    type MarcacaoDia,
} from '@/lib/whatsapp/agenda-loja';

export type DiaLojaErrorCode =
    | 'NAO_AUTORIZADO'
    | 'CAMPOS_INVALIDOS'
    | 'DATA_PASSADA'
    | 'DATA_DISTANTE'
    | 'NAO_ENCONTRADO'
    | 'CONFLITO_CONCORRENTE' // P2034
    | 'USUARIO_INATIVO'
    | 'RATE_LIMIT'
    | 'ERRO_INTERNO';

export type DiaLojaResult =
    | { success: true }
    | { success: false; code: DiaLojaErrorCode; message?: string };

export type AutorizadoDia = { userId: string };

class DiaLojaError extends Error {
    constructor(public readonly code: DiaLojaErrorCode) {
        super(code);
        this.name = 'DiaLojaError';
    }
}

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
const MAX_DIAS_A_FRENTE = 366;

const dataIso = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(dataValida, 'Data inválida');
const horaOpcional = z.preprocess(
    (v) => (typeof v === 'string' && v.trim() === '' ? null : v),
    z.string().regex(HHMM, 'Use o formato HH:MM').nullish(),
).transform((v) => v ?? null);

export const MarcarDiaSchema = z
    .object({
        data: dataIso,
        aberto: z.boolean(),
        abre: horaOpcional,
        fecha: horaOpcional,
        observacao: z.preprocess(
            (v) => (typeof v === 'string' && v.trim() === '' ? null : v),
            z.string().trim().max(200, 'No máximo 200 caracteres').nullish(),
        ).transform((v) => v ?? null),
    })
    .superRefine((v, ctx) => {
        if (!v.aberto) {
            if (v.abre || v.fecha) ctx.addIssue({ code: 'custom', message: 'Dia fechado não tem horário', path: ['abre'] });
            return;
        }
        if (exigeHorarioCompleto(v.data)) {
            if (!v.abre || !v.fecha) ctx.addIssue({ code: 'custom', message: 'Informe de que horas até que horas', path: ['abre'] });
        } else if (!v.abre && !v.fecha) {
            ctx.addIssue({ code: 'custom', message: 'Informe o horário diferente', path: ['abre'] });
        }
        if (v.abre && v.fecha && v.abre >= v.fecha) {
            ctx.addIssue({ code: 'custom', message: 'A abertura deve ser antes do fechamento', path: ['fecha'] });
        }
    });

export const ApagarDiaSchema = z.object({ data: dataIso });

/** Valida o intervalo permitido: de hoje (Recife) até 366 dias à frente. */
function checarIntervalo(iso: string, now: Date): DiaLojaErrorCode | null {
    const hoje = agoraEmRecife(now).iso;
    if (iso < hoje) return 'DATA_PASSADA';
    if (iso > somarDias(hoje, MAX_DIAS_A_FRENTE)) return 'DATA_DISTANTE';
    return null;
}

async function executar(fn: () => Promise<void>): Promise<DiaLojaResult> {
    try {
        await fn();
        return { success: true };
    } catch (e) {
        if (e instanceof DiaLojaError) return { success: false, code: e.code };
        if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2034') {
            return { success: false, code: 'CONFLITO_CONCORRENTE' };
        }
        console.error('[dias-da-loja] erro inesperado', e);
        return { success: false, code: 'ERRO_INTERNO' };
    }
}

/** Marca (ou corrige) um dia. Vale a última marcação; o log guarda o antes e o depois. */
export async function marcarDiaCore(
    db: PrismaClient,
    auth: AutorizadoDia,
    input: unknown,
    now: Date = new Date(),
): Promise<DiaLojaResult> {
    const parsed = MarcarDiaSchema.safeParse(input);
    if (!parsed.success) {
        return { success: false, code: 'CAMPOS_INVALIDOS', message: parsed.error.issues[0]?.message };
    }
    const v = parsed.data;
    const fora = checarIntervalo(v.data, now);
    if (fora) return { success: false, code: fora };

    return executar(async () => {
        await db.$transaction(
            async (tx) => {
                const data = isoParaDataUTC(v.data);
                const antes = await tx.lojaDiaEspecial.findUnique({ where: { data } });
                await tx.lojaDiaEspecial.upsert({
                    where: { data },
                    create: { data, aberto: v.aberto, abre: v.abre, fecha: v.fecha, observacao: v.observacao, marcado_por: auth.userId },
                    update: { aberto: v.aberto, abre: v.abre, fecha: v.fecha, observacao: v.observacao, marcado_por: auth.userId },
                });
                await tx.log.create({
                    data: {
                        acao: antes ? 'LOJA_DIA_ALTERADO' : 'LOJA_DIA_MARCADO',
                        detalhe: JSON.stringify({
                            data: v.data,
                            antes: antes ? { aberto: antes.aberto, abre: antes.abre, fecha: antes.fecha } : null,
                            depois: { aberto: v.aberto, abre: v.abre, fecha: v.fecha },
                        }),
                        usuario_id: auth.userId,
                    },
                });
            },
            { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
        );
    });
}

/** Apaga a marcação: o dia volta às regras padrão da IA. */
export async function apagarDiaCore(
    db: PrismaClient,
    auth: AutorizadoDia,
    input: unknown,
): Promise<DiaLojaResult> {
    const parsed = ApagarDiaSchema.safeParse(input);
    if (!parsed.success) return { success: false, code: 'CAMPOS_INVALIDOS' };
    const { data: iso } = parsed.data;

    return executar(async () => {
        await db.$transaction(
            async (tx) => {
                const data = isoParaDataUTC(iso);
                const antes = await tx.lojaDiaEspecial.findUnique({ where: { data } });
                if (!antes) throw new DiaLojaError('NAO_ENCONTRADO');
                await tx.lojaDiaEspecial.delete({ where: { data } });
                await tx.log.create({
                    data: {
                        acao: 'LOJA_DIA_APAGADO',
                        detalhe: JSON.stringify({ data: iso, antes: { aberto: antes.aberto, abre: antes.abre, fecha: antes.fecha } }),
                        usuario_id: auth.userId,
                    },
                });
            },
            { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
        );
    });
}

// ─── Leituras ───────────────────────────────────────────────────────────────

export type DiaMarcado = {
    data: string;
    aberto: boolean;
    abre: string | null;
    fecha: string | null;
    observacao: string | null;
    por: string;
};

/** Só as datas marcadas no intervalo [hoje, hoje + dias], para cálculo de pendências (sem dados pessoais). */
async function datasMarcadas(db: PrismaClient, now: Date, dias: number): Promise<{ data: string }[]> {
    const hoje = agoraEmRecife(now).iso;
    const linhas = await db.lojaDiaEspecial.findMany({
        where: { data: { gte: isoParaDataUTC(hoje), lte: isoParaDataUTC(somarDias(hoje, dias)) } },
        select: { data: true },
    });
    return linhas.map((l) => ({ data: dataUTCParaIso(l.data) }));
}

/** Domingos/feriados dos próximos 2 dias sem marcação: alimenta o cartão do /hoje. */
export async function pendentesDoCartao(db: PrismaClient, now: Date = new Date()): Promise<DiaPendente[]> {
    return diasPendentesDeMarcacao(now, await datasMarcadas(db, now, 2), 2);
}

/** Dados da tela "Dias da loja": marcados a partir de hoje e o que ainda falta marcar (60 dias). */
export async function listarDiasCore(
    db: PrismaClient,
    now: Date = new Date(),
): Promise<{ marcados: DiaMarcado[]; pendentes: DiaPendente[] }> {
    const hoje = agoraEmRecife(now).iso;
    const linhas = await db.lojaDiaEspecial.findMany({
        where: { data: { gte: isoParaDataUTC(hoje) } },
        orderBy: { data: 'asc' },
        take: 200,
        select: {
            data: true, aberto: true, abre: true, fecha: true, observacao: true,
            marcador: { select: { nome: true } },
        },
    });
    const marcados: DiaMarcado[] = linhas.map((l) => ({
        data: dataUTCParaIso(l.data),
        aberto: l.aberto,
        abre: l.abre,
        fecha: l.fecha,
        observacao: l.observacao,
        por: l.marcador.nome.split(' ')[0],
    }));
    const todos = diasPendentesDeMarcacao(now, marcados, 60);
    // Domingos: só os 4 próximos (a lista não vira uma fila infinita); feriados: todos os 60 dias.
    let domingos = 0;
    const pendentes = todos.filter((p) => p.tipo === 'feriado' || ++domingos <= 4);
    return { marcados, pendentes };
}

/**
 * Marcações dos próximos dias para a IA. Seleciona SÓ data/aberto/abre/fecha:
 * observação e quem marcou não podem chegar ao prompt (regra C7).
 */
export async function marcacoesParaIA(db: PrismaClient, now: Date = new Date(), dias = 10): Promise<MarcacaoDia[]> {
    const hoje = agoraEmRecife(now).iso;
    const linhas = await db.lojaDiaEspecial.findMany({
        where: { data: { gte: isoParaDataUTC(hoje), lt: isoParaDataUTC(somarDias(hoje, dias)) } },
        select: { data: true, aberto: true, abre: true, fecha: true },
    });
    return linhas.map((l) => ({
        data: dataUTCParaIso(l.data),
        aberto: l.aberto,
        abre: l.abre ? hhmmParaTexto(l.abre) : null,
        fecha: l.fecha ? hhmmParaTexto(l.fecha) : null,
    }));
}

// ─── Lembrete (idempotência) ────────────────────────────────────────────────

/** Reivindica o dia alvo. true = este processo é o único que deve enviar (INSERT … ON CONFLICT DO NOTHING). */
export async function reivindicarLembrete(db: PrismaClient, iso: string): Promise<boolean> {
    const r = await db.lojaLembrete.createMany({ data: [{ data: isoParaDataUTC(iso) }], skipDuplicates: true });
    return r.count === 1;
}

/** Libera a reivindicação quando nada foi entregue, para o próximo ciclo tentar de novo. */
export async function liberarLembrete(db: PrismaClient, iso: string): Promise<void> {
    await db.lojaLembrete.deleteMany({ where: { data: isoParaDataUTC(iso) } });
}

/** Marcações entre duas datas (inclusive), só data/aberto/abre/fecha: expediente do responsável (R16). */
export async function marcacoesEntre(
    db: Pick<PrismaClient, 'lojaDiaEspecial'>,
    deIso: string,
    ateIso: string,
): Promise<MarcacaoDia[]> {
    const linhas = await db.lojaDiaEspecial.findMany({
        where: { data: { gte: isoParaDataUTC(deIso), lte: isoParaDataUTC(ateIso) } },
        select: { data: true, aberto: true, abre: true, fecha: true },
    });
    return linhas.map((l) => ({
        data: dataUTCParaIso(l.data),
        aberto: l.aberto,
        abre: l.abre ? hhmmParaTexto(l.abre) : null,
        fecha: l.fecha ? hhmmParaTexto(l.fecha) : null,
    }));
}
