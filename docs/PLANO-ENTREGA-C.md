# Plano: Entrega C do módulo de conversas (IA)

Resumo (20/12/2026):
- **O que é:** terceira entrega da M19 (A conversas → B avisos → **C IA**). Dividida (decidido em 18/12) em **C1** (a IA só ajuda a equipe; nada vai ao cliente) e **C2** (a IA responde sozinha, assunto por assunto, só com ok do Richard).
- **Estado:** etapa 0 publicada (v0.21.32). Etapas 1 e 2 publicadas na v0.21.37 (19/12/2026), com ok do Richard. A IA segue sem responder clientes. Decisões 1 a 9 fechadas. Etapa 3 (retomar contato) publicada em 19/12/2026 (v0.21.38, e v0.21.39 com a correção do selo). Etapa 4 (banco da C1) **concluída em 19/12/2026** (banco e `schema.prisma` na produção). Etapa 5 (gasto e chaves) publicada em 19/12/2026 (v0.21.40). Etapa 6 (sugestões) **concluída e liberada para toda a equipe em 20/12/2026** (v0.21.42; ajustes de teclado no celular na v0.21.43, confirmados por USB; `IA_SUGESTOES_CONVERSAS = todos` e redeploy na Vercel). Etapa 7 ("Precisa de você" e "Orçamento pendente") **publicada em 20/12/2026** (`v0.21.44`, `6c254cf`; ainda não vista na tela logada). Etapa 8 (promessas pela IA, transcrição dos áudios enviados e sugestão de finalizar com um toque) **publicada em 20/12/2026** (`v0.21.45`, `15b63fc`, sem mudança no banco; primeiro ciclo do cron sem erros): nada vai sozinho ao cliente. Próxima etapa: 9 (registro do que enviaria M11 e placar por assunto M15k/R8).
- **Por que vale:** em 30 dias foram 322 blocos de mensagens de clientes. Com a loja aberta, a espera mediana por uma pessoa foi de **27 min**; fechada, cerca de 4h40. Só 8% dos blocos com a loja aberta tiveram resposta em até 2 min. Ou seja: na C2, com a regra dos 2 min, a IA seria **a primeira a responder na maioria das conversas** dos assuntos liberados.
- **Custo da OpenAI é pequeno:** estimativa de R$3 a R$6 por mês (teto R3: R$40).
- **Risco novo, da Meta:** desde 01/10/2026 ela cobra mensagem de atendimento acima de **1.000 por mês**. Sem forma de pagamento cadastrada, o que passar disso **não é entregue, nem as mensagens da equipe**. Hoje são cerca de 620 por mês. Conferir no painel da Meta.
- **Cliente sem telefone (etapa 0):** publicado na v0.21.32 em 18/12/2026. Sem teste manual: o uso normal valida e o Richard relata o que notar.
- **Base:** [PLANO-TRIAGEM-IA.md](./PLANO-TRIAGEM-IA.md) (R vence M, M vence T), [PLANO-ENTREGA-B.md](./PLANO-ENTREGA-B.md), [ATENDENTE-IA-FAQ.md](./ATENDENTE-IA-FAQ.md). As decisões são citadas pelo código, sem copiar o texto.
- **Limites:** teste até R$1 (M18/M21) e só com ok na hora; R$40/mês (R3); banco só com acréscimos, backup restaurado e ok; nada automático ao cliente sem ok explícito.

## Seções
Números medidos · O que ficou velho depois da B · O que ainda falta no código · Conferências externas · Desenho técnico · Etapas · Riscos · Decisões abertas · Andamento

## Números medidos
Cópia local do backup de 18/12 (`restauro_8b`), só leitura, só contagens. Bloco = o cliente parou de escrever por 60 s.

| Medida | Valor |
|---|---|
| Mensagens recebidas em 30 dias | 814, em 98 conversas (634 textos, 97 fotos, 33 áudios, 16 vídeos, 34 não suportadas) |
| Mensagens enviadas em 30 dias | 622 (462 da equipe, 95 sem autor, quase todas boas-vindas, 65 do menu) |
| Blocos com a loja aberta | 229: 18 respondidos em até 2 min, 92 entre 2 e 30 min, 99 depois de 30 min, 20 sem resposta |
| Blocos com a loja fechada ou no domingo | 93: mediana de 4h40 até uma pessoa responder |
| Orçamentos em R$ enviados em 90 dias | 44; em **15** o cliente não voltou em 24 h (R21) |
| Áudios recebidos desde 29/11 | 20 de 20 transcritos |
| Base para o teste M18 (90 dias) | 1.933 mensagens recebidas em 242 conversas |

Nem todo bloco precisava de resposta (inclui "ok" e agradecimento). "Loja aberta" usou o horário normal, sem feriados.

## O que ficou velho depois da B
| Decisão antiga | Hoje | Na C |
|---|---|---|
| T6 e M6: agendador de 10 min | tarefa de 1 min no ar (`/api/cron/avisos`) | ajustar: usar a de 1 min. Na prática, "1 min" vira 1 a 2 min e "2 min" vira 2 a 3 min |
| R4: provar o agendador antes | provado na B | cumprido |
| Etapa 1: "não gera com IA automática ligada" (`ia_ativa`) | campo sem uso | descartar; vale `ia_pausada_em` |
| R1: "Pausar / Retomar IA" | botão no ar; pausa lida só pelo aviso da abertura | ajustar: a C passa a respeitar a pausa |
| Pausa tira a conversa do aviso da abertura (`avisos.ts:395`) | fazia sentido com pausa só manual | **corrigir:** na M17 a IA se pausa sozinha, e o cliente que espera sumiria desse aviso. Só a pausa feita por uma pessoa deve valer ali |
| T-R2.9: presença | no ar, mas sair do chat apaga o registro (`presenca.ts`) | ajustar: guardar a hora da saída, para cumprir "abriu e saiu = +2 min" (M11) |
| M11: "cancela se alguém está digitando" | não existe medição de digitação | descartar; a presença já cobre |
| M12: só liga depois dos lembretes | lembretes funcionando (44 enviados até 18/12) | cumprido |
| M12: cobrança do cliente ("oi?") avisa todos | toda mensagem já gera push para todos (M7), menos para quem silenciou a conversa (8b) | sem push extra, só destaque na lista; quem silenciou recebe só os urgentes (decisão 6) |
| M13: texto do aviso de fechado | recusado em 08/12 | refazer: primeira pessoa, sem abrir com "fechado" e sem afirmar que é uma pessoa. Seguem valendo R18 (nunca cita domingo) e uma vez por período |
| M13c: etiqueta "não responder" | descartada na 8b; existe "silenciar", por pessoa | silenciar **não** cala a IA; para isso existe "Pausar IA" |
| R14: três chaves | colunas criadas e desligadas; nenhum código lê e não há tela | construir tela (ADMIN+), registro em Log e leitura a cada envio |
| R19: aviso de fechado na B | não foi feito | passa para a C2 |
| R21: follow-up de orçamento | adiado para a C "com IA" | ajustar: valor em R$ escrito pela equipe se acha **por regra, sem IA**. Pode ser das primeiras etapas |
| M9: promessas | botão e texto no ar; banco já aceita origem `ia` | a IA só soma (frases variadas e áudios enviados) |
| M18: base do teste | backup de 18/12 já restaurado localmente | usar a cópia local; sem ler a produção |

