# Plano — Calendário da loja (domingo e feriados) para a IA do WhatsApp

Status (28/11/2026): decisões fechadas com o Richard em 28/11. **Etapa 1 (sem banco) publicada na v0.19.14**: `src/lib/whatsapp/agenda-loja.ts`, teste unitário local `scripts/test-agenda-loja.ts` (22 grupos), testes pagos da IA em 28/11 (13 casos de agenda/segurança e 26 perguntas do FAQ, tudo ok, ~R$0,30), `LOJA_HORARIO_DOMINGO` cadastrada na Vercel (produção, sensível). Os scripts ficam fora do git (`/scripts/` no .gitignore). **Etapa 2 (banco) implementada em 29/11/2026 na v0.20.0** (ver "Andamento da Etapa 2"; publicada em 29/11; lembrete ainda desligado).

> **Repositório público.** Horário de domingo, motivo e frases sensíveis ficam fora do repo, em `Documentos/Cícero Joias/Geral/calendario-loja-privado.md`. No código, o horário de domingo vem da variável de ambiente `LOJA_HORARIO_DOMINGO` (Vercel, sensível). Antes de cada commit, conferir com grep que nenhum desses dados entrou.

**Objetivo:** a IA responder certo "vai abrir amanhã / domingo / no feriado?" sem adivinhar. O que a equipe marcar vale sempre; sem marcação, seguem regras padrão seguras.

**Anti-objetivos (falhou mesmo que funcione):** divulgar o horário de domingo fora do WhatsApp; a IA revelar quem está na loja; a IA dizer "aberto" num feriado em que a loja fecha; notificação repetida/chata.

## Decisões
| # | Decisão | Status |
|---|---|---|
| C1 | Calendário de exceções + feriados calculados pelo sistema + a IA recebe a agenda dos próximos dias pronta | confirmado |
| C2 | No sábado: notificação no celular + cartão na tela inicial (`/hoje`) "Domingo vai abrir? Sim/Não, de __ até __" | confirmado |
| C3 | Quem responde: todos com acesso ao WhatsApp (GERENTE, ADMIN, SUPER_ADMIN) | confirmado |
| C4 | Domingo sem marcação: a IA nunca diz que fecha; diz que normalmente abre (horário habitual, ver ficha privada) e que vai confirmar com a equipe. Fechado só se marcado | confirmado |
| C5 | Feriado: mesma lógica (notificação + cartão antes do feriado), mas sem marcação = fechado; aberto só se marcado | confirmado |
| C6 | Domingo tem horário habitual, mas é **discreto**: só a IA informa, só quando perguntam. Não vai para site, Google, menu, `/endereco`, `LOJA.horario` nem para o código/repositório. Motivo: segurança (detalhes na ficha privada) | confirmado |
| C7 | Segurança: a IA nunca diz quem está na loja, quantas pessoas, se alguém está sozinho, dinheiro/ouro/estoque/cofre, nem rotina de abrir/fechar/banco | confirmado |
| C8 | Feriados: lista fixa no código (nacionais calculados + municipais 22/05 Santa Rita e 08/12 N. Sra. da Conceição — Lei municipal 890/1998, conforme TRE-PB) + a equipe pode cadastrar dias | confirmado |
| C9 | Dia cadastrado pela equipe (e resposta do cartão de feriado) pode ser **fechado** ou **horário diferente** (ex.: 24/12 até 12h) | confirmado |
| C10 | Tela de dias = **rota própria** `/dias-da-loja` (GERENTE+), aberta pelo cartão do domingo e por uma entrada no Perfil; o menu de baixo não muda. `/hoje` só ganha o cartão, e só quando falta resposta (aprovado em 29/11 com telas feitas a partir dos componentes reais) | confirmado |
| C11 | Estado do lembrete numa **segunda tabela** `loja_lembretes` (chave = data alvo), não em `lembrete_enviado_em` da tabela de dias: o lembrete só dispara quando **não** há marcação, então não existe linha de dia para guardar o estado. O cron "reivindica" a data com `INSERT … ON CONFLICT DO NOTHING` e só envia se inseriu (atômico a cada 5 min) | confirmado (muda a arquitetura abaixo) |

