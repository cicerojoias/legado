# Plano — Triagem da IA e lembretes de resposta

> 04/12/2026. Decisões M, R1–R22 fechadas após duas revisões (M21 cumprida); só a tabela de alianças e os textos da base estão no ar. Começa **depois** de [PLANO-SEGURANCA-REPO.md](./PLANO-SEGURANCA-REPO.md). Contexto da IA: [PLANO-ATENDENTE-IA.md](./PLANO-ATENDENTE-IA.md).

Resumo (04/12/2026):
- **Vale:** tabelas M0–M22 e M15a–k + "Revisão geral 1" (R1–R15) e "Revisão geral 2" (R16–R22, T-R2), no fim. Onde houver conflito, R vence M, e M vence T, Etapa 1 e riscos antigos.
- **No ar:** tabela de alianças e textos da base (v0.21.6) e a **entrega A** (v0.21.22, concluída em 06/12/2026; ver [PLANO-ENTREGA-A.md](./PLANO-ENTREGA-A.md)). **Entrega B** (avisos, v0.21.31) no ar em 18/12/2026; falta ver o aviso da abertura numa abertura real. C não foi construída.
- **Próximo:** entrega C (IA), planejada em [PLANO-ENTREGA-C.md](./PLANO-ENTREGA-C.md) (inclui o que ficou velho depois da B). Entrega B em [PLANO-ENTREGA-B.md](./PLANO-ENTREGA-B.md). Teste R9 de 06/12: push saiu para 2 aparelhos (celular do Richard a reinscrever). Autorizações e limites: M21 e R3.
- **Pendente externo:** quem responde por perda de joia na Uber (Richard com o Cícero), só antes de a IA responder esse assunto sozinha.
- **Domingo (M8, decidido em 06/12/2026):** domingo sem marcação conta como **aberto** no horário habitual para os lembretes de 30 min e 2 h. Richard: "melhor ser chato do que perder cliente"; mesmo sem abrir, a equipe pode responder.

## Pedido do Richard
- A IA avalia se consegue responder sem erro. Se sim, responde.
- Se não, aciona a equipe **sem avisar o cliente**; só o app notifica a equipe.
- Lembrar quando o cliente fica sem retorno, sem avisos se a conversa terminou.

## Melhorias por criticidade
| Nível | Melhoria | Resultado |
|---|---|---|
| Crítico | Encaminhamento real e silencioso | Dúvida difícil chega à equipe |
| Crítico | Pausar a IA quando humano responde | Ninguém fala por cima |
| Crítico | Falha da IA ou limite aciona a equipe | Cliente não some por erro técnico |
| Alto | Lembrete de cliente sem retorno | Menos venda perdida |
| Alto | Registrar decisão, motivo e correção | Medir confiança |
| Alto | Vídeo e documento acionam a equipe | Nenhum tipo sem tratamento |
| Médio | Ler mensagem citada, notas e etiquetas | Mais contexto |
| Médio | Ligar sozinha em conversa nova/fora do horário | Menos trabalho manual (após testes) |
| Baixo | Rascunho com foto e sem instrução | Equipe responde mais rápido |

## Triagem proposta: RESPONDER, ACIONAR ou IGNORAR
Não há garantia de zero erro; a autoconfiança do modelo não basta.
1. **Regra fixa:** vídeo, documento ou áudio sem transcrição → equipe.
2. **Classificação:** assunto + item aprovado da base que sustenta a resposta. Sem item, reclamação, pagamento ou orçamento → equipe.
3. **Conferência no código:** barra preço, prazo ou link fora da base e promessas como "vou passar para a equipe".

| Cliente | Ação |
|---|---|
| "Até que horas abre?" | Responde |
| "Obrigada!" | Ignora |
| Foto + "quanto fica o banho?" | Aciona em silêncio |
| "Onde fica? E minha aliança ficou pronta?" | Aciona com tudo, sem responder metade |

Ao acionar: push "Maria precisa de você: orçamento de banho com foto" e IA pausada até alguém religar. As regras que hoje mandam dizer "vou confirmar com a equipe" viram acionamento silencioso.

## Lembrete (interpretação: para a equipe)
- Conta: pergunta, pedido, foto ou promessa nossa pendente. Não conta: agradecimento, despedida, resolvida ou quando esperamos o cliente.
- Horas de loja aberta: 30 min, 2 h, depois só lista de pendentes (valores iniciais).
- Agrupado ("4 clientes aguardando"). Para ao responder, resolver ou tocar "não precisa" (que também mede erro).
- Usa o agendador do Supabase (10 min).

## Riscos e mitigações
| Risco | Mitigação |
|---|---|
| Resposta errada | Três barreiras, poucos assuntos no início |
| Aciona e ninguém vê (o maior) | Lista fixa, lembrete, responsável definido |
| Aciona demais | Medir motivos e ampliar a base |
| Avisos demais | Um por conversa, agrupados; rever push por mensagem |
| IA e humano juntos | Rechecar logo antes do envio |
| "É robô?" | Equipe; nunca afirmar ser humano |
| Manipulação da IA | Regras no código |
| Janela de 24 h da Meta | Avisar antes de fechar |
| Silêncio parece abandono à noite | Decisão própria, em aberto |

**Fracasso, mesmo funcionando:** a equipe ignorar os avisos.

## Etapas propostas
0. Teste com conversas antigas (custo e leitura do banco com ok).
1. Triagem + pausa + registro.
2. Lista "Precisa de você" + aviso.
3. Lembretes, primeiro só registrando quando avisariam.
4. Ampliar assuntos e ligar sozinha.

