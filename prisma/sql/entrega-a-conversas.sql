-- Entrega A do módulo de conversas (docs/PLANO-ENTREGA-A.md, etapa 3). Só aditivo: colunas novas,
-- vazias (nulo/false), em tabelas que já têm RLS; nenhum dado alterado. Gerado com prisma migrate diff.
-- Ordem: aplicar ANTES de publicar o código que usa as colunas. Desfazer: publicar o código antigo e depois rodar o ROLLBACK.
BEGIN;
SET LOCAL lock_timeout = '5s';

ALTER TABLE "wa_conversations" ADD COLUMN     "aguardando_desde" TIMESTAMP(3),
ADD COLUMN     "finalizada_em" TIMESTAMP(3),
ADD COLUMN     "finalizada_por" TEXT,
ADD COLUMN     "nao_precisa_em" TIMESTAMP(3),
ADD COLUMN     "responsavel_desde" TIMESTAMP(3),
ADD COLUMN     "responsavel_id" TEXT,
ADD COLUMN     "revisar" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "wa_messages" ADD COLUMN     "reaction_at" TIMESTAMP(3);

CREATE INDEX "wa_conversations_aguardando_desde_idx" ON "wa_conversations"("aguardando_desde");
CREATE INDEX "wa_conversations_responsavel_id_idx" ON "wa_conversations"("responsavel_id");

ALTER TABLE "wa_conversations" ADD CONSTRAINT "wa_conversations_finalizada_por_fkey" FOREIGN KEY ("finalizada_por") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "wa_conversations" ADD CONSTRAINT "wa_conversations_responsavel_id_fkey" FOREIGN KEY ("responsavel_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

COMMIT;

-- ROLLBACK (depois de voltar o código):
-- BEGIN;
-- ALTER TABLE "wa_conversations" DROP CONSTRAINT "wa_conversations_finalizada_por_fkey", DROP CONSTRAINT "wa_conversations_responsavel_id_fkey";
-- DROP INDEX "wa_conversations_aguardando_desde_idx", "wa_conversations_responsavel_id_idx";
-- ALTER TABLE "wa_conversations" DROP COLUMN "aguardando_desde", DROP COLUMN "finalizada_em", DROP COLUMN "finalizada_por", DROP COLUMN "nao_precisa_em", DROP COLUMN "responsavel_desde", DROP COLUMN "responsavel_id", DROP COLUMN "revisar";
-- ALTER TABLE "wa_messages" DROP COLUMN "reaction_at";
-- COMMIT;