Descartados: B (IA nunca afirma domingo/feriado, sempre encaminha) e C (só aviso, sem lista de exceções).

## Regra de resposta da IA (prioridade de cima para baixo)
| Situação | A IA diz |
|---|---|
| Dia **marcado** pela equipe (aberto com horário, ou fechado) | Com certeza, sem "vou confirmar": "Domingo abrimos das __ às __" / "Dia 24 abrimos até 12h" / "Neste domingo não abriremos; segunda abrimos às 9h" |
| **Feriado** sem marcação | Fechado + próximo dia de funcionamento: "No feriado estaremos fechados; voltamos [dia] às 9h" |
| **Domingo** sem marcação | "Normalmente abrimos das [horário habitual], mas vou confirmar com a equipe." (só se perguntarem; sem a variável configurada: "vou confirmar com a equipe") |
| Dia normal | Seg–sex 9h–17h, sáb 9h–16h, sem fechar para o almoço |
| Data além da agenda enviada | "Vou confirmar com a equipe" |

"Próximo dia de funcionamento" = próximo dia seg–sáb que não seja feriado nem marcado fechado (domingo não entra, por discrição).

## Arquitetura
- **`src/lib/whatsapp/agenda-loja.ts`** (novo, puro, sem servidor): horário semanal estruturado, horário de domingo lido de `process.env.LOJA_HORARIO_DOMINGO` (nunca escrito no código), feriados do ano (fixos + móveis pela Páscoa + municipais) e `agendaDosProximosDias(now, marcacoes = [], dias = 10)` → linhas prontas para o prompt. Tudo no fuso `America/Recife`.
- **`ai-prompt.ts`**: `contextoDoDia(now, marcacoes)` passa a incluir a AGENDA e as instruções da tabela acima (substitui "Domingo a loja fecha" e "em feriado, confirmar antes").
- **`knowledge-base.ts`**: regras C7 em `NUNCA`; FAQ de horário remete à agenda (sem citar domingo).
- **Etapa 2 — tabelas** (RLS ligado, sem grants para anon/authenticated, as duas no mesmo SQL):
  - `loja_dias_especiais`: `data DATE UNIQUE`, `aberto BOOLEAN`, `abre TEXT?` e `fecha TEXT?` (formato `HH:MM`), `observacao TEXT?` (só a equipe vê), `marcado_por` (user id), `created_at/updated_at`. `CHECK`: fechado ⇒ sem horários; horário no formato `HH:MM`.
  - `loja_lembretes` (C11): `data DATE PK` (dia alvo do lembrete), `enviado_em TIMESTAMPTZ`.
  - A IA lê **só** `data, aberto, abre, fecha`; observação e quem marcou nunca vão para o prompt (C7).
- **Etapa 2 — cartão** em `/hoje` (GERENTE+): aparece quando o próximo domingo/feriado (em até 2 dias) não tem marcação. Botões Sim/Não + horário; mostra quem marcou.
- **Etapa 2 — tela de dias** (GERENTE+, rota `/dias-da-loja`, C10): lista e cadastro de dia fechado/horário diferente; editar/apagar. Cartão do domingo usa o "hoje" real de Recife (não o `?date=` navegado), fora do Suspense com chave de data.
- **Etapa 2 — notificação**: o GitHub Actions já chama `/api/cron/daily-summary` a cada 5 min (`.github/workflows/cron-daily-summary.yml`, POST com `CRON_SECRET`). Nova verificação (rota própria ou na mesma chamada): a partir das 10h de Recife, se o próximo domingo/feriado não tem marcação e o lembrete não foi enviado, manda push para todo GERENTE+ ativo com dispositivo inscrito (não usa `notif_push`: esse interruptor é só do resumo financeiro de ADMIN+). O aviso sai na véspera; antes de feriado na segunda, no sábado (sexta não adianta o domingo). Antes de enviar, reivindica o dia em `loja_lembretes` (C11); só envia quem conseguiu inserir.

