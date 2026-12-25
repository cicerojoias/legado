'use client';

import { useState, useCallback, useEffect, useRef } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import dynamic from 'next/dynamic';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Plus, Loader2, ArrowDownLeft, ArrowUpRight, QrCode } from 'lucide-react';

import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
    DialogTrigger,
} from '@/components/ui/dialog';
import {
    Form,
    FormControl,
    FormField,
    FormItem,
    FormLabel,
    FormMessage,
} from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import {
    METODOS_ENTRADA,
    METODOS_SAIDA,
    METODO_LABELS,
} from '@/lib/financeiro/metodos-pgto';

import { createLancamento } from '@/app/(protected)/hoje/actions';
import { gerarQrAction } from '@/app/(protected)/hoje/pix-actions';
import type { QrTela } from '@/lib/pix/balcao';
import { criarCompra, listarCartoes } from '@/app/(protected)/lancamentos/compras-actions';
import { usePermissions } from '@/hooks/use-permissions';
import { CATEGORIA_LABELS, CATEGORIAS_ENTRADA, CATEGORIAS_SAIDA } from '@/lib/financeiro/categorias';
import { formatCurrency, parseBRLtoNumber } from '@/lib/financeiro/moeda';
import { mensagemCompraErro } from '@/lib/financeiro/compras-mensagens';
import { reaisParaCentavos } from '@/lib/financeiro/parcelas';
import type { CartaoInfo } from './a-pagar-tipos';
import {
    CompraCartaoCampos,
    cartaoEscolhido,
    estadoInicialCompra,
    previaParcelas,
    type CompraCartaoEstado,
} from './compra-cartao-campos';

// QR Pix do balcão: só carrega quando alguém cobra
const QrPixTela = dynamic(() => import('./qr-pix').then((m) => m.QrPixTela), { ssr: false });

// Opção extra da saída, só para ADMIN+: compra no cartão de crédito parcelada (vira previsões em A pagar)
const METODO_CARTAO = 'CARTAO_CREDITO';

// ─── Schema ─────────────────────────────────────────────────────────────────
const lancamentoSchema = z.object({
    tipo: z.enum(['ENTRADA', 'SAIDA']),
    valor: z.string()
        .min(1, 'Informe o valor')
        .refine((val) => {
            const num = parseFloat(parseBRLtoNumber(val));
            return !isNaN(num) && num > 0;
        }, 'O valor deve ser maior que zero'),
    descricao: z.string().max(200, 'Máximo 200 caracteres').optional(),
    categoria: z.string().optional(),
    metodo_pgto: z.string().optional(),
    loja: z.string().optional(),
    observacao: z.string().optional(),
    data_ref: z.string().optional(),
});

type FormValues = z.infer<typeof lancamentoSchema>;

const DESC_MAX = 200;

