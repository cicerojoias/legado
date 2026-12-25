# Plano: cobrar e confirmar Pix pelo WhatsApp

Resumo: 25/12/2026. **Em produção e liberado para todas as conversas** (v0.21.51), pelo Mercado Pago (Orders), com ok do Cícero.
Piloto real aprovado: gerar, enviar, reenviar, pagar, confirmar e cancelar. Confirmação cerca de 3 s depois do pagamento; tarifa de R$ 0,01 em R$ 1,00.
O que falta está em "Falta agora". Só `reconciliar` (consulta ao provedor) confirma pagamento; print não vale.
Seções: objetivo, testes, pendências, riscos, requisitos, atendimento, experiência no celular, revisão do fluxo e das prévias, retomada.

## Objetivo
O atendente gera o Pix com o valor na conversa e vê a confirmação, sem o Cícero parar para conferir.

## O que foi testado na conta real (23/12/2026)

- **Pix online por Orders** com e-mail do comprador. Uma cobrança, um pagamento. Pedido processado e pagamento aprovado e creditado às 22h36 de Brasília. Bruto de R$ 5,00, tarifa de R$ 0,05 e líquido liberado de R$ 4,95. A API retornou prazo de 72 h no pagamento. O teste pago antes do vencimento não comprova bloqueio após o prazo nem uma alíquota fixa.
- Copia e cola montado por nós (BR Code estático com chave e valor) foi pago normalmente: R$ 1,37, sem taxa.
- O identificador (`txid`) do código estático **não volta** na busca nem no detalhe do pagamento.
- A mensagem gravada no código (campo 26-02) também **não volta** (Pix de R$ 1,38).
- **QR dinâmico pela API de Orders funcionou** (`type: qr`, `mode: dynamic`, caixa `default`, já existente): cobrança de R$ 1,39 paga por Pix Copia e Cola virou `processed/accredited` pelo próprio ID, líquido R$ 1,39, sem taxa listada, dinheiro liberado na hora. Dispensa centavos, nome e comprovante.
- **QR dinâmico de R$ 5,00** (`ORD01MAJCCXHXFM1VMR4FNA6J2H48`): Pix confirmado (`processed/accredited`), pago e líquido de R$ 5,00, sem taxa listada ou descontada. Liberado em 23/12/2026 às 18h21 de Recife.
- O nome de quem pagou **não vem**: `first_name` vazio; `payer.id`, e-mail e documento são idênticos nas 26 entradas analisadas, então não identificam o cliente.
- Vêm do pagador: banco (26 de 26), agência (26 de 26) e número da conta (21 de 26; igual nos dois Pix de teste, feitos pela mesma conta). Servem de pista para cliente que volta, não para o primeiro pagamento.
- Vem o ID da transação do Pix (`transaction_details.transaction_id`, E2E), o mesmo tipo de código que costuma sair no comprovante.
- `business_info.sub_unit` veio `money_inflows` nos dois Pix de teste recebidos. **Não provado** que `money_outflows` seja sempre saída: um Pix de R$ 5 (23/12, 15:57 de Recife) veio `money_outflows` com `collector_id` da própria conta. Conferir no extrato.

## Pendências por caminho
- **QR dinâmico:** permissão do Mercado Pago para uso fora do balcão e aviso automático (tópico `order`).
- No caminho antigo da chave, transferências internas podem escapar do filtro. No online, testar pelo ID da order inclusive quando o pagador usa Mercado Pago.
- Aviso automático (webhook) para Pix na chave; a alternativa é consultar enquanto houver cobrança aberta.
- Orders online funcionou nesta conta. Falta validar a recusa após 72 h e a tarifa em outros valores.
- O assistente do Mercado Pago não confirmou autorização para substituir o e-mail do comprador pelo da loja ou por endereço gerado. Não presumir que a aceitação técnica autoriza esse uso.

## Andamento da implementação (24/12/2026)

**Decidido:** Mercado Pago, ok do Cícero, tabelas novas e integração. Meta: modelo `confirmacao_pix_recebido` consultado em 24/12/2026, **APPROVED**, categoria UTILITY.

**O que foi feito:**
- `prisma/sql/pix-cobrancas.sql`: `wa_contacts.nome_personalizado`, `wa_fichas` (e-mail e resumo) e `pix_cobrancas`, com RLS e sem acesso público. Também amplia a regra `wa_messages_automatica_chk`, que recusaria as mensagens do Pix. Ida, volta e reaplicação ensaiadas na cópia do backup `cicero-joias-public-20261224-antes-pix.dump` (26 tabelas, contagens iguais às da produção).
- `src/lib/pix/`: emissão, conferência, envio, cancelamento, "Entendi" e confirmação ao cliente. O histórico fica no contato e sobrevive a limpar ou excluir a conversa.
- `/api/pix/webhook`: aviso do Mercado Pago com assinatura (aceita o `data.id` em maiúsculas ou minúsculas, porque a documentação diverge). O aviso só dispara a consulta; quem confirma é o pedido no provedor. O cron de 1 min confere de qualquer jeito.
- Cobrança enviada não entra em "Retomar" nem sugere "Finalizar" enquanto aberta. O código Pix não vai para a IA.
- Teste: `scripts/test-pix.ts` (43 casos, provedor e Meta simulados).

**Variáveis (só na Vercel e `.env.local`):** `MP_ACCESS_TOKEN`, `MP_WEBHOOK_SECRET` (sem ela o webhook recusa tudo), `PIX_COBRANCA_CONVERSAS` (ausente = ninguém emite; ids ou `todos`), `PIX_AVISO_FORA_24H=1` (libera o modelo da Meta, que pode ter custo).

**Texto ajustado:** o resumo diz "Segue o Pix para pagamento: solda de corrente." O serviço é texto livre, e "da/do" sairia errado em parte dos casos.

