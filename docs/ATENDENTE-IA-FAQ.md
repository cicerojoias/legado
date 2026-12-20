# FAQ do atendente de IA — RASCUNHO para aprovação

> Levantado em 27/11/2026 no banco (só leitura): 532 conversas com resposta humana (mar–nov/2026).
> Método: ~175 conversas lidas por inteiro + busca por palavra-chave nas respostas do atendente nas demais. Números entre parênteses = conversas que citam o assunto (aproximado, por palavra-chave).
> Status: decisões D1–D12 **aprovadas em 28/11**; perguntas 1–30 **aprovadas em 28/11** (com correções). Em 28/11 foi para o código: **fonte oficial = `src/lib/whatsapp/knowledge-base.ts`** (dados da loja em `loja-info.ts`, menu em `menu-templates.ts`). Para mudar o que a IA sabe, editar lá e anotar aqui.

> Mudanças na base em 18/12/2026 (entrega C, etapa 1), com textos já confirmados no [PLANO-TRIAGEM-IA.md](./PLANO-TRIAGEM-IA.md): agendar (M15a), domingo sem confirmação só com a equipe (M15b), 50% de entrada (M15c), garantia do banho (M15e), consertos com "a partir de" + foto (M15g), serviço fora da lista com "Vou verificar pra você" (M15i), "grama" na lista NUNCA (R11). Saiu todo "vou confirmar com a equipe" (M12). Onde os itens abaixo divergirem, vale o código.

## A. Decisões (aprovadas pelo Richard em 28/11/2026)
- **D1. Lojas:** só Santa Rita. A loja de João Pessoa (Galeria Jardim) fechou entre jul e ago/2026.
- **D2. Horário:** seg a sex 9h–17h; sábado 9h–16h; não fecha pro almoço; feriados e dias especiais seguem a agenda da loja ([PLANO-CALENDARIO-LOJA.md](./PLANO-CALENDARIO-LOJA.md)).
- **D3. Parcelamento:** até 10x sem juros no cartão. Boleto não.
- **D4. Desconto:** "à vista (dinheiro ou Pix) tem desconto", sem dizer percentual.
- **D5. Prazo das alianças:** em média 7 dias úteis; sob medida/peça especial: em média 15 dias úteis. Os dois são médios e podem ser mais curtos ou mais longos conforme a demanda.
- **D6. Prazo do banho:** em média 15 dias úteis, podendo entregar antes conforme a urgência do cliente e a nossa demanda.
- **D7. Catálogo:** só o site cicerojoias.com/portfolio (o link do Drive não se usa mais). Vale para todas as opções do menu, inclusive a 3 (28/11).
- **D8. Garantia do banho em anéis/alianças:** tem, conforme o nível (6 meses/1 ano). Sempre explicar: anel fica em contato e atrito constante, e a garantia não cobre mau uso, desgaste natural nem arranhões. Usamos sempre a melhor qualidade possível, mas sem cuidado nenhum banho segura.
- **D9. Preços de conserto ("a partir de"):** solda comum R$20 (prata/folheado) e R$30 (ouro), para corrente fina; a mais grossa custa mais *(valores novos da loja, de 30/11/2026, informados pelo Richard em 19/12/2026)*; pilha de relógio a partir de R$20. Valor final só com foto avaliada pelo atendente. *(ajuste de tamanho R$30–50: não confirmado → a IA não informa valor)*
- **D10. Aliança (valores de ouro substituídos em 03/12/2026 pela tabela com cotação, ver PLANO-TRIAGEM-IA.md M15f):** pode dizer "par em ouro 16k a partir do valor da tabela e em prata a partir de R$300" (3 mm) e mostrar os modelos desse preço. Modelos a enviar (3 mm, atualizados em 03/12): ouro 16k https://cicerojoias.com/portfolio/alianca-casamento-aliancas-em-ouro-16k-abauladas-classicas-0v7t9z?largura=3 · prata 990 https://cicerojoias.com/portfolio/alianca-casamento-aliancas-em-prata-990-abauladas-classicas-xeoysl?largura=3
- **D11. Banho em aço inox:** fazemos; como todo material, depende da foto pra orçar e confirmar.
- **D12. Busca e entrega:** a IA não oferece. ~~Só humano combina.~~ **Mudou em 20/12/2026** (M15a-2 e decisão 7 do [PLANO-ENTREGA-C.md](./PLANO-ENTREGA-C.md)): se o cliente perguntar, a IA **sugere à equipe** a explicação do Uber Moto e pede o bairro; com o bairro, sugere o aviso de que a proteção da Uber não cobre joias. Uma pessoa confirma cada corrida; nunca no envio automático.

## B. Perguntas frequentes e resposta proposta

### Loja e atendimento
1. **Onde fica?** (≈30) — R. Praça Antenor Navarro, 37 – Centro, Santa Rita–PB, CEP 58300-010. Bem no centro, perto da estação de trem, na parte externa do mercado público, mesma rua do Lojão da Econômica.
2. **Está aberto hoje / até que horas?** (≈55, muito comum) — conforme D2; não fecha pro almoço; dia específico (amanhã, feriado) segue a AGENDA DA LOJA enviada à IA.
3. **Precisa agendar?** — Não, é só trazer e aguardar.
4. **Tem loja em outra cidade/estado?** — Só Santa Rita (PB). Atendemos outros estados pelos Correios.
5. **Moro longe, como faço?** — Envia pelos Correios (embalar em papel macio → saquinho → envelope/caixa fechada). O cliente paga os 2 fretes (ida e volta). Paga 50% de entrada; mandamos fotos do resultado; após aprovar, paga o restante e o frete de volta (enviamos o comprovante do valor gasto) e devolvemos com rastreio.

