// Mensagens para a equipe quando marcar ou apagar um dia da loja falha.
import type { DiaLojaErrorCode } from '@/lib/loja/dias-core';

export function mensagemDiaErro(code: DiaLojaErrorCode, message?: string): string {
    switch (code) {
        case 'CAMPOS_INVALIDOS': return message || 'Confira os campos e tente de novo.';
        case 'DATA_PASSADA': return 'Esse dia já passou. Escolha hoje ou uma data futura.';
        case 'DATA_DISTANTE': return 'Escolha uma data dentro do próximo ano.';
        case 'NAO_ENCONTRADO': return 'Essa marcação já foi apagada.';
        case 'CONFLITO_CONCORRENTE': return 'Outra pessoa mexeu nesse dia agora. Tente de novo.';
        case 'RATE_LIMIT': return message || 'Muitas tentativas. Aguarde um instante.';
        case 'USUARIO_INATIVO': return 'Seu acesso está desativado.';
        case 'NAO_AUTORIZADO': return 'Você não tem permissão para isso.';
        default: return 'Não foi possível salvar agora. Tente de novo.';
    }
}
