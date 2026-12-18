# Plano — Entrega B do módulo de conversas (avisos)

Resumo:
- **O que é:** segunda das três entregas da M19 (A conversas → **B avisos** → C IA). Avisa a equipe quando um cliente espera (inclusive com a loja fechada); nada automático ao cliente. Sem IA paga.
- **Base:** [PLANO-TRIAGEM-IA.md](./PLANO-TRIAGEM-IA.md) (M8, M9, M13–M13c, M17, R1–R9, R14, R18–R21, T-R2.3–T-R2.25). Em conflito, R vence M e M vence T. A entrega A está concluída ([PLANO-ENTREGA-A.md](./PLANO-ENTREGA-A.md)).
- **Prioridades, nessa ordem:** 1) não perder mensagem de cliente; 2) segurança e permissões; 3) simplicidade.
- **Estado (12/12/2026):** plano escrito; decididos domingo, agendador de 1 min, promessas e loja fechada; Loja fechada decidida (só push à equipe). Follow-up (R21) fica para a C. Etapa 2: SQL escrito e ensaiado; Etapas 1 e 2 revisadas e concluídas (SQL aplicado e conferido em produção). Etapa 3 codificada, testada localmente e publicada (v0.21.23, 12/12); rota conferida e agendador de 1 min ligado (13/12). Etapa 3 concluída. Etapa 4 publicada (v0.21.25, 13/12); falta observar um envio real e a notificação no aparelho. Etapa 5 concluída (v0.21.26). Etapa 6 concluída (v0.21.27): teste logado ok em 14/12 (pausar, recarregar, retomar); acesso de OPERADOR conferido pelo código (proxy + exigirGerente), sem conta OPERADOR para teste em tela. Etapa 7 concluída (v0.21.28; teste logado ok em 16/12: criar, ajustar, cancelar, Feito e sugestão por texto). Etapa 4 conferida: aviso da janela de 24 h saiu na hora (teste do Richard, 14/12, 3 aparelhos). v0.21.29: avisos rápidos (toast) com as cores do app. Etapa 8 codificada e testada (v0.21.30, 18/12), publicada em 18/12; falta ver o aviso numa abertura real. Próxima: 8b (silenciar conversa).
- **Limites:** banco só com acréscimos (RLS, backup restaurado, ensaio local na porta 55433, ok explícito; o Richard roda o comando de produção). Push com ok para banco, segurança, permissões e **qualquer envio automático ao cliente** (M21). Sem OpenAI.

## Seções
- Decisões já tomadas · Decisões abertas · Etapas · Fora da B · Pendências herdadas da A

## Decisões já tomadas
- **Domingo (M8, 06/12/2026):** domingo sem marcação conta como **aberto** no horário habitual para os lembretes da equipe. "Melhor ser chato do que perder cliente." Não muda R18: o aviso de fechado ao cliente nunca cita domingo, e domingo sem marcação não manda aviso ao cliente.
- **Aviso nos aparelhos (R9, 06/12/2026):** mensagem real às 22h08 saiu para **2 aparelhos** (eram 3 em 04/12); Cícero e Jordson receberam. A inscrição do celular do Richard parece ter saído. Conferir depois (reativar no Perfil e ver 3 nos logs); não trava a B.
- **Agendador (R4, 07/12/2026):** tarefa no Supabase (pg_cron) **a cada 1 min**, criada na B (etapa 2) e reaproveitada na C (sugestão em 1 min, IA aos 2 min). Ela só confere o que venceu; as esperas seguem as regras (aviso de fechado: 2 min, saindo até 3). Idempotente, com a reserva atômica. Mexe no banco: ensaio local, backup, ok e comando rodado pelo Richard.
- **Promessas (M9, 07/12/2026):** na B, botão "Me lembrar" + detecção por texto simples ("já te aviso", "vou verificar", "te retorno"…) que sugere o lembrete em 1 toque; sem custo. Na C a IA soma (frases variadas e áudios enviados); o texto simples fica como reserva se a OpenAI cair.
- **Loja fechada (M13, 08/12/2026):** na B **nada automático ao cliente**; só push à equipe (na hora e na abertura, se ninguém respondeu). O Richard recusou o texto da M13 (soa robô) e as variantes com "puxar conversa"; mensagem ao cliente com a loja fechada fica para a C, com a IA falando como atendente em primeira pessoa, sem abrir anunciando "fechado".
- **Follow-up de orçamento (R21, 08/12/2026):** fica para a C, onde a IA identifica o orçamento (inclusive com foto). Não entra na B.
- **Sem horário de silêncio (M13a):** cada um silencia o próprio celular.
- **Modo antigo da IA (R1):** desligado na B; o botão vira "Pausar / Retomar IA" (T-R2.3: campo novo de pausa, sem herdar `ia_ativa`).

