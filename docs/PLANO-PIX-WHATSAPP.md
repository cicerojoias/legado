# Plano: cobrar e confirmar Pix pelo WhatsApp

Resumo: revisão de 23/12/2026. Prioridade de teste: Pix online por Orders na conta CPF. Sem escolha definitiva.
Os pagamentos sem desconto foram de balcão. A cobrança online de R$ 5 ainda não foi gerada.
Nada implementado no app ou banco. Falta o e-mail real do comprador para o teste e o ok do Cícero para adoção.
Seções: objetivo, testes, pendências, riscos, requisitos, revisão e retomada.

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

## Pendências por caminho
- **QR dinâmico:** permissão do Mercado Pago para uso fora do balcão e aviso automático (tópico `order`).
- No caminho antigo da chave, transferências internas podem escapar do filtro. No online, testar pelo ID da order inclusive quando o pagador usa Mercado Pago.
- Aviso automático (webhook) para Pix na chave; a alternativa é consultar enquanto houver cobrança aberta.
- Orders ONLINE: elegibilidade da conta, dados exigidos, tarifa líquida, vencimento e notificações ainda sem teste.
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

## Revisão do fluxo proposto (sem aprovação de implementação)

**Cenário:** duas soldas de R$ 20 em conversas diferentes. Cada serviço recebe referência própria e valor integral. O pagamento de um só altera o cartão daquela cobrança na conversa correta. A confirmação é interna. Mensagem automática ao cliente, push, CRM ampliado e lançamento financeiro ficam fora da proposta inicial.

1. **Contato e pagador.** O modelo WaContact ainda não tem e-mail. WaConversation referencia contact_id único e o telefone pode faltar. Usar o ID interno, inclusive quando só há identificação da Meta. Proposta de e-mail opcional editável na ficha, obrigatório no formulário online. Mostrar para conferência, permitir usar outro só nesta cobrança se terceiro pagar. Não substituir automaticamente o e-mail do contato nem alterar o histórico. Conferir número reciclado, cadastro duplicado e troca de conversa durante o preenchimento. Definir finalidade, correção, remoção e retenção antes de persistir. Não incluir o campo em listagens gerais, IA, notificações ou logs.
2. **Emissão.** Confirmar conversa, serviço, valor em centavos, e-mail e prazo antes de gerar. Validar no servidor acesso à conversa e função atual (GERENTE+ é proposta). Uma intenção persistida antes da chamada, referência única sem dados pessoais e mesma X-Idempotency-Key nas tentativas da mesma operação. Tratar dois atendentes, clique duplo e resposta perdida. Exibir pendentes antes de criar outra. Não bloquear dois serviços legítimos de mesmo valor. Na dúvida, consultar e reconciliar antes de repetir.
3. **Envio separado do pagamento.** Conferir janela de envio do WhatsApp antes de emitir e ao enviar. Usar a trava humana existente em criarRascunhoHumano. Se a Meta falhar, manter a cobrança e permitir reenviar o mesmo código ativo. Não reenviar automaticamente após resposta incerta. Revisar o atalho Dados do Pix e respostas da IA para evitar chave avulsa. Não usar o envio de cobrança para marcar serviço pago, reabrir conversa ou disparar retomada comercial indevida.
4. **Confirmação.** Validar assinatura do webhook do Mercado Pago conforme documentação vigente, separar do webhook da Meta e reconsultar a order pelo servidor. Conferir ambiente, conta, vínculo, moeda BRL, valor bruto integral e pagamento acreditado. Guardar líquido e taxa separadamente. IDs externos únicos, transição atômica, aviso interno único. Ignorar repetição e evento antigo. Print, valor isolado e mensagem do cliente não confirmam. Tratar devolução posterior e divergência com revisão humana.
5. **Prazo e recuperação.** Usar expiração do pagamento em 72 h e hora do provedor, armazenar em UTC e mostrar em Recife. Não confundir com a janela de conversa. Consultar pendentes em lotes com limite, recuo e reconciliação final. Falha de consulta mostra verificação pendente. Antes de substituir, conferir se a anterior foi paga no último instante, expirou ou foi cancelada de fato. Se duas forem pagas, alertar sem estornar automaticamente. Definir responsável por revisar pendências e falhas.
6. **Proteção.** Segredo só no servidor. Propor tabela com RLS e revoke, auditoria sem conteúdo sensível e controle independente de visualizar, editar, emitir e cancelar. Antes de qualquer mudança no banco de produção, obter ok explícito e verificar restauração do backup. Prever desligar novas emissões mantendo a conferência das abertas.

## Retomada e ordem dos testes

1. Richard aceitou em princípio um teste online de R$ 5 com ele como comprador. Falta informar o e-mail real. Não copiar dados pessoais para o plano. Confirmar escopo se ambíguo. Não usar e-mail inventado nem executar os scripts atuais sem revisão. scripts/test-pix-mp.mjs sem argumentos cria cobrança real de R$ 1 e scripts/test-pix-qr.mjs é de balcão. Nenhum deles deve ser disparado como está para este teste.
2. Revisar documentação e preparar simulação local sem rede. Conferir tipo online, Pix, R$ 5, expiração de 72 h no pagamento e proteção contra duplicação. Só então executar uma emissão autorizada. Entregar código completo, ID e prazo local, aguardar pagamento e consultar bruto, líquido, taxa e status. Se houver erro incerto, parar e reconciliar. Não criar cobrança extra. O teste pago não prova a recusa após 72 h, webhook ou tarifa permanente.
3. Validar expiração em ambiente de teste, confirmar tarifa da conta e decidir com Richard e Cícero se o custo e coleta de e-mail compensam. Se inviável, reavaliar fornecedor antes de construir. Qualquer novo teste real exige ok.
4. Após escolha, prototipar com dados fictícios e testar concorrência, duas conversas iguais em valor, pagador diferente, falha de envio, evento duplicado ou atrasado, indisponibilidade e expiração. Depois detalhar migração, permissões, integração e piloto. Sem autorização para banco, permissões, publicação, variáveis, ativação ou outras cobranças.