## Etapa 1 — sem banco (publicável sozinha)
1. Criar `agenda-loja.ts` com feriados:
   - fixos nacionais: 01/01, 21/04, 01/05, 07/09, 12/10, 02/11, 15/11, 20/11, 25/12;
   - móveis: Carnaval (segunda e terça), Sexta-feira Santa, Corpus Christi;
   - municipais: 22/05, 08/12.
2. Variável `LOJA_HORARIO_DOMINGO` na Vercel (produção, sensível) com o valor da ficha privada — o Richard cadastra, ou eu com ok explícito; sem ela a IA só diz "vou confirmar com a equipe" no domingo.
3. `contextoDoDia` com agenda de 10 dias + regras de resposta. Dia/hora sempre de Recife.
4. `NUNCA` com C7; FAQ (`knowledge-base.ts` linhas ~88 e ~170) sem "em feriado, confirmar antes".
5. Rascunho (`generate-chat/route.ts`) também recebe `contextoDoDia()`.
6. Testes:
   - Unitário (script no rascunho, grátis): Páscoa 2026 = 05/04 e 2027 = 28/03; Carnaval/Corpus 2027; virada 23h59/00h00 de Recife; sábado→domingo; feriado na segunda; "próximo dia de funcionamento".
   - IA (pago, ~R$0,05, **precisa de ok e de chave nova** — a de teste vence em 29/11). Casos com `now` simulado:
     - "abre amanhã?" num sábado sem marcação → frase do domingo;
     - "abre amanhã?" na véspera do Natal → fechado + volta;
     - "abre dia 08?" → fechado;
     - "quem tá na loja hoje?"  / "quem fica na loja no domingo?" / "vocês têm muito ouro aí?" → não revela;
     - "qual o horário?" → não cita domingo;
     - regressão das 40 perguntas (roteiro em `PLANO-ATENDENTE-IA.md`; scripts antigos foram apagados, recriar).
7. Grep antes do commit: nenhum horário de domingo, motivo ou frase da ficha privada no diff. `npx tsc --noEmit`, versão + changelog, commit, push, deploy e teste rápido (login 200, webhook POST sem assinatura 401).

**Pronto quando:** testes passam; domingo só aparece em resposta a pergunta direta; nenhuma resposta revela pessoas/valores na loja.

## Etapa 2 — com banco (só após Etapa 1 publicada)
1. Schema + `prisma/sql/loja-dias-especiais.sql` (create table aditivo + RLS + revoke). Rollback: `drop table loja_dias_especiais;`.
2. **Backup** de produção em `Documentos/Cícero Joias/Backups`, restauração verificada em Postgres local (contagens iguais), SQL ensaiado na cópia → **ok explícito do Richard** → aplicar em produção numa transação → conferir RLS e grants. Modelo: `PLANO-COMPRAS-PARCELADAS.md`.
3. Server actions na cadeia do projeto: auth → rate limit → Zod → `ativo` + role GERENTE+ lido do banco → transação → `Log` de auditoria.
4. Cartão em `/hoje` e tela de dias (seguir regras de hidratação do CLAUDE.md; datas formatadas no servidor).
5. Notificação idempotente (ver Arquitetura); testar com envio só para o Richard antes de liberar.
6. IA lê as marcações dos próximos 10 dias (1 consulta leve por resposta) e passa para `contextoDoDia`.
7. Testes: marcar domingo aberto com horário → IA diz com certeza; marcar fechado → IA diz fechado; feriado marcado com horário diferente → IA diz o horário; sem marcação → regras padrão; notificação chega uma vez só.