export function LancamentoModal({
    canSelectLoja = false,
    defaultLoja,
    children,
}: {
    canSelectLoja?: boolean;
    defaultLoja?: 'JOAO_PESSOA' | 'SANTA_RITA';
    children?: React.ReactNode;
}) {
    const [open, setOpen] = useState(false);
    const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
    const [focusTrigger, setFocusTrigger] = useState(0);
    const valorInputRef = useRef<HTMLInputElement>(null);
    const searchParams = useSearchParams();
    const router = useRouter();
    const tzOffset = -3 * 60 * 60 * 1000;
    const brazilDate = new Date(Date.now() + tzOffset).toISOString().split('T')[0];
    const currentDate = searchParams.get('date') ?? brazilDate;

    const form = useForm<FormValues>({
        resolver: zodResolver(lancamentoSchema),
        defaultValues: {
            tipo: 'ENTRADA',
            valor: '0,00',
            descricao: '',
            categoria: 'CONSERTO',
            metodo_pgto: 'PIX',
            loja: defaultLoja ?? 'SANTA_RITA',
            observacao: '',
        },
    });

    // Foca e seleciona o input de valor após submit bem-sucedido
    useEffect(() => {
        if (focusTrigger === 0) return;
        valorInputRef.current?.focus();
        valorInputRef.current?.select();
    }, [focusTrigger]);

    // Sincroniza o campo loja quando defaultLoja muda OU quando o modal abre.
    // Race condition: usePermissions carrega async — se o modal abrir antes de terminar,
    // a condição !open impedia a atualização. O ref rastreia a transição de abertura.
    const prevOpenRef = useRef(false);
    useEffect(() => {
        const justOpened = open && !prevOpenRef.current;
        prevOpenRef.current = open;
        if (defaultLoja && (!open || justOpened)) {
            form.setValue('loja', defaultLoja);
        }
    }, [open, defaultLoja, form]);

    const { isAdmin, pixBalcao } = usePermissions();
    const isEntrada = form.watch('tipo') === 'ENTRADA';
    const descricaoValue = form.watch('descricao') ?? '';
    const valorValue = form.watch('valor');
    const modoCartao = !isEntrada && isAdmin && form.watch('metodo_pgto') === METODO_CARTAO;
    const metodosDisponiveis: readonly string[] = isEntrada
        ? METODOS_ENTRADA
        : isAdmin ? [...METODOS_SAIDA, METODO_CARTAO] : METODOS_SAIDA;
    const categoriasDisponiveis = isEntrada ? CATEGORIAS_ENTRADA : CATEGORIAS_SAIDA;

    // Campos da compra no cartão + cartões já usados (carregados só quando essa opção é escolhida)
    const [compra, setCompra] = useState<CompraCartaoEstado>(estadoInicialCompra);
    const [cartoes, setCartoes] = useState<CartaoInfo[] | null>(null);
    useEffect(() => {
        if (!modoCartao || cartoes !== null) return;
        let vivo = true;
        listarCartoes()
            .then((r) => { if (vivo) setCartoes(r.success ? r.cartoes : []); })
            .catch(() => { if (vivo) setCartoes([]); });
        return () => { vivo = false; };
    }, [modoCartao, cartoes]);

    useEffect(() => {
        form.setValue('categoria', isEntrada ? 'CONSERTO' : 'DESPESA_FIXA');
    }, [isEntrada, form]);

    // Entrada + PIX: cobrar com QR Code na hora. O lançamento entra sozinho quando o pagamento é confirmado.
    const podeCobrarQr = pixBalcao && isEntrada && form.watch('metodo_pgto') === 'PIX';
    const [qr, setQr] = useState<QrTela | null>(null);
    const [gerandoQr, setGerandoQr] = useState(false);
    // Mesmo pedido, mesmo ID: tocar de novo depois de uma demora não cria outra cobrança
    const pedidoQr = useRef<string | null>(null);
    // Fechar, limpar ou mudar qualquer campo é outro pedido. Este formulário fica vivo entre um cliente e outro:
    // com o ID antigo, o próximo veria a cobrança de quem já pagou.
    const [tipoQr, categoriaQr, metodoQr] = form.watch(['tipo', 'categoria', 'metodo_pgto']);
    useEffect(() => { pedidoQr.current = null; }, [open, valorValue, descricaoValue, tipoQr, categoriaQr, metodoQr]);
    const limparFormulario = () => form.reset({
        tipo: 'ENTRADA', valor: '0,00', descricao: '', categoria: 'CONSERTO',
        metodo_pgto: 'PIX', loja: defaultLoja ?? '', observacao: '',
    });

    const cobrarComQr = async (values: FormValues) => {
        if (gerandoQr) return;
        setFeedback(null);
        const pedido = {
            valorCentavos: reaisParaCentavos(parseBRLtoNumber(values.valor)) ?? 0,
            descricao: values.descricao?.trim() ?? '',
            categoria: values.categoria || null,
        };
        const id = pedidoQr.current ??= crypto.randomUUID();
        setGerandoQr(true);
        try {
            const r = await gerarQrAction({ id, ...pedido });
            // Fechou ou mudou antes da resposta: não abre sobre o próximo cliente. O aviso fica em Hoje.
            if (pedidoQr.current !== id) { router.refresh(); return; }
            if (!r.success) {
                if (r.code !== 'INCERTO') pedidoQr.current = null;
                const { MENSAGEM_ERRO_QR } = await import('./qr-pix');
                setFeedback({ type: 'error', message: MENSAGEM_ERRO_QR[r.code] });
                return;
            }
            pedidoQr.current = null;
            setQr(r.qr);
            setOpen(false);
        } catch {
            if (pedidoQr.current === id) setFeedback({ type: 'error', message: 'Sem conexão. Toque de novo para tentar.' });
        } finally {
            setGerandoQr(false);
        }
    };

    const handleValorChange = useCallback((e: React.ChangeEvent<HTMLInputElement>, onChange: (value: string) => void) => {
        const formatted = formatCurrency(e.target.value);
        onChange(formatted);
    }, []);

    // Saída no cartão de crédito parcelado: cria a compra e as parcelas em A pagar (não é saída realizada ainda)
    const registrarCompra = async (values: FormValues) => {
        const cartao = cartaoEscolhido(compra, cartoes ?? []);
        if (!values.descricao?.trim()) throw new Error('Informe a descrição da compra.');
        if (cartao.titular.length < 2) throw new Error('Informe o titular do cartão.');
        if (!previaParcelas(reaisParaCentavos(parseBRLtoNumber(values.valor)), compra)) {
            throw new Error('Confira o valor total, as parcelas e o primeiro vencimento.');
        }
        const r = await criarCompra({
            descricao: values.descricao,
            categoria: values.categoria ?? null,
            loja: values.loja === 'JOAO_PESSOA' || values.loja === 'SANTA_RITA' ? values.loja : null,
            valor_total: parseBRLtoNumber(values.valor),
            qtd_parcelas: Number(compra.qtd),
            primeiro_vencimento: compra.primeiro,
            cartao_titular: cartao.titular,
            cartao_banco: cartao.banco,
            cartao_bandeira: cartao.bandeira,
            observacao: null,
        });
        if (!r.success) throw new Error(mensagemCompraErro(r));
        setCartoes(null); // o cartão novo passa a aparecer na lista da próxima vez
        setCompra(estadoInicialCompra());
        const n = Number(compra.qtd);
        setFeedback({
            type: 'success',
            message: `Compra registrada: ${n} ${n === 1 ? 'parcela agendada' : 'parcelas agendadas'} em Lançamentos → A pagar.`,
        });
        form.reset({
            tipo: 'ENTRADA', valor: '0,00', descricao: '', categoria: 'CONSERTO',
            metodo_pgto: 'PIX', loja: defaultLoja ?? '', observacao: '',
        });
        setFocusTrigger((x) => x + 1);
    };

    const onSubmit = async (values: FormValues) => {
        setFeedback(null);

        if (!isEntrada && isAdmin && values.metodo_pgto === METODO_CARTAO) {
            try {
                await registrarCompra(values);
            } catch (err) {
                setFeedback({ type: 'error', message: err instanceof Error ? err.message : 'Erro ao registrar' });
            }
            return;
        }

        const formData = new FormData();

        // Converte valor BRL para formato numérico
        const valorNumerico = parseBRLtoNumber(values.valor);
        formData.append('tipo', values.tipo);
        formData.append('valor', valorNumerico);
        if (values.descricao) formData.append('descricao', values.descricao);
        if (values.categoria) formData.append('categoria', values.categoria);
        if (values.metodo_pgto) formData.append('metodo_pgto', values.metodo_pgto);
        if (values.loja) formData.append('loja', values.loja);
        if (values.observacao) formData.append('observacao', values.observacao);
        formData.set('data_ref', currentDate);

        try {
            const result = await createLancamento(formData);

            if (result.error) {
                throw new Error(result.error);
            }

            setFeedback({
                type: 'success',
                message: 'Lançamento registrado. Você pode lançar o próximo agora.',
            });
            form.reset({
                tipo: 'ENTRADA',
                valor: '0,00',
                descricao: '',
                categoria: 'CONSERTO',
                metodo_pgto: 'PIX',
                loja: defaultLoja ?? '',
                observacao: '',
            });

            setFocusTrigger((n) => n + 1);
        } catch (err) {
            setFeedback({
                type: 'error',
                message: err instanceof Error ? err.message : 'Erro ao registrar',
            });
        }
    };

    return (
        <>
        <Dialog
            open={open}
            onOpenChange={(nextOpen) => {
                setOpen(nextOpen);
                if (!nextOpen) setFeedback(null);
            }}
        >
            <DialogTrigger asChild>
                {children ? children : (
                    <div className="flex flex-col items-center justify-center cursor-pointer active:scale-95 transition-all text-primary hover:text-primary/80">
                        <div className="bg-primary text-primary-foreground p-2 rounded-full shadow-md shadow-primary/20 mb-1">
                            <Plus className="w-5 h-5" />
                        </div>
                        <span className="text-[10px] font-medium leading-none font-bold">Registrar</span>
                    </div>
                )}
            </DialogTrigger>
            <DialogContent className="max-h-[90vh] p-0 overflow-hidden gap-0" showCloseButton={false} onInteractOutside={(e) => e.preventDefault()}>
                {/* Header verde escuro */}
                <div className="bg-primary px-6 py-5 relative">
                    <button
                        type="button"
                        onClick={() => setOpen(false)}
                        className="absolute top-4 right-4 text-primary-foreground/70 hover:text-primary-foreground transition-colors"
                        aria-label="Fechar"
                    >
                        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <line x1="18" y1="6" x2="6" y2="18" />
                            <line x1="6" y1="6" x2="18" y2="18" />
                        </svg>
                    </button>
                    <DialogHeader className="px-0 text-left">
                        <DialogTitle className="text-primary-foreground text-lg">
                            Novo Lançamento
                        </DialogTitle>
                        <DialogDescription className="text-primary-foreground/60 text-sm">
                            Preencha os dados da transação.
                        </DialogDescription>
                    </DialogHeader>
                </div>

                {feedback && (
                    <div
                        role={feedback.type === 'error' ? 'alert' : 'status'}
                        aria-live="polite"
                        className={`mx-6 mt-4 rounded-2xl border px-4 py-3 text-sm font-medium ${
                            feedback.type === 'success'
                                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                                : 'border-rose-200 bg-rose-50 text-rose-800'
                        }`}
                    >
                        {feedback.message}
                    </div>
                )}

                {/* Form body */}
                <div className="px-6 py-5 overflow-y-auto max-h-[calc(90vh-100px)]">
                    <Form {...form}>
                        <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-5">
                            {/* Toggle Tipo */}
                            <div className="grid grid-cols-2 gap-2 bg-muted/60 p-1.5 rounded-xl">
                                <button
                                    type="button"
                                    className={`flex items-center justify-center gap-2 py-2.5 rounded-lg text-sm font-semibold transition-all ${
                                        isEntrada
                                            ? 'bg-emerald-600 text-white shadow-sm'
                                            : 'text-muted-foreground hover:text-foreground'
                                    }`}
                                    onClick={() => {
                                        form.setValue('tipo', 'ENTRADA');
                                        // "Crédito parcelado" só existe em saída
                                        if (form.getValues('metodo_pgto') === METODO_CARTAO) form.setValue('metodo_pgto', 'PIX');
                                    }}
                                >
                                    <ArrowUpRight className="w-4 h-4" />
                                    Entrada
                                </button>
                                <button
                                    type="button"
                                    className={`flex items-center justify-center gap-2 py-2.5 rounded-lg text-sm font-semibold transition-all ${
                                        !isEntrada
                                            ? 'bg-rose-500 text-white shadow-sm'
                                            : 'text-muted-foreground hover:text-foreground'
                                    }`}
                                    onClick={() => {
                                        form.setValue('tipo', 'SAIDA');
                                        const atual = form.getValues('metodo_pgto');
                                        const permitido = METODOS_SAIDA.includes(atual as typeof METODOS_SAIDA[number]) || (isAdmin && atual === METODO_CARTAO);
                                        if (!permitido) {
                                            form.setValue('metodo_pgto', 'PIX');
                                        }
                                    }}
                                >
                                    <ArrowDownLeft className="w-4 h-4 -scale-x-100" />
                                    Saída
                                </button>
                            </div>

                            {/* Valor */}
                            <FormField
                                control={form.control}
                                name="valor"
                                render={({ field }) => (
                                    <FormItem>
                                        <FormLabel>
                                            {modoCartao ? 'Valor total da compra (R$)' : 'Valor (R$)'} <span className="text-rose-500">*</span>
                                        </FormLabel>
                                        <FormControl>
                                            <div className="relative">
                                                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground text-sm font-medium">
                                                    R$
                                                </span>
                                                <Input
                                                    inputMode="decimal"
                                                    placeholder="0,00"
                                                    className="pl-10 text-lg font-semibold h-12"
                                                    value={field.value}
                                                    onChange={(e) => handleValorChange(e, field.onChange)}
                                                    onBlur={field.onBlur}
                                                    name={field.name}
                                                    ref={(el) => {
                                                        field.ref(el);
                                                        (valorInputRef as React.MutableRefObject<HTMLInputElement | null>).current = el;
                                                    }}
                                                />
                                            </div>
                                        </FormControl>
                                        <FormMessage />
                                    </FormItem>
                                )}
                            />

                            {/* Descrição */}
                            <FormField
                                control={form.control}
                                name="descricao"
                                render={({ field }) => (
                                    <FormItem>
                                        <div className="flex items-center justify-between">
                                            <FormLabel>{modoCartao ? <>O que foi comprado? <span className="text-rose-500">*</span></> : 'Descrição'}</FormLabel>
                                            <span className={`text-xs ${descricaoValue.length > DESC_MAX ? 'text-rose-500 font-medium' : 'text-muted-foreground'}`}>
                                                {descricaoValue.length}/{DESC_MAX}
                                            </span>
                                        </div>
                                        <FormControl>
                                            <Input placeholder="Venda de aliança, conserto..." {...field} />
                                        </FormControl>
                                        <FormMessage />
                                    </FormItem>
                                )}
                            />

                            {/* Pagamento + Categoria */}
                            <div className="grid grid-cols-2 gap-4">
                                <FormField
                                    control={form.control}
                                    name="metodo_pgto"
                                    render={({ field }) => (
                                        <FormItem>
                                            <FormLabel>Pagamento</FormLabel>
                                            <Select onValueChange={field.onChange} value={field.value}>
                                                <FormControl>
                                                    <SelectTrigger>
                                                        <SelectValue placeholder="Selecione..." />
                                                    </SelectTrigger>
                                                </FormControl>
                                                <SelectContent>
                                                    {metodosDisponiveis.map((m) => (
                                                        <SelectItem key={m} value={m}>
                                                            {m === METODO_CARTAO ? 'Crédito parcelado' : (METODO_LABELS[m] ?? m)}
                                                        </SelectItem>
                                                    ))}
                                                </SelectContent>
                                            </Select>
                                            <FormMessage />
                                        </FormItem>
                                    )}
                                />

                                <FormField
                                    control={form.control}
                                    name="categoria"
                                    render={({ field }) => (
                                        <FormItem>
                                            <FormLabel>Categoria</FormLabel>
                                            <Select onValueChange={field.onChange} value={field.value}>
                                                <FormControl>
                                                    <SelectTrigger>
                                                        <SelectValue placeholder="Opcional" />
                                                    </SelectTrigger>
                                                </FormControl>
                                                <SelectContent>
                                                    {categoriasDisponiveis.map((c) => (
                                                        <SelectItem key={c} value={c}>
                                                            {CATEGORIA_LABELS[c] ?? c}
                                                        </SelectItem>
                                                    ))}
                                                </SelectContent>
                                            </Select>
                                            <FormMessage />
                                        </FormItem>
                                    )}
                                />
                            </div>

                            {/* Loja */}
                            {canSelectLoja && (
                                <FormField
                                    control={form.control}
                                    name="loja"
                                    render={({ field }) => (
                                        <FormItem>
                                            <FormLabel>
                                                Loja <span className="text-rose-500">*</span>
                                            </FormLabel>
                                            <Select
                                                onValueChange={field.onChange}
                                                value={field.value}
                                            >
                                                <FormControl>
                                                    <SelectTrigger>
                                                        <SelectValue placeholder="Selecione a loja..." />
                                                    </SelectTrigger>
                                                </FormControl>
                                                <SelectContent>
                                                    <SelectItem value="JOAO_PESSOA">João Pessoa</SelectItem>
                                                    <SelectItem value="SANTA_RITA">Santa Rita</SelectItem>
                                                </SelectContent>
                                            </Select>
                                            <FormMessage />
                                        </FormItem>
                                    )}
                                />
                            )}

                            {/* Compra no cartão de crédito (só ADMIN+): parcelas, vencimento, cartão e prévia */}
                            {modoCartao && (
                                <CompraCartaoCampos
                                    estado={compra}
                                    onChange={(patch) => setCompra((c) => ({ ...c, ...patch }))}
                                    cartoes={cartoes}
                                    totalCentavos={reaisParaCentavos(parseBRLtoNumber(valorValue))}
                                />
                            )}

                            {podeCobrarQr && (
                                <Button
                                    type="button"
                                    className="w-full mt-2 h-14 rounded-2xl text-base font-bold active:scale-95 transition-all"
                                    disabled={gerandoQr || form.formState.isSubmitting}
                                    onClick={form.handleSubmit(cobrarComQr)}
                                >
                                    {gerandoQr ? <Loader2 className="w-5 h-5 animate-spin" /> : <><QrCode className="w-5 h-5" /> Cobrar com QR Code</>}
                                </Button>
                            )}

                            {/* Submit */}
                            <Button
                                type="submit"
                                variant={podeCobrarQr ? 'outline' : 'default'}
                                className={`w-full py-6 rounded-2xl font-bold active:scale-95 transition-all ${podeCobrarQr ? 'bg-card' : 'mt-2 bg-primary hover:bg-primary/90 text-primary-foreground'}`}
                                disabled={gerandoQr || form.formState.isSubmitting}
                            >
                                {form.formState.isSubmitting ? (
                                    <Loader2 className="w-5 h-5 animate-spin" />
                                ) : modoCartao ? (
                                    `Agendar ${compra.qtd} ${Number(compra.qtd) === 1 ? 'parcela' : 'parcelas'}`
                                ) : podeCobrarQr ? (
                                    'Já recebi, só registrar'
                                ) : (
                                    'Confirmar Lançamento'
                                )}
                            </Button>
                        </form>
                    </Form>
                </div>
            </DialogContent>
        </Dialog>
        {qr && (
            <QrPixTela
                key={qr.id}
                inicial={qr}
                aoTrocar={setQr}
                aoPagar={limparFormulario}
                aoNova={() => { setQr(null); setOpen(true); }}
                aoFechar={(motivo) => {
                    setQr(null);
                    // Cancelado ou vencido: volta com os dados para corrigir. Aberto: o aviso fica em Hoje.
                    if (motivo === 'refazer') setOpen(true);
                    else limparFormulario();
                }}
            />
        )}
        </>
    );
}
