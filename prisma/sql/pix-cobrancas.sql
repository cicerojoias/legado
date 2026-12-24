-- Cobrança Pix e ficha do cliente (docs/PLANO-PIX-WHATSAPP.md). Só aditivo: 1 coluna nova (nula) em wa_contacts e
-- 2 tabelas novas vazias, com RLS ligado e sem acesso do anon/authenticated. A regra de `wa_messages.automatica` passa a
-- aceitar mais 3 marcas. Nenhum dado existente é alterado.
-- Gerado com prisma migrate diff contra a cópia local do backup de 24/12/2026 + regras que o Prisma não expressa.
-- Aplicar ANTES de publicar o código (e o schema.prisma) que usa. Desfazer: voltar o código e rodar o ROLLBACK.
BEGIN;
SET LOCAL lock_timeout = '5s';

-- AlterTable
ALTER TABLE "wa_contacts" ADD COLUMN     "nome_personalizado" TEXT;

-- CreateTable
CREATE TABLE "wa_fichas" (
    "contact_id" TEXT NOT NULL,
    "email" TEXT,
    "resumo" TEXT,
    "atualizado_por" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "wa_fichas_pkey" PRIMARY KEY ("contact_id")
);

-- CreateTable
CREATE TABLE "pix_cobrancas" (
    "id" TEXT NOT NULL,
    "contact_id" TEXT NOT NULL,
    "conversation_id" TEXT,
    "valor_centavos" INTEGER NOT NULL,
    "servico" VARCHAR(80),
    "email_pagador" TEXT NOT NULL,
    "estado" TEXT NOT NULL DEFAULT 'criando',
    "detalhe" TEXT,
    "order_id" TEXT,
    "codigo" TEXT,
    "expira_em" TIMESTAMP(3),
    "pago_em" TIMESTAMP(3),
    "pago_centavos" INTEGER,
    "liquido_centavos" INTEGER,
    "taxa_centavos" INTEGER,
    "enviando_desde" TIMESTAMP(3),
    "resumo_mensagem_id" TEXT,
    "codigo_mensagem_id" TEXT,
    "codigo_enviado_em" TIMESTAMP(3),
    "aviso_estado" TEXT,
    "aviso_mensagem_id" TEXT,
    "proxima_consulta_em" TIMESTAMP(3),
    "criado_por" TEXT,
    "cancelado_por" TEXT,
    "visto_em" TIMESTAMP(3),
    "visto_por" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "pix_cobrancas_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "pix_cobrancas_order_id_key" ON "pix_cobrancas"("order_id");

-- CreateIndex
CREATE INDEX "pix_cobrancas_contact_id_created_at_idx" ON "pix_cobrancas"("contact_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "pix_cobrancas_conversation_id_estado_idx" ON "pix_cobrancas"("conversation_id", "estado");

-- CreateIndex
CREATE INDEX "pix_cobrancas_proxima_consulta_em_idx" ON "pix_cobrancas"("proxima_consulta_em");

-- AddForeignKey
ALTER TABLE "wa_fichas" ADD CONSTRAINT "wa_fichas_contact_id_fkey" FOREIGN KEY ("contact_id") REFERENCES "wa_contacts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "wa_fichas" ADD CONSTRAINT "wa_fichas_atualizado_por_fkey" FOREIGN KEY ("atualizado_por") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pix_cobrancas" ADD CONSTRAINT "pix_cobrancas_contact_id_fkey" FOREIGN KEY ("contact_id") REFERENCES "wa_contacts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pix_cobrancas" ADD CONSTRAINT "pix_cobrancas_conversation_id_fkey" FOREIGN KEY ("conversation_id") REFERENCES "wa_conversations"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pix_cobrancas" ADD CONSTRAINT "pix_cobrancas_resumo_mensagem_id_fkey" FOREIGN KEY ("resumo_mensagem_id") REFERENCES "wa_messages"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pix_cobrancas" ADD CONSTRAINT "pix_cobrancas_codigo_mensagem_id_fkey" FOREIGN KEY ("codigo_mensagem_id") REFERENCES "wa_messages"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pix_cobrancas" ADD CONSTRAINT "pix_cobrancas_aviso_mensagem_id_fkey" FOREIGN KEY ("aviso_mensagem_id") REFERENCES "wa_messages"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pix_cobrancas" ADD CONSTRAINT "pix_cobrancas_criado_por_fkey" FOREIGN KEY ("criado_por") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pix_cobrancas" ADD CONSTRAINT "pix_cobrancas_cancelado_por_fkey" FOREIGN KEY ("cancelado_por") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pix_cobrancas" ADD CONSTRAINT "pix_cobrancas_visto_por_fkey" FOREIGN KEY ("visto_por") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Regras de valor e de estado
ALTER TABLE "pix_cobrancas"
  ADD CONSTRAINT "pix_cobrancas_valor_chk" CHECK ("valor_centavos" BETWEEN 1 AND 10000000),
  ADD CONSTRAINT "pix_cobrancas_estado_chk" CHECK ("estado" IN ('criando', 'pendente', 'pago', 'vencido', 'cancelado', 'falhou', 'revisar')),
  ADD CONSTRAINT "pix_cobrancas_aviso_chk" CHECK ("aviso_estado" IN ('enviando', 'enviado', 'falhou', 'fora_da_janela')),
  -- Pendente sem código ou pago sem valor recebido não existe.
  ADD CONSTRAINT "pix_cobrancas_pendente_chk" CHECK ("estado" <> 'pendente' OR ("order_id" IS NOT NULL AND "codigo" IS NOT NULL AND "expira_em" IS NOT NULL)),
  ADD CONSTRAINT "pix_cobrancas_pago_chk" CHECK ("estado" <> 'pago' OR ("pago_em" IS NOT NULL AND "pago_centavos" IS NOT NULL AND "pago_centavos" = "valor_centavos"));

-- Marcas novas das mensagens de cobrança
ALTER TABLE "wa_messages" DROP CONSTRAINT "wa_messages_automatica_chk";
ALTER TABLE "wa_messages" ADD CONSTRAINT "wa_messages_automatica_chk" CHECK ("automatica" IN ('menu', 'boas_vindas', 'resposta_ia', 'vou_verificar', 'loja_fechada', 'pix_resumo', 'pix_codigo', 'pix_confirmado'));

-- Fechadas para a chave pública do navegador
ALTER TABLE public.wa_fichas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pix_cobrancas ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.wa_fichas, public.pix_cobrancas FROM anon, authenticated;

COMMIT;

-- ROLLBACK (depois de voltar o código; perde as cobranças, fichas e nomes personalizados gravados):
-- BEGIN;
-- SET LOCAL lock_timeout = '5s';
-- DROP TABLE "pix_cobrancas";
-- DROP TABLE "wa_fichas";
-- ALTER TABLE "wa_contacts" DROP COLUMN "nome_personalizado";
-- UPDATE "wa_messages" SET "automatica" = NULL WHERE "automatica" LIKE 'pix_%';
-- ALTER TABLE "wa_messages" DROP CONSTRAINT "wa_messages_automatica_chk";
-- ALTER TABLE "wa_messages" ADD CONSTRAINT "wa_messages_automatica_chk" CHECK ("automatica" IN ('menu', 'boas_vindas', 'resposta_ia', 'vou_verificar', 'loja_fechada'));
-- COMMIT;
