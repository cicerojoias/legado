# Plano: cobrar e confirmar Pix pelo WhatsApp

Status em 23/12/2026: QR dinâmico passou nos testes de R$ 1,39 e R$ 5,00, sem taxa. Uso remoto do QR de balcão sem suporte documentado. Richard exige vencimento real em 72 h. Provedor a definir. Falta o ok do Cícero. Nada construído, nada no banco.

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
- O assistente do Mercado Pago não confirmou autorização para substituir o e-mail do comprador pelo da loja ou por endereço gerado. Não presumir que a aceitação técnica autoriza esse uso.

## Riscos
- O painel diz que a API de Payments "será descontinuada em breve"; o guia de migração diz que ela segue ativa, sem recursos novos. Sem data encontrada. Não há equivalente confirmado na Orders para Pix direto na chave.
- Sem identificador, dois Pix de mesmo valor podem ser confundidos, inclusive com venda de balcão.
- O Access Token dá acesso amplo à conta: só no servidor, nunca no navegador, em log ou no repositório.

## Requisito confirmado pelo Richard (23/12/2026)
O Pix precisa expirar no provedor após 72 horas da emissão. O cliente deve pedir outro código para pagar depois disso. A mensagem exibida depende do banco. A solução ainda precisa ser escolhida.

Após a configuração inicial, gerar, acompanhar, confirmar na conversa e vencer cada cobrança pelo sistema, sem operação recorrente no aplicativo do Cícero. Escolha em aberto. A menção a um dia foi uma hipótese de rotação.

O [Checkout online com Orders](https://www.mercadopago.com.br/developers/pt/docs/checkout-api-orders/payment-integration/websites/pix) permite configurar o vencimento do pagamento Pix em 72 horas e exige o e-mail do comprador. Validar tarifa da conta e expiração antes de adotar.

Critério obrigatório: conta de pessoa física, sem CNPJ. Nenhuma opção gratuita confirmada para todos os requisitos. O [C6 apresenta a integração para PJ](https://www.c6bank.com.br/blog/api-c6-bank). A oferta de [Pix Cobrança para CPF](https://www.c6bank.com.br/pix-cobranca/) no app não confirma acesso pela API. A [Efí Pro](https://sejaefi.com.br/conta-digital/efi-pro) aceita CPF, mas a API é tarifada. Prioridade de avaliação: Checkout online na conta existente do Mercado Pago. Elegibilidade, tarifa e fluxo remoto ainda precisam de validação. Sem decisão final.

Tarifas públicas por recebimento, sem validação da condição individual da conta: [Mercado Pago](https://www.mercadopago.com.br/ferramentas-para-vender/check-out) 0,99%, [Efí](https://sejaefi.com.br/tarifas) 1,19%, [AbacatePay](https://www.abacatepay.com/api-pix) R$ 0,80. O [Inter Empresas](https://inter.co/empresas/api-pix/) anuncia integração grátis, mas tarifa recebimentos. A franquia de 100 Pix do [Asaas](https://central.ajuda.asaas.com/hc/pt-br/articles/32040230167067-Quais-s%C3%A3o-as-taxas-para-receber-via-Pix) cobre chave e QR estático.

Centavos únicos com chave estática não atendem ao vencimento exigido. O código não expira automaticamente e pode ser reutilizado mesmo após pagamento. Não foi localizada API pública de rotação de chaves no Mercado Pago. A [Efí](https://dev.efipay.com.br/docs/api-pix/endpoints-exclusivos-efi/) permite gerenciar chaves aleatórias, mas trocar uma chave diária afeta todo o lote e não garante 72 h individuais. Comparar diretamente a [cobrança imediata da Efí](https://dev.efipay.com.br/docs/api-pix/cobrancas-imediatas/) se outra conta for aceitável.

Resposta do assistente do Mercado Pago (23/12/2026): o [QR de balcão](https://www.mercadopago.com.br/developers/pt/docs/qr-code/overview) é presencial. Não confirmou suporte nem tarifa para envio pelo WhatsApp. Os dois testes sem desconto não garantem a tarifa remota. Alternativas indicadas para venda a distância incluem link de pagamento e [Checkout online](https://www.mercadopago.com.br/developers/pt/docs/checkout-api-orders/overview). Conferir tarifas em Seu negócio > Custos.

## Construção proposta com o QR dinâmico (não aprovada)
- Botão **Cobrar Pix** na conversa: valor, gera a cobrança e envia o Copia e Cola. Permissão GERENTE+ lida do banco.
- Confirmação: webhook próprio do Mercado Pago (tópico `order`), com assinatura `x-signature` (HMAC de `id:{data.id};request-id:{x-request-id};ts:{ts};`), e sempre reconsultar `GET /v1/orders/{id}` antes de marcar como pago. Consulta periódica de reserva só com cobrança aberta.
- Aviso de pago na conversa e push ao atendente, com ramo próprio em `src/app/sw.ts`.
- Tabela nova: ID da cobrança `@unique`, valor em centavos, validade, quem gerou; RLS e revoke.
- Trocar a resposta pronta "Dados do Pix" (`inbox/_components/templates.ts`), que hoje manda a chave.
- Criar a cobrança com `X-Idempotency-Key`. Os horários da API vêm em -04:00 (Recife = +1 h).

## Teste local
`scripts/test-pix-mp.mjs` (fora do Git): `consultar` só lê; sem argumento, gera cobrança real de R$ 1 pela Orders. `scripts/test-pix-qr.mjs`: `criar 1.39` e `ver ORD...` para o QR dinâmico.
