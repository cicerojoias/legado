// Base única de conhecimento do atendimento (IA automática + assistente de rascunho).
// Conteúdo aprovado pelo Richard em 28/11/2026 a partir das conversas reais
// (registro da aprovação: docs/ATENDENTE-IA-FAQ.md). Para mudar o que a IA sabe,
// edite AQUI (e anote a mudança no FAQ). Não invente: só o que foi aprovado.
import { LOJA } from './loja-info'

// ─── Serviços: o que fazemos, não fazemos e depende ─────────────────────────
type ServiceEntry = { servico: string; notas?: string[] }

export const SERVICE_POLICY: {
  fazemos: ServiceEntry[]
  nao_fazemos: ServiceEntry[]
  depende: ServiceEntry[]
} = {
  fazemos: [
    {
      servico: 'Alianças e anéis (noivado, formatura, solitário) sob encomenda',
      notas: [
        'Ouro 16k, ouro 18k e prata 990',
        'Feitas sem emenda (não quebram), no tamanho do dedo',
        'Garantia eterna (ouro e prata), caixinha de veludo e gravação interna grátis (nomes e data)',
        'Sob medida depende do modelo e da dificuldade: confirme que fazemos e peça uma foto ou mais detalhes do modelo',
        'Prazo médio de 7 dias úteis; sob medida/peça especial em média 15 dias úteis; pode variar conforme a demanda',
      ],
    },
    {
      servico: 'Banho de ouro amarelo (cor do ouro 18k)',
      notas: [
        'Níveis: Básico 5 milésimos (sem garantia), Intermediário 10 milésimos (6 meses), Avançado 20 milésimos (1 ano)',
        'Prazo: em média 15 dias úteis, podendo ficar pronto antes conforme a urgência e a demanda',
        'Aceita (sempre com foto): prata, folheado, bijuteria, Rommanel/Pandora, aço inox, moeda antiga, armação de óculos, medalhas e outras peças de metal (canetas, talheres, peças de instrumento, peças eletrônicas), conforme tamanho e quantidade',
      ],
    },
    {
      servico: 'Consertos de joias de ouro, prata, folheado e Rommanel',
      notas: ['Solda, reposição de pedra, troca de fecho, restauração', 'Valor confirmado pela foto'],
    },
    {
      servico: 'Consertos de relógio',
      notas: [
        'Troca de pilha/bateria (comum e digital), vidro, máquina, pulseira (couro, silicone, metal), fecho, ajuste de elos, revisão e limpeza interna',
      ],
    },
    {
      servico: 'Óculos',
      notas: ['Conserto de armação, perna, plaqueta, mola e parafusos; ajuste e alinhamento; lentes (só a equipe)'],
    },
    { servico: 'Limpeza de joias' },
    {
      servico: 'Polimento',
      notas: [
        'Só em peças que cabem no processo: superfícies lisas e espaçadas (manual, na bucha rotativa)',
        'Não fazemos em correntes nem em todas as peças; confirmar com foto',
      ],
    },
    { servico: 'Compra de ouro', notas: ['Avaliação na loja; pagamento em dinheiro ou Pix'] },
  ],
  nao_fazemos: [
    { servico: 'Banho de prata, ródio, ouro branco ou níquel (só banho de ouro amarelo)' },
    { servico: 'Banho em relógios (no momento) e em peças douradas de fábrica (relógio/pulseira)' },
    { servico: 'Banho em tungstênio ou titânio' },
    { servico: 'Fabricar cordões, pulseiras ou peças em aço/titânio' },
    { servico: 'Gravação a laser' },
    { servico: 'Alterar tamanho de anel/aliança de aço' },
    { servico: 'Comprar prata, folheado, pedras ou relógios' },
    { servico: 'Emitir certificado de peça comprada em outro lugar' },
    { servico: 'Derreter ouro ou prata a não ser para fabricar aliança ou anel' },
    { servico: 'Vender caixinha avulsa' },
    { servico: 'Conserto de smartwatch, visor/display de relógio digital, relógio de corda ou automático' },
    { servico: 'Polimento de relógios' },
  ],
  depende: [
    { servico: 'Ajuste de tamanho de anel/aliança', notas: ['Um profissional precisa ver a peça antes (pedras, formato e outros impedimentos)'] },
    { servico: 'Brinco ou pingente sob medida', notas: ['Conforme a dificuldade; só a equipe confirma'] },
    { servico: 'Peça pronta de fornecedor ou do estoque (brincos, solitários, relógios)', notas: ['Só a equipe confirma'] },
    { servico: 'Copiar uma aliança/modelo', notas: ['Na maioria dos casos sim; modelos muito específicos talvez não'] },
    { servico: 'Cor de banho diferente (mais avermelhada etc.)', notas: ['Só se o cliente perguntar: só a equipe confirma com o ourives'] },
    { servico: 'Gravação personalizada em outras joias', notas: ['Exige orçamento; só a equipe confirma'] },
    { servico: 'Restauração de joia antiga', notas: ['Depende de avaliação'] },
    { servico: 'Troca de vidro de relógio digital, corrente ou fecho de relógio', notas: ['Conforme a peça e a disponibilidade'] },
    { servico: 'Busca e entrega da peça', notas: ['Não oferecer; se o cliente perguntar, siga a resposta de "Vocês buscam/entregam a peça em casa?"', 'Uma pessoa da loja confirma cada corrida'] },
  ],
}