## O que ainda falta no código
| Achado | Onde | Correção |
|---|---|---|
| `sent_by = 'ai'` marca o menu, e qualquer outro valor conta como pessoa | `aguardando.ts:77,129`, `avisos.ts:407` | manter `'ai'` e criar coluna com o tipo (menu, resposta da IA, aviso). Só "resposta da IA" limpa o selo (R5) |
| Gasto sem limite no que já está no ar: transcrição e Assistente (`generate-chat`) | `audio-transcriber.ts`, `generate-chat/route.ts` | os dois passam pelo controle de gasto (T-R2.8). O Assistente ganha limite por usuário e de tamanho, e papel lido do banco |
| Sem tempo limite nas chamadas (T-R2.7) | os dois arquivos | tempo limite; sem chave, desliga só a IA |
| "Vou confirmar com a equipe" em vários pontos (T-R2.6), contra a M12 | `ai-prompt.ts`, `agenda-loja.ts`, `knowledge-base.ts`, `tabela.ts`, `generate-chat` | trocar por decisão interna "acionar". Única exceção: "Vou verificar pra você" (R6), sempre com pendência aberta |
| Base desatualizada: agendar (M15a), domingo sem confirmação (M15b), 50% de entrada (M15c), garantia (M15e), conserto (M15g) | `knowledge-base.ts`, `agenda-loja.ts` | alinhar aos textos já confirmados |
| Boas-vindas saem mesmo com pendência depois de 7 dias (T-R2.12) | `webhook/route.ts` | não enviar com pendência |
| Legenda de documento ainda se perde (T-R2.14) | `webhook-core.ts` (`conteudoDaMensagem`) | guardar a legenda |
| Qualquer envio depois do menu invalida o número escolhido (M22a) | `ai-responder.ts` | ajustar junto com o primeiro envio automático, com teste |

