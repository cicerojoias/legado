import { prisma } from '@/lib/prisma';
import { pendentesDoCartao } from '@/lib/loja/dias-core';
import { nomeDoDiaDaSemana } from '@/lib/whatsapp/agenda-loja';
import { CartaoDiaLoja, type PendenteCartao } from './cartao-dia-loja';

function maiuscula(s: string): string {
    return s.charAt(0).toUpperCase() + s.slice(1);
}

// Cartão do /hoje (GERENTE+, a página decide): domingo ou feriado nos próximos 2 dias sem marcação.
// Usa o "hoje" real de Recife (nunca o ?date= navegado). Some quando não falta nada.
export async function AvisoDiaLoja() {
    const pendentes = await pendentesDoCartao(prisma);
    if (pendentes.length === 0) return null;

    const itens: PendenteCartao[] = pendentes.map((p) => {
        const dm = `${p.data.slice(8, 10)}/${p.data.slice(5, 7)}`;
        const semana = maiuscula(nomeDoDiaDaSemana(p.data));
        return p.tipo === 'domingo'
            ? {
                data: p.data,
                titulo: `Domingo (${dm}) vai abrir?`,
                subtitulo: 'Sem resposta, a IA diz que vai confirmar com a equipe.',
                rotulo: `Domingo ${dm}`,
            }
            : {
                data: p.data,
                titulo: `${semana} (${dm}) é feriado. Vai abrir?`,
                subtitulo: `${p.nome}. Sem resposta, a IA diz que a loja fecha.`,
                rotulo: `${semana} ${dm}`,
            };
    });

    return (
        <>
            {itens.map((p) => (
                <CartaoDiaLoja key={p.data} pendente={p} />
            ))}
        </>
    );
}
