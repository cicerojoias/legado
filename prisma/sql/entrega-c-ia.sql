-- Entrega C do módulo de conversas (docs/PLANO-ENTREGA-C.md, etapa 4). Só aditivo: 3 colunas novas (nulo, e o
-- teto em R$40), 3 tabelas novas vazias, RLS ligado e sem acesso do anon/authenticated. Nenhum dado alterado.
-- Gerado com prisma migrate diff contra cópia local do backup de 18/12/2026 + regras que o Prisma não expressa.
-- Aplicar ANTES de publicar o código (e o schema.prisma) que usa. Desfazer: voltar o código e rodar o ROLLBACK.
BEGIN;
SET LOCAL lock_timeout = '5s';

-- AlterTable
ALTER TABLE "wa_conversations" ADD COLUMN     "analisar_em" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "wa_messages" ADD COLUMN     "automatica" TEXT;

-- AlterTable
ALTER TABLE "wa_settings" ADD COLUMN     "teto_ia_centavos" INTEGER NOT NULL DEFAULT 4000;

-- CreateTable
CREATE TABLE "wa_sugestoes" (
    "id" TEXT NOT NULL,
    "conversation_id" TEXT NOT NULL,
    "mensagem_id" TEXT NOT NULL,
    "tipo" TEXT NOT NULL DEFAULT 'resposta',
    "acao" TEXT NOT NULL,
    "origem" TEXT NOT NULL,
    "assunto" TEXT NOT NULL,
    "item" TEXT,
    "texto" TEXT,
    "motivo" TEXT,
    "abre_pendencia" BOOLEAN NOT NULL DEFAULT false,
    "problemas" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "barrado" TEXT,
    "cotacao_centavos" INTEGER,
    "custo_micro_reais" INTEGER NOT NULL DEFAULT 0,
    "enviaria_em" TIMESTAMP(3),
    "vista_em" TIMESTAMP(3),
    "vista_por" TEXT,
    "usada_em" TIMESTAMP(3),
    "usada_por" TEXT,
    "avaliacao" TEXT,
    "avaliada_em" TIMESTAMP(3),
    "avaliada_por" TEXT,
    "fechada_em" TIMESTAMP(3),
    "fechada_por" TEXT,
    "resultado" TEXT,
    "contada_em" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "wa_sugestoes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "wa_gasto_ia" (
    "mes" VARCHAR(7) NOT NULL,
    "reservado_micro_reais" INTEGER NOT NULL DEFAULT 0,
    "gasto_micro_reais" INTEGER NOT NULL DEFAULT 0,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "wa_gasto_ia_pkey" PRIMARY KEY ("mes")
);

-- CreateTable
CREATE TABLE "wa_placar_assuntos" (
    "assunto" TEXT NOT NULL,
    "acertos_seguidos" INTEGER NOT NULL DEFAULT 0,
    "acertos" INTEGER NOT NULL DEFAULT 0,
    "erros" INTEGER NOT NULL DEFAULT 0,
    "bloqueado_em" TIMESTAMP(3),
    "liberado_em" TIMESTAMP(3),
    "liberado_por" TEXT,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "wa_placar_assuntos_pkey" PRIMARY KEY ("assunto")
);