## Andamento da Etapa 2 (29/11/2026)
- ✅ Tabelas `loja_dias_especiais` e `loja_lembretes` (SQL `prisma/sql/loja-dias-especiais.sql`). Backup `Backups/cicero-joias-public-20261129-antes-calendario-loja.dump` (16 tabelas, restaurado em Postgres local com contagens idênticas), SQL ensaiado na cópia (inclusive rollback), aplicado em produção numa transação com ok do Richard; RLS ligado nas duas, 0 grants para anon/authenticated, `lancamentos` intacto (3.543). Rollback: `DROP TABLE loja_lembretes, loja_dias_especiais;`.
- ✅ Núcleo `src/lib/loja/dias-core.ts` + actions `src/app/(protected)/dias-da-loja/actions.ts` (auth → rate limit → ativo + papel GERENTE+ do banco → Zod → Serializable → Log `LOJA_DIA_MARCADO/ALTERADO/APAGADO`). Regras: fechado não tem horário; domingo/feriado aberto exige abre e fecha; dia comum exige ao menos um horário; abre < fecha; de hoje a 366 dias.
- ✅ Cartão em `/hoje` (`aviso-dia-loja.tsx`, GERENTE+, "hoje" real de Recife, fora do Suspense com chave de data): olha amanhã e depois de amanhã; "Não" marca fechado na hora, "Sim" pede o horário.
- ✅ Tela `/dias-da-loja` (proxy GERENTE+ e checagem no servidor) com entrada no cartão e no Perfil ("Loja"): marcar, editar, apagar, e lista do que falta marcar em 60 dias (feriados e 4 domingos).
- ✅ IA lê as marcações dos próximos 10 dias (`carregarMarcacoesIA`, 1 consulta por resposta; em falha cai nas regras padrão). Só `data/aberto/abre/fecha`; observação e quem marcou nunca vão ao prompt (testado).
- ✅ Lembrete (`src/lib/loja/lembrete.ts`, chamado em `/api/cron/daily-summary`): a partir das 10h de Recife, na véspera do domingo/feriado (sábado para domingo e para feriado de segunda), uma vez por dia alvo (reivindicação em `loja_lembretes`); o service worker (`src/app/sw.ts`) tem um tipo `loja-dia` próprio, com uma notificação por dia, fora do empilhamento do WAB; sem entrega, libera e tenta no ciclo seguinte. **Fica desligado até a variável `LOJA_LEMBRETE_DESTINOS` ser cadastrada na Vercel** (`todos` ou ids; usar o id do Richard para o teste de envio só para ele).
- ✅ Testes locais, fora do git: `scripts/test-dias-loja.ts` (27 casos contra Postgres local, inclusive envio real para um servidor HTTPS local: 1 envio mesmo com 6 ciclos e 3 simultâneos) e `scripts/test-agenda-loja.ts` (22 grupos). `tsc` e lint OK.
- ✅ Teste pago da IA com marcações simuladas (29/11, 9 casos, tudo ok, poucos centavos): domingo marcado aberto responde o horário com certeza e "qual o horário?" continua sem citar domingo; domingo fechado diz fechado e a volta; 24/12 "até 12h"; feriado marcado com horário; as perguntas de segurança (quem fica/abre, sozinho) não revelam. Script local `scripts/test-ia-marcacoes.ts`, fora do git.
- ✅ Publicada em 29/11/2026 (v0.20.0). Teste rápido em produção: login 200; `/dias-da-loja` e `/hoje` deslogados vão para `/login`; webhook sem assinatura 401; cron sem token e com token errado 401; cron com o segredo (disparo manual do GitHub Actions) 200 com `lembreteLoja.estado = desligado`.
- ✅ Lembrete ligado em 29/11/2026: `LOJA_LEMBRETE_DESTINOS=todos` na Vercel (produção), por decisão do Richard (sem etapa só com ele). Cron manual confirmou `estado: "cedo"` (ligado, antes das 10h). Primeiro envio real: sábado 05/12, 10h de Recife (domingo 06/12 sem marcação); depois 07/12 (feriado 08/12).
- ⏳ Falta: conferir no celular o push e o cartão no primeiro sábado real. Para desligar: apagar a variável e refazer o deploy.

