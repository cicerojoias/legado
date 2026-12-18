-- Entrega B etapa 8b (docs/PLANO-ENTREGA-B.md): silenciar conversa por pessoa. Só aditivo: 1 tabela nova
-- vazia, RLS ligado e sem acesso do anon/authenticated. Nenhum dado alterado.
-- Aplicar ANTES de publicar o código que usa. Desfazer: voltar o código e rodar o ROLLBACK.
BEGIN;
SET LOCAL lock_timeout = '5s';

CREATE TABLE "wa_silencios" (
    "user_id" TEXT NOT NULL,
    "conversation_id" TEXT NOT NULL,
    "ate" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "wa_silencios_pkey" PRIMARY KEY ("user_id","conversation_id")
);

CREATE INDEX "wa_silencios_conversation_id_idx" ON "wa_silencios"("conversation_id");

ALTER TABLE "wa_silencios" ADD CONSTRAINT "wa_silencios_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "wa_silencios" ADD CONSTRAINT "wa_silencios_conversation_id_fkey" FOREIGN KEY ("conversation_id") REFERENCES "wa_conversations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE public.wa_silencios ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.wa_silencios FROM anon, authenticated;

COMMIT;

-- ROLLBACK (depois de voltar o código):
-- DROP TABLE wa_silencios;
