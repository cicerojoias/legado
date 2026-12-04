import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ChevronLeft } from 'lucide-react';
import { createClient } from '@/lib/supabase/server';
import { prisma } from '@/lib/prisma';
import { cotacaoAtual } from '@/lib/aliancas/cotacao';
import { montarTabela } from '@/lib/aliancas/tabela';
import { AliancasTabela } from '@/components/aliancas-tabela';
import { CotacaoForm } from './cotacao-form';

export const dynamic = 'force-dynamic';

export default async function TabelaAliancasPage() {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) redirect('/login');
    const dbUser = await prisma.user.findUnique({ where: { id: user.id }, select: { ativo: true, role: true } });
    if (!dbUser?.ativo) redirect('/hoje');

    const c = await cotacaoAtual(prisma);
    const admin = dbUser.role === 'ADMIN' || dbUser.role === 'SUPER_ADMIN';
    const atualizada = c
        ? new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Recife', dateStyle: 'short', timeStyle: 'short' }).format(c.em)
        : null;

    return (
        <div className="flex flex-col h-full bg-muted/20">
            <div className="px-4 pt-4 pb-3 border-b bg-card/80 backdrop-blur-sm sticky top-0 z-10 flex items-center gap-2">
                <Link href="/hoje" aria-label="Voltar para Hoje" className="p-1 -ml-1 rounded-full text-muted-foreground active:scale-95">
                    <ChevronLeft className="w-5 h-5" />
                </Link>
                <div>
                    <h1 className="text-lg font-semibold">Tabela de alianças</h1>
                    {atualizada && <p className="text-xs text-muted-foreground">Cotação mudada em {atualizada}{c?.por ? ` por ${c.por}` : ''}</p>}
                </div>
            </div>
            <div className="flex-1 overflow-y-auto p-4 pb-28 space-y-4 w-full max-w-4xl mx-auto">
                {admin && <CotacaoForm key={c?.id ?? 'nova'} baseId={c?.id ?? null} valorCentavos={c?.valorCentavos ?? null} />}
                {c ? <AliancasTabela tabela={montarTabela(c.valorCentavos)} /> : <p className="text-sm text-muted-foreground">Cotação ainda não definida.</p>}
            </div>
        </div>
    );
}
