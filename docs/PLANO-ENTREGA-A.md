# Plano — Entrega A do módulo de conversas (sem IA)

Resumo:
- **O que é:** primeira das três entregas da M19 (A conversas → B avisos → C IA). Só regras, nada pago, nenhum envio automático novo.
- **Base:** seção "Entrega A" de [PLANO-TRIAGEM-IA.md](./PLANO-TRIAGEM-IA.md), com as decisões M, R1–R22 e os achados T-R2. Em conflito, R vence M e M vence T.
- **Prioridades, nessa ordem:** 1) não perder mensagem de cliente; 2) segurança e permissões; 3) simplicidade.
- **Estado (04/12/2026):** etapas 1 a 5 publicadas. Webhook testado na v0.21.7. SQL aditivo aplicado com ok explícito e RLS ativo. Leitura compartilhada, filtro Aguardando, "Não precisa", notas em tempo real, Limpar com log, idade do selo e retomada no celular confirmados. Produção na v0.21.12. v0.21.13 (contadores por conversa) revisada e aprovada para publicar. Próximo: reteste logado da v0.21.13, depois versão separada com os achados da revisão (logs sem dado de cliente, push ao sair) e então a etapa 6 (Responsável). Restam as conferências visuais do fuso de Logs e da etiqueta como GERENTE.
- **Limites:** banco só com acréscimos, RLS, backup com restauração verificada, ensaio e ok explícito antes de produção (M21). Push só com ok (webhook, permissões e banco são segurança). Repositório público: sem segredo, nome de pessoa da equipe ou percentual de desconto.

## Fora da A
- Na B: lembretes de 30 min/2 h, aviso de loja fechada, janela de 24 h, follow-up (R21), presença no chat (T-R2.9), pausar IA (T-R2.3), promessas e "Me lembrar".
- Depois, com ok próprio: fotos de perfil reais (R13; na A só iniciais).

## Etapas

### 1. Este plano ✅
Pronto quando: plano escrito, com etapas, "pronto quando", arquivos e testes; o plano da triagem aponta para cá.

### 2. Correções sem banco ✅ (publicada em 04/12/2026)
- **Webhook (T-R2.1 + T-R2.16):** lê todos os `entry` e `changes`; mensagens de um pacote em sequência (duas do mesmo contato novo não disputam a criação do contato); mensagem já gravada (`wa_message_id`) não refaz nada (nem reabre a conversa); efeitos (boas-vindas, push, contador, transcrição, IA, cópia da mídia) só para mensagem gravada agora; se alguma não gravou, devolve 500 para a Meta reenviar o pacote; falha num efeito não vira 500. Sai o filtro de repetidos em memória (o banco é a trava).
- **Permissões (T-R2.2 + T-R2.15):** todas as server actions do Inbox (IA da conversa, notas, configurações, etiquetas) exigem GERENTE+ lido do banco, por lista de papéis permitidos. As leituras do layout (configurações e etiquetas) saem dos arquivos de ação, para não virarem endpoints públicos.
- **Limpar/apagar conversa (R17):** só ADMIN+ lido do banco (403 para os demais), ação precisa ser `clear` ou `delete` (antes, sem ação apagava tudo), apagar e `Log` na mesma transação (quem fez, ids e quantidade; sem texto nem telefone). Botões escondidos para quem não é ADMIN+. "Resolver" também confere GERENTE+ no banco.
- Arquivos: `src/lib/whatsapp/webhook-core.ts` (novo), `src/app/api/whatsapp/webhook/route.ts`, `src/lib/whatsapp/webhook-dedup.ts` (removido), `src/lib/whatsapp/inbox-auth.ts` (novo), `src/lib/whatsapp/inbox-dados.ts` (novo), `src/app/(protected)/inbox/actions/*`, `src/app/(protected)/inbox/layout.tsx`, `src/app/api/whatsapp/conversations/[id]/route.ts`, `src/app/(protected)/inbox/_components/ContactHeader.tsx`.
- Testes: `npx tsc --noEmit`; `scripts/test-webhook.ts` (fora do git) contra Postgres local descartável: mensagem simples, pacote repetido (em sequência e em paralelo), pacote com 2 mensagens de contato novo, 2 `entry` num pacote, falha de gravação (gatilho no banco local) e reenvio, só status e reação. Permissões: só tsc (exercitar depois, logado, no teste da publicação).
- Pronto quando: tsc e testes locais passam; commits por item; push com ok.