Banco (provável nas etapas 1–3): ok explícito, backup com restauração verificada e RLS em tabela nova.

## Decisões
| # | Assunto | Status |
|---|---|---|
| T1 | Segurança do repo antes da IA | confirmado em 03/12/2026 |
| T2 | Começo: sugestão visível ao abrir a conversa no lugar da sombra separada (substitui as opções de 03/12); liberação por assunto: ver M15k | confirmado em 03/12/2026 |
| T9 | 👍/👎 na sugestão; rever em 4 semanas entre abrir e clique | confirmado em 03/12/2026 |
| T10 | Plano da Etapa 1 (tabela, até R$1 de teste, 90 dias, publicar) | aprovado em 03/12/2026; início após o ok na revisão de riscos |
| T11 | Liberar para todos com acesso ao Inbox, não só o Richard (substitui "só para o Richard" do plano) | confirmado em 03/12/2026 |
| T3 | Noite e loja fechada | resolvido: M13 |
| T4 | Lembrete só para a equipe | resolvido: M8 (cliente só recebe o aviso de fechado, M13) |
| T5 | Responsável pelos acionamentos | resolvido: M3–M5, M8 |
| T6 | Agendador: Supabase a cada 10 min | confirmado e instalado em 03/12/2026 |

## Estado da conversa e aprendizado (03/12/2026)
**T7 (confirmado):** vale em todas as conversas; regras grátis primeiro, IA só na dúvida. Estado salvo por mensagem nova; o agendador só consulta o banco. Custo extra estimado: ~R$0,0007 por análise; com IA ligada, na mesma chamada da resposta. "Ok/obrigada" mantém o estado anterior.
**T8 (confirmado o objetivo):** análise assertiva e "não precisa" que melhora com o uso. **Desenho abaixo: provisório, a validar em teste.**

- **Assertividade:** regras → IA com resposta em formato fixo (estado, motivo, trecho que comprova). Sem trecho real da conversa = dúvida → lista, sem push.
- **"Não precisa" com motivo em 1 toque:** já terminou / esperando o cliente / resolvido fora do WhatsApp / só não agora. Só os dois primeiros ensinam; "fora do WhatsApp" apenas encerra e "não agora" apenas adia.
- **Também medir o erro oposto:** botão "faltou avisar" e cliente que cobra de novo. Só "não precisa" ensinaria a IA a ficar calada.
- **Aprende em 3 níveis:** (1) vale na hora naquela conversa até nova mensagem; (2) correções parecidas entram como poucos exemplos na análise; (3) padrão repetido (sugestão: 5 casos, 3+ conversas) vira proposta de regra, que o Richard aprova.
- **Travas:** pergunta sem resposta, reclamação, pagamento e promessa nossa nunca são silenciados por aprendizado. Regra nova só entra se não piorar no conjunto de teste. Toda regra pode ser desfeita.
- **Dados:** guardar referência da mensagem, decisão e correção com autor; exemplos sem nome, telefone ou valor; prazo de guarda a definir. Não é treino do modelo da OpenAI.
- **Meta inicial (provisória):** até 10% de avisos desnecessários e nenhum cliente esquecido nos casos críticos do teste.

## Etapa 1 — Sugestão ao abrir (03/12/2026)
**Confirmado:** cartão acima do campo com Usar, 👍, 👎, ×; gera 1 min após a última mensagem (M14); "Usar" só preenche o campo, nunca envia; 👍/👎 alimentam o aprendizado.
**Plano técnico: base da entrega C; onde divergir, valem as decisões M.**

1. **Decisão da IA** (uma chamada, formato fixo): responder / acionar / ignorar, assunto, item da base, texto. Regras grátis antes; conferência de preço, prazo e link no código depois. Só "responder" mostra texto; "acionar" mostra o motivo.
2. **Geração:** não gera se a equipe já respondeu, se é só "ok" ou com IA automática ligada na conversa. Uma por última mensagem recebida, compartilhada entre aparelhos; mensagem nova invalida. Só GERENTE+ ativo, limite por usuário, teto diário no banco e chave de desligar.
3. **Tela:** recolhe ao digitar; não cobre o chat no celular; falha da IA não atrapalha o atendimento.
4. **Sinais:** usada sem mudança = acerto forte; editada = diferença guardada; mudança de preço/prazo/informação = revisão; 👎 pede motivo (informação errada, não entendeu, tom ruim, não precisava); × e ignorar = neutros; resposta sem usar = comparação, não erro.
5. **Aprendizado:** nesta etapa só coleta. Tom não é aprendido com a equipe (M16); fato só muda com aprovação do Richard.
6. **Banco:** uma tabela nova para sugestão, decisão, sinal, autor, texto final e custo; única por conversa + mensagem; RLS ligado e sem acesso anon/authenticated. Guarda proposta: 90 dias. Backup restaurado antes.
7. **Teste antes de publicar:** 60 casos (os 40 já usados + 20 de acionar/ignorar), poucos centavos; teste da tela no celular; aberto a todos do Inbox (T11). Volume e custo: M18.

Fora da etapa: envio automático novo, acionamento por push, lembretes e pausa quando humano responde (próximas etapas).

## Segunda revisão de riscos (03/12/2026; proposta, só leitura do código e do banco)
Fatos: 651 de 652 conversas "open" com IA desligada e 1 "open" com IA ligada, nenhuma "resolved"; em 30 dias, 24 mensagens "unsupported", 89 enviadas sem autor e 73 por "ai".

