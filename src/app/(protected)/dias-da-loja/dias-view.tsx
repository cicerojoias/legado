'use client';

import { useState, useTransition } from 'react';
import { toast } from 'sonner';
import { Loader2, Pen, Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { exigeHorarioCompleto, hhmmParaTexto } from '@/lib/whatsapp/agenda-loja';
import { mensagemDiaErro } from '@/lib/loja/dias-mensagens';
import { apagarDia, marcarDia } from './actions';

export type ItemMarcado = {
    data: string;
    diaMes: string; // "06/12"
    semana: string; // "Domingo"
    feriado: string | null;
    aberto: boolean;
    abre: string | null; // "HH:MM"
    fecha: string | null;
    observacao: string | null;
    por: string;
};

export type ItemPendente = {
    data: string;
    diaMes: string;
    semana: string;
    tipo: 'domingo' | 'feriado';
    nome: string | null;
};

type Rascunho = { data: string; aberto: boolean; abre: string; fecha: string; observacao: string; edicao: boolean };

function descricaoHorario(i: ItemMarcado): string {
    if (!i.aberto) return 'Fechado';
    if (i.abre && i.fecha) return `${hhmmParaTexto(i.abre)} às ${hhmmParaTexto(i.fecha)}`;
    if (i.fecha) return `até ${hhmmParaTexto(i.fecha)}`;
    if (i.abre) return `a partir das ${hhmmParaTexto(i.abre)}`;
    return 'Aberto';
}

export function DiasView({ hoje, marcados, pendentes }: { hoje: string; marcados: ItemMarcado[]; pendentes: ItemPendente[] }) {
    const [rascunho, setRascunho] = useState<Rascunho | null>(null);
    const [confirmando, setConfirmando] = useState<string | null>(null);
    const [apagando, startApagar] = useTransition();

    const novo = (data = ''): Rascunho => ({ data, aberto: false, abre: '', fecha: '', observacao: '', edicao: false });

    function apagar(data: string) {
        startApagar(async () => {
            const r = await apagarDia({ data });
            setConfirmando(null);
            if (r.success) toast.success('Marcação apagada. O dia volta às regras padrão.');
            else toast.error(mensagemDiaErro(r.code, r.message));
        });
    }

    return (
        <div className="p-4 space-y-3">
            <Button type="button" className="w-full h-11 rounded-2xl font-semibold gap-2" onClick={() => setRascunho(novo())}>
                <Plus className="w-4 h-4" /> Marcar um dia
            </Button>

            <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground px-1 pt-1">Marcados pela equipe</p>
            {marcados.length === 0 && (
                <p className="text-sm text-muted-foreground px-1">Nenhum dia marcado. Sem marcação, a IA segue as regras padrão.</p>
            )}
            {marcados.map((m) => (
                <div key={m.data} className="bg-card shadow-sm rounded-2xl p-3 space-y-2">
                    <div className="flex items-center gap-3">
                        <div className="w-12 shrink-0 text-center">
                            <p className="text-base font-bold leading-none">{m.diaMes.slice(0, 2)}</p>
                            <p className="text-[10px] uppercase text-muted-foreground mt-1">/{m.diaMes.slice(3)}</p>
                        </div>
                        <div className="flex-1 min-w-0">
                            <p className="text-sm font-semibold truncate">{m.feriado ?? m.semana}</p>
                            <p className="text-xs text-muted-foreground truncate">
                                {m.feriado ? `${m.semana} · ` : ''}por {m.por}
                            </p>
                        </div>
                        <span className={`text-[11px] font-bold rounded-full px-2.5 py-1 whitespace-nowrap ${m.aberto ? 'bg-emerald-500/10 text-emerald-700' : 'bg-rose-500/10 text-rose-700'}`}>
                            {descricaoHorario(m)}
                        </span>
                    </div>
                    {m.observacao && <p className="text-xs text-muted-foreground px-1">{m.observacao}</p>}
                    <div className="flex items-center justify-end gap-2">
                        {confirmando === m.data ? (
                            <>
                                <span className="text-xs text-muted-foreground mr-auto pl-1">Apagar esta marcação?</span>
                                <Button type="button" variant="outline" size="sm" className="rounded-xl" onClick={() => setConfirmando(null)} disabled={apagando}>Não</Button>
                                <Button type="button" variant="destructive" size="sm" className="rounded-xl" onClick={() => apagar(m.data)} disabled={apagando}>
                                    {apagando ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : 'Apagar'}
                                </Button>
                            </>
                        ) : (
                            <>
                                <Button
                                    type="button" variant="outline" size="sm" className="rounded-xl gap-1.5"
                                    onClick={() => setRascunho({
                                        data: m.data, aberto: m.aberto, abre: m.abre ?? '', fecha: m.fecha ?? '',
                                        observacao: m.observacao ?? '', edicao: true,
                                    })}
                                >
                                    <Pen className="w-3.5 h-3.5" /> Editar
                                </Button>
                                <Button type="button" variant="outline" size="sm" className="rounded-xl gap-1.5" onClick={() => setConfirmando(m.data)}>
                                    <Trash2 className="w-3.5 h-3.5" /> Apagar
                                </Button>
                            </>
                        )}
                    </div>
                </div>
            ))}

            {pendentes.length > 0 && (
                <>
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground px-1 pt-2">Ainda sem marcação</p>
                    {pendentes.map((p) => (
                        <div key={p.data} className="bg-card shadow-sm rounded-2xl p-3 flex items-center gap-3">
                            <div className="w-12 shrink-0 text-center">
                                <p className="text-base font-bold leading-none">{p.diaMes.slice(0, 2)}</p>
                                <p className="text-[10px] uppercase text-muted-foreground mt-1">/{p.diaMes.slice(3)}</p>
                            </div>
                            <div className="flex-1 min-w-0">
                                <p className="text-sm font-semibold truncate">{p.tipo === 'feriado' ? p.nome : p.semana}</p>
                                <p className="text-xs text-muted-foreground truncate">
                                    {p.tipo === 'feriado' ? 'Sem marcação, a IA diz que fecha' : 'Sem marcação, a IA confirma com a equipe'}
                                </p>
                            </div>
                            <Button type="button" variant="outline" size="sm" className="rounded-xl" onClick={() => setRascunho(novo(p.data))}>
                                Marcar
                            </Button>
                        </div>
                    ))}
                </>
            )}

            <Dialog open={rascunho !== null} onOpenChange={(o) => { if (!o) setRascunho(null); }}>
                <DialogContent className="max-h-[90vh] overflow-y-auto" showCloseButton={false}>
                    {rascunho && <Formulario key={`${rascunho.data}-${rascunho.edicao}`} inicial={rascunho} hoje={hoje} onClose={() => setRascunho(null)} />}
                </DialogContent>
            </Dialog>
        </div>
    );
}

function Formulario({ inicial, hoje, onClose }: { inicial: Rascunho; hoje: string; onClose: () => void }) {
    const [data, setData] = useState(inicial.data);
    const [aberto, setAberto] = useState(inicial.aberto);
    const [abre, setAbre] = useState(inicial.abre);
    const [fecha, setFecha] = useState(inicial.fecha);
    const [observacao, setObservacao] = useState(inicial.observacao);
    const [salvando, startTransition] = useTransition();

    const completo = /^\d{4}-\d{2}-\d{2}$/.test(data) && exigeHorarioCompleto(data);
    const rotuloAberto = completo ? 'Aberto' : 'Horário diferente';
    const pronto = /^\d{4}-\d{2}-\d{2}$/.test(data) && (!aberto || (completo ? !!abre && !!fecha : !!abre || !!fecha));

    function salvar() {
        startTransition(async () => {
            const r = await marcarDia({
                data, aberto,
                abre: aberto ? abre : null,
                fecha: aberto ? fecha : null,
                observacao,
            });
            if (r.success) {
                toast.success('Dia marcado. A IA já usa essa informação.');
                onClose();
            } else {
                toast.error(mensagemDiaErro(r.code, r.message));
            }
        });
    }

    return (
        <>
            <DialogHeader className="text-left">
                <DialogTitle>{inicial.edicao ? 'Editar dia' : 'Marcar um dia'}</DialogTitle>
                <DialogDescription>O que você marcar vale mais que as regras padrão da IA.</DialogDescription>
            </DialogHeader>

            <div className="space-y-4">
                <div className="space-y-1.5">
                    <Label htmlFor="dia-data">Dia</Label>
                    <Input id="dia-data" type="date" value={data} min={hoje} disabled={inicial.edicao} onChange={(e) => setData(e.target.value)} className="h-11 rounded-xl" />
                </div>

                <div className="grid grid-cols-2 gap-2">
                    <Button type="button" variant={aberto ? 'outline' : 'default'} className="h-10 rounded-xl font-semibold" aria-pressed={!aberto} onClick={() => setAberto(false)}>
                        Fechado
                    </Button>
                    <Button type="button" variant={aberto ? 'default' : 'outline'} className="h-10 rounded-xl font-semibold" aria-pressed={aberto} onClick={() => setAberto(true)}>
                        {rotuloAberto}
                    </Button>
                </div>

                {aberto && (
                    <div className="space-y-1.5">
                        <div className="flex items-center gap-2 text-sm text-muted-foreground">
                            <Label htmlFor="dia-abre">De</Label>
                            <Input id="dia-abre" type="time" value={abre} onChange={(e) => setAbre(e.target.value)} className="h-10 rounded-xl" />
                            <Label htmlFor="dia-fecha">até</Label>
                            <Input id="dia-fecha" type="time" value={fecha} onChange={(e) => setFecha(e.target.value)} className="h-10 rounded-xl" />
                        </div>
                        {!completo && <p className="text-xs text-muted-foreground">Em dia comum, preencha só o que muda. Ex.: só o &quot;até&quot; para fechar mais cedo.</p>}
                    </div>
                )}

                <div className="space-y-1.5">
                    <Label htmlFor="dia-obs">Observação <span className="text-muted-foreground font-normal">(opcional, só a equipe vê)</span></Label>
                    <Input id="dia-obs" value={observacao} maxLength={200} onChange={(e) => setObservacao(e.target.value)} placeholder="Ex.: fecha mais cedo" className="h-11 rounded-xl" />
                </div>

                <div className="grid grid-cols-2 gap-2 pt-1">
                    <Button type="button" variant="outline" className="h-11 rounded-xl font-semibold" onClick={onClose} disabled={salvando}>Cancelar</Button>
                    <Button type="button" className="h-11 rounded-xl font-semibold" onClick={salvar} disabled={salvando || !pronto}>
                        {salvando ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Salvar'}
                    </Button>
                </div>
            </div>
        </>
    );
}