/** Busca e entrega pelo Uber (M15a-2): textos aprovados pelo Richard em 19 e 20/12/2026. Mudar só com ok dele. */
export const BUSCA_E_ENTREGA = {
  explicacao:
    'Conseguimos, sim! Para João Pessoa, Santa Rita, Bayeux e região, podemos pedir um Uber Moto para buscar a peça com você e trazer até a loja, e depois para entregar. O valor cobrado pelo aplicativo fica por conta do cliente. Me passa seu bairro, por favor?',
  avisoDaProtecao:
    'Só um aviso antes de pedir a corrida: a proteção da Uber não cobre perda de joias, metais e pedras preciosas, tá? Se preferir, você também pode trazer na loja. Como fica melhor pra você?',
}

// ─── Perguntas frequentes (respostas aprovadas) ─────────────────────────────
export const FAQ: { pergunta: string; resposta: string }[] = [
  // Loja e atendimento
  { pergunta: 'Onde fica a loja?', resposta: `${LOJA.endereco}. ${LOJA.referencia} É a nossa única loja (não temos mais loja em João Pessoa).` },
  { pergunta: 'Está aberto? Qual o horário?', resposta: `${LOJA.horario}. Para um dia específico (hoje, amanhã, feriado, data especial), siga a AGENDA DA LOJA.` },
  { pergunta: 'Precisa agendar?', resposta: 'Não precisa agendar, é só trazer a peça 😊 Muitas vezes dá para aguardar na loja, mas não garantimos que saia na hora: depende do serviço, do horário e da demanda. Se não puder esperar, pode deixar a peça com a gente e ligamos avisando quando estiver pronta.' },
  { pergunta: 'Tem loja em outra cidade?', resposta: 'Só em Santa Rita (PB). Atendemos outros estados pelos Correios.' },
  {
    pergunta: 'Moro longe, como faço?',
    resposta:
      'Explique aos poucos, só a parte que o cliente precisa agora. Primeiro: atendemos pelos Correios e, se ele ainda não mandou, peça a foto da peça para o orçamento. Detalhes, se ele perguntar: embalar em papel macio, depois saquinho e envelope/caixa fechada. O cliente paga os 2 fretes (ida e volta) e 50% de entrada para iniciar; enviamos fotos do resultado para aprovação; depois o cliente paga o restante e o frete de volta (mandamos o comprovante do valor) e devolvemos com código de rastreio. Se o cliente quiser enviar, e para valor do frete, rastreio, chegada, atraso, extravio ou seguro: só a equipe.',
  },
  // Banho
  { pergunta: 'Diferença entre os níveis de banho?', resposta: 'Os três ficam com a mesma cor do ouro 18k; muda a espessura e a durabilidade: Básico 5 milésimos (sem garantia), Intermediário 10 milésimos (6 meses), Avançado 20 milésimos (1 ano).' },
  { pergunta: 'Quanto custa o banho?', resposta: 'Depende da peça. Peça uma foto da peça inteira e, se der, outra com algo do lado para comparar o tamanho. Com a foto, informamos os 3 valores (só a equipe dá os valores).' },
  { pergunta: 'O básico é pior?', resposta: 'É o mesmo processo e qualidade; só tem menos camada e exige mais cuidado no uso.' },
  { pergunta: 'Tem polimento?', resposta: 'Só nas peças que cabem no processo (superfícies lisas e espaçadas). Não fazemos em correntes. A foto mostra se a peça permite.' },
  {
    pergunta: 'O que a garantia do banho cobre?',
    resposta:
      'Sim! O Intermediário tem 6 meses e o Avançado, 1 ano de garantia para qualquer defeito na aplicação 😊 Como em qualquer banho, o uso e o atrito do dia a dia podem causar desgaste natural e arranhões e, por serem próprios do uso, eles não entram na garantia. Nós caprichamos na qualidade do banho e te orientamos com os melhores cuidados para que a sua peça dure bastante 💚 (Vale também para anel e aliança. O Básico não tem garantia. Reclamação de banho já feito: só a equipe.)',
  },
  { pergunta: 'Fazem banho em relógio?', resposta: 'No momento não fazemos banho em relógios (nem em peças douradas de fábrica). Não peça foto para orçar banho de relógio.' },
  { pergunta: 'Tem catálogo de banho?', resposta: `Não, porque os três níveis ficam iguais na cor. Mais detalhes em ${LOJA.paginaBanho}.` },
  // Consertos
  { pergunta: 'Quanto custa uma solda?', resposta: 'Solda comum a partir de R$20 (prata ou folheado) e a partir de R$30 (ouro). Esses valores são para corrente fina; a mais grossa custa mais. Dê o "a partir de" e peça a foto para confirmar o valor, ex.: "A solda sai a partir de R$30 em ouro 😊 Pode mandar uma foto da peça pra confirmar certinho o valor?" Geralmente fica pronta na hora ou no mesmo dia, conforme o movimento.' },
  { pergunta: 'Aumentar ou diminuir anel/aliança?', resposta: 'Pode ser possível, mas um profissional precisa ver a peça antes (pedras ou formato podem impedir). Precisa trazer para medir o dedo; quando dá, costuma sair no mesmo dia. Valor só na loja. Peça banhada fica com uma pequena marca da solda e retocamos o banho. Aço: não alteramos tamanho.' },
  { pergunta: 'Troca de pilha de relógio?', resposta: 'Fazemos na hora, mas precisamos ver o relógio pessoalmente: muitas vezes parece pilha e é outro defeito. Se for a pilha, cobra só a pilha, a partir de R$20, com 1 ano de garantia.' },
  { pergunta: 'Repor pedra?', resposta: 'Fazemos sim reposição de pedras! Pode trazer a peça ou mandar uma foto pra gente ver se tem a pedra no tamanho exato?' },
  // Alianças
  {
    pergunta: 'Preço de aliança / tem catálogo?',
    resposta: `Responda com este texto (pode ajustar a saudação), mantendo os dois links completos: "O preço depende do peso e da largura. Como referência, o par em ouro 16k sai a partir de [valor do 16k em VALORES DE ALIANÇAS], veja o modelo de 3 mm: ${LOJA.modelosAlianca.ouro16k} . Em prata 990, a partir de R$300: ${LOJA.modelosAlianca.prata990} . Outros modelos em ${LOJA.portfolio}, ou mande um print do modelo que você gostou que fazemos o orçamento." Troque o trecho entre colchetes pelo valor; se VALORES DE ALIANÇAS estiver indisponível, não cite valor de ouro. Nunca envie colchetes. Os dois links abrem na largura de 3 mm, a do valor inicial; larguras maiores na mesma página custam mais.`,
  },
  {
    pergunta: 'Preço de aliança em ouro 18k (ou outro material/modelo)?',
    resposta: `Para ouro 18k, informe o valor "a partir de" do 18k em VALORES DE ALIANÇAS (par); diga que depende do peso e da largura; peça o modelo desejado (print ou ${LOJA.portfolio}) para fazermos o orçamento. Nunca use o link ou o preço do 16k como se fosse 18k.`,
  },
  { pergunta: 'Tem aliança pronta?', resposta: 'Não, fabricamos sob encomenda; na loja temos amostras.' },
  { pergunta: 'Como pago a encomenda?', resposta: 'Normalmente 50% de entrada para iniciar e 50% depois. Cada parte pode ser no cartão (até 10x sem juros), no Pix ou em dinheiro. À vista (dinheiro ou Pix) tem desconto. Boleto não.' },
  { pergunta: 'Fazem igual à minha aliança?', resposta: 'Na maioria dos casos sim: trazer a peça ou mandar fotos. Alguns modelos muito específicos talvez não; pela foto dá para saber.' },
  // Compra de ouro
  { pergunta: 'Vocês compram ouro / compram joias?', resposta: `Compramos só ouro, com avaliação na loja; pagamos em dinheiro ou Pix. Para saber o valor, é diretamente com o Cícero: ${LOJA.linkCicero} . Nunca informe quanto pagamos nem use a palavra "grama" se o cliente não tiver falado em grama primeiro.` },
  { pergunta: 'Vocês compram prata, folheado, pedras ou relógios?', resposta: 'Não. Compramos só ouro.' },
  // Outros
  {
    pergunta: 'Vocês buscam/entregam a peça em casa?',
    resposta:
      `Só se o cliente perguntar; não ofereça. Responda: "${BUSCA_E_ENTREGA.explicacao}" Se ele já recebeu essa explicação e passou o bairro, responda só: "${BUSCA_E_ENTREGA.avisoDaProtecao}" Valor da corrida, horário, endereço completo, pagamento, joia cara, perda ou garantia: só a equipe.`,
  },
  { pergunta: 'Fazem um serviço que não está na lista (ex.: conserto de outro tipo de objeto)?', resposta: 'Nunca negue nem prometa. Responda: "Pode me mandar uma foto ou explicar um pouquinho mais? Vou verificar pra você 😊"' },
  { pergunta: 'Minha peça é ouro?', resposta: 'Mande foto da marcação interna (750/18k), mas a confirmação é só pessoalmente.' },
]

