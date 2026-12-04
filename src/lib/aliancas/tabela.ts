// Tabela de alianças (valor do PAR) — regras em docs/PLANO-TRIAGEM-IA.md (M15f).
// 18k = peso × cotação; 16k = peso × 2/3 da cotação. Sem dependências de servidor.

/** Pesos em décimos de grama. `null` = linha ainda não confirmada pelo ourives (não aparece). */
const LINHAS: { largura: number; d18: number | null; d16: number | null }[] = [
    { largura: 3, d18: 24, d16: 18 },
    { largura: 3.5, d18: null, d16: 20 }, // 18k: 2,7 g a confirmar
    { largura: 4, d18: null, d16: 22 }, // 18k: 2,9 g a confirmar
    { largura: 4.5, d18: 32, d16: 24 },
    { largura: 5, d18: 36, d16: 27 },
    { largura: 5.5, d18: 40, d16: 30 },
    { largura: 6, d18: 44, d16: 33 },
    { largura: 7, d18: 52, d16: 39 },
    { largura: 8, d18: 60, d16: 45 },
    { largura: 9, d18: 68, d16: 51 },
    { largura: 10, d18: 76, d16: 57 },
];

export const COTACAO_MIN_CENTAVOS = 10_000; // R$ 100
export const COTACAO_MAX_CENTAVOS = 500_000; // R$ 5.000

export type LinhaTabela = { largura: string; peso: string; valor: string; reais: number };
export type TabelaAliancas = { ouro18k: LinhaTabela[]; ouro16k: LinhaTabela[] };

export const formatarReais = (reais: number) => `R$ ${reais.toString().replace(/\B(?=(\d{3})+$)/g, '.')}`;

/** Valor do par em reais inteiros (arredonda para o real mais próximo). */
export function valorDoPar(decimosDeGrama: number, cotacaoCentavos: number, quilate: 16 | 18): number {
    const base = decimosDeGrama * cotacaoCentavos; // décimos de grama × centavos = milésimos de real
    return Math.round(quilate === 18 ? base / 1000 : (base * 2) / 3000);
}

const fmt = (n: number) => n.toFixed(1).replace('.', ',');

export function montarTabela(cotacaoCentavos: number): TabelaAliancas {
    const coluna = (chave: 'd18' | 'd16', quilate: 16 | 18) =>
        LINHAS.flatMap((l) => {
            const d = l[chave];
            if (d === null) return [];
            const reais = valorDoPar(d, cotacaoCentavos, quilate);
            return [{ largura: `${fmt(l.largura)} mm`, peso: `${fmt(d / 10)} g`, valor: formatarReais(reais), reais }];
        });
    return { ouro18k: coluna('d18', 18), ouro16k: coluna('d16', 16) };
}

/** Bloco para o prompt da IA. Sem cotação = nenhum valor. */
export function contextoAliancas(cotacaoCentavos: number | null): string {
    if (cotacaoCentavos === null) {
        return 'VALORES DE ALIANÇAS: indisponíveis agora. Não informe valor de aliança de ouro; peça o modelo e diga que a equipe faz o orçamento.';
    }
    const t = montarTabela(cotacaoCentavos);
    return [
        'VALORES DE ALIANÇAS (fonte de verdade, valor do PAR):',
        `- Ouro 16k: a partir de ${t.ouro16k[0].valor}.`,
        `- Ouro 18k: a partir de ${t.ouro18k[0].valor}.`,
        '- São valores iniciais: variam com a largura e o peso. Orçamento de modelo ou largura específica é com a equipe.',
        '- O tamanho do dedo não muda o valor até o aro 34; acima disso, a equipe confirma. Nunca informe a cotação do ouro.',
    ].join('\n');
}
