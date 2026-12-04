import type { LinhaTabela, TabelaAliancas } from '@/lib/aliancas/tabela';

function Coluna({ titulo, linhas }: { titulo: string; linhas: LinhaTabela[] }) {
    return (
        <section className="rounded-2xl border bg-card overflow-hidden">
            <h2 className="bg-primary text-primary-foreground px-4 py-2 font-semibold">{titulo}</h2>
            <table className="w-full text-sm">
                <thead>
                    <tr className="text-xs text-muted-foreground border-b">
                        <th className="px-4 py-2 text-left font-medium">Largura</th>
                        <th className="px-2 py-2 text-left font-medium">Peso</th>
                        <th className="px-4 py-2 text-right font-medium">Par</th>
                    </tr>
                </thead>
                <tbody>
                    {linhas.map((l) => (
                        <tr key={l.largura} className="border-b last:border-0">
                            <td className="px-4 py-2.5">{l.largura}</td>
                            <td className="px-2 py-2.5 text-muted-foreground">{l.peso}</td>
                            <td className="px-4 py-2.5 text-right font-semibold tabular-nums">{l.valor}</td>
                        </tr>
                    ))}
                </tbody>
            </table>
        </section>
    );
}

export function AliancasTabela({ tabela }: { tabela: TabelaAliancas }) {
    return (
        <div className="space-y-4">
            <div className="grid gap-4 md:grid-cols-2">
                <Coluna titulo="Ouro 18k" linhas={tabela.ouro18k} />
                <Coluna titulo="Ouro 16k" linhas={tabela.ouro16k} />
            </div>
            <p className="text-xs text-muted-foreground">Valor do par. O tamanho do dedo não muda o valor até o aro 34.</p>
        </div>
    );
}