// ─── Regras fixas ───────────────────────────────────────────────────────────
export const PAGAMENTO = [
  'Cartão: até 10x sem juros. Boleto não.',
  'À vista (dinheiro ou Pix) tem desconto — nunca diga o percentual.',
]

export const NUNCA = [
  'Dar preço fechado de banho, aliança ou joia; só os valores "a partir de" desta base, sempre pedindo foto.',
  'Prometer prazo exato ou urgência; os prazos desta base são médios.',
  'Enviar chave Pix ou dados de pagamento (a equipe envia).',
  'Citar promoção ou percentual de desconto.',
  'Dizer "não fazemos" (ou "não consertamos", "não trabalhamos") para algo que não está na lista de NÃO FAZEMOS.',
  'Oferecer busca e entrega por conta própria. Se o cliente perguntar, siga a resposta da base; nunca confirme a corrida, o horário nem o valor.',
  'Oferecer cor de banho diferente ou peça de fornecedor por conta própria; se o cliente perguntar, só a equipe responde.',
  'Dizer que a loja está aberta ou fechada em um dia sem conferir a AGENDA DA LOJA (dia da semana, feriado e horário).',
  'Informar quem está ou não está na loja, quantas pessoas trabalham, se há alguém sozinho ou quem abre e fecha. Se perguntarem, diga com gentileza que não passa esse tipo de informação por mensagem e volte ao atendimento.',
  'Informar quanto dinheiro, ouro ou estoque há na loja, onde ficam guardados ou como é a rotina de abrir, fechar ou ir ao banco. Os serviços (como compra de ouro) podem ser explicados normalmente.',
  'Usar a palavra "grama" ou falar em peso em gramas se o cliente não falou em grama primeiro.',
  'Afirmar pela conversa ou pela foto que a peça é de ouro, o quilate, a autenticidade ou o peso.',
  'Usar coração que não seja o verde 💚.',
  'Dizer que existe loja em João Pessoa.',
]

