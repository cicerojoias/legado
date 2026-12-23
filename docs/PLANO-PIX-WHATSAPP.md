# Plano: cobrar e confirmar Pix pelo WhatsApp

Status em 23/12/2026: QR dinâmico passou nos testes de R$ 1,39 e R$ 5,00, sem taxa. Uso remoto do QR de balcão sem suporte documentado. Richard confirmou centavos únicos. Falta o ok do Cícero. Nada construído, nada no banco.

## Objetivo
O atendente gera o Pix com o valor na conversa e vê a confirmação, sem o Cícero parar para conferir.

## O que foi testado na conta real (23/12/2026)
- Pix feito na chave de sempre aparece em `GET /v1/payments/search`, aprovado, com líquido igual ao valor e `fee_details` vazio. R$ 1 apareceu na consulta feita 13 s depois.
- Copia e cola montado por nós (BR Code estático com chave e valor) foi pago normalmente: R$ 1,37, sem taxa.
- O identificador (`txid`) do código estático **não volta** na busca nem no detalhe do pagamento.
- A mensagem gravada no código (campo 26-02) também **não volta** (Pix de R$ 1,38).
- **QR dinâmico pela API de Orders funcionou** (`type: qr`, `mode: dynamic`, caixa `default`, já existente): cobrança de R$ 1,39 paga por Pix Copia e Cola virou `processed/accredited` pelo próprio ID, líquido R$ 1,39, sem taxa listada, dinheiro liberado na hora. Dispensa centavos, nome e comprovante.
- **QR dinâmico de R$ 5,00** (`ORD01MAJCCXHXFM1VMR4FNA6J2H48`): Pix confirmado (`processed/accredited`), pago e líquido de R$ 5,00, sem taxa listada ou descontada. Liberado em 23/12/2026 às 18h21 de Recife.
- O nome de quem pagou **não vem**: `first_name` vazio; `payer.id`, e-mail e documento são idênticos nas 26 entradas analisadas, então não identificam o cliente.
- Vêm do pagador: banco (26 de 26), agência (26 de 26) e número da conta (21 de 26; igual nos dois Pix de teste, feitos pela mesma conta). Servem de pista para cliente que volta, não para o primeiro pagamento.
- Vem o ID da transação do Pix (`transaction_details.transaction_id`, E2E), o mesmo tipo de código que costuma sair no comprovante.
- `business_info.sub_unit` veio `money_inflows` nos dois Pix de teste recebidos. **Não provado** que `money_outflows` seja sempre saída: um Pix de R$ 5 (23/12, 15:57 de Recife) veio `money_outflows` com `collector_id` da própria conta. Conferir no extrato.

## Não testado
- **QR dinâmico:** permissão do Mercado Pago para uso fora do balcão e aviso automático (tópico `order`).
- Pix vindo de outra conta Mercado Pago: transferência interna pode chegar com outro tipo e escapar do filtro (bloqueia a construção).
- Aviso automático (webhook) para Pix na chave; a alternativa é consultar enquanto houver cobrança aberta.
- Cobrança pela API de Orders (0,99% no site do Mercado Pago), que liga o pagamento à cobrança pelo ID.
- E-mail padrão da loja como pagador na Orders.

## Riscos
- O painel diz que a API de Payments "será descontinuada em breve"; o guia de migração diz que ela segue ativa, sem recursos novos. Sem data encontrada. Não há equivalente confirmado na Orders para Pix direto na chave.
- Sem identificador, dois Pix de mesmo valor podem ser confundidos, inclusive com venda de balcão.
- O Access Token dá acesso amplo à conta: só no servidor, nunca no navegador, em log ou no repositório.

## Decisão confirmada pelo Richard (23/12/2026)
1. **Escolhida:** grátis na chave, com centavos únicos por cobrança (R$ 350,00 vira R$ 349,98). O valor faz o papel do identificador.
2. API de Orders, 0,99%, valor redondo.
3. Grátis com valor redondo; o atendente confere quando houver dúvida.