**Ações e telas (24/12/2026, v0.21.51):**
- Ações em `inbox/actions/pix.ts` (GERENTE+, limite por pessoa, Zod, cobrança conferida contra o contato). Leitura em `GET /api/whatsapp/conversations/[id]/pix`. Regras de tela sem banco em `src/lib/pix/tela.ts`.
- Telas em `inbox/_components/`: `BotaoFicha`, `FichaCliente`, `PixPaineis` (cobrar, conferir e detalhes), `FaixasPix`, `PixPilula`, `PixContext`. O voltar do Android fecha uma camada por vez (`useVoltarFecha.ts`).
- As tabelas do Pix são fechadas ao Realtime: o servidor atualiza `wa_conversations.updated_at` e as telas releem.
- As notas internas saíram do topo da conversa e ficam só na ficha, com contador no cabeçalho (`ConversationNotesPanel` foi removido).
- Até duas cobranças aparecem na conversa. Com três ou mais, a primeira e "Ver mais" (`MAX_NA_FAIXA`). Aguarda a opinião do Richard.
- Com Pix aberto, o Assistente e o atalho `/pix` não oferecem a chave avulsa.

**Teste do app real (fora do git):** `scripts/tela-pix/` compila e roda o app com o banco local `pix_tela`, dados fictícios, login, Mercado Pago e Meta simulados e rede externa bloqueada. Usar `node scripts/tela-pix/ambiente.mjs build|falsos|start` e `conferir.sh <pasta> 320 390 430`, depois `extras`. Com `TELA_PIX=desligado` no `start`, a parte `desligado` confere o app como vai ao ar primeiro (sem token e sem conversas liberadas). `scripts/test-pix-acoes.mjs` testa as ações. Não cobre o Realtime do Supabase, o service worker nem a resposta real dos provedores: ficam para o piloto.

**Falta agora (25/12/2026), cada item com ok próprio do Richard:**
1. Richard confirmar no app que "Cobrar Pix" aparece no clipe de outra conversa (o valor `todos` da variável não foi visto por nós) e acompanhar o primeiro Pix pago por um cliente.
2. Opinião dele, uma por vez: dois Pix recebidos na mesma conversa; "Ver mais" com três ou mais; notas só na ficha; texto do resumo.
3. Testar um Pix vencido e uma devolução de verdade. No app a validade é fixa em 72 h.
4. Confirmação ao cliente depois das 24 h: `PIX_AVISO_FORA_24H=1`, modelo já aprovado, pode ter custo.
5. Apagar os bancos locais de teste (os `restauro_*` têm dados de clientes).
6. **QR do balcão: próximo passo, antes de tudo acima (decisão do Richard, 25/12/2026; construído, não publicado).** A pessoa da loja digita o valor, o app mostra o QR code na tela para o cliente ler na hora e avisa quando o pagamento cair. Base: Orders `type: qr`, `mode: dynamic`, já paga em 23/12 (R$ 1,39 e R$ 5,00, sem tarifa listada). Decisões, testes e a ordem para publicar em "QR do balcão".
7. **Mensagem para o grupo da equipe:** só depois do QR do balcão, uma só com as duas funções, curta e sem passo a passo (pedido do Richard). Pontos: clipe > Cobrar Pix; só entregar com "Pagamento confirmado", print não vale; código vale 72 h; erro no banco do cliente pode ser Pix vencido ou cancelado, conferir e gerar outro.

**Confirmado em 24/12/2026 — prazo do e-mail.** O e-mail da ficha fica guardado até alguém apagar, sem limpeza automática. Motivo do Richard: é a base de um mini CRM e pode servir para campanhas. Limites: apagar na ficha não apaga o `email_pagador` das cobranças já feitas, que fica no histórico de cada Pix. O texto aprovado pede o e-mail só para gerar o Pix, então ter o endereço guardado não vale como aceite para campanha. Nunca usar em campanha o e-mail de quem pagou no lugar do cliente. Sem campanha planejada: o Richard decidiu não registrar aceite na ficha agora. Se um dia houver campanha, pedir o aceite antes.

**Revisão em chat novo (24/12/2026).** Repetidos: 35 e 7 casos de servidor, 116 verificações de tela em 320, 390 e 430 px, extras (27), app desligado (12), regressões do inbox e da IA. As três larguras ao mesmo tempo dividem o simulador e acusam uma falha falsa em "duas mensagens"; conferir por conversa no banco. O leitor do app interpretou certo os dois Pix reais de R$ 5 já pagos (só consulta, `scripts/test-pix-real-leitura.ts`). Sondas novas: `scripts/test-pix-revisao.ts`. Nenhum caso de pago falso, cobrança em dobro ou envio em dobro por toques simultâneos.
Achados 1 a 7 corrigidos no mesmo dia, com ok do Richard (só neste computador, nada publicado):
1. O WhatsApp entregava, a resposta passava de 15 s e a tela dizia "não aceitou". Agora mostra "Envio sem confirmação". O envio leva o rastreio `pix:<mensagem>` e o status da Meta completa a gravação e limpa o selo (`src/lib/pix/envio.ts`, chamado pelo webhook). Só recusa explícita da Meta vira "não enviado".
2. Reenvio aceito e recusado depois não apaga mais o primeiro código: vale qualquer envio aceito daquele código na conversa.
3. Limpar ou excluir a conversa guarda `codigo_enviado_em` em `pix_cobrancas` (coluna nova no SQL). O campo só é gravado nessa hora; não é "data do envio".
4. "Aviso ao cliente" segue a situação real da mensagem: Enviado, Não enviado ou Sem confirmação.
5. Conversa finalizada mantém o telefone no cabeçalho a partir de 360 px, com "Finalizado" ao lado do nome.
6. `pix_cobrancas_pago_chk` exige `pago_centavos` preenchido.
7. Pago é reconferido uma vez por dia durante 30 dias, para mostrar devolução mesmo sem o aviso do Mercado Pago.

Conferido depois das correções: 43 e 7 casos de servidor, 121/122/122 verificações de tela em 320/390/430 px, falhas simuladas (29), app desligado (12) e regressões do webhook, inbox e IA. Só o piloto prova que a Meta devolve o rastreio nas mensagens do Pix (na IA já é usado).

Para a opinião sobre notas na ficha: abaixo de 360 px o contador some do cabeçalho, e "Informações importantes" nunca aparece nele. Em "Ver mais", um Pix recebido pode esconder outro que precisa de conferência.

**Limites conhecidos:** se o WhatsApp não responder e o status dele também não chegar, a cobrança fica em "Envio sem confirmação" até alguém reenviar, pagar ou vencer. O `.next` desta pasta foi compilado com chaves falsas: recompilar antes de `npm start`.

