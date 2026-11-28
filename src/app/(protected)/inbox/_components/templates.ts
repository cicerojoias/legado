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
    content:
      'Você optou por *Falar com um atendente*! 👥\n\n' +
      'Por favor, aguarde um momento. Em breve, estaremos à sua disposição. 😊\n\n' +
      'Para otimizar seu atendimento, sinta-se à vontade para deixar sua mensagem agora. ✨',
  },
  {
    slug: '1',
    label: 'Opção 1 — Alianças e joias sob medida',
    content:
      'Você escolheu *Alianças, anéis de formatura e joias sob medida*! 💍\n\n' +
      '• *Prazo de fabricação:* em média 7 dias úteis (pode variar conforme a demanda). ⏳\n' +
      '• *Gravação interna gratuita.* ✍️\n' +
      '• *Acompanha caixinha de veludo.* 🎁\n' +
      '• *Qualidade e preço de fábrica.* 🏭\n' +
      '• *Não quebra, feitas sem emenda.* 🔗\n\n' +
      'Envie fotos ou um modelo de referência para orçamento, ou veja nossos modelos em cicerojoias.com/portfolio ✨',
  },
  {
    slug: '2',
    label: 'Opção 2 — Banho de Ouro',
    content:
      'Você escolheu *Banho de Ouro Premium*! 🔸\n\n' +
      '• *Básico* 🥉 – sem garantia\n' +
      '• *Intermediário* 🥈 – garantia de 6 meses\n' +
      '• *Avançado* 🥇 – garantia de 1 ano\n\n' +
      '• *Prazo de serviço:* até 15 dias, podendo ficar pronto antes conforme a demanda ⏳\n' +
      '• *Preço:* sob consulta (varia conforme a peça)\n\n' +
      'Envie uma foto que mostre a peça inteira (se puder, também de perto e com a mão ou uma moeda ao lado, para termos noção do tamanho) para enviarmos o orçamento. 📸',
  },
  {
    slug: '3',
    label: 'Opção 3 — Joias, Relógios e Óculos',
    content:
      'Você escolheu *Joias, Relógios e Óculos*! 💎\n\n' +
      '• *Joias:* brincos, cordões, pulseiras, tornozeleiras, pingentes e anéis (masculinos & femininos) 🔸\n' +
      '• *Relógios:* diversos modelos com garantia de 1 ano – consulte disponibilidade ⌚\n' +
      '• *Óculos:* armações modernas e lentes sob medida 👓\n\n' +
      'Envie o nome do produto ou solicite nosso catálogo para receber mais detalhes. ✨',
  },
  {
    slug: '4',
    label: 'Opção 4 — Consertos',
    content:
      'Você escolheu *Consertos Profissionais*! ✨\n\n' +
      '• *Relógios:* Troca de pilha, troca de peças, ajuste de pulseiras e mais. ⌚\n\n' +
      '• *Óculos:* Conserto de armações, troca de peças, soldas e mais. 👓\n\n' +
      '• *Joias:* Soldas, ajustes, restaurações, troca de abotoaduras e mais. 💍\n\n' +
      'Envie uma foto da peça para que possamos informar o orçamento. 📸',
  },
  {
    slug: '5',
    label: 'Opção 5 — Falar diretamente com Cícero',
    content:
      'Você pode falar diretamente com o Cícero pelo WhatsApp. Ao abrir o link, uma mensagem estará pronta para você revisar e enviar: 📲\n\n' +
      'https://wa.me/5583996022021?text=Ol%C3%A1%2C%20C%C3%ADcero!%20Peguei%20seu%20contato%20pelo%20WhatsApp%20oficial%20da%20C%C3%ADcero%20Joias.%20Gostaria%20de%20falar%20com%20voc%C3%AA.',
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
    content:
      '*Nosso endereço*: 📍\n\n' +
      'R. Praça Antenor Navarro, 37 - Centro, Santa Rita - PB, 58300-010\n' +
      'Bem no centro, perto da estação de trem, na parte externa do mercado público (mesma rua do Lojão da Econômica).\n\n' +
      '🕘 Seg a sex: 9h às 17h | Sáb: 9h às 16h (não fechamos para o almoço)',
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