| Risco | Mitigação |
|---|---|
| Ninguém usa "resolvida": o estado não serve de sinal e o lembrete começaria com centenas de casos | Estado próprio; lembrete só para mensagens após a ativação |
| Boas-vindas (sem autor) e menu ("ai") parecerem resposta da equipe | Só conta autor humano |
| Apagar conversa falhar por causa da tabela nova | Exclusão em cascata; testar apagar e limpar |
| Sugestão de horário envelhecer | Validade curta; refazer se virar o dia, abrir/fechar ou mudar agenda/base |
| Dois atendentes usarem a mesma sugestão | Rechecar resposta nova ao usar e ao enviar; avisar |
| Dois aparelhos gerarem ao mesmo tempo | Reserva única no banco antes da chamada |
| Abrir marca lida e a equipe sai sem responder | "Lida" não significa atendida |
| Janela de 24 h fechada | Não sugerir texto livre |
| Andamento de pedido ("ficou pronto?") | Sempre equipe |
| Assunto antigo contaminar | Contexto recente; resposta à última sequência |
| Mensagem não suportada, vídeo, documento | Equipe |
| Texto do cliente dar ordens à IA | Tratar como dado; conferir saída; sem ferramentas |
| Equipe confiar demais | Mostrar item da base; amostra semanal revisada |
| Feedback enviesado por poucas pessoas | Guardar autor; regra só com casos variados e aprovação |
| OpenAI lenta ou fora | Limite de tempo; chat funciona sem cartão |
| Privacidade (OpenAI, 90 dias) | Sem nome/telefone nos campos enviados; o texto do cliente pode conter dados; limpeza automática; conferir política da OpenAI e aviso ao cliente antes do automático |
| Métrica enganosa | Medir tempo de resposta e clientes esquecidos, não só 👍 |

## Conselho e decisões do módulo completo (03/12/2026)
Conselho (opinião, não decisão): medir antes; clientes esquecidos antes da sugestão. O Richard quer decidir o módulo completo e **sem fila**. T10 foi substituído por M18, M20 e M21.

| # | Assunto | Status |
|---|---|---|
| M1 | Alguém abriu = lido para todos; "Aguardando resposta" continua até responder ou "Não precisa" | confirmado |
| M2 | Selo com tempo + filtro na lista | confirmado |
| M3 | Quem responde primeiro assume (se ninguém assumiu); botão para assumir antes ou passar | confirmado, com M4 |
| M4 | Outros podem responder sem virar responsáveis; **só o responsável passa o chat**. Foto de perfil em bolinha mostra quem visualizou e quem assumiu (substitui o aviso antes de responder) | confirmado; visual a validar |
| M4a | Foto de perfil em Meu Perfil (envio, guarda e banco a planejar; acesso só da equipe) | confirmada a ideia |
| M5 | Qualquer um responde **a qualquer momento**, sem virar responsável. O responsável só muda quando o atendimento encerra ou o chat é passado: pelo próprio responsável ou, na ausência, por Richard/Cícero (papéis ADMIN e SUPER_ADMIN, M13e). As 2 h de loja aberta só disparam o aviso a todos | confirmado |
| M5a | Botão "Finalizar atendimento": registro só para a equipe, para selo e lembretes, solta o responsável, nada ao cliente, reabre com mensagem nova, desfazer, confirma se há pendência | confirmado |
| M6 | Botão + automático: finaliza só com 24 h sem mensagens **E** estado "sem pendência" | confirmado |
| M7 | Push de mensagem nova para todos, sempre (como hoje). Princípio: por enquanto, incomodar é melhor que perder cliente | confirmado |
| M8 | Só "aguardando nós", em tempo de loja aberta: 30 min ao responsável (todos se não houver), 2 h a todos, aviso antes da janela de 24 h (ainda no expediente) e resumo no fim do dia; agrupado, rechecado antes do envio; responder, "Não precisa" ou Finalizar cancela | confirmado |
| M9 | Detectar promessas nossas + botão "Me lembrar" + transcrever áudios enviados. "Já te aviso" = 2 h de loja; data dita = manhã do dia (ou próximo aberto); sem data = pergunta, senão 1 dia aberto. Avisa quem prometeu e o responsável; +2 h, todos. Data ajustável em 1 toque; dúvida mantém a promessa aberta | confirmado |
| M10 | Ao ligar: novas + últimos 7 dias em "Revisar", com selo e sem push; mais antigas finalizadas sem apagar; mensagem nova reabre; marcação reversível (recomendação mudou de 2 para 3) | confirmado |
| M11 | Sugestão gerada 1 min após a última mensagem do cliente, pronta ao abrir; mensagem nova zera o relógio. Aos 2 min, IA só envia assunto simples e certo se ninguém respondeu e ninguém está no chat; abriu e saiu = +2 min. Uma parte incerta, reclamação, negociação ou pagamento pendente = equipe. Antes das conferências, só registra o que enviaria | confirmado; assuntos em M15a–k |
| M12 | IA não sabe: silêncio para o cliente + "Precisa de você" no app (sem novo toque); cobrança do cliente ("oi?", "alguém?") avisa todos na hora. Só liga após os lembretes M8 funcionarem | confirmado |
| M13 | Loja fechada: fácil (liberado), IA responde; difícil, cliente recebe **uma vez**, após 2 min sem resposta da equipe: "Oi! Agora a loja está fechada e reabre {dia} às {hora}. Nossa equipe já foi avisada e vai te responder assim que possível 💚". Equipe avisada na hora (mesmo fora do expediente) e de novo na abertura, se ninguém respondeu. Exceção à M12. Dia/hora da agenda da loja; domingo sem confirmação = texto sem a reabertura (proposto); "já foi avisada" só se o push saiu; reclamação sem 💚 | confirmado; proteções propostas |
| M13a | Avisos de mensagem sem horário de silêncio (cada um silencia o próprio celular) | confirmado |
| M13b | Janela de 24 h vencendo: relembrar a equipe 2 h antes, mesmo com a loja fechada, se ninguém respondeu; se cair de madrugada, adiantar para as 20h da véspera; agrupado; mensagem nova do cliente reinicia. Amplia a M8 ("ainda no expediente") | confirmado |
| M13c | Aviso de fechado em todas as conversas, com as proteções apresentadas (equipe ativa há <30 min ou no chat, IA pausada, agradecimento/figurinha, etiqueta "não responder", uma vez por período). Primeiro contato difícil: **boas-vindas primeiro, aviso de fechado por último**, com intervalo | confirmado |
| M22 | Menu numérico (0–5): manter por enquanto e rever na revisão de 03/03/2027 (opção: boas-vindas natural sem números) | confirmado |
| M22a | Ao criar o aviso de fechado, ajustar `tryHandleWelcomeMenu` para ele não invalidar o número do menu, com teste | confirmado |
| M13d | Finalização automática (M6): 24 h sem mensagens **e** um expediente completo depois da última mensagem, sem pendência nossa; dia sem confirmação não conta; ao reabrir mostra quem atendeu por último | confirmado |
| M13e | Na ausência do responsável, ADMIN e SUPER_ADMIN passam o chat (papéis atuais, sem exceção por pessoa); passagem registrada e responsável avisado. Fecha a pendência de M5 | confirmado |
| M14 | Opção 3: pronto ao 1 min, **sem chave de troca**; na revisão de alguns meses, sugerir "gerar ao abrir" (chat fechado só os simples aos 2 min) se mais de 35% das sugestões não forem vistas (substitui T9 "ao abrir"). Botão "Sugerir agora"; [valor] bloqueia o envio; Usar, 👍, 👎, × | confirmado |
| M0 | Princípio: na dúvida, perder cliente pesa mais que incomodar a equipe, por enquanto | confirmado |

