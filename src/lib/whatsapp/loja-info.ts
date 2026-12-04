// Dados fixos da loja — fonte única para menu, respostas prontas e IA.
// Aprovados pelo Richard em 28/11/2026 (docs/ATENDENTE-IA-FAQ.md).
// Sem dependências de servidor: pode ser importado por componentes client.

export const LOJA = {
  nome: 'Cícero Joias',
  endereco: 'R. Praça Antenor Navarro, 37 - Centro, Santa Rita - PB, 58300-010',
  referencia:
    'Bem no centro, perto da estação de trem, na parte externa do mercado público (mesma rua do Lojão da Econômica).',
  horario: 'Seg a sex: 9h às 17h | Sáb: 9h às 16h (não fechamos para o almoço)',
  whatsapp: '(83) 99118-0251',
  portfolio: 'cicerojoias.com/portfolio',
  paginaBanho: 'cicerojoias.com/servicos/banho-de-ouro',
  linkCicero:
    'https://wa.me/5583996022021?text=Ol%C3%A1%2C%20C%C3%ADcero!%20Peguei%20seu%20contato%20pelo%20WhatsApp%20oficial%20da%20C%C3%ADcero%20Joias.%20Gostaria%20de%20falar%20com%20voc%C3%AA.',
  modelosAlianca: {
    ouro16k:
      'https://cicerojoias.com/portfolio/alianca-casamento-aliancas-em-ouro-16k-abauladas-classicas-0v7t9z?largura=3',
    prata990:
      'https://cicerojoias.com/portfolio/alianca-casamento-aliancas-em-prata-990-abauladas-classicas-xeoysl?largura=3',
  },
} as const