### 3. Banco (acréscimos)
Proposta a conferir na etapa (só colunas novas em `wa_conversations`, que já tem RLS; nenhuma tabela nova):
- `aguardando_desde` (selo; hora de **recebimento**, T-R2.17), `responsavel_id` (FK users, SetNull) e `responsavel_desde`, `finalizada_em` e `finalizada_por` (M5a), `revisar` (M10); índice para o filtro do selo.
- Reaproveita o que já existe: `wa_messages.created_at` (recebimento), `sent_by` e `forwarded` (quem conta como resposta humana), `wa_conversation_reads.lastReadAt` ("quem viu"), tabela `logs` (passagem, finalizar, desfazer).
- Pronto quando: SQL aditivo + rollback em `prisma/sql/`; backup em `Documentos/Cícero Joias/Backups` restaurado em Postgres local com contagens iguais; SQL ensaiado na cópia (inclusive rollback); **ok explícito** antes de produção; aplicado numa transação; RLS e grants conferidos.

### 4. Lido para todos (M1 + T-R2.20, publicada na v0.21.8)
Abrir a conversa zera o "não lido" de todos; mensagem nova com o chat aberto, no fim da conversa e com a tela ativa, é marcada como lida. "Aguardando" não muda ao abrir.
Pronto quando: duas contas no mesmo chat veem o mesmo estado; teste local do marcar lida.

### 5. Selo "Aguardando" + filtro (M2, publicada na v0.21.8)
Regras: só resposta humana limpa (R5); boas-vindas, menu, IA antiga e encaminhar não limpam (T-R2.13); "ok"/👍 do cliente depois de pergunta, valor em R$ ou mídia nossa volta a "Aguardando" (R20 + T-R2.23); estado recalculado das mensagens com trava na conversa (T-R2.18) e gravado na mesma transação da mensagem (T-R2.16); envio que falha depois devolve o selo (T-R2.19); prazo pela hora de recebimento (T-R2.17); "há X min" formatado no aparelho (T-R2.24). Botão "Não precisa".
Nota da etapa 2: hoje, se a gravação da mensagem falha, contato e conversa já foram atualizados (a conversa sobe na lista sem mensagem nova e, no primeiro contato, o reenvio não manda boas-vindas). Nesta etapa, contato + conversa + mensagem + selo entram numa transação só (P2002 tratado fora dela).
Pronto quando: testes locais dos casos acima, inclusive cliente e atendente no mesmo segundo.

### 6. Responsável (M3–M5, M13e/R22, R16)
Quem responde primeiro assume; botão assumir/passar; só o responsável passa, e ADMIN+ passa a qualquer momento com registro e aviso (R22). Soltura pelos prazos da M13d calculada na leitura, sem agendador novo (R16 + T-R2.21), com as funções da agenda "aberta agora?" e "expediente completo" (T-R2.5) testadas; responsável desativado é solto.
Pronto quando: testes da agenda (madrugada de segunda = hoje 9h) e da soltura; passagem registrada em `logs`.

### 7. Iniciais e "quem viu" (R13, T-R2.22)
Bolinhas com iniciais de quem viu e de quem assumiu; atualizam ao abrir (ao vivo exigiria mudar permissão: perguntar).
Pronto quando: mesmo HTML no servidor e no aparelho (sem erro de hidratação).

### 8. Finalizar atendimento (M5a)
Registro só da equipe, solta o responsável, nada ao cliente, reabre com mensagem nova, desfazer, confirma se há pendência.
Pronto quando: finalizar, desfazer e reabrir testados; `Log` gravado.