Continuação:
| # | Assunto | Opções |
|---|---|---|
| M15 | Automático | decidido por assunto: M15a–k |
| M16 | Aprendizado: **não aprende tom com a equipe** (há erros de escrita). Fatos (preço, prazo, serviço, regra) viram proposta e só entram na base com o ok do Richard | confirmado em 03/12/2026 |
| M16a | Tom da IA definido à parte: jeito de escrever, quebra de texto, resposta dividida em mensagens curtas (sem textão), variação de emojis (coração só 💚) | a decidir junto da revisão das respostas (M18) |
| M17 | "É robô?" — aberta: silêncio, avisa a equipe e pausa a IA na conversa até alguém assumir; nunca finge ser humano. Fechada: avisa a equipe e, sem resposta após um tempo (proposta: 10 min), confirma que é assistente virtual, para agilizar o atendimento, e informa dia e hora do próximo expediente pela agenda (sem horário confirmado, não inventa); depois segue pausada | confirmado em 03/12/2026; os 10 min e o texto são propostas |
| M18 | Teste rápido com conversas dos últimos 90 dias: até 100 casos, até R$1 de OpenAI, sem enviar nada e sem nome/telefone nos campos; antes da entrega da IA, sem travar as partes sem IA. O Richard vê o resultado e **revisa as respostas da IA antes de as sugestões irem ao ar** | confirmado em 03/12/2026 |
| M19 | Três entregas, cada uma publicada e testada antes da próxima: **A** conversas (lido, Aguardando, responsável, fotos, Finalizar) → **B** avisos (lembretes, janela 24 h, promessas, "Me lembrar", loja fechada, pausar IA) → **C** IA (teste rápido → revisão das respostas pelo Richard → sugestões, 👍/👎, orçamento pendente, tom, liberação por assunto) | confirmado em 03/12/2026 |
| M20 | Guarda de 90 dias para sugestões, decisões, 👍/👎 e custo; depois, limpeza automática, ficando só números sem texto nem cliente. Contagem de acertos por assunto (M15k) preservada; conversas e orçamentos não são apagados | confirmado em 03/12/2026 |
| M21 | Ok para o módulo: banco só com acréscimos (RLS, backup restaurado, ensaio), até R$1 de OpenAI no total, publicar cada entrega testada. **Sempre perguntar:** login, permissões (inclui quem passa a conversa), chaves, custo extra, ligar sugestões, texto/ativação do aviso de loja fechada, qualquer envio automático. **Só vale depois de duas revisões do plano:** uma neste chat e outra em chat novo, com contexto limpo | confirmado em 03/12/2026 |

### M6 — como funciona (desenho proposto, a validar em teste)
- Analisa **quando chega ou sai mensagem**, só aquela conversa, após ~1 min de silêncio; não ao abrir. Estado salvo: aguardando nós / promessa nossa / aguardando cliente / sem pendência / dúvida. Áudio espera a transcrição.
- Regras grátis primeiro, IA na dúvida. A cada 10 min o agendador só compara data e estado salvos, sem IA.
- "Dúvida" e falha da IA não finalizam; vão para revisão manual. "Aguardando cliente" (ex.: orçamento enviado) finaliza após 24 h, por ser pendência dele.
- Riscos: pendência não percebida → várias perguntas conferidas uma a uma, foto/áudio/vídeo sem leitura contam como pendência, teste com casos reais; mensagem chegando na hora → rechecagem na mesma transação; conversa presa em dúvida → lista filtrada e botão; resolvido por fora → "Não precisa"/Finalizar; falha do envio → não conta como respondida; análise atrasada ou perdida → agendador refaz com limite de tentativas e teto de gasto; erro → registro, desfazer e reabertura; começar sem finalizar de verdade por 1 semana, só registrando.