## Conferências externas (18/12/2026)
**OpenAI, modelos e preços** ([modelo](https://developers.openai.com/api/docs/models/gpt-6-luna), [preços](https://developers.openai.com/api/docs/pricing), [descontinuações](https://developers.openai.com/api/docs/deprecations))
- `gpt-6-luna`: atual, sem data de desligamento. Por 1M de tokens: entrada US$0,10, entrada em cache US$0,01, gravação do cache US$0,125, saída US$0,50. Aceita imagem, saída em formato fixo e raciocínio `none`. O próximo em preço, `gpt-6.1-terra`, custa 10 vezes mais. **Manter o luna.**
- `gpt-transcribe`: atual, US$0,0045 por minuto, sem data de desligamento.
- Conta: cerca de 6 mil tokens de entrada e 300 de saída ≈ US$0,00075 (R$0,004, com dólar suposto a R$5,50). 600 chamadas por mês ≈ R$2,50, mais áudio e fotos.

**OpenAI, dados (R12)** ([dados](https://developers.openai.com/api/docs/guides/your-data), [privacidade](https://openai.com/enterprise-privacy/), [DPA](https://openai.com/policies/data-processing-addendum/))
- Não treina com dados da API, salvo se a conta autorizar. **Conferir na conta se o compartilhamento está desligado.**
- Textos e fotos ficam até 30 dias em registro de abuso; áudio transcrito não fica guardado. Fotos passam por verificação de abuso infantil.
- `store: false` evita a guarda extra: enviar sempre de forma explícita.
- Não encontramos opção de guardar no Brasil. Há contrato de tratamento de dados (DPA) por formulário; ele não cita a LGPD. Retenção zero depende de aprovação.

**Meta** ([preços](https://developers.facebook.com/documentation/business-messaging/whatsapp/pricing), [política](https://whatsappbusiness.com/policy/), [termos](https://www.facebook.com/legal/Meta-Terms-for-WhatsApp-Business-Platform))
- 1.000 mensagens de atendimento grátis por mês e por número; cobra a partir da 1.001ª. Valor para o Brasil **não encontrado**. Uma página comercial da Meta ainda diz que é grátis; a técnica, mais detalhada e datada, diz que cobra. Vale conferir no painel.
- Automação é permitida na janela de 24 h, com caminho "rápido, claro e direto" para uma pessoa. A opção 0 do menu e a loja cobrem isso. Se o menu sair (M22), algo precisa substituí-lo. Quem pedir uma pessoa vai direto para a equipe.
- A proibição de IA mira quem oferece a IA como produto principal, não o atendimento de uma loja. Dados não podem treinar modelos de terceiros.
- Não encontramos obrigação de avisar que é IA. Vale a M17: nunca fingir ser uma pessoa.

**Meta, cliente sem telefone** ([documentação](https://developers.facebook.com/documentation/business-messaging/whatsapp/business-scoped-user-ids))
- Quem ativa nome de usuário no WhatsApp pode chegar sem `from` e sem `wa_id`. Vem sempre o ID do usuário (`from_user_id` e `contacts[].user_id`). O telefone continua vindo se houve conversa com aquele número nos últimos 30 dias ou se ele está na agenda de contatos que a Meta guarda.
- Envio para o ID: campo `recipient`, sem `to`. Liberado desde julho de 2026, segundo a página. Trocar de número gera ID novo, avisado por mensagem `system`.
- Nomes de usuário chegam "gradualmente em 2026"; data para o Brasil **não encontrada**.
- **Teste local de 18/12** (dados inventados, `scripts/test-webhook-sem-telefone.ts`, fora do git): sem telefone, a mensagem **não é gravada e não gera aviso**, tanto de cliente novo quanto de cliente já conhecido. A rota devolve 500 e o reenvio falha igual. Status e mensagens comuns seguem funcionando; a reação só funcionava por acaso (o filtro por telefone sumia).
- **Produção:** nenhum erro 500 no webhook em 30 dias (18/11 a 18/12).

**Uber (M15a-2)** ([proteção](https://www.uber.com/pt-BR/blog/uber-envios-protecao-de-item), [envios](https://www.uber.com/pt-BR/blog/uber-envios-receba-solicitacoes-de-envio-de-artigos-pessoais-por-meio-do-app-da-uber))
- A proteção **exclui "metais ou pedras preciosas"**, e a Uber diz não responder pelos itens. Na prática, perda de joia pode ficar com a loja.
- Santa Rita e Bayeux não aparecem nas páginas lidas; a cobertura se confere no app.
- Recomendação: a IA não oferece nem explica; a equipe combina, como na base atual.

## Desenho técnico
1. **Hora marcada no banco:** mensagem nova grava "analisar a partir de" (+1 min) na conversa e zera a espera anterior. A tarefa de 1 min só pega o que venceu. Sem espera dentro do webhook.
2. **Avisos nunca esperam a IA:** a rota responde depois dos avisos, e a IA roda em seguida (`after`, sem espera dentro), com tempo limite por chamada e máximo por rodada. Declarar o tempo máximo da rota. Assim não precisa de tarefa nova no Supabase.
3. **Uma chamada, formato fixo:** responder, acionar ou ignorar; assunto; item da base; texto; motivo. Regras grátis antes (só "ok", vídeo, documento, não suportada, áudio sem transcrição). Resposta fora do formato, recusada ou cortada = acionar.
4. **Conferência no código:** bloqueia preço, prazo, link ou promessa fora da base; "grama" sem o cliente ter dito (R11); cotação que mudou (R10). O texto do cliente é tratado como dado, nunca como ordem.
5. **Controle de gasto:** reserva no banco antes de cada chamada e acerto depois, por mês. Aviso a 80%; no teto, a IA para e as regras seguem.
6. **Envio automático (C2):** reservar → conferir de novo (chaves, pausa, presença, pessoa nos últimos 30 min, mensagem nova, janela de 24 h) → enviar → gravar. Na dúvida, não reenvia e avisa a equipe. O envio humano confere a reserva. Só vale para mensagem recebida depois de ligar.
7. **Dados:** sem nome e telefone nos campos; telefone, CPF, CEP e e-mail mascarados no texto; `store: false`. Fotos vão como estão, no máximo 2, em resolução baixa.
8. **Banco (só acréscimos):** sugestões e decisões (apagadas junto com a conversa), gasto do mês, placar por assunto (sem dados de cliente, T-R2.11), hora da análise na conversa, tipo da mensagem automática. RLS ligado e sem acesso anon/authenticated. Limpeza de 90 dias (M20) pela própria rota, com ok próprio.
9. **Código antigo:** aproveitar do git (`9416163^`) a montagem do contexto e das fotos. Não trazer de volta o erro na importação, o controle em memória nem o "responder pendências ao ativar".

## Etapas
Cada etapa: `tsc`, teste local da área (Postgres 55433), commit, versão, ok quando a regra pede, deploy acompanhado e teste logado.

### Antes da C
0. **Cliente sem telefone** (publicado na v0.21.32 em 18/12/2026): guardar o ID da Meta no contato, reconhecer o cliente pelo ID ou pelo telefone, aceitar contato sem telefone, enviar por `recipient` (texto, mídia, reação, modelo, encaminhar, boas-vindas) e tratar a troca de número. Mexe no banco: SQL só com acréscimos e telefone opcional, backup restaurado e ok. Pronto: o teste local passa e cliente conhecido não vira contato duplicado.

### C1: a IA ajuda a equipe (nada vai ao cliente)
1. **Base e prompt alinhados**, conferência no código e mascaramento. Sem custo. Pronto: testes locais das travas.
2. **Teste M18** (ok próprio; até 100 casos; até R$1). Cópia local; respostas fora do repo. Estimativa medida em 18/12: R$0,55 a R$0,65 por rodada de 100, então cabe uma rodada cheia e uma repetição pequena. Pronto: Richard revisou as respostas e fechou o tom (M16a).
   - **Feito em 19/12/2026 (v0.21.37):** 100 casos (37 respondidos, 59 para a equipe, 4 ignorados) e 52 repetidos depois dos ajustes; R$0,64 no total, estimado pelos tokens. Corrigidos: loja já fechada no dia, botão de orçamento de banho, opções do menu (0 e 5 vão para a equipe sem custo), pergunta sobre os serviços e preço da solda. Depois da repetição entrou só a regra de não supor gênero nem copiar os exemplos, sem novo teste.
3. **Retomar contato (R21)**, só regras: lista e um push à equipe antes de a janela fechar. Independe da IA. Pronto: testes de horário e de não repetir.
   - **Feito em 19/12/2026 (v0.21.38), sem banco:** regra em `retomar.ts`, usada pela lista (filtro "Retomar") e pelo push `wa-retomar`.
   - **Preço (decidido em 19/12/2026):** "R$ 120" ou centavos ("120,00"), só em mensagem da equipe (`valor-no-texto.ts`). Número solto não conta; medidas, comprovante, chave Pix, "sinal de" e "está pronto" ficam de fora. Mensagem para orientar a equipe a usar um dos dois formatos preparada em 19/12; quem envia é o Richard.
   - **Horário:** 2 h antes de a janela fechar e pelo menos 2 h depois do preço; loja fechada = expediente anterior, 1 h antes de fechar, ou a próxima abertura se ainda sobrarem 30 min. Sem horário = só lista. Domingo sem marcação conta como aberto.
   - **Silêncio (decisão 6):** quem silenciou vê só na lista; se todos silenciaram, vai para todos.
   - **Medida (90 dias, cópia local):** 36 avisos, cerca de 3 por semana, e 4 só na lista. Só com "R$" seriam 16.
4. **Banco da C1**: SQL, volta atrás, ensaio, backup restaurado e ok.
   - **Ensaiado e aplicado em 19/12/2026** (`prisma/sql/entrega-c-ia.sql`). Tabelas `wa_sugestoes`, `wa_gasto_ia` e `wa_placar_assuntos`; colunas `wa_conversations.analisar_em`, `wa_messages.automatica` e `wa_settings.teto_ia_centavos` (4000).
   - **Para o código:** "Limpar" mantém a conversa, então precisa zerar `analisar_em` também (as sugestões já somem com as mensagens). Custo em micro-reais (1 real = 1.000.000), convertido do dólar no código.
5. **Gasto e chaves (R3, R14)**: controle, tela para ADMIN+, uso do mês na Meta no Perfil (só SUPER_ADMIN, decisão 4), e transcrição e Assistente dentro do limite. Pronto: teto simulado para a IA e mantém os avisos.
   - **Codificado em 19/12/2026 (v0.21.40), sem mudança no banco.** Toda chamada paga passa por `chamarComTeto` (`ia-gasto.ts`): reserva o custo máximo, chama uma vez, acerta pelo real. Erro respondido pela OpenAI devolve a reserva; demora ou conexão caída conta como gasta. Dólar fixo em R$6, de propósito acima do câmbio: o valor na tela é estimativa, a fatura da OpenAI é que vale.
   - **Chaves travadas (decidido em 19/12/2026):** aparecem como "Em breve" e o servidor recusa ligar. Cada uma entra em `CHAVES_LIBERADAS` (`chaves-ia.ts`) só quando a função dela for publicada, com ok do Richard. Desligar é sempre permitido.
   - **Assistente:** 20 gerações por hora por pessoa (contadas em `logs`, sem o texto), pedido de até 1.000 letras, últimas 6.000 da conversa, 30 s de limite.
   - **Avisos:** 80% e teto para ADMIN+, 800 mensagens na Meta para o SUPER_ADMIN; uma vez por mês cada (`consumo-avisos.ts`). O do teto sai quando sobram menos de R$0,05.
   - **Áudio:** só até 10 min (cerca de R$0,27) é transcrito; um áudio de horas gastaria boa parte do teto sozinho.
   - **Logs:** o uso do Assistente só aparece no filtro próprio, fora de "Todas as ações".
   - **Limites conhecidos:** queda do servidor no meio de uma chamada deixa a reserva contando até virar o mês; a contagem da Meta perde as conversas limpas ou excluídas; áudio que chega no teto não é transcrito depois.
6. **Sugestões (M14)**: cartão com Usar, 👍, 👎, × e "Sugerir agora". Liga com ok. Pronto: teste no celular.
   - **Codificado em 20/12/2026 (v0.21.41), sem mudança no banco e com a chave travada.** Núcleo em `sugestoes.ts`, marca e trava em `marca-analise.ts`, tela em `SugestaoCard.tsx`. O que o plano não dizia:
     - **Trava:** quem gera troca `analisar_em` por "agora + 24 h" (conversa tomada); 90 s depois, o "Sugerir agora" pode tomar de novo. Se o servidor cair no meio, a tarefa não repete sozinha.
     - **Gerar fora da tela:** a ação responde na hora e a IA roda em `after`; as server actions entram em fila no navegador, e esperar a IA travaria as outras.
     - **Falha da OpenAI** vira "Precisa de você: a IA não conseguiu responder agora", gravada: abrir o chat de novo não paga outra vez.
     - **Refazer** só cartão com texto; "Precisa de você" não cita hora nem valor. Mensagem encaminhada não conta como resposta, igual ao selo.
     - **"Não precisa" no Retomar** não desmarca se o cliente está com o selo "Aguardando": a pergunta nova continua de pé.
     - **R8** (`sugestao-texto.ts`): mesmas palavras = acerto; número ou "não" trocado = erro; outras mudanças ficam sem resultado, e a etapa 9 não deve contá-las como acerto.
     - **Já vale ao publicar, mesmo com a chave desligada:** aviso da cotação no envio (R10; sem resposta em 4 s, envia), chat preso à última mensagem quando a área encolhe e textos da Uber no Assistente.
   - **Testado (20/12/2026, sem custo):** `test-sugestoes.ts` (todos os casos do "Pronto quando"), `test-ia-travas.ts` e os de gasto, webhook, avisos, promessas, retomar e finalizar; `test-cartao-sugestao.mjs` monta a conversa real com dados fictícios no celular e no computador. **Não visto:** tela logada, OpenAI de verdade, tempo real e tarefa de 1 min na Vercel.
   - **Revisão antes do push (20/12/2026):** 7 pontos achados e corrigidos, com teste: cartão refeito quando a equipe marca, muda ou apaga o dia da loja; cartão parado na tela conferido a cada 1 min; mudança na caixa durante a conferência da cotação segura o envio; texto não some ao enviar áudio (a Meta não entrega legenda em áudio); apagar a sugestão sem enviar devolve o cartão; a busca no chat não volta para o fim quando o teclado fecha; "ok" a preço só com centavos segue a mesma regra do selo.
   - **Para ligar (cada passo com ok do Richard):** conferir o gasto real da chave "legado teste 2"; ele cria `IA_SUGESTOES_CONVERSAS` na Vercel com o id da conversa dele; `chave_sugestoes` entra em `CHAVES_LIBERADAS` e publica; ele liga a chave em Configurações.
   - **Roteiro do teste com a IA de verdade (guiar o Richard um passo por vez; andamento no fim do item 6):**
     1. Richard vê no painel da OpenAI o gasto da chave "legado teste 2" (teste local) e, para ter a base de comparação, o da chave do app (`legado-cicerojoias`), que é a que as sugestões vão usar. **Feito em 20/12/2026** (painel, 1 a 20/12): teste local US$ 0,11 em 144 chamadas, como estimado; app US$ 0,04 em 58 chamadas (base de comparação).
     2. Richard abre no app a conversa do número pessoal dele e copia o id do endereço (`/inbox/<id>`). O id vai direto para a Vercel, não para o chat nem para o repo.
     3. Richard cria `IA_SUGESTOES_CONVERSAS` na Vercel (só Production) com esse id. Não publicar por isso: o passo 4 já publica.
     4. Com ok próprio: `chave_sugestoes` entra em `CHAVES_LIBERADAS`, commit e push. `test-sugestoes.ts` e a versão do Perfil mudam junto (o teste hoje confere que a chave está travada). **Feito em 20/12/2026** (v0.21.42, `1482b1b`): variável criada só em Production, testes locais ok (`test-sugestoes` 37, `test-ia-gasto` 18, travas 18 grupos), deploy pronto, login e bloqueios respondendo. O Postgres local da porta 55433 não existia mais: os testes rodaram num banco temporário montado do `schema.prisma`.
     5. Com ok próprio (autoriza chamadas pagas): Richard liga "Sugestões para a equipe" em Configurações do Inbox.
     6. Testes, escrevendo do celular pessoal para a loja e olhando o app: (a) "Onde fica a loja?": cartão em 1 a 2 min; (b) duas mensagens seguidas: um cartão só; (c) preço de solda: "a partir de"; (d) foto pedindo orçamento de banho: "Precisa de você"; (e) áudio curto: cartão depois da transcrição; (f) buscar a peça pela Uber: texto aprovado; (g) joia sob medida: "Vou verificar pra você" e, ao enviar, lembrete de 2 h; (h) "ok, obrigado": nada; (i) Usar, 👍, 👎, × e "Sugerir agora"; (j) outra conversa qualquer: nenhum cartão. Domingo ou feriado sem marcação, pergunta de horário vai para a equipe: é o esperado.
        - **Visto em 20/12/2026 (domingo, v0.21.42, só na conversa do Richard):** chave ligada, com R$ 0,00 no contador. (a) passou: o cartão apareceu sozinho em cerca de 2 min, com o endereço certo; "Sugerir agora" apareceu na hora, pelo tempo real. (i) em parte: 👍 ficou marcado; Usar e enviar entregaram a mensagem uma vez só e o cartão sumiu; o cartão volta ao apagar o texto; 👎 e 👍 trocam a marca; × fecha e mostra "Sugerir agora"; "Sugerir agora" mostra "Preparando sugestão…" e traz cartão novo em cerca de 5 s (celular por USB). (b) e (c) passaram: três mensagens seguidas (conserto, prata, quebrada) viraram um cartão só, com "a partir de R$20" e pedido de foto. O cartão refeito veio sem o "a partir de" e sem o "?" final: a IA varia. (d) passou: "Precisa de você: pediu valor de banho e enviou foto da peça", em 93 s. (f) passou: texto aprovado da Uber, igual ao da base, em 93 s; com o orçamento do banho ainda pendente, a mesma pergunta vira "Precisa de você", porque a IA lê tudo o que está sem resposta. (g) passou: "Vou verificar pra você" e, ao enviar, lembrete para segunda às 11h (2 h de loja, porque era domingo). (e) passou, com voz sintética: o cartão trouxe "De segunda a sexta, funcionamos das 9h às 17h, sem fechar para o almoço" em pouco mais de 3 min, no máximo. (h) passou: depois de resposta sem pergunta, "ok, obrigado!" não deixou cartão nem botão; logo depois de uma pergunta da loja, o "ok" vira "Precisa de você", que é a regra R20. **(j) passou (20/12/2026, SQL só leitura no Supabase):** `conversas_com_sugestao = 1`, `total_sugestoes = 10` (`6` respostas, `3` "Precisa de você", `1` ignorada), custo estimado das sugestões `R$ 0,0421`. **Teclado no celular corrigido e confirmado por USB (`v0.21.43`, `d48074a`):** (A) `MessageInput.tsx` não dá mais foco ao inserir texto (`pendingText`: "Usar", Orçamento e Assistente) em tela de toque (`fineHover: false`), mantém fechado ao enviar com teclado fechado e mantém aberto ao enviar com teclado aberto (no computador, foco segue igual). Testado no aparelho real via Orçamento (`400` letras inseridas, `teclado: false`, `focused: false`), envio com teclado fechado (`depoisTeclado: false`, `depoisFocado: false`, `depoisLen: 0`) e envio com teclado aberto (`depoisTeclado: true`, `depoisIh: 458`, `depoisFocado: true`, `depoisLen: 0`), sem chamada paga. (B) `interactiveWidget: "resizes-content"` no `viewport` de `src/app/layout.tsx`: com o teclado aberto, a página encolheu de `775 px` para `458 px` (`visualHeight: 458`), caixa `Mensagem...` inteira visível (`top 344`, `bottom 386`) e barra de baixo (`64 px`) acima do teclado sem cobri-la. Melhoria opcional futura: esconder a barra de baixo dentro de uma conversa aberta no celular para liberar mais 64 px de chat. **Ferramentas do teste por USB:** `scripts/celular/` (fora do git): `enviar.py` manda do WhatsApp pessoal só para a loja e `app.mjs` lê a conversa do teste pela depuração do Chrome (antes: `adb forward tcp:9333 localabstract:chrome_devtools_remote`).
     7. Conferir nos registros da Vercel que não há erro de `[sugestoes]` e o gasto no painel do app. Cerca de R$0,0045 por chamada; o roteiro todo fica perto de R$0,10. **Feito em 20/12/2026:** nenhum erro de `[sugestoes]` nos registros da Vercel (últimas 24 h). Gasto no app (`Inbox → ⋮ → IA`): **R$ 0,05** (base: R$ 0,00; R$ 0,0421 das sugestões + transcrição de áudio e arredondamento). Painel da OpenAI (`legado-cicerojoias`, 1 a 20/12): **US$ 0,05** em **66 solicitações** (base: US$ 0,04 em 58 → **+US$ 0,01** em **8 chamadas**).
     - **Se algo sair errado:** desligar a chave em Configurações para tudo na hora, sem publicar.
   - **Plano (20/12/2026, decisões fechadas; ok do Richard para codificar e testar localmente; publicar, ligar a chave e chamada paga pedem ok à parte). Sem mudança no banco.** Os textos da Uber (explicação e aviso) passam nas travas de `conferirResposta` e `ajustarEstilo`.
   - **Gerar:** o webhook marca `analisar_em` (hora do servidor + 60 s) só para mensagem de verdade, não para `system`. A tarefa de 1 min gera depois de responder os avisos (`after`), com limite de conversas por rodada e `maxDuration` declarado (Vercel, conferido em 20/12/2026: padrão de 300 s com Fluid; a soma das chamadas de 20 s precisa caber com folga).
   - **Sem gasto dobrado:** cada rodada toma a conversa com um `UPDATE` condicional em `analisar_em`; "Sugerir agora" usa a mesma trava. Uma tentativa só, sem repetição automática em falha (demora conta como gasta); quem recupera é o "Sugerir agora".
   - **Gasto:** `analisarConversa` recebe a chamada já embrulhada em `chamarComTeto`, com `maxRetries: 0`; a 2ª tentativa da "grama" reserva de novo. O arquivo continua sem banco (os testes dependem disso).
   - **Sem enxurrada ao ligar:** marca vencida há mais de alguns minutos é ignorada.
   - **Zerar `analisar_em`:** envio de pessoa, Limpar, Finalizar e "Não precisa".
   - **Áudio:** a transcrição pode passar de 1 min; adiar enquanto houver áudio recente sem texto.
   - **Falha achada:** `mensagensNovas` conta envio da equipe que falhou ou foi apagado como resposta, e o cliente ficaria sem sugestão. Filtrar ao carregar.
   - **Tela:** `wa_sugestoes` não chega pelo tempo real (RLS, sem acesso `authenticated`). O sinal é o `UPDATE` em `wa_conversations`, que já chega; o cartão busca por server action (GERENTE+, papel lido do banco). Tomar a conversa dispara esse sinal **antes** de a sugestão existir: depois de gravá-la, fazer um segundo `UPDATE` na conversa. O cartão também busca ao voltar para o app (`WAB_RETOMADA`).
   - **Cartão velho some:** mensagem nova do cliente, resposta de pessoa, janela de 24 h fechada ou chave desligada. Mudou o dia, o período da saudação, a situação da loja (aberta/fechada) ou a cotação (R10): refaz ao abrir o chat. Sem isso, "boa noite, já fechamos" apareceria às 9h. É chamada paga só por abrir: vale apenas com mensagem do cliente sem resposta, dentro das 24 h, com a mesma trava e os mesmos portões.
   - **"Usar":** hoje inserir texto apaga o que já estava digitado (`MessageInput`); a sugestão entra abaixo do que a pessoa escreveu. O envio leva o id da sugestão e o servidor guarda se a informação mudou (`resultado`, R8; a contagem fica na etapa 9).
   - **R10 no envio:** texto com valor em reais e cotação mudada desde que o chat abriu = pede confirmação, sem impedir o envio. Mexe no envio da equipe: entra no pedido de ok do push.
   - **R6:** enviar sugestão com "Vou verificar pra você" cria o lembrete de 2 h de loja.
   - **"Sugerir agora":** 20 por hora por pessoa, separado do Assistente.
   - **Portões:** tarefa de 1 min, "Sugerir agora" e refazer ao abrir conferem, nesta ordem, a chave, a lista de teste e o teto.
   - **Lista de teste (`IA_SUGESTOES_CONVERSAS`, na Vercel):** é por **conversa**, não por pessoa (por pessoa, todas as conversas seriam analisadas e cobradas). Ausente = nenhuma; `todos` = todas; ou ids de conversa separados por vírgula (o id aparece no endereço `/inbox/<id>`; nunca telefone). Mudança de variável na Vercel só vale em publicação nova: liberar para todos exige publicar de novo.
   - **× e 👎:** o × fecha o cartão para todos (só há um `fechada_por`). 👍 e 👎 só ficam registrados; bloquear assunto é da etapa 9.
   - **Uber (decisão 7):** muda `knowledge-base.ts` (serviços, FAQ e NUNCA), `ai-prompt.ts` (`ASSUNTOS_DA_EQUIPE` e "SEMPRE ACIONAR"), D12 em `ATENDENTE-IA-FAQ.md` e o caso de `test-ia-travas.ts`. O Assistente lê a mesma base e muda junto. `buscar_ou_entregar` segue proibido no envio automático (C2).
   - **Fora desta etapa:** fotos para a IA (hoje ela só sabe que chegou uma foto; envio tem ok próprio), push de sugestão, placar (etapa 9) e limpeza de 90 dias (M20, ok próprio antes de março de 2027).
   - **Pronto quando** (`scripts/test-sugestoes.ts`, OpenAI simulada, cópia da estrutura de `c1_ensaio2`): mensagem nova zera o relógio; envio de pessoa, Limpar, Finalizar e "Não precisa" desmarcam; duas rodadas e "Sugerir agora" juntas = 1 chamada; chave desligada ou conversa fora da lista = 0 chamadas; marca velha ignorada ao ligar; áudio sem texto adia; no teto, nada é chamado; envio da equipe com falha ou apagado não conta como resposta; cotação ou dia mudou = refaz. Mais os casos da Uber em `test-ia-travas.ts`.
   - **Custo:** no M18, 144 chamadas custaram R$0,64, cerca de R$0,0045 cada. São cerca de 250 pagas por mês (322 blocos menos os resolvidos por regra), mais as refeitas de manhã e "Sugerir agora": **R$1 a R$3 por mês**, dentro do teto. Quase sem desconto de cache.
   - **Expectativa:** no M18 (amostra variada), 37 de 100 tiveram resposta pronta e 59 foram para a equipe.
   - **Decisões da etapa:** (a) ~~o que o cartão mostra quando a IA não sabe responder~~ **decidido em 19/12/2026:** uma linha curta com o motivo ("Precisa de você: quer orçamento de banho e já mandou a foto"), sem texto pronto; (b) ~~como ligar~~ **decidido em 20/12/2026:** primeiro só na conversa do número pessoal do Richard (lista de teste em variável na Vercel, sem id no código: repo público), depois para todos; (c) ~~texto do aviso da Uber~~ **aprovado em 20/12/2026**, ver decisão 7. Ligar a chave autoriza chamadas pagas contínuas na chave de produção.
7. **"Precisa de você" e "Orçamento pendente" (M12, M15g)**: motivo na lista e no chat.
   - **Publicada em 20/12/2026 (`v0.21.44`, `6c254cf`; decisão: só lista e chat, sem aba nova e sem push novo; sem mudança no banco e sem custo de OpenAI).** Regra única em `src/lib/whatsapp/atencao-ia.ts` + tipos/rótulos puros em `atencao-ia-texto.ts`: lê a última sugestão `tipo = 'resposta'` de `wa_sugestoes` só com `chave_sugestoes` ligada, conversa liberada, `acao = 'acionar'`, não fechada/usada, dentro de 24 h e ainda batendo com a última mensagem do cliente sem resposta (`orcamento_com_foto` = **Orçamento pendente**, demais = **Precisa de você**). Integrado em `ConversationList.tsx`, `GET /api/whatsapp/conversations`, `ConversationItem.tsx` (linha própria no celular), `VirtualizedConversationList.tsx` (atualização/limpeza em tempo real), `sugestoes.ts` e `SugestaoCard.tsx`. Validado com `tsc`, eslint nos arquivos alterados, `build`, `test-ia-travas.ts` (18 grupos) e `test-atencao-ia.ts` (10 casos, banco simulado). Não rodados: `test-sugestoes.ts` e `test-retomar.ts` (Postgres local na porta `55433` não estava no ar). Deploy pronto em produção; rotas públicas e bloqueios conferidos (200/307/401). Ainda não visto na tela logada.
8. **Promessas pela IA (M9)** transcrição de todos os áudios enviados (decisão 8) e sugestão de finalizar, confirmada com um toque (decisão 9).
   - **Decisões fechadas em 20/12/2026 (sem mudança no banco):** (a) promessa nova pega pela IA (texto variado fora da regex ou áudio enviado) cria o lembrete direto em `PromessasCard` (`origem: 'ia'`, prazo ajustável em 1 toque e `×` para cancelar), igual à R6; (b) mesmo portão `chave_sugestoes` + `IA_SUGESTOES_CONVERSAS` (zero tabela/coluna/variável nova, desliga em Configurações → IA) + aviso fixo discreto na barra de gravação e prévia de áudio; (c) só publicar depois de o Richard avisar a equipe no grupo sobre os áudios enviados irem inteiros para a OpenAI.
   - **Custo estimado (dólar R$6, teto R$40/mês):** áudios enviados ~R$0,027/min (R$1,60 a R$4,10/mês para 60–150 min), promessas IA ~R$0,40 a R$1,20/mês, finalizar ~R$0,15 a R$0,30/mês (somado ao que já roda: ~R$4,50 a R$12,50/mês). Volume real de minutos enviados não medido (Postgres local `55433` parado).
   - **Publicada em 20/12/2026 (`v0.21.45`, `15b63fc`, ok do Richard; foi junto `5929516`; sem mudança no banco):** `audio-transcriber.ts` (`transcreverAudioEnviado`), `promessas-ia.ts`, `sugestao-finalizar.ts`, `FinalizarSugestaoCard.tsx`, aviso em `MessageInput.tsx`, atualização em tempo real em `PromessasCard.tsx`, gatilhos `after()` em `send-media`, `send` e `cron/avisos`. Validado localmente com `tsc` (0), `test-etapa8.ts` (3/3 grupos, R$0), `test-atencao-ia.ts` (10/10), `test-ia-travas.ts` (18/18) e ESLint em `FinalizarSugestaoCard.tsx` (0). Deploy `dpl_8tkzJfg993CgPqCcze5VWK986mYq` **Ready** (38 s); `/login` 200, `/inbox` e envios 307 → `/login`, cron e webhook sem chave 401. Primeiro ciclo do cron em produção sem erro: `[cron/avisos] finalizar { avaliadas: 5, sugeridas: 3, descartadas: 2 }` (4 ciclos seguidos limpos até `01:13Z`). Ainda não visto na tela logada (nem testado com envio real de áudio/promessa).
   - **Revisão pós-deploy (20/12/2026):** sem falha crítica de segurança, RBAC, vazamento em log ou perda de dados; portão `chave_sugestoes` + `IA_SUGESTOES_CONVERSAS` desliga tudo na hora e teto `chamarComTeto` protege custo (regras grátis seguem). **2 melhorias leves para o próximo ajuste de código:** (a) em `abrirSugestaoFinalizar`, checar `fechada_em` em qualquer linha `tipo = 'finalizar'` do mesmo `mensagem_id` (evita o cartão voltar se duas rodadas lentas do cron se sobrepuserem); (b) mascarar `wa_promessas.trecho` antes de gravar (também no caminho manual/regex de `MessageInput.tsx`), evitando CPF/telefone no corpo do Web Push. Nota pré-existente: `send`/`send-media` dependem do cookie assinado de 10 min do proxy sem reler `ativo`/`role` no banco; `take: 60` no cron ignora pendências além das 60 mais recentes até as anteriores andarem.
9. **Registro do que enviaria (M11)** e placar por assunto (M15k, R8). Nada sai.

### C2: a IA responde sozinha (cada ligação com ok)
10. **Envio por assunto**: um assunto por vez, começando por endereço e horário. Antes: ok da R12, M22a e T-R2.4 testados. Pronto: 5 acertos seguidos no assunto e ok do Richard.
11. **Loja fechada (M13)**: texto novo aprovado antes de ligar.
12. **"É robô?" (M17)**: texto e espera aprovados; corrigir antes o aviso da abertura.
13. **Finalização automática (M6, M13d)**: uma semana só registrando; nunca com promessa aberta.

## Riscos
| Risco | Proteção |
|---|---|
| Resposta errada ao cliente | C1 inteira sem envio; liberação por assunto; trava no código; 👎 bloqueia na hora |
| Passar de 1.000 mensagens no mês e a Meta parar de entregar, inclusive as da equipe | conferir o pagamento; contar os envios do mês; aviso ao SUPER_ADMIN a 80%; a IA para antes da equipe |
| IA falar por cima de alguém | presença, 30 min desde a última pessoa, reserva antes do envio |
| OpenAI lenta atrasar lembretes | avisos primeiro, IA depois, com tempo limite |
| Selo sumir sem o cliente ter sido atendido | só a resposta final da IA limpa; falha no envio devolve o selo |
| Equipe confiar demais ou ignorar | mostrar o item da base; amostra semanal revisada |
| Dados de clientes na OpenAI | máscara, `store: false`, sem treino; risco de transparência já aceito na R12 |
| Enxurrada ao ligar | só mensagens recebidas depois da ligação |
| Cliente pedir uma pessoa e a IA insistir | pedido de pessoa = equipe na hora |

## Decisões abertas
Uma por mensagem, nesta ordem:
1. ~~Dividir em C1 e C2.~~ **Decidido em 18/12/2026:** duas partes seguidas, C1 e depois C2.
   - Entrou na frente: cliente sem telefone (etapa 0). **Decidido em 18/12/2026:** corrigir antes da C1.
2. ~~Fechar a R12 (política da OpenAI).~~ **Decidido em 18/12/2026:** encerrada. Na C1, mascarar telefone, CPF, CEP e e-mail e enviar `store: false`, também no assistente de rascunho atual (`generate-chat`), que hoje não faz nenhum dos dois. O registro de abuso de até 30 dias continua. Contrato de dados (DPA) fica opcional.
3. ~~Ok para o teste M18 (dados, destino e valor).~~ **Decidido em 18/12/2026:** autorizado enviar à OpenAI até 100 casos reais dos últimos 90 dias, da cópia local, só texto e áudio já transcrito (sem fotos), com telefone, CPF, CEP e e-mail mascarados, `store: false`, até R$1 no total. Roda depois da etapa 1. Fotos ficam para um teste à parte, com ok próprio.
4. ~~Meta: limite de 1.000 e resposta em uma ou várias mensagens.~~ **Decidido em 19/12/2026:** uma mensagem, e duas só quando ficar longa. Aviso ao chegar a 800 no mês, só para o SUPER_ADMIN, e a IA para antes de 1.000 para sobrar para a equipe. Acompanhamento no Perfil, visível só para o SUPER_ADMIN, como o histórico de versões (entra na etapa 5).
5. ~~"Pausar IA" cala só o envio ou também as sugestões.~~ **Decidido em 19/12/2026:** cala só o envio ao cliente. As sugestões para a equipe e os avisos de cliente esperando continuam.
6. ~~Quem silenciou a conversa recebe os avisos novos?~~ **Decidido em 19/12/2026:** só os urgentes (reclamação ou pedido de uma pessoa). O resto, como orçamento pendente, fica só no destaque da lista. Se todos silenciaram a conversa, o aviso vai para todos.
7. ~~Uber.~~ **Decidido em 19/12/2026:** a IA explica com o texto da M15a-2, pede o bairro e avisa a equipe; uma pessoa confirma cada corrida. Segunda etapa (cliente mandou o bairro): a IA **sugere à equipe** uma mensagem que já avisa que a proteção da Uber não cobre perda de metais, joias e pedras preciosas. Texto **aprovado em 20/12/2026** (troca o "Quer seguir assim mesmo?", que soava pesado e não dava alternativa): "Só um aviso antes de pedir a corrida: a proteção da Uber não cobre perda de joias, metais e pedras preciosas, tá? Se preferir, você também pode trazer na loja. Como fica melhor pra você?". Falta definir com o Cícero quem responde por uma perda, antes de a IA responder esse assunto sozinha (C2). Base e prompt ainda dizem "só a equipe": mudar na etapa 6.
8. ~~Transcrever os áudios enviados pela equipe.~~ **Decidido em 19/12/2026:** transcrever todos, dentro do teto de R$40 por mês (R3); cerca de R$0,03 por minuto. Avisar a equipe de que o áudio vai inteiro para a OpenAI.
9. ~~Finalização automática na C2 ou depois.~~ **Decidido em 19/12/2026:** na C1, a IA sugere finalizar (regras M6/M13d) e a equipe confirma com um toque. O automático fica para o fim da C2, depois de uma semana só registrando, liberado por tipo de caso com ok do Richard.

**Tom (M16a), decidido em 19/12/2026:** solto e simpático ("pra", "certinho"), no coletivo, com saudação na primeira resposta, repetindo o termo do cliente, sem ponto e vírgula nem travessão, informações aos poucos; resposta longa pode virar duas mensagens curtas (decisão 4). Emojis variados de uma lista fechada, no máximo 1 por mensagem (`EMOJIS_DA_IA` e `ajustarEstilo` em `ai-prompt.ts`).

Ficam para a hora certa: texto da loja fechada (etapa 11), texto e 10 min da M17 (etapa 12).

**Conferências do Richard (18/12/2026):** OpenAI com o compartilhamento de dados desligado; Meta com cartão cadastrado ("aparentemente ok"). Falta só o preço por mensagem no Brasil.

## Andamento
- 19/12/2026, etapa 5 publicada (`0897f27`, ok do Richard): deploy com sucesso; login responde, rotas protegidas desviam para o login, webhook sem assinatura e agendador sem chave respondem 401, agendador respondeu 200 na versão nova, sem erro no log. Limite de 20 gerações por hora mantido pelo Richard; **rever em janeiro de 2027** com o uso real (Logs, filtro "Assistente de IA usado"). Assistente não testado em produção: é chamada paga.
- 19/12/2026, etapa 5 (testes locais): `scripts/test-ia-gasto.ts` (18 casos, banco `gasto_teste`, OpenAI e Meta simuladas, R$0): 50 reservas e 50 chamadas simultâneas não passam do teto; no teto, Assistente e transcrição param sem chamar a OpenAI. Com o teto estourado, `test-avisos` (33) e `test-promessas` (16) seguem passando; webhook (14), retomar (18) e travas (14 grupos) também; `tsc` e build limpos. **Não visto:** as telas com login e as notificações no aparelho.
- 19/12/2026, etapa 4 (local, branch `entrega-c-banco`): ensaio em `c1_ensaio` (cópia de `restauro_c0`, que não foi alterada). Aplicar, desfazer e reaplicar: 23 tabelas com contagens iguais (694 contatos, 694 conversas, 9.504 mensagens), esquema desfeito idêntico ao original, diferença do Prisma vazia, RLS ligado e sem acesso anon/authenticated nas 3 tabelas. Limpar e excluir conversa apagam as sugestões e mantêm o placar; reserva acima do teto recusada; 5 de 5 valores inválidos recusados; `tsc` limpo.
- 19/12/2026, etapa 4, backup: `cicero-joias-public-20261219-antes-entrega-c.dump` (1.519.469 bytes) restaurado em `restauro_c1` (23 tabelas, 696 conversas, 9.520 mensagens; 35 erros ignorados, todos de `public`/`auth` e dos papéis `service_role`/`supabase_admin`, que não existem no Postgres local). Ensaio repetido na cópia `c1_ensaio2`: mesmos resultados. Produção conferida antes: 697 conversas, 9.525 mensagens, 9 usuários e 23 tabelas.
- 19/12/2026, etapa 4, **SQL APLICADO em produção** (Richard, SQL Editor). Conferido: 697 conversas, 9.525 mensagens e 3.760 lançamentos, iguais; 26 tabelas, 3 colunas novas, teto 4000, RLS ligada nas 3 tabelas e 0 acessos anon/authenticated. Nenhum código usa ainda.
- 19/12/2026, etapa 4 publicada (`eaf8cbe`, ok do Richard, sem versão nova: nada muda na tela): deploy com sucesso, login responde, rotas protegidas desviam para o login, agendador sem chave responde 401 e rodou sem erro na versão nova. Inbox logado não testado.
- 19/12/2026, etapa 3 (v0.21.38): `scripts/test-retomar.ts` (18 casos, banco local `retomar_teste`, fora do git) e os 33 de `test-avisos.ts` ok; `tsc` e build limpos. Publicada com ok do Richard: deploys com sucesso, rotas protegidas, agendador sem erro no log. **Ainda não visto:** a notificação no aparelho e o filtro na tela logada.
  - **Teste no celular, se precisar (oferecido pelo Richard em 19/12/2026):** ele liga a depuração USB e escreve do número pessoal para a loja; tudo só na conversa dele. Selo: a loja manda "Teste 120,00", ele responde "ok", o selo acende na hora. Retomar: a loja manda o preço e ele não responde; o aviso sai cerca de 2 h antes de fechar as 24 h e vai para a **equipe toda** (avisar antes).
  - **Lacuna corrigida na v0.21.39 (ok do Richard):** o selo "Aguardando" só reconhecia preço com "R$"; agora "ok" ou 👍 depois de "120,00" também liga. Na cópia local, nenhuma das 694 conversas muda de selo ao recalcular.
- 19/12/2026, v0.21.37 no ar: build, testes da área, login e bloqueio de acesso conferidos; assistente de rascunho não testado logado. **Pendente com o Richard:** gasto real da chave `legado teste 2` (antes de outra chamada paga), barras cinza no celular, texto do aviso da Uber e, com o Cícero, quem responde por perda. Resultados e página de revisão do M18 em `Documentos\Cícero Joias\Teste IA M18` (fora do repo, têm conversas de clientes).
- 18/12/2026, etapa 1 (v0.21.36, local): base e prompt alinhados; `mascara.ts` (telefone, CPF, CNPJ, CEP, e-mail e números longos; dados públicos da loja passam; o rascunho volta com o dado original), `ia-conferencia.ts` (travas) e `ia-analise.ts` (regras grátis, formato fixo, `store: false`, 20 s de limite). Assistente de rascunho com máscara e `store: false`. `scripts/test-ia-travas.ts`: 12 grupos ok; agenda e alianças ok. Limite: nome e endereço escritos no texto não são mascarados; áudio vai inteiro para a transcrição.
- 18/12/2026, etapa 2 (preparo, sem custo): `scripts/teste-m18.ts` monta 100 casos da cópia local (máx. 2 por conversa, 10 com foto, só o aviso da foto); nenhum dado pessoal restante na conferência automática. Em 90 dias, 207 blocos se resolvem por regra, sem IA. Primeira tentativa: erro 401, chave do `.env.local` expirada, R$0 gasto. Produção: última transcrição certa em 14/12, sem áudio até o backup de 18/12; a chave do app (`legado-cicerojoias`) é outra, ativa, com uso em 18/12; a de teste local é `legado teste 2`, criada em 19/12. Trava de gasto em R$0,95.
- 18/12/2026, barras cinza: `scrollbar-none` não gerava CSS e a lista e os filtros não tinham estilo; trocado por `no-scrollbar` (na lista, só no celular).
- 18/12/2026: investigação e plano. Leitura dos planos e do código, contagens na cópia local do backup, páginas oficiais da OpenAI, Meta e Uber. Nada codificado.
- 18/12/2026: decisão 1 fechada (C1 e depois C2). Falha do cliente sem telefone confirmada em teste local; sem caso na produção em 30 dias.
- 18/12/2026, etapa 0 (local): `prisma/sql/cliente-sem-telefone.sql` (colunas `meta_user_id` e `username`; telefone opcional; CHECK exige telefone ou ID). Ensaio em cópia do backup de 18/12: aplicar e desfazer com 693 contatos, 693 conversas e 9.488 mensagens iguais. Testes: 17 novos, 14 do webhook e 6 do menu; `tsc` e build limpos.
  - Regras: com telefone, o envio é idêntico ao de antes; sem telefone, vai pelo ID. ID e telefone em contatos diferentes não são juntados: vale o do ID, com aviso no log. O status do que a equipe envia também ensina o ID. Troca de número segue na mesma conversa e não gera boas-vindas.
- 18/12/2026, etapa 0 (produção): backup `cicero-joias-public-20261218-1547-antes-cliente-sem-telefone.dump` restaurado em cópia local com contagens iguais (694 contatos, 694 conversas, 9.504 mensagens). SQL aplicado pelo Richard e conferido em leitura: colunas, índice único, CHECK, RLS ligada, mesmas contagens. Deploy `a9438d0` pronto; páginas e APIs respondem como esperado.
  - **Ainda não provado:** envio pelo ID (`recipient`) na v22.0, que só aparece quando vier um cliente sem telefone. Teste manual dispensado pelo Richard em 18/12/2026. Uso real no mesmo dia: 1 mensagem recebida, 1 foto enviada e lida, primeiro ID da Meta guardado, nenhum erro do webhook.
  - **Não provado:** envio real pelo ID. A Meta não diz se a versão v22.0 (a nossa) aceita `recipient`. Receber não depende disso.
  - Limite: quem não escrever nem receber mensagem antes de o telefone sumir volta como conversa nova.
