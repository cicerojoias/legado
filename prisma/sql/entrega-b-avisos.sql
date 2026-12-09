-- Entrega B do módulo de conversas (docs/PLANO-ENTREGA-B.md, etapa 2). Só aditivo: colunas novas
-- (nulo/false), 3 tabelas novas vazias, RLS ligado e sem acesso do anon/authenticated. Nenhum dado alterado.
-- Gerado com prisma migrate diff contra a cópia local (entrega_b_copia) + regras que o Prisma não expressa.
-- Chaves R14 nascem DESLIGADAS. Aplicar ANTES de publicar o código que usa. Desfazer: voltar o código e rodar o ROLLBACK.
BEGIN;
SET LOCAL lock_timeout = '5s';

-- AlterTable
ALTER TABLE "wa_conversations" ADD COLUMN     "ia_pausada_em" TIMESTAMP(3),
ADD COLUMN     "ia_pausada_por" TEXT;

-- AlterTable
ALTER TABLE "wa_settings" ADD COLUMN     "chave_aviso_fechado" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "chave_envio_automatico" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "chave_sugestoes" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "wa_avisos" (
    "id" TEXT NOT NULL,
    "chave" TEXT NOT NULL,
    "tipo" TEXT NOT NULL,
    "conversa_id" TEXT,
    "reservado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "concluido_em" TIMESTAMP(3),
    "enviados" INTEGER,

    CONSTRAINT "wa_avisos_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "wa_presencas" (
    "user_id" TEXT NOT NULL,
    "conversation_id" TEXT NOT NULL,
    "visto_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "wa_presencas_pkey" PRIMARY KEY ("user_id","conversation_id")
);

-- CreateTable
CREATE TABLE "wa_promessas" (
    "id" TEXT NOT NULL,
    "conversation_id" TEXT NOT NULL,
    "criada_por" TEXT,
    "origem" TEXT NOT NULL,
    "trecho" VARCHAR(200),
    "vence_em" TIMESTAMP(3) NOT NULL,
    "avisada_em" TIMESTAMP(3),
    "avisada_todos_em" TIMESTAMP(3),
    "cumprida_em" TIMESTAMP(3),
    "cancelada_em" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "wa_promessas_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "wa_avisos_chave_key" ON "wa_avisos"("chave");

-- CreateIndex
CREATE INDEX "wa_avisos_conversa_id_idx" ON "wa_avisos"("conversa_id");

-- CreateIndex
CREATE INDEX "wa_avisos_tipo_reservado_em_idx" ON "wa_avisos"("tipo", "reservado_em");

-- CreateIndex
CREATE INDEX "wa_presencas_conversation_id_visto_em_idx" ON "wa_presencas"("conversation_id", "visto_em");

-- CreateIndex
CREATE INDEX "wa_promessas_conversation_id_idx" ON "wa_promessas"("conversation_id");

-- CreateIndex
CREATE INDEX "wa_promessas_vence_em_idx" ON "wa_promessas"("vence_em");

-- AddForeignKey
ALTER TABLE "wa_conversations" ADD CONSTRAINT "wa_conversations_ia_pausada_por_fkey" FOREIGN KEY ("ia_pausada_por") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "wa_avisos" ADD CONSTRAINT "wa_avisos_conversa_id_fkey" FOREIGN KEY ("conversa_id") REFERENCES "wa_conversations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "wa_presencas" ADD CONSTRAINT "wa_presencas_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "wa_presencas" ADD CONSTRAINT "wa_presencas_conversation_id_fkey" FOREIGN KEY ("conversation_id") REFERENCES "wa_conversations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "wa_promessas" ADD CONSTRAINT "wa_promessas_conversation_id_fkey" FOREIGN KEY ("conversation_id") REFERENCES "wa_conversations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "wa_promessas" ADD CONSTRAINT "wa_promessas_criada_por_fkey" FOREIGN KEY ("criada_por") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Regras que o Prisma não expressa
ALTER TABLE "wa_promessas" ADD CONSTRAINT "wa_promessas_origem_chk" CHECK ("origem" IN ('botao', 'texto', 'ia'));
ALTER TABLE "wa_avisos" ADD CONSTRAINT "wa_avisos_enviados_chk" CHECK ("enviados" IS NULL OR "enviados" >= 0);

-- RLS das tabelas novas (padrão de prisma/sql/rls-seguranca.sql): anon/authenticated sem acesso
ALTER TABLE public.wa_avisos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wa_presencas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wa_promessas ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.wa_avisos, public.wa_presencas, public.wa_promessas FROM anon, authenticated;

COMMIT;

-- ROLLBACK (depois de voltar o código):
-- BEGIN;
-- DROP TABLE wa_promessas, wa_presencas, wa_avisos;
-- ALTER TABLE "wa_conversations" DROP CONSTRAINT "wa_conversations_ia_pausada_por_fkey", DROP COLUMN "ia_pausada_em", DROP COLUMN "ia_pausada_por";
-- ALTER TABLE "wa_settings" DROP COLUMN "chave_aviso_fechado", DROP COLUMN "chave_envio_automatico", DROP COLUMN "chave_sugestoes";
-- COMMIT;
