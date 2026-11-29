import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ChevronLeft } from 'lucide-react';
import { createClient } from '@/lib/supabase/server';
import { prisma } from '@/lib/prisma';
import { listarDiasCore } from '@/lib/loja/dias-core';
import { agoraEmRecife, nomeDoDiaDaSemana, nomeDoFeriado } from '@/lib/whatsapp/agenda-loja';
import { DiasView, type ItemMarcado, type ItemPendente } from './dias-view';

export const dynamic = 'force-dynamic';

function maiuscula(s: string): string {
    return s.charAt(0).toUpperCase() + s.slice(1);
}

const diaMes = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

// Tela de dias da loja (GERENTE+): domingo e feriados marcados pela equipe. docs/PLANO-CALENDARIO-LOJA.md
export default async function DiasDaLojaPage() {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) redirect('/login');

    // Papel lido do banco (o proxy também barra, mas a página não confia só nele)
    const dbUser = await prisma.user.findUnique({ where: { id: user.id }, select: { ativo: true, role: true } });
    if (!dbUser || !dbUser.ativo || (dbUser.role !== 'GERENTE' && dbUser.role !== 'ADMIN' && dbUser.role !== 'SUPER_ADMIN')) {
        redirect('/hoje');
    }

    const agora = new Date();
    const { marcados, pendentes } = await listarDiasCore(prisma, agora);

    const itensMarcados: ItemMarcado[] = marcados.map((m) => ({
        data: m.data,
        diaMes: diaMes(m.data),
        semana: maiuscula(nomeDoDiaDaSemana(m.data)),
        feriado: nomeDoFeriado(m.data),
        aberto: m.aberto,
        abre: m.abre,
        fecha: m.fecha,
        observacao: m.observacao,
        por: m.por,
    }));
    const itensPendentes: ItemPendente[] = pendentes.map((p) => ({
        data: p.data,
        diaMes: diaMes(p.data),
        semana: maiuscula(nomeDoDiaDaSemana(p.data)),
        tipo: p.tipo,
        nome: p.nome,
    }));

    return (
        <div className="flex flex-col h-full bg-muted/20">
            <div className="px-4 pt-4 pb-3 border-b bg-card/80 backdrop-blur-sm sticky top-0 z-10 flex items-center gap-2">
                <Link href="/hoje" aria-label="Voltar para Hoje" className="p-1 -ml-1 rounded-full text-muted-foreground active:scale-95">
                    <ChevronLeft className="w-5 h-5" />
                </Link>
                <h1 className="text-lg font-semibold">Dias da loja</h1>
            </div>
            <div className="flex-1 overflow-y-auto pb-24">
                <DiasView hoje={agoraEmRecife(agora).iso} marcados={itensMarcados} pendentes={itensPendentes} />
            </div>
        </div>
    );
}