-- CreateIndex
CREATE INDEX "wa_sugestoes_conversation_id_created_at_idx" ON "wa_sugestoes"("conversation_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "wa_sugestoes_mensagem_id_idx" ON "wa_sugestoes"("mensagem_id");

-- CreateIndex
CREATE INDEX "wa_sugestoes_created_at_idx" ON "wa_sugestoes"("created_at");

-- CreateIndex
CREATE INDEX "wa_placar_assuntos_liberado_por_idx" ON "wa_placar_assuntos"("liberado_por");

-- CreateIndex
CREATE INDEX "wa_conversations_analisar_em_idx" ON "wa_conversations"("analisar_em");

-- AddForeignKey
ALTER TABLE "wa_sugestoes" ADD CONSTRAINT "wa_sugestoes_conversation_id_fkey" FOREIGN KEY ("conversation_id") REFERENCES "wa_conversations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "wa_sugestoes" ADD CONSTRAINT "wa_sugestoes_mensagem_id_fkey" FOREIGN KEY ("mensagem_id") REFERENCES "wa_messages"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "wa_sugestoes" ADD CONSTRAINT "wa_sugestoes_vista_por_fkey" FOREIGN KEY ("vista_por") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "wa_sugestoes" ADD CONSTRAINT "wa_sugestoes_usada_por_fkey" FOREIGN KEY ("usada_por") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "wa_sugestoes" ADD CONSTRAINT "wa_sugestoes_avaliada_por_fkey" FOREIGN KEY ("avaliada_por") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "wa_sugestoes" ADD CONSTRAINT "wa_sugestoes_fechada_por_fkey" FOREIGN KEY ("fechada_por") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "wa_placar_assuntos" ADD CONSTRAINT "wa_placar_assuntos_liberado_por_fkey" FOREIGN KEY ("liberado_por") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Regras que o Prisma não expressa
ALTER TABLE "wa_messages" ADD CONSTRAINT "wa_messages_automatica_chk" CHECK ("automatica" IN ('menu', 'boas_vindas', 'resposta_ia', 'vou_verificar', 'loja_fechada'));
ALTER TABLE "wa_settings" ADD CONSTRAINT "wa_settings_teto_ia_chk" CHECK ("teto_ia_centavos" >= 0);
ALTER TABLE "wa_sugestoes"
    ADD CONSTRAINT "wa_sugestoes_tipo_chk" CHECK ("tipo" IN ('resposta', 'finalizar')),
    ADD CONSTRAINT "wa_sugestoes_acao_chk" CHECK ("acao" IN ('responder', 'acionar', 'ignorar')),
    ADD CONSTRAINT "wa_sugestoes_origem_chk" CHECK ("origem" IN ('regra', 'ia', 'trava')),
    ADD CONSTRAINT "wa_sugestoes_avaliacao_chk" CHECK ("avaliacao" IN ('boa', 'ruim')),
    ADD CONSTRAINT "wa_sugestoes_resultado_chk" CHECK ("resultado" IN ('acerto', 'erro')),
    ADD CONSTRAINT "wa_sugestoes_custo_chk" CHECK ("custo_micro_reais" >= 0);
ALTER TABLE "wa_gasto_ia"
    ADD CONSTRAINT "wa_gasto_ia_mes_chk" CHECK ("mes" ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
    ADD CONSTRAINT "wa_gasto_ia_valores_chk" CHECK ("reservado_micro_reais" >= 0 AND "gasto_micro_reais" >= 0);
ALTER TABLE "wa_placar_assuntos" ADD CONSTRAINT "wa_placar_assuntos_valores_chk" CHECK ("acertos_seguidos" >= 0 AND "acertos" >= 0 AND "erros" >= 0);

-- RLS das tabelas novas (padrão de prisma/sql/rls-seguranca.sql): anon/authenticated sem acesso
ALTER TABLE public.wa_sugestoes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wa_gasto_ia ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wa_placar_assuntos ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.wa_sugestoes, public.wa_gasto_ia, public.wa_placar_assuntos FROM anon, authenticated;

COMMIT;

-- ROLLBACK (depois de voltar o código; apaga sugestões, gasto e placar já gravados):
-- BEGIN;
-- SET LOCAL lock_timeout = '5s';
-- DROP TABLE wa_sugestoes, wa_gasto_ia, wa_placar_assuntos;
-- ALTER TABLE "wa_conversations" DROP COLUMN "analisar_em";
-- ALTER TABLE "wa_messages" DROP COLUMN "automatica";
-- ALTER TABLE "wa_settings" DROP COLUMN "teto_ia_centavos";
-- COMMIT;
