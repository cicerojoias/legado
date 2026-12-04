'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { mudarCotacao } from './actions';

/** "750", "750,50" ou "1.250,00" → centavos; null se não for um valor. */
function paraCentavos(texto: string): number | null {
    const t = texto.trim();
    if (!/^(\d{1,3}(\.\d{3})+|\d+)(,\d{1,2})?$/.test(t)) return null;
    return Math.round(Number(t.replace(/\./g, '').replace(',', '.')) * 100);
}

export function CotacaoForm({ baseId, valorCentavos }: { baseId: string | null; valorCentavos: number | null }) {
    const router = useRouter();
    const [valor, setValor] = useState(valorCentavos === null ? '' : (valorCentavos / 100).toFixed(2).replace('.', ','));
    const [pendente, iniciar] = useTransition();

    function salvar(e: React.FormEvent) {
        e.preventDefault();
        const centavos = paraCentavos(valor);
        if (centavos === null) {
            toast.error('Digite o valor assim: 750 ou 750,00');
            return;
        }
        iniciar(async () => {
            const r = await mudarCotacao({ valorCentavos: centavos, baseId });
            if (r.success) toast.success('Cotação atualizada');
            else if (r.code === 'CONFLITO_CONCORRENTE') toast.error('Outra pessoa mudou a cotação agora. Confira o novo valor.');
            else toast.error(r.message ?? 'Não foi possível salvar a cotação.');
            router.refresh();
        });
    }

    return (
        <form onSubmit={salvar} className="rounded-2xl border bg-card p-4 space-y-2">
            <label htmlFor="cotacao" className="text-sm font-medium">Cotação do ouro (R$ por grama)</label>
            <div className="flex gap-2">
                <Input id="cotacao" inputMode="decimal" value={valor} onChange={(e) => setValor(e.target.value)} maxLength={9} />
                <Button type="submit" disabled={pendente}>{pendente ? 'Salvando…' : 'Salvar'}</Button>
            </div>
            <p className="text-xs text-muted-foreground">Muda a tabela e o “a partir de” da IA na hora.</p>
        </form>
    );
}
