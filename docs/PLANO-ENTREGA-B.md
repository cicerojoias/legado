# Plano — Entrega B do módulo de conversas (avisos)

Resumo:
- **O que é:** segunda das três entregas da M19 (A conversas → **B avisos** → C IA). Avisa a equipe quando um cliente espera e, com a loja fechada, avisa o cliente uma vez. Sem IA paga.
- **Base:** [PLANO-TRIAGEM-IA.md](./PLANO-TRIAGEM-IA.md) (M8, M9, M13–M13c, M17, R1–R9, R14, R18–R21, T-R2.3–T-R2.25). Em conflito, R vence M e M vence T. A entrega A está concluída ([PLANO-ENTREGA-A.md](./PLANO-ENTREGA-A.md)).
- **Prioridades, nessa ordem:** 1) não perder mensagem de cliente; 2) segurança e permissões; 3) simplicidade.
- **Estado (08/12/2026):** plano escrito; decididos domingo, agendador de 1 min e promessas; nenhuma etapa começada. Próximo: decisão aberta 1 (mensagem com loja fechada), depois 2 (follow-up), e começar a etapa 2.
- **Limites:** banco só com acréscimos (RLS, backup restaurado, ensaio local na porta 55433, ok explícito; o Richard roda o comando de produção). Push com ok para banco, segurança, permissões e **qualquer envio automático ao cliente** (M21). Sem OpenAI.

## Seções
- Decisões já tomadas · Decisões abertas · Etapas · Fora da B · Pendências herdadas da A

## Decisões já tomadas
- **Domingo (M8, 06/12/2026):** domingo sem marcação conta como **aberto** no horário habitual para os lembretes da equipe. "Melhor ser chato do que perder cliente." Não muda R18: o aviso de fechado ao cliente nunca cita domingo, e domingo sem marcação não manda aviso ao cliente.
- **Aviso nos aparelhos (R9, 06/12/2026):** mensagem real às 22h08 saiu para **2 aparelhos** (eram 3 em 04/12); Cícero e Jordson receberam. A inscrição do celular do Richard parece ter saído. Conferir depois (reativar no Perfil e ver 3 nos logs); não trava a B.
- **Agendador (R4, 07/12/2026):** tarefa no Supabase (pg_cron) **a cada 1 min**, criada na B (etapa 2) e reaproveitada na C (sugestão em 1 min, IA aos 2 min). Ela só confere o que venceu; as esperas seguem as regras (aviso de fechado: 2 min, saindo até 3). Idempotente, com a reserva atômica. Mexe no banco: ensaio local, backup, ok e comando rodado pelo Richard.
- **Promessas (M9, 07/12/2026):** na B, botão "Me lembrar" + detecção por texto simples ("já te aviso", "vou verificar", "te retorno"…) que sugere o lembrete em 1 toque; sem custo. Na C a IA soma (frases variadas e áudios enviados); o texto simples fica como reserva se a OpenAI cair.
- **Sem horário de silêncio (M13a):** cada um silencia o próprio celular.
- **Modo antigo da IA (R1):** desligado na B; o botão vira "Pausar / Retomar IA" (T-R2.3: campo novo de pausa, sem herdar `ia_ativa`).

## Decisões abertas (perguntar uma por vez)
1. **Mensagem automática com a loja fechada (muda a M13, em aberto desde 07/12/2026):** o Richard recusou o texto da M13 ("nossa equipe já foi avisada..." soa como robô de fora da equipe; a IA deve falar como um atendente da loja, em primeira pessoa) e também não quer abrir anunciando "loja fechada", porque o atendimento pode continuar. Direção: puxar a conversa e adiantar ("Oi! Me conta o que você precisa 😊 Se for conserto ou banho, já pode mandar uma foto da peça que eu adianto por aqui"). Opções em aberto: (1) só isso, horário só se perguntarem (recomendado); (2) idem + horário leve no fim; (3) nada automático na B, só push à equipe. Proteções da M13c e chave desligada seguem.
2. **Follow-up de orçamento (R21):** entra na B como lista "Retomar contato" ou fica para depois.

## Etapas
Cada etapa: tsc, testes locais da área (Postgres 55433, dados sintéticos), commit por item, versão nova, push (com ok quando a regra pede), deploy acompanhado e teste logado com o Richard.

### 1. Este plano
Pronto quando: plano escrito e apontado pelo plano da triagem.

### 2. Base dos avisos (banco, acréscimos)
- Tabela de avisos enviados com **chave única** (conversa + tipo + referência de tempo) para reserva atômica: grava antes de enviar, repetição não envia de novo (T-R2.25). Resumo diário passa a usar a mesma reserva.
- Campos novos: pausa da IA por conversa (T-R2.3), presença (T-R2.9), promessas/"Me lembrar", chaves gerais (R14: avisos de fechado, envio automático).
- `dispatchPush` devolve quantos saíram (T-R2.10): "equipe já foi avisada" só se saiu.
- Pronto quando: SQL aditivo + rollback em `prisma/sql/`, RLS ligado e revoke para anon/authenticated, backup restaurado, ensaio local, ok explícito, aplicado.

### 3. Lembretes de 30 min e 2 h (M8)
- Só conversas "Aguardando nós", contando tempo de **loja aberta** (agenda da A; domingo sem marcação = aberto).
- 30 min: responsável (todos, se não houver). 2 h: todos (hoje, os inscritos GERENTE+).
- Agrupado num push por pessoa; reconferido antes de enviar; responder, "Não precisa" ou Finalizar cancela.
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

### 8. Aviso de loja fechada (M13, M13c, R18, R19) — **ok antes de ligar**
- Cliente recebe **uma vez por período**, depois de alguns minutos sem resposta, com dia e hora da reabertura (domingo nunca citado). Proteções: equipe ativa há menos de 30 min ou no chat, IA pausada, agradecimento/figurinha/número do menu, etiqueta "não responder". Primeiro contato: boas-vindas primeiro, aviso por último.
- Equipe avisada na hora e de novo na abertura, se ninguém respondeu.
- Atrás de chave (R14), desligada até o ok do Richard.
- Pronto quando: testes locais de todas as proteções; texto aprovado; ligado com ok.

### 9. Follow-up de orçamento (R21, conforme decisão 4)

### 10. Fechamento
Conferências logadas, versão, registro aqui e no plano da triagem.

## Fora da B
- IA: sugestões, envio automático por assunto, detecção de promessa por IA, orçamento pendente com foto, "é robô?" (M17) — entrega C.
- Finalização automática (M6/M13d) — C.

## Pendências herdadas da A (não bloqueiam)
- Número no ícone do iPhone do Jordson.
- Fuso dos Logs (WA_ATIVACAO_M10 = 06/12/26 20:05) e etiqueta como GERENTE.
- Retirar filtro e coluna `revisar` quando a fila esvaziar (ok, backup e SQL de volta).
- Push do celular do Richard (ver R9 acima).
