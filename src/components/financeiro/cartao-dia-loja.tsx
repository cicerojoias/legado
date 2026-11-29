'use client';

import { useState, useTransition } from 'react';
import Link from 'next/link';
import { toast } from 'sonner';
import { ChevronRight, Clock, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { marcarDia } from '@/app/(protected)/dias-da-loja/actions';
import { mensagemDiaErro } from '@/lib/loja/dias-mensagens';

export type PendenteCartao = {
    data: string; // AAAA-MM-DD
    titulo: string; // "Domingo (06/12) vai abrir?"
    subtitulo: string;
    rotulo: string; // "Domingo 06/12" (para o aviso de sucesso)
};

// Cartão do /hoje: pergunta se a loja abre no próximo domingo/feriado (só quando falta marcar).
// "Não" marca fechado na hora; "Sim" pede o horário. Textos vêm prontos do servidor (sem Intl no cliente).
export function CartaoDiaLoja({ pendente }: { pendente: PendenteCartao }) {
    const [escolha, setEscolha] = useState<'sim' | null>(null);
    const [abre, setAbre] = useState('');
    const [fecha, setFecha] = useState('');
    const [salvando, startTransition] = useTransition();

    function enviar(aberto: boolean) {
        startTransition(async () => {
            const r = await marcarDia({
                data: pendente.data,
                aberto,
                abre: aberto ? abre : null,
                fecha: aberto ? fecha : null,
            });
            if (r.success) {
                toast.success(aberto ? `${pendente.rotulo}: aberto, marcado.` : `${pendente.rotulo}: fechado, marcado.`);
            } else {
                toast.error(mensagemDiaErro(r.code, r.message));
            }
        });
    }

    return (
        <div className="px-4 pt-3">
            <div className="rounded-2xl bg-card shadow-sm p-3 border border-[#C79A34]/60 space-y-3">
                <div className="flex items-center gap-3">
                    <div className="p-2.5 rounded-full shrink-0 bg-[#C79A34]/15 text-[#8a6a1c]">
                        <Clock className="w-5 h-5" />
                    </div>
                    <div className="flex-1 min-w-0">
                        <p className="text-sm font-semibold">{pendente.titulo}</p>
                        <p className="text-xs text-muted-foreground">{pendente.subtitulo}</p>
                    </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                    <Button
                        type="button"
                        variant={escolha === 'sim' ? 'default' : 'outline'}
                        className="h-10 rounded-xl font-semibold"
                        disabled={salvando}
                        aria-pressed={escolha === 'sim'}
                        onClick={() => setEscolha('sim')}
                    >
                        Sim
                    </Button>
                    <Button
                        type="button"
                        variant="outline"
                        className="h-10 rounded-xl font-semibold"
                        disabled={salvando}
                        onClick={() => enviar(false)}
                    >
                        Não
                    </Button>
                </div>

                {escolha === 'sim' && (
                    <div className="space-y-2">
                        <div className="flex items-center gap-2 text-sm text-muted-foreground">
                            <label htmlFor={`abre-${pendente.data}`}>De</label>
                            <Input id={`abre-${pendente.data}`} type="time" value={abre} onChange={(e) => setAbre(e.target.value)} className="h-10 rounded-xl" />
                            <label htmlFor={`fecha-${pendente.data}`}>até</label>
                            <Input id={`fecha-${pendente.data}`} type="time" value={fecha} onChange={(e) => setFecha(e.target.value)} className="h-10 rounded-xl" />
                        </div>
                        <Button
                            type="button"
                            className="w-full h-10 rounded-xl font-semibold"
                            disabled={salvando || !abre || !fecha}
                            onClick={() => enviar(true)}
                        >
                            {salvando ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Salvar'}
                        </Button>
                    </div>
                )}

                <Link
                    href="/dias-da-loja"
                    className="flex items-center justify-center gap-1 text-xs text-muted-foreground font-medium pt-0.5"
                >
                    Ver dias da loja <ChevronRight className="w-3.5 h-3.5" />
                </Link>
            </div>
        </div>
    );
}