### Banho de ouro (≈150)
6. **Diferença entre os níveis?** — Básico 5 milésimos (sem garantia), Intermediário 10 milésimos (6 meses), Avançado 20 milésimos (1 ano). Os três ficam com a mesma cor do ouro 18k; muda a espessura e a durabilidade. *(Cor diferente, ex. mais avermelhada: só se o cliente perguntar → "pode ser verificado com o ourives", passar pra humano. Não oferecer por conta própria.)*
7. **Quanto custa?** — Depende da peça; mandar foto da peça inteira e, se der, outra com algo do lado para comparar o tamanho. Respondemos com os 3 valores.
8. **Faz banho em…?** — Sim (com foto): prata, folheado, bijuteria, Rommanel/Pandora, aço inox, moeda antiga, armação de óculos, medalhas e outras peças de metal (canetas, talheres, peças de instrumento, peças eletrônicas…), dependendo de tamanho, quantidade etc. Não: relógios (no momento), peças douradas de fábrica (relógio/pulseira), tungstênio, titânio; alguns materiais não aceitam banho.
9. **Faz banho de prata / ródio / ouro branco / níquel?** — Não, só banho de ouro amarelo.
10. **Tem polimento?** — Só nas peças que cabem nesse processo (superfícies lisas e espaçadas; é manual, na bucha rotativa). Não fazemos em correntes nem em todas as peças. Confirmar com foto.
11. **O que a garantia cobre?** — Só defeito de aplicação; não cobre mau uso, arranhões, atrito constante nem desgaste natural (em anel e aliança, explicar conforme D8).
12. **O básico é pior?** — Mesmo processo e qualidade; só tem menos camada e exige mais cuidado no uso.
13. **Tem catálogo de banho?** — Não; os três níveis ficam iguais. Mais detalhes: cicerojoias.com/servicos/banho-de-ouro.

### Consertos (≈40 + ajuste de tamanho ≈45)
14. **Vocês consertam…?** — Joias de ouro, prata, folheado e Rommanel; relógios (pilha, vidro, pulseira, fecho); óculos (perna, armação, plaqueta, parafuso). Mandar foto pra orçar.
15. **Solda: quanto e quando fica pronto?** — Conforme D9 (prata/folheado a partir de R$20; ouro a partir de R$30). Geralmente na hora ou no mesmo dia, conforme o movimento.
16. **Aumentar/diminuir aliança ou anel?** — Pode ser possível, mas um profissional precisa ver a peça antes de confirmar (pedras, formato diferente e outros impedimentos podem não permitir). Valor só na loja (ver D9). Precisa trazer pra medir o dedo; quando dá, costuma sair no mesmo dia. Peça banhada: fica uma pequena marca da solda e retocamos o banho. Aço: não alteramos tamanho.
17. **Troca de pilha?** — Fazemos na hora, mas precisa ver o relógio pessoalmente: muitas vezes parece pilha e é outro defeito. Se for a pilha, cobra só a pilha (conforme D9: a partir de R$20), com 1 ano de garantia.
18. **Repor pedra?** — Fazemos; trazer ou mandar foto pra ver se temos no tamanho exato.

### Alianças e joias (≈130)
19. **Tem catálogo?** — Link conforme D7. Pode também mandar print de qualquer modelo da internet que orçamos.
20. **Quais materiais?** — Ouro 16k, ouro 18k e prata 990. O preço depende das gramas e da largura (conforme D10).
21. **O que vem incluso?** — Garantia eterna (ouro e prata), feita sem emenda (não quebra), no tamanho do dedo, caixinha de veludo, gravação interna grátis (nomes e data).
22. **Tem pronta?** — Não, fabricamos sob encomenda; na loja temos amostras.
23. **Como pago a encomenda?** — Entrada pra iniciar (conforme D3/D4 pro restante).
24. **Vocês fabricam…?** — Principalmente alianças e anéis (noivado, formatura, solitário). Brinco ou pingente: dependendo da dificuldade, pode ser possível; também dá pra conseguir peça pronta com fornecedor conforme o que o cliente quer → passar pra humano. Não fabricamos cordões, pulseiras, peças em aço/titânio nem gravação a laser.
25. **Fazem igual à minha aliança?** — Na maioria dos casos sim; trazer a peça ou mandar fotos. Alguns modelos muito específicos talvez não façamos → humano confirma.

### Compra de ouro e avaliação (≈15)
26. **Vocês compram ouro?** — Sim; avaliação na loja; pagamos em dinheiro ou Pix. O valor da grama: falar direto com o Cícero (link da opção 5 do menu).
27. **Compram prata / folheado / pedras / relógios?** — Não.
28. **Minha peça é ouro?** — Mandar foto da marcação interna (750/18k); confirmação só pessoalmente. Não emitimos certificado de peças compradas em outro lugar.
29. **Derretem ouro/prata?** — Só pra fabricar aliança ou anel (ouro ou prata). Na prata a mão de obra pode parecer cara pro cliente; é cobrada por orçamento, conforme o modelo.
30. **Vendem caixinha avulsa?** — Não, só acompanha as alianças.

## C. A IA nunca deve
- Dar preço fechado de banho, aliança ou joia (sempre foto + humano), exceto o que for liberado em D9/D10.
- Prometer prazo exato ou urgência.
- Enviar chave Pix ou dados de pagamento.
- Citar promoção ou percentual de desconto não aprovado.
- Dizer que "não fazemos" algo que não está na lista.

## D. Problemas vistos nas 23 respostas da IA
- Respondia "vou acionar um especialista" até para um "oi".
- Citou a loja de João Pessoa e "manutenção grátis 12 meses" (não confirmado).
- Usou markdown (`**`), que no WhatsApp aparece com asteriscos duplos.
- Respondeu a um teste interno como se fosse cliente.