### M11/M14 — proteções propostas
Reserva no banco e prioridade à pessoa; cancela se alguém respondeu ou está digitando; aviso "a IA já respondeu" antes de enviar; aviso também entre duas pessoas; uma resposta por conjunto de mensagens; botão "Pausar IA neste chat". Espera de 1–2 min na Vercel ainda a validar (o agendador de 10 min é lento para isso). Custo estimado: até ~R$1,32/mês com 660 mensagens.

**Fato (03/12/2026):** só 3 das 5 contas GERENTE+ têm aparelho inscrito em push, e uma responde ~70% das mensagens. As outras duas não costumam atender: "todos" = os 3 inscritos (R9).

## M15 por assunto (decidido)
**Tom (confirmado):** coração só verde 💚, nunca amarelo.
| # | Assunto | Status |
|---|---|---|
| M15a | 🟢 onde fica, agendar, outra cidade. Agendar: "Não precisa agendar, é só trazer a peça 😊 Muitas vezes dá para aguardar na loja, mas não garantimos que saia na hora: depende do serviço, do horário e da demanda. Se não puder esperar, pode deixar a peça com a gente e ligamos avisando quando estiver pronta." | confirmado |
| M15a-2 | Buscar/entregar (João Pessoa, Santa Rita, Bayeux e região), **se o cliente perguntar**: "Conseguimos, sim! Para João Pessoa, Santa Rita, Bayeux e região, podemos pedir um Uber Moto para buscar a peça com você e trazer até a loja, e depois para entregar. O valor cobrado pelo aplicativo fica por conta do cliente. Me passa seu bairro, por favor?" Pedido e confirmação sempre humanos; a loja prefere pedir a corrida, o cliente pode se quiser. Substitui D12 | texto confirmado; antes de ligar: conferir regras/cobertura da Uber e quem responde por perda |
| M15a-3 | IA explica, pede o bairro e passa à equipe; para na hora se falarem de valor da corrida, horário, endereço completo, pagamento, joia cara, perda ou garantia. Fica 🟡 até conferir a Uber | confirmado |
| M15b | 🟢 horário normal (D2), feriados e domingo confirmado pela agenda; domingo sem confirmação = equipe | confirmado |
| M15c | 🟢 cartão até 10x sem juros, Pix, dinheiro, sem boleto; desconto à vista existe (dinheiro ou Pix), percentual só a equipe; encomenda: normalmente 50% de entrada e 50% depois, cada parte no cartão, Pix ou dinheiro. Equipe: chave Pix, percentual, comprovante, "já paguei", valor em reais | confirmado |
| M15d | 🟢 explica o envio pelos Correios (base atual); ao querer enviar, passa à equipe. Equipe: valor do frete, rastreio, "já chegou?", atraso, extravio, seguro | confirmado |
| M15e | 🟢 níveis, não fazemos, prazo, garantia e pedir foto para o preço (chegou, equipe). Prazo: "em média **15 dias úteis**, podendo sair antes" (corrige D6/base atual, que diz 15 dias). Garantia: "Sim! O Intermediário tem 6 meses e o Avançado, 1 ano de garantia para qualquer defeito na aplicação 😊 Como em qualquer banho, o uso e o atrito do dia a dia podem causar desgaste natural e arranhões e, por serem próprios do uso, eles não entram na garantia. Nós caprichamos na qualidade do banho e te orientamos com os melhores cuidados para que a sua peça dure bastante 💚" Equipe: valor, "minha peça aceita?", prazo garantido, urgência, reclamação | confirmado |
| M15f | Alianças: tabela por largura, valor **do par**; cotação no Perfil (definida pela loja); 18k = peso × cotação, 16k = peso × 2/3 da cotação; "a partir de" = menor linha da tabela (hoje 16k R$900, 18k R$1.800; substitui D10 e a regra do 18k só orçamento). Tamanho do dedo não muda o valor até o aro 34; acima, equipe. Correção: 18k 3,5 mm = 2,7 g e 4,0 mm = 2,9 g (confirmar com o ourives); 16k 7,0 mm = peso × regra (R$1.950). Tabela também visível no app para a equipe usar no balcão: botão no topo da tela Hoje e atalho na conversa do WhatsApp; toda a equipe consulta, só ADMIN+ muda a cotação, com data da mudança. Link: M15f-5 | confirmado; 2,7 e 2,9 g liberados em 04/12/2026 |
| M15f-4 | Tabela publicada antes do módulo (v0.21.0): tela /tabela-aliancas, 💍 em Hoje e na conversa, cotação com histórico (`cotacoes_ouro`), IA com "a partir de". 18k 3,5 e 4,0 mm liberadas na v0.21.10 (2,7 e 2,9 g, ok do Richard em 04/12/2026). Valor arredonda para o real mais próximo. Backup `cicero-joias-public-20261203-antes-cotacao-ouro.dump` (18 tabelas restauradas, contagens iguais; SQL e troca de cotação ensaiados) | banco aplicado em 03/12/2026 |
| M15f-5 | Link do 16k passa a abrir na largura de 3 mm (`?largura=3`), a linha do "a partir de"; prata 990 também (R$300 = par de 3 mm) | confirmado em 03/12/2026 |
| M15f-7 | Joia sob medida/peça especial: em média 15 dias **úteis**. Base, menu e FAQ atualizados, junto com o banho (M15e) | confirmado em 03/12/2026 |
| M15g | 🟢 Consertos: "a partir de" só com valores aprovados (solda R$20 prata/folheado, R$30 ouro, valores de 30/11/2026; pilha R$20) + pedir a foto para confirmar o valor olhando por ela, sem citar "a equipe". Ex.: "A solda sai a partir de R$30 em ouro 😊 Pode mandar uma foto da peça pra confirmar certinho o valor?" Quando a foto chega: IA não dá valor final; avisa a equipe com **"Orçamento pendente"** (push + selo na conversa). Pilha e ajuste: trazer a peça; ajuste sem valor | confirmado em 03/12/2026, construir com o módulo |
| M15h | 🟢 Compra de ouro: compramos, avaliação na loja, dinheiro ou Pix, valor "diretamente com o Cícero" + link. NUNCA citar grama se o cliente não falou nisso primeiro (às vezes a compra é pela peça); nunca informar valor | confirmado em 03/12/2026, na base |
| M15i | 🟢 Serviço fora das listas: não nega nem promete, pede foto/detalhes ("Pode me mandar uma foto ou explicar um pouquinho mais? Vou verificar pra você 😊") e avisa a equipe. Nas listas: faz / não faz / depende | confirmado em 03/12/2026, construir com o módulo |
| M15j | 🟢 Só saudação de quem já conversou: aos 2 min, "Bom dia! 😊 Como posso te ajudar?", sem aviso extra. Com pendência (pedido, orçamento, promessa), não cumprimenta como assunto novo: equipe. Primeiro contato: boas-vindas com menu | confirmado em 03/12/2026, construir com o módulo |
| M15k | Liberação por assunto: **5 conferências certas seguidas** naquele assunto + ok do Richard na primeira liberação (o app avisa). 👎 bloqueia na hora e zera; preço/prazo errado ou informação inventada bloqueia. Orçamento, negociação, reclamação e pagamento pendente nunca automáticos. Substitui o "20 no total, 3+ por assunto" da T2 | confirmado em 03/12/2026 |

