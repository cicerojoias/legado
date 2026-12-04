-- Cotação do ouro da loja (tabela de alianças). Só aditivo. Plano: docs/PLANO-TRIAGEM-IA.md (M15f)
CREATE TABLE "cotacoes_ouro" (
    "id" TEXT NOT NULL,
    "valor_centavos" INTEGER NOT NULL,
    "criado_por" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "cotacoes_ouro_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "cotacoes_ouro_valor_chk" CHECK ("valor_centavos" BETWEEN 10000 AND 500000)
);
CREATE INDEX "cotacoes_ouro_created_at_idx" ON "cotacoes_ouro"("created_at" DESC);
ALTER TABLE "cotacoes_ouro" ADD CONSTRAINT "cotacoes_ouro_criado_por_fkey" FOREIGN KEY ("criado_por") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
INSERT INTO "cotacoes_ouro" ("id", "valor_centavos") VALUES (gen_random_uuid()::text, 75000);
ALTER TABLE public.cotacoes_ouro ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.cotacoes_ouro FROM anon, authenticated;
-- ROLLBACK: DROP TABLE cotacoes_ouro;
