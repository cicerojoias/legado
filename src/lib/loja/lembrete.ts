// Lembrete no celular: "domingo/feriado vai abrir?" — docs/PLANO-CALENDARIO-LOJA.md (C2, C11).
// Chamado pelo cron do GitHub Actions a cada 5 min (via /api/cron/daily-summary).
// A partir das 10h de Recife, para cada domingo/feriado nos próximos 2 dias SEM marcação, envia um
// único push. Idempotência: o dia alvo é reivindicado em loja_lembretes (INSERT … ON CONFLICT DO NOTHING);
// só quem inseriu envia. Se nada for entregue, a reivindicação é liberada e o próximo ciclo tenta de novo.
//
// Destinatários controlados por LOJA_LEMBRETE_DESTINOS (Vercel): vazio/ausente = desligado;
// "todos" = todo GERENTE+ ativo com push inscrito; ou ids de usuário separados por vírgula (teste).

import type { PrismaClient } from '@prisma/client';
import { sendPush } from '@/lib/whatsapp/push-client';
import { agoraEmRecife, diasParaLembrar, nomeDoDiaDaSemana, type DiaPendente } from '@/lib/whatsapp/agenda-loja';
import { pendentesDoCartao, liberarLembrete, reivindicarLembrete } from '@/lib/loja/dias-core';

export const HORA_DO_LEMBRETE = 10;

export type ResultadoLembrete = { estado: 'desligado' | 'cedo' | 'ok'; enviados: number; falhas: number; dias: string[] };

function maiuscula(s: string): string {
    return s.charAt(0).toUpperCase() + s.slice(1);
}

/** Texto do push. Não leva horário nenhum: só pergunta. */
export function textoDoLembrete(p: DiaPendente): { title: string; body: string } {
    const dm = `${p.data.slice(8, 10)}/${p.data.slice(5, 7)}`;
    if (p.tipo === 'domingo') {
        return {
            title: `Domingo (${dm}) vai abrir?`,
            body: 'Responda no app para a IA avisar os clientes certo. Sem resposta, ela diz que vai confirmar com a equipe.',
        };
    }
    return {
        title: `${maiuscula(nomeDoDiaDaSemana(p.data))} (${dm}) é feriado. Vai abrir?`,
        body: `${p.nome}. Sem resposta, a IA diz que a loja fecha.`,
    };
}

function destinosConfigurados(): { modo: 'desligado' } | { modo: 'todos' } | { modo: 'ids'; ids: string[] } {
    const bruto = (process.env.LOJA_LEMBRETE_DESTINOS ?? '').trim();
    if (!bruto) return { modo: 'desligado' };
    if (bruto.toLowerCase() === 'todos') return { modo: 'todos' };
    const ids = bruto.split(',').map((s) => s.trim()).filter(Boolean);
    return ids.length ? { modo: 'ids', ids } : { modo: 'desligado' };
}

export async function dispatchLembreteDiasLoja(db: PrismaClient, now: Date = new Date()): Promise<ResultadoLembrete> {
    const vazio = (estado: ResultadoLembrete['estado']): ResultadoLembrete => ({ estado, enviados: 0, falhas: 0, dias: [] });

    const destinos = destinosConfigurados();
    if (destinos.modo === 'desligado') return vazio('desligado');
    if (agoraEmRecife(now).hora < HORA_DO_LEMBRETE) return vazio('cedo');

    // Só os dias cuja hora de avisar chegou (véspera; antes de segunda, o sábado): não adianta para sexta.
    const pendentes = diasParaLembrar(now, await pendentesDoCartao(db, now));
    const resultado: ResultadoLembrete = { estado: 'ok', enviados: 0, falhas: 0, dias: [] };
    if (pendentes.length === 0) return resultado;

    const usuarioFiltro =
        destinos.modo === 'ids'
            ? { id: { in: destinos.ids } }
            : {};

    for (const p of pendentes) {
        if (!(await reivindicarLembrete(db, p.data))) continue; // outro ciclo já cuidou deste dia

        try {
            const subs = await db.waPushSubscription.findMany({
                where: { user: { ativo: true, role: { in: ['GERENTE', 'ADMIN', 'SUPER_ADMIN'] }, ...usuarioFiltro } },
                select: { endpoint: true, p256dh: true, auth: true },
            });
            if (subs.length === 0) {
                await liberarLembrete(db, p.data);
                continue;
            }

            const { title, body } = textoDoLembrete(p);
            const payload = {
                title,
                body,
                icon: '/icon-192.png',
                badge: '/notification-badge-v2.png',
                type: 'loja-dia',
                dia: p.data,
                url: '/hoje',
                unreadCount: 0,
            };
            const res = await Promise.allSettled(subs.map((s) => sendPush(s.endpoint, s.p256dh, s.auth, payload)));
            const ok = res.filter((r) => r.status === 'fulfilled').length;
            const falhou = res.length - ok;
            resultado.falhas += falhou;

            if (ok === 0) {
                await liberarLembrete(db, p.data); // nada entregue: tenta no próximo ciclo
                continue;
            }
            resultado.enviados += ok;
            resultado.dias.push(p.data);
            await db.log.create({
                data: { acao: 'LOJA_LEMBRETE_ENVIADO', detalhe: JSON.stringify({ data: p.data, tipo: p.tipo, dispositivos: ok }) },
            });
        } catch (e) {
            await liberarLembrete(db, p.data).catch(() => {});
            console.error('[lembrete-loja] falha ao enviar; liberado para nova tentativa', e);
            resultado.falhas += 1;
        }
    }
    return resultado;
}