## Revisão geral 1 (03/12/2026; leitura do plano, de `ai-responder.ts`, `ai-prompt.ts` e do schema)
Segunda revisão: em chat novo, só leitura, sem presumir que esta está certa.

| # | Nível | Achado | Proposta | Status |
|---|---|---|---|---|
| R1 | Crítico | `ia_ativa` por conversa responde tudo em ~6 s, sem M11/M15k, e não recheca resposta humana antes de enviar; prompt promete "vou passar para a equipe" (contra M12) | unificar: botão vira "Pausar / Retomar IA"; ligada, só envia assunto liberado, após 2 min, com as travas; modo antigo desligado na entrega B (até C, sem envio automático além do menu/boas-vindas); prompt perde "vou passar para a equipe" | confirmado em 03/12/2026 |
| R2 | Crítico | M19 trata A/B como partes sem IA, mas M6 (finalizar automático) e M9 (promessas, transcrição de enviados) usam IA, antes do teste M18 | **IA só soma:** A só com regras; em B, após teste pequeno (parte dos 100 casos), a IA pode criar cobrança e sugerir encerrar (equipe confirma em 1 toque), nunca tira da lista; em C, encerra sozinha só o tipo de caso com bom acerto e ok do Richard, e um erro volta o tipo à confirmação. Finalização automática (M6/M13d) só em C. OpenAI fora = regras seguem. Nada pago liga antes de R3. Descartadas: só regras; IA decide desde o começo | confirmado em 04/12/2026 |
| R3 | Crítico | M21 cobre R$1 de teste; custo mensal de produção (sugestões, análise, transcrição) não foi autorizado | teto de **R$40/mês** para a IA do módulo (inclui transcrição); aviso a 80%; no teto, a IA para até virar o mês e as regras seguem. O limite de R$1 (M18/M21) continua valendo para os testes | confirmado em 04/12/2026 |
| R4 | Crítico | 1–2 min não cabem no agendador de 10 min; `after()` com espera não foi validado na Vercel | tarefa de 1 min no Supabase, idempotente, a provar antes | técnico: provar antes da parte que depende; mexer no agendador do banco segue M21 |
| R5 | Alto | "Só conta autor humano" × IA que respondeu certo: conversa ficaria Aguardando para sempre; aviso de fechado, menu e "vou verificar" não podem limpar o selo | só resposta humana ou resposta final da IA limpa; as demais não (boas-vindas, menu, aviso de fechado, "vou verificar"). "Não precisa" e Finalizar continuam limpando | confirmado em 04/12/2026 |
| R6 | Alto | M15i "Vou verificar pra você" é promessa: precisa abrir pendência (M9) e vencer a trava antiga contra promessas | permitir só esse texto, sempre com pendência e aviso | confirmado em 04/12/2026 |
| R7 | Alto | Loja fechada + "é robô?": M13 (2 min) e M17 (10 min) podem mandar duas mensagens | M17 substitui M13 nessa conversa: o cliente recebe só a de M17 | confirmado em 04/12/2026 |
| R8 | Alto | "Conferência certa" (M15k) não definida: quem conta, se editada conta, se 1 pessoa basta | acerto = usada sem mudar informação (vírgula/emoji pode) ou 👍; mudar preço, prazo ou informação = erro e zera. Qualquer pessoa da equipe conta; um acerto por conversa; ok final do Richard vendo os 5 exemplos | confirmado em 04/12/2026 |
| R9 | Alto | 2 de 5 contas sem push; "todos avisados" e "equipe já foi avisada" dependem disso | seguir com os 3 já inscritos, que são quem atende; "todos" = esses 3; testar o aviso nos 3 antes da entrega B | confirmado em 04/12/2026 |
| R10 | Médio | Sugestão com preço envelhece se a cotação mudar | refaz a sugestão se a cotação mudar e confere no envio todo texto com valor (inclusive digitado ou já no campo): se mudou, para e pede conferência | confirmado em 04/12/2026 |
| R11 | Médio | Regra "não citar grama" só na FAQ de compra | lista NUNCA + trava no código (compra de ouro com "grama" sem o cliente ter dito): tenta de novo uma vez; errou de novo, vai à equipe | confirmado em 04/12/2026 |
| R12 | Médio | Privacidade: aviso ao cliente e política da OpenAI seguem sem decisão | sem aviso geral; só se o cliente perguntar (M17), explicando que é para agilizar o atendimento. Risco de transparência/LGPD aceito pelo Richard após aviso; antes do primeiro envio automático, conferir a política da OpenAI. Descartados: linha nas boas-vindas; só no site | confirmado em 04/12/2026 |
| R13 | Médio | Fotos de perfil: armazenamento e acesso a planejar (M4a) | iniciais na A; fotos depois, em espaço privado (só equipe logada; apagadas ao desativar), com ok próprio. Nunca no bucket público do WhatsApp | confirmado em 04/12/2026 |
| R14 | Médio | Falta modo de desligar tudo e limite diário no módulo inteiro (só na Etapa 1 antiga) | três chaves (sugestões, envio automático, avisos de fechado) conferidas a cada envio + limite de gasto no banco; só ADMIN+ mexe; GERENTE+ pausa por conversa; 80% e teto avisam ADMIN+ | confirmado em 04/12/2026 |
| R15 | Médio | Uber (M15a-3) e peso 18k (M15f) sem confirmação externa | manter 🟡/ocultos | pendente externo |