## Decisões abertas
- Etapa 8b (silenciar): o que o silêncio cala (mensagens novas, lembretes, abertura; a janela de 24 h deveria passar sempre).

## Andamento
- 09/12/2026, etapa 2 (até o ensaio): `prisma/sql/entrega-b-avisos.sql` (gerado com `prisma migrate diff`, + CHECKs e RLS). Acrescenta 5 colunas em `wa_conversations`/`wa_settings` (`ia_pausada_em/por`; chaves R14 `chave_sugestoes`, `chave_envio_automatico`, `chave_aviso_fechado`, todas desligadas) e 3 tabelas vazias: `wa_avisos` (reserva atômica por `chave` única), `wa_presencas`, `wa_promessas`. Ensaio na cópia `entrega_b_copia` (dump de 06/12, UTC; 661 conversas, 8.959 mensagens): aplicar, diff do Prisma vazio, RLS ligado, 0 grants para anon/authenticated, reserva repetida = 0 linhas, CHECK recusa origem inválida, rollback, reaplicar, contagens iguais. `tsc` limpo. `prisma/sql/agendador-1min.sql` escrito, **não aplicar** antes da rota `/api/cron/avisos` (etapa 3). Backup de produção: `scripts/backup-producao.sh`.
- 09/12/2026, etapa 2, backup: `Backups/cicero-joias-public-20261209-antes-entrega-b.dump` (1.438.558 bytes, pooler de sessão). Restaurado em `restauro_b` (19 tabelas, 665 conversas, 9.147 mensagens, 4 com selo), iguais à produção conferida pelo Richard. SQL reensaiado nesse backup: contagens iguais, RLS ligado nas 3 tabelas, diff do Prisma vazio. Falta o ok para aplicar.
- 09/12/2026, etapa 2, **SQL APLICADO em produção** (ok do Richard, M21; ele rodou o comando; saída terminou em COMMIT). Conferência pós-aplicação (Richard, só leitura): 665 conversas, 9.147 mensagens, RLS ligado nas 3 tabelas, anon e authenticated sem SELECT, 3 chaves R14 desligadas, 0 conversas com IA pausada. Código que usa as colunas ainda não publicado.