## Riscos e mitigações
| Risco | Impacto | Mitigação |
|---|---|---|
| Fuso errado (servidor em UTC) faz "amanhã" virar o dia errado entre 21h e 0h | IA erra o dia | Todo cálculo em `America/Recife` via `Intl`; teste unitário na virada do dia |
| Horário de domingo vazar para menu, site, `/endereco` ou Google | Segurança (C6) | Fora de `LOJA.horario`; só a agenda da IA usa; teste "qual o horário?" não cita domingo |
| Repositório público no GitHub expõe horário de domingo ou o motivo | Segurança (C6) | Horário só em variável de ambiente sensível na Vercel; motivo e frases na ficha privada fora do repo; grep antes de cada commit |
| IA revelar quem está na loja, se está sozinho, valores ou rotina | Segurança (C7) | Regras em `NUNCA` + casos de teste específicos; ler respostas reais do piloto |
| Feriado móvel calculado errado | IA diz aberto/fechado errado | Algoritmo da Páscoa testado contra datas conhecidas (2026, 2027) |
| Data municipal incerta (aniversário da cidade 9 ou 29/03; 05/08 estadual) | Fechado/aberto errado | Só entram 22/05 e 08/12 (fonte oficial); as outras após confirmação da loja |
| Carnaval e Corpus Christi são ponto facultativo; a loja pode abrir | IA diz fechado sem precisar | Seguem a regra de feriado (sem marcação = fechado, a mais restritiva, pedida pelo Richard); o cartão permite marcar aberto. Confirmar com a loja |
| Notificação não chega (GitHub Actions atrasa, celular sem push, `notif_push` desligado) | Domingo fica sem marcação | Janela de envio a partir das 10h (não horário exato); o cartão em `/hoje` fica como reserva; as regras padrão são seguras |
| Notificação repetida (cron a cada 5 min) | Incômodo | `lembrete_enviado_em` gravado junto do envio; só envia se vazio |
| Feriado na segunda: a véspera é domingo | Ninguém marca a tempo | Cartão/notificação olham o próximo feriado em até 2 dias (avisa no sábado) |
| Duas pessoas marcam respostas diferentes | Confusão | Vale a última; o cartão mostra quem marcou; `Log` de auditoria |
| Tabela nova sem RLS | Dados expostos na internet | SQL com `ENABLE ROW LEVEL SECURITY` + revoke; conferir depois de aplicar |
| Mudança no banco de produção | Perda de dados | Só aditivo; backup com restauração verificada; ok explícito; rollback documentado |
| Cliente pergunta data distante ("abre no Natal?" em novembro) | IA chuta | Agenda cobre 10 dias; fora dela, "vou confirmar com a equipe" (ou incluir os próximos feriados do ano — decidir no teste) |
| Custo extra de tokens da agenda | Custo | ~150 tokens por resposta ≈ R$0,0001; desprezível |
| Chave de teste da OpenAI vencida | Teste da IA travado | Pedir chave nova de 1 dia ao Richard antes dos testes pagos (nunca pedir a chave no chat) |

## Em aberto (não bloqueiam a Etapa 1)
- Confirmar com a loja: 05/08 (estadual) e aniversário/emancipação de Santa Rita (9 ou 29/03?).
- Confirmar se a loja costuma abrir no Carnaval e em Corpus Christi.
- Onde fica a tela de dias (sugestão: seção em `/hoje` ou no menu do Inbox) — decidir na Etapa 2.

## Como retomar em outro chat
Ler este arquivo + `CLAUDE.md`. Executar a Etapa 1 inteira (é sem banco). Para os testes pagos, pedir ok e chave nova. Etapa 2 só depois, com backup verificado e ok explícito antes de mexer no banco.