## Revisão geral 2 (04/12/2026; chat novo, só leitura do plano e do código)
Veredito: não pronto para a entrega A até as correções técnicas abaixo entrarem no plano da A.

Decisões (confirmadas em 04/12/2026):
| # | Assunto | Status |
|---|---|---|
| R16 | Até a C (M6 automática), o responsável é solto sozinho pelos prazos da M13d se a última mensagem for nossa; a conversa não finaliza nem perde pendência. Exceção à M5 | confirmado |
| R17 | Limpar/apagar conversa: só ADMIN+, com registro de quem fez (hoje qualquer GERENTE+, sem registro) | confirmado |
| R18 | Aviso de fechado (M13) e texto da M17 nunca citam domingo (C6); domingo sem marcação não manda aviso, só avisa a equipe (C4) | confirmado |
| R19 | Na B, sem IA, o aviso de fechado vai para tudo que espera resposta, menos agradecimento, figurinha e número do menu; na C, as fáceis liberadas passam a ser respondidas. Proteções da M13c valem | confirmado |
| R20 | "Ok"/👍 depois de pergunta, valor em R$ ou mídia nossa vira "Aguardando nós" (exceção à T7) | confirmado |
| R22 | "Ausência" do responsável (M13e): ADMIN+ pode passar a conversa a qualquer momento, com registro e aviso ao responsável | confirmado |
| R21 | Follow-up de orçamento: valor em R$ enviado por humano e sem resposta entra na lista "Retomar contato" e avisa a equipe uma vez, em horário de loja, antes de fechar a janela de 24 h; uma pessoa decide e envia; sai ao responder ou "Não precisa". Entrega B. Modelo pago da Meta após 24 h = decisão à parte | confirmado |

Achados técnicos (propostas; fato = arquivo:linha na data):
| # | Nível | Achado | Proposta |
|---|---|---|---|
| T-R2.1 | Crítico | Webhook devolve 200 mesmo se a gravação falhar (`webhook/route.ts:374-408`) e só lê `entry[0].changes[0]` (`:146-147`): mensagem pode sumir | ler todos os itens; erro se não gravou (mensagem repetida não duplica pelo `wa_message_id`). Antes da A |
| T-R2.2 | Crítico | Ações da IA checam só `ativo`, não o papel (`inbox/actions/conversation.ts`) | exigir GERENTE+ lido do banco, na A |
| T-R2.3 | Crítico | `ia_ativa` padrão falso: virar "Pausar" pausaria 651 conversas | campo novo de pausa |
| T-R2.4 | Crítico | IA envia antes de gravar (`ai-responder.ts:532-533`) | reservar no banco → conferir mensagem nova/humano → enviar → gravar; dúvida não reenvia e avisa; envio humano confere a reserva |
| T-R2.5 | Crítico | `proximoDiaDeFuncionamento` começa amanhã (`agenda-loja.ts:185`); não há "aberta agora?" | função nova com testes (madrugada de segunda = hoje 9h) |
| T-R2.6 | Alto | R1 incompleta: "vou confirmar com a equipe" também na agenda (`agenda-loja.ts:212-213`), base (`knowledge-base.ts:130`) e rascunho; base de agendar antiga (`:89`) | alinhar tudo na C |
| T-R2.7 | Alto | Sem chave da OpenAI o import derruba o webhook (`ai-responder.ts:13-18`); sem limite de tempo | carregar só ao usar; tempo limite |
| T-R2.8 | Alto | Teto R$40 inexistente: controle em memória (`ai-responder.ts:51`); transcrição sem teto | reserva de gasto no banco antes de cada chamada |
| T-R2.9 | Alto | "Ninguém no chat" não é medido (só abertura; leitura só do próprio registro) | presença registrada no servidor |
| T-R2.10 | Alto | Push não devolve resultado (`push-dispatcher.ts:74`) | devolver; nada saiu = sem "já foi avisada" |
| T-R2.11 | Alto | Limpar deixa selo órfão; cascata apagaria contagem M15k/M20 | limpar estado junto; contagem à parte, sem cliente |
| T-R2.12 | Alto | Boas-vindas saem com pendência após 7 dias (`webhook/route.ts:39-43`), contra M15j | não enviar com pendência |
| T-R2.13 | Alto | Encaminhar conta como resposta humana (`sent_by`) | não limpa selo; modo antigo da IA também não, na A |
| T-R2.14 | Médio | Legenda de documento perdida (`webhook:254`); log do push com nome e texto do cliente (`push-dispatcher.ts:60`); responsável desativado; madrugada da M13b indefinida | guardar legenda; log sem dados; soltar responsável inativo; madrugada = 22h–7h |