**Antes de construir**, validar a identificação das entradas.

Resposta do assistente do Mercado Pago (23/12/2026): o [QR de balcão](https://www.mercadopago.com.br/developers/pt/docs/qr-code/overview) é presencial. Não confirmou suporte nem tarifa para envio pelo WhatsApp. Os dois testes sem desconto não garantem a tarifa remota. Alternativas indicadas para venda a distância incluem link de pagamento e [Checkout online](https://www.mercadopago.com.br/developers/pt/docs/checkout-api-orders/overview). Conferir tarifas em Seu negócio > Custos.

## Construção proposta com o QR dinâmico (não aprovada)
- Botão **Cobrar Pix** na conversa: valor, gera a cobrança e envia o Copia e Cola. Permissão GERENTE+ lida do banco.
- Confirmação: webhook próprio do Mercado Pago (tópico `order`), com assinatura `x-signature` (HMAC de `id:{data.id};request-id:{x-request-id};ts:{ts};`), e sempre reconsultar `GET /v1/orders/{id}` antes de marcar como pago. Consulta periódica de reserva só com cobrança aberta.
- Aviso de pago na conversa e push ao atendente, com ramo próprio em `src/app/sw.ts`.
- Tabela nova: ID da cobrança `@unique`, valor em centavos, validade, quem gerou; RLS e revoke.
- Trocar a resposta pronta "Dados do Pix" (`inbox/_components/templates.ts`), que hoje manda a chave.
- Criar a cobrança com `X-Idempotency-Key`. Os horários da API vêm em -04:00 (Recife = +1 h).

## Centavos únicos — etapas propostas, ainda sem autorização de execução

1. Validar entradas de outra conta Mercado Pago e distinguir saídas no extrato. Testes reais só com ok.
2. Após aprovação, backup restaurado e verificado, criar tabela de cobranças no banco do sistema. Guardar conversa, atendente, valor original e cobrado, criação, vencimento, fim da reserva, estado e ID do pagamento. Reservar o valor de forma atômica para toda a loja antes de enviar, inclusive com atendentes simultâneos. Sem valor livre, encaminhar para conferência.
3. Gerar o Copia e Cola na conversa e consultar recebimentos. Virar o dia não libera o valor. Após reutilização, um Pix antigo pode parecer novo. Se houver cobrança anterior sem pagamento para o mesmo valor, exigir conferência pelo comprovante e E2E antes da baixa.
4. Testar concorrência, virada de dia, atraso, reuso e duplicidade com dados simulados antes da ativação aprovada.

### Regras
- Confirmar sozinho só com um único pagamento de entrada, aprovado, valor exato, posterior à cobrança e ID ainda não usado (`@unique`). Todo o resto vira "conferir", nunca "recebido"; o ID do comprovante desempata.
- Richard escolheu liberar o valor assim que o pagamento for confirmado e vinculado à conversa. Sem confirmação, reservar por 7 dias desde a criação para reduzir confusões com pagamentos atrasados. O código estático não expira.
- Richard escolheu 3 dias (72 h desde a criação) para confirmação automática. Depois disso, o atendente pode gerar outro Pix com valor livre. A reserva original continua até completar 7 dias ou até a confirmação do pagamento. Pagamento tardio pelo código antigo exige conferência.
- Consulta isolada em um módulo, só com cobrança aberta, paginada desde a criação dela.
- Não criar `Lancamento` automático (decisão separada).
- Tabela nova com RLS e revoke, backup verificado e ok explícito; token na Vercel também exige ok.

## Teste local
`scripts/test-pix-mp.mjs` (fora do Git): `consultar` só lê; sem argumento, gera cobrança real de R$ 1 pela Orders. `scripts/test-pix-qr.mjs`: `criar 1.39` e `ver ORD...` para o QR dinâmico.