- 09/12/2026, etapa 3 (código + testes locais, sem push): `/api/cron/avisos` (lembretes M8, resumo diário e lembrete dos dias da loja, cada um isolado), `src/lib/whatsapp/avisos.ts` (reserva atômica por `INSERT … ON CONFLICT DO NOTHING`, chave = tipo + conversa + `aguardando_desde`; reserva sem conclusão é reassumida após 5 min; nada entregue = reserva apagada e tenta no minuto seguinte), `minutosAbertosEntre`/`janelaParaLembretes` em `agenda-loja.ts` (opção só dos lembretes; `janelaDoDia` e a R16 não mudam), `dispatchPush*` devolvem `{ enviados, falhas }`, resumo diário reserva por aparelho e dia. Teste: `scripts/test-avisos.ts` (17 casos, relógio simulado; fica fora do git, em `/scripts/`, banco `avisos_teste` copiado de `entrega_b_copia`). Decisões do Richard: (1) corte fixo `INICIO_DOS_LEMBRETES` (só esperas iniciadas depois da publicação; **ajustar ao instante da publicação antes do push**); (2) domingo sem marcação = aberto no horário de `LOJA_HORARIO_DOMINGO` (o horário real fica só na variável, **já cadastrada na Vercel, produção, sensível, desde 29/11** — não pedir de novo; nunca no repositório); variável ausente ou malformada = 9h–17h no código, só para os lembretes; feriado no domingo sem marcação segue fechado; (3) responsável sem aparelho: o de 30 min vai a todos. Se o cron ficar parado, sai só o nível mais alto vencido. Ainda não aplicado: `agendador-1min.sql` (só depois da rota publicada e testada em produção). **Pendente em 12/12:** ok para o push (a data do corte no código, 10/12, já passou: ajustar antes); depois do deploy, o Richard roda o POST em `/api/cron/avisos` com o `CRON_SECRET` e conferimos o JSON; só então o agendador (ok + backup).
- 12/12/2026, etapa 3: ok do Richard para publicar; corte `INICIO_DOS_LEMBRETES` = 12/12, 20h10 de Recife; `tsc` e os 3 testes passaram; push feito. No ar, a rota foi desviada para `/login` (o filtro de login só liberava `daily-summary`); corrigido na v0.21.24, publicada em 12/12 com ok do Richard (sem chave, a rota responde 401). Falta: POST em `/api/cron/avisos` (Richard) e, depois, o agendador (ok + backup).
- 13/12/2026, 01h50 de Recife: POST em `/api/cron/avisos` com a chave do Vault (Richard, SQL Editor): 200, `success: true`, 0 lembretes, 0 resumos, dias da loja "cedo". Envio real ainda não exercitado. Próximo: `agendador-1min.sql` (backup, restauração conferida e ok).
- 13/12/2026, etapa 3 **CONCLUÍDA**: backup `cicero-joias-public-20261213-antes-agendador.dump` restaurado e igual à produção (22 tabelas, 673 conversas, 9.237 mensagens); Richard aplicou `agendador-1min.sql` (job `legado-avisos-1min`); 3 minutos seguidos com 200 e `success: true`. Falta só observar um envio real (lembrete, resumo) antes de remover o job de 10 min (`legado-avisos`). Próxima: etapa 4.
- 13/12/2026, 02h18: respostas do agendador de 1 min (2h01–2h17) todas 200 e `success`; loja fechada, envio real ainda não observado. Job de 10 min continua.
- 13/12/2026, etapa 4 (código + testes locais, sem push): `processarJanela24h` em `src/lib/whatsapp/avisos.ts`, passo próprio em `/api/cron/avisos` (campo `janela` na resposta). Relógio = última mensagem do cliente; só conversa com selo; 2 h antes, ou 20h anteriores se cairia entre 22h e 7h; equipe toda, agrupado, chave `janela24:<conversa>:<última mensagem>`. Sem mudança no banco. Decisão do Richard: **sem corte de publicação** (a primeira rodada avisa o que já está vencendo). `tsc` e 25 testes de `scripts/test-avisos.ts` passaram. Corrigido junto no `sw.ts`: `wa-lembrete` (já publicado) e `wa-janela` caíam no ramo de mensagem e empilhavam como "(2 mensagens)"; agora têm notificação própria (ainda não visto em aparelho).
- 13/12/2026, etapa 4 **PUBLICADA** (ok do Richard; `dfe71a2`): deploy com sucesso, `/login` 200, rota sem chave 401, `sw.js` novo no ar. Consulta antes do push: nada vencia de madrugada; primeiros avisos esperados às 9h07 e 14h12 de 13/12, se ninguém responder.
- 13/12/2026, 03h14: resposta da rota já traz `janela` sem erro (código novo rodando). **Pendente:** depois das 9h07, o Richard confere o celular e `wa_avisos` (linha `janela24`, `enviados` > 0; horários em UTC); só então a etapa 4 está concluída e o job `legado-avisos` (10 min) pode sair, com ok. Próximo: etapa 5 (investigar e propor plano curto antes de codificar; não depende do teste).
- 13/12/2026, etapa 5 (v0.21.26): presença no chat. `src/lib/whatsapp/presenca.ts` (batida 30 s, validade 90 s, expira sozinha; `quemEstaNoChat` para a etapa 8 e a C), rota `POST /api/whatsapp/conversations/[id]/presenca` (GERENTE+, `{saindo:true}` para sair, sem Log) e `usePresencaChat` no `ChatWindow`. Decisão do Richard: "ativa" = aba visível + em foco + interação nos últimos 5 min (barra o computador esquecido). `tsc`, eslint e `scripts/test-presenca.ts` (8 casos, relógio simulado) passaram. Limite: duas abas do mesmo usuário na mesma conversa, fechar uma apaga a presença por até 30 s. **Pendente:** teste com duas contas no ar (Richard): abrir, fechar, segundo plano, ocioso 5 min; conferir `wa_presencas`.
- 13/12/2026, 19h–22h, etapa 5 **CONCLUÍDA** (v0.21.26 no ar, deploy ok). Richard confirmou em produção: abrir cria a linha em `wa_presencas` (ha 27 s) e fechar a aba a apaga. Segundo plano e ocioso de 5 min validados por simulação (`scripts/test-presenca-hook.ts`, 8 casos, relógio/visibilidade/foco simulados; fora do git); `scripts/test-presenca.ts` tem 8 casos de banco. Etapa 4 segue aberta: a consulta de `wa_avisos` mostrou lembretes m30/h2 e resumo diário enviados de verdade, ainda sem `janela24` (a conversa vence só às ~10h25 de 14/12); conferir depois das 10h30 e só então tirar `legado-avisos`, com ok.
- 13/12/2026, etapa 6, só investigação (nada codificado): hoje o botão da IA é `toggleIaAtiva` (`inbox/actions/conversation.ts`) + diálogo de catch-up em `ContactHeader.tsx` (`handleToggleIa`); `activateAiWithCatchUp` ENVIA mensagens da IA ao cliente e tem de sair na B. `maybeRespondWithAI` (`ai-responder.ts:470-547`) trata menu/boas-vindas antes e depois faz `if (!ia_ativa) return` e responde com IA paga; na B o modo antigo fica desligado (R1). Colunas `ia_pausada_em/por` já existem em produção (0 pausadas). Plano proposto: ações `pausarIa`/`retomarIa` (`exigirGerente`, gravam `ia_pausada_em/por`), botão "Pausar IA / Retomar IA" lendo `ia_pausada_em`, `ai-responder` sem resposta de IA na B (menu/boas-vindas seguem), sem usar `ia_ativa`; a pausa é lida pela etapa 8 (M13c) e pela C. Antes de codificar: consulta do Richard para ver se alguma conversa tem `ia_ativa = true` em produção.
- 13/12/2026, etapa 6 (v0.21.27, código + testes locais, **sem push**): consulta do Richard em produção: 0 conversas com `ia_ativa`, 0 pausadas, 678 no total. `pausarIa`/`retomarIa` em `inbox/actions/conversation.ts` (`exigirGerente`, UUID validado, gravam/limpam `ia_pausada_em/por`; `ia_ativa` não é mais lida nem escrita). Botão "Pausar IA / Retomar IA" (selo ATIVA/PAUSADA) no menu de ações; diálogo de catch-up e `toggleIaAtiva`/`activateIaWithCatchUp` removidos. `ai-responder.ts` reduzido ao menu 0–5 pós-boas-vindas (sem OpenAI, sem `OPENAI_API_KEY`, sem budget); a IA paga volta na C, a partir do histórico do git (commit anterior a "Entrega B etapa 6"). A pausa não bloqueia o menu; é lida pela etapa 8 (M13c) e pela C. `tsc` limpo; `scripts/test-pausa-ia.ts` (6 casos, Postgres 55433, Meta simulada; fora do git): IA antiga ligada não envia nada, mídia não envia, menu responde (também pausada), texto comum não envia, pausa/retomada gravam e limpam. Não testado em tela logada (login Supabase): conferir com o Richard após o deploy (pausar, recarregar, retomar; conta OPERADOR sem acesso). Dependência: `ai-prompt.ts` e `scripts/test-ia-*` ficam para a C.
- 14/12/2026, etapa 7, só investigação (nada codificado): tabela `wa_promessas` já existe em produção (origem botao/texto/ia, `vence_em`, `avisada_em`, `avisada_todos_em`, `cumprida_em`, `cancelada_em`, RLS). Reaproveitar: reserva `wa_avisos` + `entregar` (`avisos.ts`), cron de 1 min (`/api/cron/avisos`), `janelaParaLembretes`/`proximaAbertura` (`agenda-loja.ts`), `responsaveisEfetivos`. Falta: função "somar N min de loja aberta" (inverso de `minutosAbertosEntre`), ações criar/ajustar/cumprir/cancelar (`exigirGerente`), detecção por texto no envio (`api/whatsapp/send`) que só sugere em 1 toque, cartão da promessa na conversa, push ao vencer (quem prometeu + responsável) e +2 h (todos). Decidido (14/12, Richard): a promessa fecha só pelo botão "Feito" no cartão; Finalizar a conversa também fecha as abertas. Enviar mensagem não fecha.
- 14/12/2026, etapa 7 (v0.21.28, código + testes locais, **sem push**): núcleo `src/lib/whatsapp/promessas.ts` (prazo em minutos de loja aberta pela janela dos lembretes; aviso2h, amanhã, 1 dia, data; `processarPromessas` no cron de 1 min com reserva `promessa:`/`promessa-todos:` + id + vencimento, reconferência antes de enviar, sem aparelho dos donos = todos); detecção por texto em `promessa-texto.ts` (sem servidor, só sugere por toast); ações GERENTE+ em `inbox/actions/promessas.ts`; `finalizar.ts` fecha as abertas; `sw.ts` com ramo `wa-promessa`; `PromessasCard.tsx` acima da caixa de mensagem + "Me lembrar" no menu. `scripts/test-promessas.ts` (16 casos, Postgres 55433, banco `promessas_teste`; fora do git). Desfazer a finalização não reabre promessas. Falta teste logado após o push.
- 16/12/2026, etapa 8, só investigação (nada codificado):
  - **"Aviso na hora" já existe:** o webhook chama `dispatchPushForConversation` em toda mensagem gravada, para todos os GERENTE+, sem olhar horário (M7). Um segundo push de fechado duplicaria. Novo de fato: o push na abertura.
  - **Abertura/fechada:** usar a janela dos lembretes (`janelaParaLembretes`; domingo sem marcação = aberto, M8). `abertaAgora`/`proximaAbertura` usam `janelaDoDia` e não servem; falta a variante.
  - **Regra proposta:** no cron de 1 min, só enquanto o expediente daquela abertura está aberto; conversa ainda aguardando e com mensagem do cliente desde o fechamento anterior; reserva `abertura:<conversa>:<instante da abertura>`, reconferência, `entregar` para a equipe toda, agrupado. Sem mudança no banco.
  - **Proteções (só no push da abertura):** alguém no chat (`quemEstaNoChat`) ou envio humano há <30 min; `ia_pausada_em`; etiqueta "não responder"; mensagens do período só figurinha, agradecimento ou número do menu. O selo só exclui agradecimento em texto: figurinha e número do menu precisam de filtro próprio. O push de mensagem (M7) e os lembretes m30/h2 seguem sem essas proteções.
  - **Etiqueta "não responder" não existe no código:** etiquetas são nomes livres (GERENTE+ renomeia e apaga). Definir como reconhecer.
  - **Outros:** `sw.ts` precisa de ramo para o tipo novo; `chave_aviso_fechado` é do envio ao cliente (C) e não trava o push; m30 segue saindo 30 min após abrir (aceito).
  - **Decisões abertas:** (1) o aviso na chegada com a loja fechada; (2) como reconhecer "não responder".
  - **Decidido (16/12, Richard):** na chegada vale o push de mensagem de hoje, sem mudança (M7); a etapa 8 cria só o push da abertura.
