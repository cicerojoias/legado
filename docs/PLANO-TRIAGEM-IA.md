# Plano — Triagem da IA e lembretes de resposta

> 03/12/2026. Proposta inicial; nada implementado. Começa **depois** de [PLANO-SEGURANCA-REPO.md](./PLANO-SEGURANCA-REPO.md). Contexto da IA: [PLANO-ATENDENTE-IA.md](./PLANO-ATENDENTE-IA.md).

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
| T2 | Começo: (1) sombra; (2) sombra curta e depois endereço, horário, pagamento e Correios; (3) direto em 3–5 conversas. Recomendação: 2, com nenhuma resposta errada em 50+ decisões conferidas | **aguardando confirmação** |
| T3 | Noite e loja fechada | aberto |
| T4 | Lembrete só para a equipe ou também ao cliente | interpretado como equipe; confirmar |
| T5 | Responsável pelos acionamentos | aberto |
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