**Banco aplicado em produção pelo Richard (24/12/2026), conferência 5 de 5.** Backup `cicero-joias-public-20261224-revisado-antes-pix.dump` em Documentos/Cícero Joias/Backups, restaurado sem erro em `restauro_pix_final`: 26 tabelas com as mesmas contagens da produção. `prisma/sql/pix-cobrancas.sql` ensaiado na cópia, com linhas de teste: aplicar, desfazer (esquema idêntico ao de antes) e aplicar de novo. Sem diferença para o `schema.prisma`, sem acesso do navegador às 2 tabelas, e os 43 casos do Pix passam num banco criado pelo próprio SQL (`pix_sql_final`, só estrutura). **v0.21.51 publicada em 24/12/2026 com a cobrança desligada** (sem variáveis do Pix na Vercel). Páginas, APIs e tarefa de 1 min sem erro; avisos sem assinatura recusados (401). Telas com login não foram abertas em produção.

**Piloto real aprovado (24/12/2026, 22h24 de Recife), só na conversa do Richard.** Webhook de produção cadastrado (evento Order) e 3 variáveis na Vercel, com `PIX_COBRANCA_CONVERSAS` no id dele. Pix de R$ 1,00 pelo app: resumo e código entregues e lidos, pago, aviso assinado aceito (200) e confirmação ao cliente cerca de 3 s depois do pagamento. Líquido R$ 0,99, tarifa R$ 0,01, prazo de 72 h. Uma só cobrança, um código e uma confirmação. **Reenvio e cancelamento aprovados em 25/12/2026:** Pix de R$ 1,00 reenviado com o mesmo código (resumo e código de novo), cancelado pelo app e confirmado como cancelado no Mercado Pago, com R$ 0,00 pago. Ao tentar pagar o código cancelado, o banco do Richard não concluiu e culpou "a instituição de destino", sem dizer que o Pix foi cancelado: a equipe precisa saber disso. **Liberado para todas as conversas em 25/12/2026** (`PIX_COBRANCA_CONVERSAS=todos`, mudado pelo Richard; publicação no ar). Para voltar atrás: pôr só o id da conversa dele e refazer o deploy. Ainda não provado de verdade: pagar depois de vencer, devolução, confirmação fora das 24 h e demora do WhatsApp. Para restaurar com as permissões reais, criar antes os papéis `service_role` e `supabase_admin` no PostgreSQL local.

**Sem opinião do Richard ainda:** dois Pix recebidos na mesma conversa, "Ver mais" com três ou mais, notas só na ficha e o texto do resumo.

**Prazo e tarifa, o que já se sabe:** um Pix antigo de 24 h desta conta (checkout do Mercado Livre) virou `cancelled/expired` 4 min após o prazo. Não prova a recusa do banco em Orders. A tarifa de R$ 0,05 em R$ 5 é compatível com os 0,99% públicos, mas não os confirma. O app grava bruto, líquido e tarifa de cada pagamento.

**Teste de prazo proposto, sem ok ainda:** um único Pix real de R$ 1 com prazo curto (30 min ou 1 h) e o e-mail do Richard como pagador, para ele tentar pagar depois de vencer. Não emitir sem o sim dele.

**Banco local de teste:** PostgreSQL em `C:/Users/joalh/tools/pgdata-cicero-teste`, porta 55433, parado ao fim da sessão. Ligar com `C:/Users/joalh/tools/pgsql17-full/bin/pg_ctl.exe -D <pasta> -o "-p 55433" -w start`. Criados em 24/12/2026: `pix_teste` (só estrutura, usado por `scripts/test-pix.ts`), `restauro_pix` e `restauro_pix_final` (cópias da produção, com dados de clientes), `pix_sql_final` (só estrutura), os `pixreg_*` (repetição dos testes antigos, descartáveis) e `pix_tela` (dados fictícios do teste de tela). Em 25/12/2026: `balcao_ensaio` (cópia de `restauro_pix_final`, com dados de clientes), `restauro_balcao` (cópia da produção de 25/12, com dados de clientes) e `pix_balcao_teste` (dados fictícios, usado por `scripts/test-pix-balcao.ts`). Apagar só com ok.

## QR do balcão (25/12/2026: v0.21.52 publicada, QR desligado)

**Decisões do Richard (25/12/2026):**
- **Confirmado, onde fica:** dentro de "Registrar", em Entrada + PIX, com dois botões: "Cobrar com QR Code" (principal) e "Já recebi, só registrar". Motivo: o formulário já tem valor, descrição e categoria, e um lugar só reduz registro em dobro. Descartados: botão próprio em Hoje (formulário repetido) e item na barra de baixo (já tem 5).
- **Confirmado, lançamento automático no QR do balcão e no Pix do WhatsApp.** A equipe não anota à mão os Pix do WhatsApp. Só entra depois da confirmação do provedor, uma vez por cobrança, mesmo com a tela fechada, no nome de quem gerou.
- **Informado ao Richard, sem objeção:** devolução avisa, mas não apaga o lançamento sozinha.
- **Confirmado, quem usa:** toda a equipe, inclusive OPERADOR, para cobrar e cancelar. Exige autorização própria (papel e `ativo` lidos do banco) e rota fora de `/api/whatsapp`, que barra o operador. O Pix do WhatsApp segue GERENTE+. Descartados: só GERENTE+ e cancelamento só por GERENTE+ (travam o balcão).
- **Tela aprovada como na prévia** (validade de 15 min). Construção autorizada só neste computador; banco de produção, publicação e piloto pedem ok próprio.
- **Prévia tocável:** https://claude.ai/artifact/7TXL4s4dCCvCrRyHBQGo4w, só com dados fictícios. Fonte em Documentos/Cícero Joias/Design/Rascunhos/Pix/QR-balcao. Reutilizar a mesma página nos ajustes.