- 18/12/2026, etapa 8 (v0.21.30, código + testes locais, **sem push**, sem banco): `processarAbertura` em `avisos.ts` e `aberturaAtual` em `agenda-loja.ts` (janela dos lembretes); passo próprio em `/api/cron/avisos` (campo `abertura`); tipo `wa-abertura` no `sw.ts`. Sem a etiqueta "não responder" (descartada; ver 8b). Calls minhas: "ok"/👍 sozinho ainda avisa (pode ser aceite, R20); número do menu avisa; só conta o que chegou desde o selo (o já respondido não); resposta automática não conta como equipe ativa. `scripts/test-avisos.ts`: 31 casos; `tsc` e eslint limpos. **Pendente:** ok para o push; depois, ver a notificação no aparelho numa abertura real.
- 18/12/2026, etapa 8 **PUBLICADA** (ok do Richard; `4f30b1c`): deploy com sucesso, `/login` 200, rota sem chave 401, `sw.js` novo no ar. **Pendente:** numa abertura com mensagem noturna sem resposta, conferir a notificação e a linha `abertura` em `wa_avisos`.
- Testes locais: `C:\Users\joalh\tools\pgsql17-full\bin\pg_ctl.exe -D C:\Users\joalh\tools\pgdata-cicero-teste -o "-p 55433" start` (parar ao terminar); `scripts/test-avisos.ts` fica fora do git.

