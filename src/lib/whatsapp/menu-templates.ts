// Respostas automáticas do menu de boas-vindas (opções 0–5).
// Fonte única: usada pelo ai-responder (envio automático) e pelas respostas
// prontas da Inbox (/0 a /5). A mensagem de boas-vindas em si fica no banco
// (wa_settings.welcome_message), editável em Inbox → Configurações.
import { LOJA } from './loja-info'

export const MENU_RESPONSE_TEMPLATES: Record<string, string> = {
  '0':
    'Você optou por *Falar com um atendente*! 👥\n\n' +
    'Por favor, aguarde um momento. Em breve, estaremos à sua disposição. 😊\n\n' +
    'Para otimizar seu atendimento, sinta-se à vontade para deixar sua mensagem agora. ✨',
  '1':
    'Você escolheu *Alianças, anéis de formatura e joias sob medida*! 💍\n\n' +
    '• *Prazo de fabricação:* em média 7 dias úteis (pode variar conforme a demanda). ⏳\n' +
    '• *Gravação interna gratuita.* ✍️\n' +
    '• *Acompanha caixinha de veludo.* 🎁\n' +
    '• *Qualidade e preço de fábrica.* 🏭\n' +
    '• *Não quebra, feitas sem emenda.* 🔗\n\n' +
    `Envie fotos ou um modelo de referência para orçamento, ou veja nossos modelos em ${LOJA.portfolio} ✨`,
  '2':
    'Você escolheu *Banho de Ouro Premium*! 🔸\n\n' +
    '• *Básico* 🥉 – sem garantia\n' +
    '• *Intermediário* 🥈 – garantia de 6 meses\n' +
    '• *Avançado* 🥇 – garantia de 1 ano\n\n' +
    '• *Prazo de serviço:* normalmente até 15 dias úteis, podendo ficar pronto antes conforme a demanda ⏳\n' +
    '• *Preço:* sob consulta (varia conforme a peça)\n\n' +
    'Envie uma foto que mostre a peça inteira (se puder, também de perto e com a mão ou uma moeda ao lado, para termos noção do tamanho) para enviarmos o orçamento. 📸',
  '3':
    'Você escolheu *Joias, Relógios e Óculos*! 💎\n\n' +
    '• *Joias:* brincos, cordões, pulseiras, tornozeleiras, pingentes e anéis (masculinos & femininos) 🔸\n' +
    '• *Relógios:* diversos modelos com garantia de 1 ano – consulte disponibilidade ⌚\n' +
    '• *Óculos:* armações modernas e lentes sob medida 👓\n\n' +
    `Envie o nome do produto ou veja nosso portfólio em ${LOJA.portfolio} para receber mais detalhes. ✨`,
  '4':
    'Você escolheu *Consertos Profissionais*! ✨\n\n' +
    '• *Relógios:* Troca de pilha, troca de peças, ajuste de pulseiras e mais. ⌚\n\n' +
    '• *Óculos:* Conserto de armações, troca de peças, soldas e mais. 👓\n\n' +
    '• *Joias:* Soldas, ajustes, restaurações, troca de abotoaduras e mais. 💍\n\n' +
    'Envie uma foto da peça para que possamos informar o orçamento. 📸',
  '5':
    'Você pode falar diretamente com o Cícero pelo WhatsApp. Ao abrir o link, uma mensagem estará pronta para você revisar e enviar: 📲\n\n' +
    LOJA.linkCicero,
}

export const ENDERECO_TEMPLATE =
  '*Nosso endereço*: 📍\n\n' +
  `${LOJA.endereco}\n` +
  `${LOJA.referencia}\n\n` +
  `🕘 ${LOJA.horario}`