**Construído em 25/12/2026 (v0.21.52), só neste computador.** Nada publicado, nenhum Pix real, banco de produção intacto.
- Banco: `prisma/sql/pix-balcao.sql`, ensaiado numa cópia local do backup de 24/12 (aplicar, recusar linhas erradas, desfazer idêntico, reaplicar; sem diferença para o `schema.prisma`). **O SQL vem antes do código:** sem ele, a v0.21.52 quebra também o Pix do WhatsApp. A v0.21.51 funciona com ou sem o SQL.
- Testes: 16 casos novos e 43 antigos de servidor; tela do QR em 320, 390 (como OPERADOR) e computador; telas do WhatsApp em 320, 390 e 430 px, falhas simuladas (29) e tudo desligado (12). `ROTEIRO=faixa` testa o QR aberto pela faixa de Hoje (não rodar 320 e 390 juntas: mesmo usuário, limite de 15 cobranças por minuto).
- Corrigido no caminho: a página recarregava ao voltar a internet (padrão do PWA) e fechava o QR; aviso de outro pagamento podia cobrir o QR aberto; aberto pela faixa de Hoje, o QR pago sumia sem mostrar "Pagamento confirmado", porque a tela morava dentro de um item da lista que o servidor retira.
- Prazo: passados 15 min, o app cancela o pedido no provedor. O resultado vira definitivo e o código antigo não pode mais ser pago.
- Pix de WhatsApp já pago antes da publicação não ganha lançamento: só entra o confirmado depois dela.

**Backup novo feito e restaurado (25/12/2026, 15h07):** `cicero-joias-public-20261225-antes-pix-balcao.dump` (1.591.497 bytes), em Documentos/Cícero Joias/Backups. Contagens da produção iguais antes e depois do backup e na cópia local `restauro_balcao` (28 tabelas, restauração sem erro, RLS 28/28). `prisma/sql/pix-balcao.sql` ensaiado nessa cópia: aplicar, desfazer (esquema e cobranças idênticos) e reaplicar; linhas erradas recusadas; sem diferença para o `schema.prisma`. A cópia tem dados de clientes: apagar só com ok. Nesse backup há 2 cobranças, ambas do piloto do Richard: 1 paga (R$ 1,00 em 24/12) e 1 cancelada. Nenhum Pix de cliente pago até ali; repetir a consulta antes de publicar.
**SQL aplicado em produção pelo Richard (25/12/2026), conferência 6 de 6.** Repetida por leitura às 16h57: cobranças intactas (as 2 do piloto) e só movimento normal do WhatsApp desde o backup (1 contato e conversa, 3 mensagens, 5 leituras, 1 sugestão). `PIX_BALCAO_USUARIOS` não existe na Vercel: a publicação sai com o QR desligado.
**v0.21.52 publicada em 25/12/2026, 17h55, com o QR desligado** (`afcde2f`). Login e `sw.js` abrem, páginas e APIs protegidas mandam para o login, avisos sem assinatura recusados (401), tarefa de 1 min rodando e nenhum erro nos logs. Telas com login não foram abertas em produção. Nenhum Pix de cliente pago antes da publicação.
**Próximo passo (pedido do Richard, 25/12/2026):** revisar em chat novo o backup, o SQL aplicado e a v0.21.52 publicada. Só depois da revisão, criar `PIX_BALCAO_USUARIOS` na Vercel com o id dele e refazer o deploy; ele já deu o ok para isso, nessa ordem. O id sai do único usuário `SUPER_ADMIN` do banco.
**Revisão feita (25/12/2026, 18h30): QR segue desligado até publicar a correção (v0.21.53).** Backup (contado dentro do arquivo, 28 tabelas), SQL em produção, permissões, cobranças antigas, commit publicado e tarefa de 1 min conferem. 16 e 43 casos locais passam. O QR real de R$ 5 já pago é lido como pago pelo app.
1. **Pago falso na tela (QR do balcão).** Se a resposta de "Cobrar com QR Code" se perde, o formulário guarda o id (`pedidoQr`, `lancamento-modal.tsx`), que só some ao recarregar. Se esse QR for pago pela faixa de Hoje, a próxima cobrança com mesmo valor, descrição e categoria devolve a cobrança paga e mostra "Pagamento confirmado" sem pagamento. Servidor reproduzido no banco local; a tela, só por leitura. Correção proposta: descartar o id quando o formulário fecha (efeito sobre `open`; o X não passa por `onOpenChange`) e o servidor recusar id de cobrança já encerrada. Só recusar no servidor não basta: com a primeira ainda pendente, dois clientes ficariam com o mesmo QR.
2. **Pix do WhatsApp já lança sozinho, mas a tela da conversa não avisa** (só o changelog do Perfil). Risco de alguém anotar à mão e dobrar a entrada. Nenhum lançamento desse tipo existe ainda. Proposta: "Já registrado em Hoje" no Pix recebido.
**Achados 1 e 2 corrigidos (v0.21.53, só neste computador, sem push).** O formulário descarta o id ao fechar, limpar ou mudar qualquer campo, e resposta atrasada não abre QR sobre o próximo cliente (a faixa de Hoje mostra). O servidor recusa id de cobrança encerrada (`ENCERRADA`); tocar de novo na mesma venda, sem mudar nada, continua sem duplicar. Na conversa, o Pix recebido diz "Já em Hoje" enquanto a entrada existir. Provado antes e depois com `ROTEIRO=reuso` de `scripts/tela-pix/balcao.sh`: a versão anterior mostrava "Pagamento confirmado" a quem não pagou. Passaram: servidor 18, 43 e 7; reuso em 320, 390 e computador (13 cada); QR 51 e 44; faixa 15 e 15; WhatsApp 123 e 124, extras 29, desligado 12. Entre roteiros, rodar `sementes.sh` e não juntar larguras do mesmo usuário (limite de 15 por minuto).
Limite aceito: se a resposta se perde e o toque seguinte cai em "Muitas tentativas" ou erro interno, o id é descartado e a mesma venda pode ficar com duas cobranças abertas. Não gera pago falso: a primeira só aparece na faixa de Hoje e vence em 15 min.
Notado, sem mexer: registrar à mão sem descrição responde só "Campos inválidos".
Não conferido: aviso real do Mercado Pago ou da Meta depois das 17h55 (nenhum chegou), dois QR no mesmo caixa, telas com login em produção e testes de tela.
**Falta, cada um com ok próprio:** (1) `PIX_BALCAO_USUARIOS` só com o id do Richard e piloto real: um QR pago, dois QR abertos juntos, cancelar; (2) `todos`; (3) mensagem da equipe.

