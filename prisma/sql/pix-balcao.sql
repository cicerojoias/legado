-- QR Pix do balcão e lançamento automático (docs/PLANO-PIX-WHATSAPP.md, "QR do balcão"). Só em `pix_cobrancas`: 3 colunas
-- novas e cliente/e-mail opcionais apenas para origem = 'balcao'. As linhas atuais viram 'whatsapp' e não mudam.
-- O código publicado hoje (v0.21.51) continua funcionando depois deste SQL. Aplicar ANTES de publicar o código novo.
-- A tabela já tem RLS ligado e nenhum acesso do navegador: colunas novas seguem fechadas.
BEGIN;
SET LOCAL lock_timeout = '5s';

ALTER TABLE "pix_cobrancas"
  ADD COLUMN "origem" TEXT NOT NULL DEFAULT 'whatsapp',
  ADD COLUMN "descricao" VARCHAR(240),
  ADD COLUMN "lancamento_id" TEXT,
  ALTER COLUMN "contact_id" DROP NOT NULL,
  ALTER COLUMN "email_pagador" DROP NOT NULL;

CREATE UNIQUE INDEX "pix_cobrancas_lancamento_id_key" ON "pix_cobrancas"("lancamento_id");

ALTER TABLE "pix_cobrancas"
  ADD CONSTRAINT "pix_cobrancas_lancamento_id_fkey" FOREIGN KEY ("lancamento_id") REFERENCES "lancamentos"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT "pix_cobrancas_origem_chk" CHECK ("origem" IN ('whatsapp', 'balcao')),
  -- No WhatsApp, cliente e e-mail continuam obrigatórios; no balcão não existem.
  ADD CONSTRAINT "pix_cobrancas_cliente_chk" CHECK (
    ("origem" = 'whatsapp' AND "contact_id" IS NOT NULL AND "email_pagador" IS NOT NULL)
    OR ("origem" = 'balcao' AND "contact_id" IS NULL AND "conversation_id" IS NULL AND "email_pagador" IS NULL AND "descricao" IS NOT NULL));

COMMIT;

-- ROLLBACK (depois de voltar o código). Apaga o histórico das cobranças do balcão: guardar antes uma cópia dessas linhas.
-- As entradas já criadas em `lancamentos` ficam.
-- BEGIN;
-- SET LOCAL lock_timeout = '5s';
-- DELETE FROM "pix_cobrancas" WHERE "origem" = 'balcao';
-- ALTER TABLE "pix_cobrancas"
--   DROP CONSTRAINT "pix_cobrancas_cliente_chk",
--   DROP CONSTRAINT "pix_cobrancas_origem_chk",
--   DROP CONSTRAINT "pix_cobrancas_lancamento_id_fkey",
--   DROP COLUMN "lancamento_id",
--   DROP COLUMN "descricao",
--   DROP COLUMN "origem",
--   ALTER COLUMN "contact_id" SET NOT NULL,
--   ALTER COLUMN "email_pagador" SET NOT NULL;
-- COMMIT;