## Etapas
Cada etapa: tsc, testes locais da área (Postgres 55433, dados sintéticos), commit por item, versão nova, push (com ok quando a regra pede), deploy acompanhado e teste logado com o Richard.

### 1. Este plano
Pronto quando: plano escrito e apontado pelo plano da triagem.

### 2. Base dos avisos (banco, acréscimos)
- Tabela de avisos enviados com **chave única** (conversa + tipo + referência de tempo) para reserva atômica: grava antes de enviar, repetição não envia de novo (T-R2.25). (O resumo diário passa a usar a mesma reserva na etapa 3.)
- Campos novos: pausa da IA por conversa (T-R2.3), presença (T-R2.9), promessas/"Me lembrar", chaves gerais (R14: avisos de fechado, envio automático).
- Pronto quando: SQL aditivo + rollback em `prisma/sql/`, RLS ligado e revoke para anon/authenticated, backup restaurado, ensaio local, ok explícito, aplicado.

### 3. Lembretes de 30 min e 2 h (M8)
- Só conversas "Aguardando nós", contando tempo de **loja aberta** (agenda da A; domingo sem marcação = aberto).
- 30 min: responsável (todos, se não houver). 2 h: todos (hoje, os inscritos GERENTE+).
- Agrupado num push por pessoa; reconferido antes de enviar; responder, "Não precisa" ou Finalizar cancela.
- Código-base desta etapa (saiu da 2, que ficou só no banco): `/api/cron/avisos`, `dispatchPush` devolvendo quantos aparelhos receberam (T-R2.10: "equipe já foi avisada" só se saiu) e resumo diário trocando `loja_lembretes` pela reserva em `wa_avisos` (T-R2.25).
- Pronto quando: testes locais com relógio simulado (loja aberta, fechada, virada de dia, domingo, feriado, cancelamento, cron repetido não duplica).