**Achados (código e documentação oficial lidos em 25/12/2026):**
- **Banco precisava mudar.** `pix_cobrancas` exigia `contact_id` e `email_pagador`, que o balcão não tem. Proposta: mesma tabela, com coluna `origem`, os dois campos opcionais só no balcão e, se virar lançamento, `lancamento_id` único. Escrever um SQL só, depois das três decisões. O desfazer precisa tratar as linhas de balcão.
- **Leitura do pedido muda.** No QR o código vem em `type_response.qr_data` e o prazo é uma duração (`expiration_time`), não uma data. A consulta de um pedido real já pago (só leitura) devolveu o código, `expiration_time` e o meio `pix/bank_transfer`. Corpo a usar: o de `scripts/test-pix-qr.mjs`, que foi pago.
- **Prazo:** de 30 s a 3.600 h; 15 min se não for informado. Cancelar só com o pedido em `created`.
- **Aviso automático: a documentação diverge.** A [página atual de notificações](https://www.mercadopago.com.br/developers/pt/docs/qr-code/notifications) descreve a assinatura `x-signature` para QR, ao contrário do anotado antes. O desenho não depende disso: a tela aberta consulta o pedido a cada poucos segundos e a tarefa de 1 min fica de reserva.
- **Pode não ser Pix.** Quem lê com o app do Mercado Pago talvez pague com saldo ou cartão, com possível tarifa. Não há campo documentado para limitar a Pix. Ler o meio de pagamento antes de gravar "Pix".
- **Não documentado:** se duas cobranças abertas no mesmo caixa `default` convivem. Testar no piloto, antes de liberar para a equipe.
- O QR é desenhado no próprio app (`qrcode-generator`), nunca em serviço externo.

## Riscos
- O painel diz que a API de Payments "será descontinuada em breve"; o guia de migração diz que ela segue ativa, sem recursos novos. Sem data encontrada. Não há equivalente confirmado na Orders para Pix direto na chave.
- Sem identificador, dois Pix de mesmo valor podem ser confundidos, inclusive com venda de balcão.
- O Access Token dá acesso amplo à conta: só no servidor, nunca no navegador, em log ou no repositório.

## Requisito confirmado pelo Richard (23/12/2026)
O Pix precisa expirar no provedor após 72 horas da emissão. O cliente deve pedir outro código para pagar depois disso. A mensagem exibida depende do banco. Solução escolhida em 24/12/2026: Mercado Pago.

Após a configuração inicial, gerar, acompanhar, confirmar na conversa e vencer cada cobrança pelo sistema, sem operação recorrente no aplicativo do Cícero. A menção a um dia foi uma hipótese de rotação.

O [Checkout online com Orders](https://www.mercadopago.com.br/developers/pt/docs/checkout-api-orders/payment-integration/websites/pix) permite configurar o vencimento do pagamento Pix em 72 horas e exige o e-mail do comprador. Validar tarifa da conta e expiração antes de adotar.

Critério obrigatório: conta de pessoa física, sem CNPJ. Nenhuma opção gratuita confirmada para todos os requisitos. O [C6 apresenta a integração para PJ](https://www.c6bank.com.br/blog/api-c6-bank). A oferta de [Pix Cobrança para CPF](https://www.c6bank.com.br/pix-cobranca/) no app não confirma acesso pela API. A [Efí Pro](https://sejaefi.com.br/conta-digital/efi-pro) aceita CPF, mas a API é tarifada. Prioridade de avaliação: Checkout online na conta existente do Mercado Pago. A conta recebeu o teste online. Falta validar o fluxo completo no WhatsApp. Escolhido em 24/12/2026.

Tarifas públicas por recebimento, sem validação da condição individual da conta: [Mercado Pago](https://www.mercadopago.com.br/ferramentas-para-vender/check-out) 0,99%, [Efí](https://sejaefi.com.br/tarifas) 1,19%, [AbacatePay](https://www.abacatepay.com/api-pix) R$ 0,80. O [Inter Empresas](https://inter.co/empresas/api-pix/) anuncia integração grátis, mas tarifa recebimentos. A franquia de 100 Pix do [Asaas](https://central.ajuda.asaas.com/hc/pt-br/articles/32040230167067-Quais-s%C3%A3o-as-taxas-para-receber-via-Pix) cobre chave e QR estático.

Centavos únicos com chave estática não atendem ao vencimento exigido. O código não expira automaticamente e pode ser reutilizado mesmo após pagamento. Não foi localizada API pública de rotação de chaves no Mercado Pago. A [Efí](https://dev.efipay.com.br/docs/api-pix/endpoints-exclusivos-efi/) permite gerenciar chaves aleatórias, mas trocar uma chave diária afeta todo o lote e não garante 72 h individuais. Comparar diretamente a [cobrança imediata da Efí](https://dev.efipay.com.br/docs/api-pix/cobrancas-imediatas/) se outra conta for aceitável.

Resposta do assistente do Mercado Pago (23/12/2026): o [QR de balcão](https://www.mercadopago.com.br/developers/pt/docs/qr-code/overview) é presencial. Não confirmou suporte nem tarifa para envio pelo WhatsApp. Os dois testes sem desconto não garantem a tarifa remota. Alternativas indicadas para venda a distância incluem link de pagamento e [Checkout online](https://www.mercadopago.com.br/developers/pt/docs/checkout-api-orders/overview). Conferir tarifas em Seu negócio > Custos.

## Atendimento pelo WhatsApp

Mensagem aprovada para quando faltar o e-mail do comprador no Pix online do Mercado Pago

> Me passa seu e-mail, por favor? 😊 É para gerar o seu Pix pelo Mercado Pago.

Se o e-mail já estiver na ficha e o comprador for o mesmo, o atendente confere o endereço no formulário sem pedir de novo. Se houver dúvida sobre a identidade ou se o cliente indicar uma mudança, pedir o endereço atual sem revelar o anterior. Se outra pessoa for pagar, usar o e-mail dela só naquela cobrança. Não prometer envio de comprovante nem apresentar o pedido como cadastro obrigatório na loja.

## Planejamento da experiência no celular

**Confirmado — onde começar a cobrança.** Colocar **Cobrar Pix** no menu do clipe, logo após Orçamento. São dois toques para abrir o formulário, sem reduzir a área de digitação. Foram descartados o botão fixo na barra, pelo espaço ocupado, e o acesso exclusivo pelo orçamento, que deixaria de fora serviços combinados por mensagem.

**Confirmado — serviço ou produto opcional.** Usar o rótulo “Serviço ou produto (opcional)”. Deixar o campo em branco não impede gerar o Pix.

**Em aberto — formulário.** A proposta é usar um painel que sobe da parte inferior, como em Orçamento. Mostrar contato, valor, serviço, e-mail do comprador e validade de 72 horas. Com os dados completos, oferecer Gerar Pix com o valor no botão.

**Confirmado — gerar, visualizar e enviar.** Gerar o Pix abre uma prévia para o atendente conferir contato, valor, serviço (se informado) e vencimento. Mostrar “Pix gerado · ainda não enviado”, com “Enviar pelo WhatsApp” como ação principal e “Copiar código” como alternativa. Só enviar após o toque do atendente. Se o envio falhar, reutilizar a mesma cobrança ativa conforme o item 3.

**Confirmado — sugestão de e-mail.** Após solicitar o e-mail, detectar o endereço na resposta do cliente na mesma conversa. Mostrar a sugestão e preencher a cobrança somente quando o atendente confirmar. Manter a digitação manual disponível. A confirmação não gera Pix nem salva o endereço na ficha.

**Confirmado — salvar na ficha do cliente.** A caixa “Salvar na ficha do cliente” vem marcada por padrão para facilitar as próximas cobranças. Se o atendente desmarcar, usar o endereço apenas nesta cobrança e manter a ficha intacta. Quando outra pessoa pagar, usar o e-mail dela só nessa cobrança. Manter a proteção contra substituição automática de um endereço já cadastrado.

**Confirmado — duas mensagens em um toque.** Ao tocar em “Enviar pelo WhatsApp” na prévia, o atendente envia primeiro o resumo e depois apenas o código Pix Copia e Cola completo, sem rótulo nem formatação. Exemplo da primeira mensagem com serviço, valor e vencimento ilustrativos em horário de Recife.

```text
*Cícero Joias* 💚

Segue o Pix para pagamento da solda de corrente.

💰 Valor: *R$ 20,00*
🕐 Válido até 26/12 às 15h30.

Copie o código abaixo e cole na opção Pix Copia e Cola do seu banco. 😊
```

**Proposta para avaliar.** Na conversa sobre uma solda de R$ 20, abrir o formulário preserva o rascunho. Mostrar o contato e eventuais cobranças em aberto antes da emissão. Se já houver uma solda de R$ 20, permitir consultar a cobrança e distinguir outro serviço legítimo. Abrir o formulário não gera nem envia Pix. Se faltar e-mail, permitir preparar a mensagem aprovada e retomar o valor e o serviço na mesma conversa.

**Confirmado — acompanhamento na conversa.** Manter um cartão compacto fixo acima do campo de digitação enquanto o Pix estiver pendente, mesmo ao rolar a conversa. Mostrar “Aguardando pagamento”, valor e serviço, se informado. Ao confirmar o crédito no provedor, atualizar o mesmo cartão automaticamente para “Pagamento confirmado”, com valor e horário de recebimento. O toque abre os detalhes. Após a confirmação, manter o cartão visível mesmo ao sair e voltar à conversa. “Ver detalhes” abre a consulta sem dispensar o aviso. Só “Entendi” recolhe o cartão. O pagamento permanece no histórico da conversa e seu status não muda.

**Confirmado — lista de conversas.** Mostrar “Pix pendente” e o valor no lugar do código apenas enquanto a cobrança for a última mensagem enviada com sucesso e não houver mensagem posterior. Uma nova mensagem volta a ocupar a prévia, sem alterar o cartão na conversa. Após confirmação do crédito, destacar “Pix recebido” e o valor até o toque em “Entendi”. Se houver uma pergunta do cliente aguardando resposta, preservar a pergunta na prévia e mostrar o recebimento em linha separada. Evitar exibir o código bruto ou repetir o valor em duas linhas. “Entendi” dispensa o destaque e o cartão da mesma cobrança, sem marcar a pergunta como respondida.

**Confirmado — aviso automático ao cliente (24/12/2026).** Após verificar o crédito integral no Mercado Pago, enviar uma confirmação por cobrança. Dentro da janela de 24 h, usar mensagem livre. Fora dela, usar apenas modelo aprovado em português do Brasil e com eventual custo autorizado. Se indisponível, manter o crédito confirmado e sinalizar o aviso pendente internamente. Não apagar perguntas pendentes, não marcar como resposta humana e não reenviar às cegas em caso de falha incerta.

**Modelo cadastrado na Meta em 24/12/2026.** Nome `confirmacao_pix_recebido`, categoria solicitada Utilidade, idioma `pt_BR`. Exemplo de valor para {{1}} com duas casas decimais, como 20,00. Texto abaixo, categoria UTILITY, **APPROVED** em consulta de 24/12/2026. Envio automático ainda inativo.

```text
*Cícero Joias 💚*

Recebemos seu pagamento de *R$ {{1}}* via Pix.

Agradecemos pela confiança! 😊
```

**Confirmado — vencimento sem aviso automático ao cliente.** Ao fim das 72 horas, verificar o estado da cobrança no provedor conforme o item 5. Não enviar mensagem automática de vencimento nem gerar outro Pix automaticamente. Se a consulta falhar, mostrar “Verificação pendente” e impedir nova emissão para a mesma cobrança até esclarecer o resultado.

**Confirmado — novo Pix após vencimento.** Com o vencimento confirmado pelo provedor, “Gerar novo Pix” abre o formulário com valor, serviço (se informado) e e-mail da cobrança anterior editáveis. Conferir o pagador antes de reutilizar o e-mail, especialmente se outra pessoa pagaria. Só emitir após confirmação do atendente, com nova referência e prazo de 72 horas a partir da nova emissão. Manter a cobrança vencida no histórico. Seguir o fluxo de prévia antes de enviar.

**Confirmado — reenvio de Pix válido.** Ao tocar em “Reenviar Pix”, consultar o Mercado Pago pelo ID da cobrança. Se estiver pendente, válida e com envio permitido no WhatsApp, reenviar em um toque, sem nova prévia, mantendo o mesmo código e o vencimento original. Não emitir outra cobrança. Se já estiver paga, vencida ou cancelada, atualizar o cartão sem enviar. Se a consulta falhar, indicar “Verificação pendente” e bloquear o reenvio até confirmar a situação.

**Confirmado — cancelamento.** Qualquer atendente com autorização atual para gerar Pix naquela conversa pode cancelar uma cobrança pendente, inclusive de outro atendente. Exigir confirmação com contato, valor e serviço (se informado). Validar o acesso no servidor e registrar autor, data, horário e resultado no histórico. A [API de cancelamento do Mercado Pago](https://www.mercadopago.com.br/developers/pt/reference/online-payments/checkout-api/cancel-order/post) admite apenas pedidos em `created` ou `action_required`. Só mostrar cancelamento concluído após confirmação de `canceled`. Se o pagamento ocorrer antes, atualizar o cartão sem estornar. Se houver dúvida, reconciliar antes de substituir. Documentação consultada em 24/12/2026, sem teste real.

**Confirmado — histórico de Pix na ficha do cliente.** Acessar pelo nome no cabeçalho da conversa. Em 24/12/2026, o inbox já identifica o contato, mas o nome é apenas texto e ainda não existe a ficha. Criar a interface sobre o contato existente, sem cadastro duplicado. Escopo confirmado da ficha intermediária (24/12/2026) — nome do WhatsApp, nome personalizado, telefone ou usuário quando disponível, e-mail editável, observações internas e histórico de Pix com valor, situação, data e serviço se informado.

**Confirmado — seções expansíveis.** Mostrar no topo da ficha o nome e o telefone ou usuário disponível. Abaixo, organizar “Dados do cliente”, “Observações internas” e “Histórico de Pix” nessa ordem. O atendente toca no título para abrir ou recolher o conteúdo na própria ficha.

**Confirmado — nome personalizado.** Priorizar o nome personalizado na lista e no cabeçalho da conversa. Preservar o nome original do WhatsApp na ficha, separado do personalizado. Sem nome personalizado, manter a identificação atual. Na busca, incluir o nome personalizado e manter a pesquisa pelo nome original, telefone e nome de usuário.

**Confirmado — observações internas.** Combinar um resumo editável de informações importantes com anotações individuais por autor e data, exclusivas da equipe. Evitar exposição contínua e acúmulo na ficha.

**Confirmado — duas anotações visíveis e histórico completo.** Manter a seção recolhida ao abrir a ficha. Ao expandir, mostrar o resumo atual e até duas anotações, da mais recente para a mais antiga. Se houver mais, exibir “Ver anteriores” com a quantidade restante. Preservar todas as anotações, sem descarte automático por quantidade. Permitir editar o resumo no mesmo campo sem limite de alterações.

**Aguardando teste.** Verificar no celular o espaço restante para mensagens com o teclado aberto e os avisos de atendimento visíveis. Verificar se o atendente encontra a ação sem instruções, consegue voltar à conversa sem perder texto e identifica um pagamento mesmo depois que a janela de 24 h fecha. Hoje o seletor de modelos substitui a barra de mensagem nesse momento. A consulta deve continuar disponível na conversa independentemente do clipe, inclusive durante as 72 h de validade do Pix.

## Revisão do fluxo proposto (sem aprovação de implementação)

**Cenário:** duas soldas de R$ 20 em conversas diferentes. Cada serviço recebe referência própria e valor integral. O pagamento de um só altera o cartão daquela cobrança na conversa correta. A confirmação interna está aprovada no planejamento. A confirmação automática ao cliente também foi aprovada no planejamento. Push, CRM ampliado e lançamento financeiro ficam fora da proposta inicial.

1. **Contato e pagador.** O modelo WaContact ainda não tem e-mail. WaConversation referencia contact_id único e o telefone pode faltar. Usar o ID interno, inclusive quando só há identificação da Meta. Proposta de e-mail opcional editável na ficha, obrigatório no formulário online. Mostrar para conferência, permitir usar outro só nesta cobrança se terceiro pagar. Não substituir automaticamente o e-mail do contato nem alterar o histórico. Conferir número reciclado, cadastro duplicado e troca de conversa durante o preenchimento. Definir finalidade, correção, remoção e retenção antes de persistir. Não incluir o campo em listagens gerais, IA, notificações ou logs.
2. **Emissão.** Confirmar conversa, serviço (se informado), valor em centavos, e-mail e prazo antes de gerar. Validar no servidor acesso à conversa e função atual (GERENTE+ é proposta). Uma intenção persistida antes da chamada, referência única sem dados pessoais e mesma X-Idempotency-Key nas tentativas da mesma operação. Tratar dois atendentes, clique duplo e resposta perdida. Exibir pendentes antes de criar outra. Não bloquear dois serviços legítimos de mesmo valor. Na dúvida, consultar e reconciliar antes de repetir.
3. **Envio separado do pagamento.** Conferir janela de envio do WhatsApp antes de emitir e ao enviar. Usar a trava humana existente em criarRascunhoHumano. Se a Meta falhar, manter a cobrança e permitir reenviar o mesmo código ativo. Não reenviar automaticamente após resposta incerta. Revisar o atalho Dados do Pix e respostas da IA para evitar chave avulsa. Não usar o envio de cobrança para marcar serviço pago, reabrir conversa ou disparar retomada comercial indevida.
4. **Confirmação.** Validar assinatura do webhook do Mercado Pago conforme documentação vigente, separar do webhook da Meta e reconsultar a order pelo servidor. Conferir ambiente, conta, vínculo, moeda BRL, valor bruto integral e pagamento acreditado. Guardar líquido e taxa separadamente. IDs externos únicos, transição atômica, aviso interno único. Ignorar repetição e evento antigo. Print, valor isolado e mensagem do cliente não confirmam. Tratar devolução posterior e divergência com revisão humana.
5. **Prazo e recuperação.** Usar expiração do pagamento em 72 h e hora do provedor, armazenar em UTC e mostrar em Recife. Não confundir com a janela de conversa. Consultar pendentes em lotes com limite, recuo e reconciliação final. Falha de consulta mostra verificação pendente. Antes de substituir, conferir se a anterior foi paga no último instante, expirou ou foi cancelada de fato. Se duas forem pagas, alertar sem estornar automaticamente. Definir responsável por revisar pendências e falhas.
6. **Proteção.** Segredo só no servidor. Propor tabela com RLS e revoke, auditoria sem conteúdo sensível e controle independente de visualizar, editar, emitir e cancelar. Antes de qualquer mudança no banco de produção, obter ok explícito e verificar restauração do backup. Prever desligar novas emissões mantendo a conferência das abertas.

## Revisão das prévias de 24/12/2026

As 12 telas estáticas foram avaliadas e ainda precisam de ajustes. Estão em Documentos/Cícero Joias/Design/Rascunhos/Pix, com Visao-geral.png, 01.png a 12.png (780 × 1688) e Fontes. São exemplos fictícios. Não apagar nem substituir.

- O acesso à ficha não ficou evidente. Tornar a área de toque identificável no cabeçalho da conversa, incluindo nome e avatar, sem confundir com voltar ou abrir ações. Conferir a diferença de cor do ícone apontada pelo usuário entre lista, conversa e ficha.
- Manter o badge de Pix recebido com ícone. Criar o pendente em âmbar ou laranja com o mesmo tamanho de ícone, texto e badge para o mesmo valor. Preservar as regras de exibição da lista. Conferir colisões com as demais pílulas reais, mensagens não lidas, horários, nomes e valores longos.

### Prévia em código (24/12/2026, proposta, não aprovada)

Montagem isolada com os componentes reais do inbox, dados fictícios e rede bloqueada. `src/` não foi alterado. Código em `scripts/previa-pix/` (fora do git) com cópia em `Rascunhos/Pix/Previa-codigo/Fontes`. Abrir `Previa-codigo/index.html`. Montar com `node scripts/previa-pix/montar.mjs <pasta>`. Conferir com `servir.mjs`, `conferir.sh` e `toque.js` (Playwright CLI). Passou em 320, 390 e 430 px (93, 94 e 94 verificações, mais 39 de toque), sem corte de valores nem sobreposição. Teclado simulado só pela altura da tela. Falta testar em celular real.

Achados no app real, que os rascunhos escondiam:
1. **Código Pix vira link.** Se o código trouxer um endereço `.com/`, a bolha inteira fica sublinhada e clicável, com seis linhas em 390 px. A prévia recolhe em uma bolha curta, “Código Pix”. O cliente continua recebendo o código puro.
2. **Notas internas já existem** (`ConversationNotesPanel`, por autor e data) e ocupam 76 px em 390 px. Contato e conversa são 1 para 1, então a ficha deve reaproveitar essas notas, sem tabela nova. As notas são apagadas junto com a conversa (`onDelete: Cascade`). O histórico de Pix não pode seguir essa regra.
3. **Cor do avatar.** Lista e busca usam verde-claro (`bg-primary/20`). Conversa e esqueleto usam verde-escuro (`bg-primary`). Não há significado na diferença. A prévia usa o claro em todos.
4. **Altura da linha.** A lista fixa 76 px. Com pílula e etiquetas, a linha precisa crescer (`min-h`), senão corta sem o virtualizador perceber.
5. **Envio que falhou aparece com ✓ na lista** (`ConversationItem`, sem caso para `failed`). Grave para cobrança. Corrigir junto.
6. **Asteriscos aparecem na bolha** (`*Cícero Joias*`). O painel não mostra negrito como o WhatsApp.
7. **Confirmação automática** vira a última mensagem e tomaria o lugar da pergunta do cliente na lista. A prévia da lista precisa ignorá-la.
8. Iniciais usam a segunda palavra: “Maria de Lourdes” fica MD, não ML.

Propostas na prévia:
- **Acesso à ficha:** avatar e nome viram um botão branco com borda e o texto “Ver ficha ›”, 44 px de altura. Voltar, tabela e ações ficam fora dele.
- **Pílulas:** recebido e pendente com 24 px de altura, ícone de 14 px e texto de 12 px. Para R$ 20,00, 169,2 px nos dois (diferença de 0,03 px do navegador). Pendente em laranja (`#FFE2C4`/`#8A3F00`), separado do âmbar de “Aguardando”.
- **Faixa de 49 px** no lugar do cartão com dois botões. O corpo e “Ver detalhes” abrem a consulta. Só “Entendi” recolhe. Fica visível também depois das 24 h. Com três ou mais cobranças, mostra uma e “Ver mais”.
- **Estados que faltavam:** em preparo, e-mail sugerido, gerado e não enviado, verificação pendente, cancelar, reenviar e cobrança já aberta.
- **Textos:** “vencido” em todas as telas (os rascunhos usavam “expirado”). “Ainda não enviado” em cinza, não no verde de pago. “Escrever pedido de e-mail” põe o texto na caixa e não envia sozinho.
- **Espaço para mensagens**, com a faixa do Pix e as notas na ficha: 297 px em 320 × 568 (hoje 258, sem Pix) e 573 px em 390 × 844 (hoje 550). Com as notas também na conversa, 205 e 497. Pior caso em 320 × 568, com lembrete, Pix e sugestão da IA juntos: 82 px (hoje 42, sem Pix), e a última mensagem do cliente pode ficar cortada.
- **Envio:** “Pix pendente” só aparece depois de a Meta aceitar a mensagem. Se falhar, a lista mostra “Código Pix não enviado”. Depois das 24 h, enviar e reenviar ficam bloqueados com o motivo, e copiar o código continua livre.
- **Nome personalizado** e iniciais valem na lista, no cabeçalho, na ficha e na cobrança.

Decisões em aberto: destino das notas internas (recomendado: só na ficha, com contador no cabeçalho, levando junto editar e excluir, que a prévia ainda não tem), aprovação do visual e o que mostrar na lista com dois Pix recebidos na mesma conversa e se três ou mais cobranças podem ficar recolhidas em “Ver mais” (difere do cartão sempre fixo já aprovado). Para o app real, o botão voltar do Android deve fechar a ficha, não sair da conversa. “Finalizar?” não deveria ser sugerido com Pix aberto. Implementar só com ok.

## Retomada e ordem dos testes

1. Teste online concluído. Não repetir a emissão. Os scripts antigos continuam com parâmetros diferentes deste teste.
2. Antes de outra emissão, revisar os scripts e simular sem rede. Em caso de resposta incerta, reconciliar pela referência antes de qualquer nova tentativa.
3. Validar a expiração e conferir a tarifa da conta em Seu negócio > Custos. Qualquer novo teste real exige ok.
4. Após escolha, prototipar com dados fictícios e testar concorrência, duas conversas iguais em valor, pagador diferente, falha de envio, evento duplicado ou atrasado, indisponibilidade e expiração. Depois detalhar migração, permissões, integração e piloto. Banco e integração autorizados em 24/12/2026. Aplicar o SQL em produção, variáveis, publicação, ativação e outra cobrança real pedem ok específico.
