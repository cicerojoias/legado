import { ENDERECO_TEMPLATE, MENU_RESPONSE_TEMPLATES } from '@/lib/whatsapp/menu-templates'

export interface Template {
  slug: string      // usado como /slug
  label: string     // nome exibido no menu
  content: string   // texto inserido no textarea
}

export const TEMPLATES: Template[] = [
  {
    slug: 'boasvindas',
    label: 'Boas-vindas',
    content:
      'Olá, seja bem-vindo(a) à Cícero Joias! ✨\n\n' +
      'Temos 40 anos de tradição em:\n\n' +
      '1️⃣ Alianças, anéis de formatura e joias sob medida 💍\n' +
      '2️⃣ Banho de ouro premium 🔸\n' +
      '3️⃣ Joias em geral, relógios e armações de óculos 💎\n' +
      '4️⃣ Consertos profissionais de joias, relógios e óculos 🔧\n\n' +
      '0️⃣ Falar com um atendente 👥\n' +
      '5️⃣ Falar diretamente com Cícero 📲\n\n' +
      'Digite o número da opção desejada e aguarde.\n\n' +
      'Em breve entraremos em contato! ☺️',
  },
  {
    slug: '0',
    label: 'Opção 0 — Atendente',
    content: MENU_RESPONSE_TEMPLATES['0'],
  },
  {
    slug: '1',
    label: 'Opção 1 — Alianças e joias sob medida',
    content: MENU_RESPONSE_TEMPLATES['1'],
  },
  {
    slug: '2',
    label: 'Opção 2 — Banho de Ouro',
    content: MENU_RESPONSE_TEMPLATES['2'],
  },
  {
    slug: '3',
    label: 'Opção 3 — Joias, Relógios e Óculos',
    content: MENU_RESPONSE_TEMPLATES['3'],
  },
  {
    slug: '4',
    label: 'Opção 4 — Consertos',
    content: MENU_RESPONSE_TEMPLATES['4'],
  },
  {
    slug: '5',
    label: 'Opção 5 — Falar diretamente com Cícero',
    content: MENU_RESPONSE_TEMPLATES['5'],
  },
  {
    slug: 'envio',
    label: 'Envio pelos Correios',
    content:
      'Você pode enviar a peça pelos Correios ou pelo serviço de sua preferência (embale em papel macio, depois num saquinho e num envelope ou caixa fechada). 📦\n\n' +
      '• O frete de ida e o de volta ficam por conta do cliente.\n' +
      '• Para iniciar, pedimos 50% de entrada.\n' +
      '• Vamos te atualizando em todo o processo e, quando ficar pronto, enviamos fotos para aprovação. ✅\n' +
      '• Após aprovar, você paga o restante e o frete de volta (enviamos o comprovante do valor) e devolvemos com código de rastreio. 💚',
  },
  {
    slug: 'pix',
    label: 'Dados do Pix',
    content:
      'Perfeito! Aqui estão os dados para o Pix:\n\n' +
      '🔑 Chave Pix: 83991180251\n' +
      '👤 Nome: Cícero Gomes\n' +
      '🏦 Banco: Mercado Pago\n\n' +
      'Assim que realizar o pagamento, por favor, nos envie o comprovante para agilizar o atendimento!\n\n' +
      '✅ Qualquer dúvida, estamos à disposição!',
  },
  {
    slug: 'endereco',
    label: 'Endereço da loja',
    content: ENDERECO_TEMPLATE,
  },
  {
    slug: 'obrigado',
    label: 'Agradecimento / encerramento',
    content:
      'Agradecemos por confiar na *Cícero Joias*! 💎\n\n' +
      'Foi um prazer atendê-lo(a).\n' +
      'Se precisar de algo mais, estamos sempre à disposição.\n\n' +
      'Siga-nos nas redes sociais para novidades e promoções exclusivas! ✨',
  },
]

export function matchTemplates(query: string): Template[] {
  const q = query.toLowerCase()
  return TEMPLATES.filter(
    (t) => t.slug.startsWith(q) || t.label.toLowerCase().includes(q)
  )
}