### 9. Ícone do app (T-R2.25)
Número do ícone = conversas "Aguardando", não as abertas.
Pronto quando: conferido no celular.

### 10. Ativação (M10) e publicação
Novas + últimos 7 dias em "Revisar", com selo e sem push; mais antigas finalizadas sem apagar; reversível. Marcação em massa pede ok próprio (M21).
Pronto quando: ensaio na cópia local, ok, publicação, teste das telas e APIs principais em produção.

## Registro
- 04/12/2026: etapa 1 escrita. Etapa 2 em 3 commits (webhook, permissões, R17); `scripts/test-webhook.ts` 9/9 ok no Postgres local (banco `webhook_teste`); tsc e lint ok. Permissões e R17 conferidos só por tsc (exercitar logado no teste da publicação).
- 04/12/2026: push com ok e deploy pronto. Produção sem login: `/login` 200, `/inbox` → login, webhook sem assinatura 401, verificação com token errado 403, DELETE de conversa → login. Sem mensagem real no webhook novo até a conferência (madrugada).
- 04/12/2026, etapa 3 (até o ensaio): backup `Backups/cicero-joias-public-20261204-antes-entrega-a.dump` (19 tabelas restauradas, contagens iguais à produção: 653 conversas, 8.885 mensagens). 8 colunas: em `wa_conversations` `aguardando_desde`, `nao_precisa_em`, `finalizada_em`/`finalizada_por`, `responsavel_id`/`responsavel_desde`, `revisar`; em `wa_messages` `reaction_at`. `status` 'resolved' passa a significar finalizada. SQL `prisma/sql/entrega-a-conversas.sql` (gerado com `prisma migrate diff`, sem sobras) ensaiado na cópia: aplicar, desfazer, reaplicar, diff vazio, RLS ligado, 0 grants públicos, nenhum dado alterado; teste do webhook 9/9 com o schema novo. **Ordem:** SQL em produção antes do push do schema; para desfazer, código antigo antes do rollback.
- 04/12/2026: ficou decidido testar o webhook com texto e foto antes de aplicar o SQL. O ensaio usa os bancos locais `webhook_teste` e `entrega_a_copia` (porta 55433).
- 04/12/2026, teste real da v0.21.7 às 02h46 (horário de Brasília): texto e foto da mesma conversa tiveram HTTP 200 e um disparo de push cada, aceito por 3 dispositivos em cada disparo. Sem falha de gravação ou de push nos logs. O único registro em nível de erro foi o aviso `DEP0169` do Node.js. A IA antiga estava ativa nessa conversa e respondeu. No Inbox, texto e foto apareceram uma vez cada e a foto abriu.
- 04/12/2026, conferência prévia em produção pelo pooler de sessão: 653 conversas e 8.888 mensagens, zero das 8 colunas novas, RLS ligado nas duas tabelas, zero grants para `anon` e dois `SELECT` para `authenticated`. As duas tabelas estão na publicação Realtime e as políticas de leitura limitam o acesso a GERENTE+ ativo. O dump tem 19 tabelas e nenhuma ACL, por isso a cópia tinha zero grants. A divergência interrompeu a migração até a decisão sobre os dois `SELECT`.
- 04/12/2026, etapa 3: aprovado preservar os dois `SELECT` do Realtime, aplicar o SQL e publicar o schema. O ensaio final na cópia preservou 653 conversas e 8.885 mensagens. Aplicado pelo pooler de sessão em uma transação, com conferências antes e depois. Produção: 8 colunas, 2 índices e 2 FKs adicionados, 653 conversas e 8.888 mensagens antes e depois, RLS e políticas iguais, zero grants para `anon` e somente os dois `SELECT` existentes para `authenticated`.
- 04/12/2026, etapa 3 publicada: deploy do schema `4df22d4` pronto. Sem sessão, `/login` retornou 200, Inbox e APIs de conversas e não lidas retornaram 307 para o login. Webhook sem assinatura retornou 401. O teste logado de GERENTE/ADMIN segue pendente.
- 04/12/2026, etapa 4 local: abrir o chat em primeiro plano e chegar ao fim marca para todos até a última mensagem exibida. Só a pessoa que abriu atualiza o próprio `lastReadAt`. Teste local com dois papéis, mensagem posterior preservada e selo intacto. `tsc` e script do webhook com 10 casos passaram. Falta o teste logado após publicar.
- 04/12/2026, etapa 5 local: selo recalculado sob a trava da conversa. Contato, conversa, mensagem recebida e selo entram na mesma transação. Resposta humana confirmada limpa, falha posterior devolve o selo, e "Não precisa" registra o corte. Texto ou reação de confirmação usa R20 após pergunta, preço ou mídia. O filtro usa o estado do banco e acompanha o Realtime. A marcação em massa continua na etapa 10. `tsc` e 13 casos do script passaram, inclusive recebimento e resposta em paralelo no mesmo segundo.
- 04/12/2026, v0.21.8 publicada com ok explícito. Deploy da Vercel do commit `1a16744` pronto. Sem sessão, `/login` retornou 200; Inbox, API de conversas com filtro Aguardando, total de não lidas e marcação de leitura retornaram 307 para login. Webhook sem assinatura retornou 401. A conferência de leitura em duas contas, selo, filtro e ações por papel segue pendente no Inbox.
- 04/12/2026, teste logado da v0.21.8: a mensagem de teste apareceu nas contas GERENTE e ADMIN com contador 1 e selo Aguardando. Abrir só como GERENTE zerou o contador em ambas e preservou o selo. A conversa apareceu no filtro Aguardando e saiu dele ao clicar em "Não precisa". A primeira avaliação do selo puxou uma pendência anterior e mostrou 13 dias.
- 04/12/2026, correção da idade do selo na v0.21.9 local: o cálculo usa como limite a publicação da v0.21.8 (06:39:48.893 UTC). O teste de regressão reproduziu a idade antiga e passou com a correção. `tsc` e 14 casos locais ok. Selos já gravados são recalculados no próximo evento relevante. Revisão em massa continua na etapa 10.
- 04/12/2026, permissões no Inbox: GERENTE confirmou que Limpar e Excluir estão ocultos e que a nota fica visível após atualizar a conversa. A validação de Limpar e do log com ADMIN+ continua pendente.
- 04/12/2026, notas em tempo real: o diagnóstico em produção confirmou que `public.wa_conversation_notes` estava fora de `supabase_realtime`. O Inbox já escutava INSERT e UPDATE. RLS ativo, zero acesso para `anon` e um `SELECT` para `authenticated` com política `app_role()` de GERENTE+ ativo.
- 04/12/2026, notas habilitadas no Realtime com ok explícito e backup restaurado e verificado. Inclusão e reversão ensaiadas na cópia. Aplicado em uma transação `ALTER PUBLICATION supabase_realtime ADD TABLE public.wa_conversation_notes`. Uma nova sessão confirmou a tabela publicada, RLS ativo, zero acesso para `anon` e o mesmo `SELECT` de `authenticated`. Políticas e demais tabelas da publicação ficaram iguais. Reversão: `ALTER PUBLICATION supabase_realtime DROP TABLE public.wa_conversation_notes`. Aguarda teste em duas contas após reconectar o chat.
- 04/12/2026, notas validadas em duas contas: criação e exclusão de uma nota de teste apareceram no outro chat sem atualização manual.
- 04/12/2026, teste logado de Limpar como ADMIN+: após a ação, a conversa de teste continuou na lista e o histórico ficou vazio. O registro `WA_CONVERSA_LIMPA` apareceu em Logs. A tela mostrava 18h34 para uma ação às 15h34 no horário da loja. A v0.21.11 local fixa a formatação em `America/Recife`. Com o servidor em UTC, a formatação mostrou 15h34 e exibiu a data local correta na virada do dia. `tsc` ok.
- 04/12/2026, conferência do deploy: v0.21.10 pronta em produção (commit `eda77fb`). Inclui a correção de idade do selo. Falta o reteste no Inbox.
- 04/12/2026, v0.21.11 publicada com ok explícito (commit `e1b5af2`). Deploy pronto. Sem sessão, `/login` retornou 200 e `/logs` retornou 307 para login. Falta confirmar no registro original a exibição das 15h34.
- 04/12/2026, idade do selo validada em produção na v0.21.11. A nova mensagem de teste apareceu na lista antes de abrir o chat, com uma não lida e "Aguardando há 0 min".
- 04/12/2026, retomada do Inbox na v0.21.12 local: o teste no celular encontrou a lista desatualizada ao voltar do segundo plano. O Inbox escutava o Realtime sem buscar os eventos perdidos. Agora lista, filtro, chat aberto e contadores consultam o estado atual ao retomar o app ou reconectar. O contador tem uma assinatura compartilhada na navegação. As consultas de retomada usam a rede e mantêm o estado exibido se a rede falhar. `tsc` e simulação de segundo plano, foco, página restaurada, reconexão e descarte de resposta antiga passaram. Falta publicar e repetir o teste no celular.
- 04/12/2026, v0.21.12 publicada com ok explícito (commit `c08af07`). Deploy pronto e service worker de produção com a regra de retomada conferido. Sem sessão, login retornou 200. Inbox, lista de conversas e contador retornaram 307 para login. O teste logado confirmou a atualização automática do Inbox ao voltar ao app no celular.
- 04/12/2026, leitura em massa aprovada para mensagens recebidas antes da publicação do módulo (06:39:48.893 UTC). Backup `Backups/cicero-joias-public-20261204-162255-antes-leitura-em-massa.dump` restaurado com as contagens do snapshot (19 tabelas, 656 conversas, 8.830 mensagens e 2.175 leituras). O ensaio preservou uma mensagem posterior ao corte e reverteu as alterações na cópia. Produção: 322 mensagens antigas marcadas como lidas e 1.306 contadores recalculados. Nova sessão confirmou zero não lidas antigas, zero contadores positivos naquele momento, 656 conversas, 8.830 mensagens, RLS ativo e um selo Aguardando. O registro individual de quem viu preserva a data anterior. Contador zerado confirmado também na tela do Inbox.
- 04/12/2026, v0.21.13 local: o teste com outro chat aberto mostrou 2 mensagens no WAB, 1 conversa na aba Não lidas e a linha da conversa sem contador. A API de não lidas passou a entregar os totais e as contagens por conversa numa resposta para o próprio usuário. O Inbox usa a mesma resposta para os três indicadores. `tsc` e teste local da API e da renderização da linha passaram, incluindo o contador 2 com outro chat aberto e o desaparecimento do contador após leitura compartilhada. Falta publicar e repetir nas duas contas.
- 04/12/2026, revisão defensiva das notificações (v0.21.13): nenhum achado nasce do commit `19bb7eb`. Locais: webhook 14/14 e 6 cenários sintéticos de contador (WAB 2, aba 1 e linha 2 com outro chat aberto; leitura do GERENTE zera no ADMIN e preserva Aguardando; leitura atrasada não apaga mensagem nova; repetido sem push nem contador). RLS das leituras só da própria linha, APIs GERENTE+ e sem cache. Achados anteriores, para versão separada: push-dispatcher e webhook registram nome, texto e telefone do cliente nos logs; "Sair" não remove a inscrição de push do aparelho (só "Encerrar sessão"); falha do contador depois de gravar a mensagem não se corrige no reenvio (corrige na próxima mensagem ou leitura). Efeito da v0.21.13: na aba Não lidas a conversa aberta sai da lista ao ser lida. Decisão: publicar a v0.21.13 e corrigir logs e push ao sair em seguida.