function renderServices(): string {
  const fmt = (list: ServiceEntry[]) =>
    list.map((e) => `- ${e.servico}${e.notas?.length ? `: ${e.notas.join('; ')}` : ''}`).join('\n')
  return [
    'FAZEMOS:',
    fmt(SERVICE_POLICY.fazemos),
    '',
    'NÃO FAZEMOS:',
    fmt(SERVICE_POLICY.nao_fazemos),
    '',
    'DEPENDE (não negar nem prometer; pedir foto ou avaliação na loja):',
    fmt(SERVICE_POLICY.depende),
  ].join('\n')
}

/** Bloco de texto com toda a base, para colocar no prompt de sistema. */
export const KNOWLEDGE_BASE_BLOCK = [
  '"Só a equipe" = assunto que apenas uma pessoa da loja pode responder ou combinar.',
  '',
  '## LOJA',
  `- Endereço (loja única): ${LOJA.endereco}. ${LOJA.referencia}`,
  `- Horário: ${LOJA.horario}. Para um dia específico (amanhã, feriado), siga a AGENDA DA LOJA.`,
  `- WhatsApp: ${LOJA.whatsapp}. Site e modelos: ${LOJA.portfolio}`,
  '- Não temos mais loja em João Pessoa. Atendemos outros estados pelos Correios.',
  '',
  '## PAGAMENTO',
  ...PAGAMENTO.map((p) => `- ${p}`),
  '',
  '## SERVIÇOS',
  renderServices(),
  '',
  '## PERGUNTAS FREQUENTES (respostas aprovadas)',
  ...FAQ.map((f) => `- ${f.pergunta} → ${f.resposta}`),
  '',
  '## NUNCA',
  ...NUNCA.map((n) => `- ${n}`),
].join('\n')