Conferências:
- R10 também no texto já no campo: o envio leva a versão da cotação e pede conferência se mudou. R11: lista NUNCA + barreira no código. R13: espaço privado, envio pelo servidor, limite de tipo/tamanho, iniciais até haver foto. R14: chaves separadas (sugestões, envio, avisos) conferidas a cada envio, limite no banco. Validadas em 04/12/2026 (ver R10, R11, R13, R14).
- M21 não cobre: limpeza de 90 dias, agendador de 1 min, espaço de fotos e marcação em massa da M10: pedir ok em cada.
- R9: 3 aparelhos só com vigilância; sair da conta apaga os aparelhos da pessoa (`perfil/actions.ts:259`). Avisar abaixo de 3; responsável sem push = todos na hora.
- 1–2 min: hora marcada no banco + tarefa de 1 min (na prática 2–3 min); alerta se o agendador parar.

Revisão final (04/12/2026, mesmo chat, esforço maior):
| # | Nível | Achado | Proposta |
|---|---|---|---|
| T-R2.15 | Alto | T-R2.2 é maior: notas também só conferem `ativo` (`inbox/actions/notes.ts:19-22`); server actions rodam de qualquer tela | todas as ações do Inbox exigem GERENTE+ do banco; rota de apagar confere ADMIN+ (R17) |
| T-R2.16 | Alto | Com T-R2.1, a Meta reenvia o pacote inteiro | mensagem já gravada não repete push, contador nem IA; selo gravado na mesma transação da mensagem |
| T-R2.17 | Alto | Hora da Meta pode ser antiga em reenvio: aviso de 2 h sairia na hora | prazos pela hora de recebimento; hora da Meta só para exibir |
| T-R2.18 | Alto | Cliente e atendente no mesmo segundo podem sobrescrever o selo | estado recalculado das mensagens, com trava na conversa |
| T-R2.19 | Alto | Envio que falha depois (`status-order.ts:15`) não devolve o selo | falha volta a "Aguardando" |
| T-R2.20 | Alto | Mensagem nova com o chat aberto não é marcada como lida (`ChatWindow.tsx:284-300`) | marcar lida se está no fim da conversa e com a tela ativa |
| T-R2.21 | Alto | R16 depende de "expediente completo": T-R2.5 entra na A, não na B | funções da agenda na A; soltura calculada na leitura, sem agendador novo |
| T-R2.22 | Médio | "Quem viu": cada um só lê o próprio registro (`rls-seguranca.sql:76`) | na A, bolinhas atualizam ao abrir; ao vivo exigiria mudar permissão (perguntar) |
| T-R2.23 | Médio | 👍 do cliente em orçamento é ignorado (`webhook/route.ts:180-190`) | R20 vale também para reação |
| T-R2.24 | Médio | Selo "há X min" quebra a hidratação | formatar no aparelho |
| T-R2.25 | Baixo | Ícone do app conta as 652 abertas (`push-dispatcher.ts:45-47`); resumo diário pode duplicar (GitHub + Supabase, checagem não atômica) | ícone = Aguardando na A; lembretes da B com reserva atômica |
| T-R2.26 | Baixo | Abrir a conversa manda tique azul ao cliente; lida sem resposta parece descaso | comportamento atual; decidir depois |

## Entrega A — escopo proposto (04/12/2026; detalhado e acompanhado em [PLANO-ENTREGA-A.md](./PLANO-ENTREGA-A.md))
- Correções primeiro: T-R2.1 + T-R2.16 (webhook), T-R2.2 + T-R2.15 (permissões), R17.
- M1 (lido para todos, com T-R2.20), M2 (selo + filtro; R5, R20 + T-R2.23, T-R2.13, T-R2.17–19, T-R2.24), responsável (M3–M5, M13e/R22, R16 + T-R2.21, soltar desativado), iniciais (R13, T-R2.22), Finalizar (M5a), ativação M10, ícone (T-R2.25).
- Fora: lembretes, aviso de fechado, follow-up, presença, pausar IA (B).
- Banco: acréscimos com RLS, backup restaurado, ensaio e ok explícito ao aplicar (M21).