### 4. Janela de 24 h (M13b)
- 2 h antes de vencer, se ninguém respondeu, mesmo com a loja fechada; madrugada (22h–7h) adianta para as 20h da véspera (T-R2.14); mensagem nova do cliente reinicia; agrupado.
- Pronto quando: testes locais dos horários limite.

### 5. Presença no chat (T-R2.9)
- Registro no servidor de quem está com a conversa aberta e ativa (batida periódica, expira sozinha). Usado pelo aviso de fechado e, na C, pela IA.
- Pronto quando: abre/fecha/segundo plano testados em duas contas.

### 6. Pausar / Retomar IA (R1, T-R2.3)
- Botão por conversa (GERENTE+); modo antigo da IA desligado; boas-vindas e menu seguem.
- Pronto quando: tela e permissão testadas; nenhuma resposta automática além de boas-vindas/menu.

### 7. Promessas e "Me lembrar" (M9; botão + detecção por texto)
- Botão na conversa: prazo sugerido ("já te aviso" = 2 h de loja; data = manhã do dia; sem data = 1 dia aberto), ajustável em 1 toque. Avisa quem prometeu e o responsável; +2 h, todos.
- Pronto quando: testes locais dos prazos e do cancelamento.

### 8. Loja fechada: aviso só à equipe (M13, decisão de 08/12/2026)
- Sem mensagem ao cliente na B. Equipe avisada por push quando chega mensagem com a loja fechada e de novo na abertura, se ninguém respondeu (agrupado, reservado pela chave única).
- Proteções da M13c (equipe ativa, IA pausada, agradecimento/figurinha, etiqueta "não responder") valem para o push. Chave R14 do envio ao cliente fica criada e desligada, para a C.
- Pronto quando: testes locais das proteções e do não duplicar.

### 8b. Silenciar conversa (depois da 8)
- Decidido (18/12, Richard): nos três pontinhos, por conta; prazo escolhido na hora (8 h, 1 semana, sempre). Substitui a etiqueta "não responder", descartada.
- Cuidados: marca visível na lista e no chat; responsável silenciado = lembrete de 30 min vai aos outros; todos silenciados não pode deixar sem aviso a janela de 24 h. Muda o banco (backup, restauração e ok).

### 9. Fechamento
Conferências logadas, versão, registro aqui e no plano da triagem.

## Fora da B
- Follow-up de orçamento (R21) e IA: sugestões, envio automático por assunto, detecção de promessa por IA, orçamento pendente com foto, "é robô?" (M17) — entrega C.
- Finalização automática (M6/M13d) — C.

## Pendências herdadas da A (não bloqueiam)
- Número no ícone do iPhone do Jordson.
- Fuso dos Logs (WA_ATIVACAO_M10 = 06/12/26 20:05) e etiqueta como GERENTE.
- Retirar filtro e coluna `revisar` quando a fila esvaziar (ok, backup e SQL de volta).
- Push do celular do Richard (ver R9 acima).
