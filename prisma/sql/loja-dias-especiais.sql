-- Calendário da loja (Etapa 2): dias marcados pela equipe + controle do lembrete.
-- Só aditivo (duas tabelas novas). Plano: docs/PLANO-CALENDARIO-LOJA.md
-- Aplicar numa transação (BEGIN … COMMIT) só com backup verificado e ok explícito.

-- CreateTable
CREATE TABLE "loja_dias_especiais" (
    "id" TEXT NOT NULL,
    "data" DATE NOT NULL,
    "aberto" BOOLEAN NOT NULL,
    "abre" TEXT,
    "fecha" TEXT,
    "observacao" TEXT,
    "marcado_por" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "loja_dias_especiais_pkey" PRIMARY KEY ("id")
);
-- CreateTable
CREATE TABLE "loja_lembretes" (
    "data" DATE NOT NULL,
    "enviado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "loja_lembretes_pkey" PRIMARY KEY ("data")
);
-- CreateIndex
CREATE UNIQUE INDEX "loja_dias_especiais_data_key" ON "loja_dias_especiais"("data");
-- AddForeignKey
ALTER TABLE "loja_dias_especiais" ADD CONSTRAINT "loja_dias_especiais_marcado_por_fkey" FOREIGN KEY ("marcado_por") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
-- Regras que o Prisma não expressa: fechado não tem horário; horário no formato HH:MM
ALTER TABLE "loja_dias_especiais" ADD CONSTRAINT "loja_dias_especiais_horario_chk" CHECK (
    ("aberto" OR ("abre" IS NULL AND "fecha" IS NULL))
    AND ("abre" IS NULL OR "abre" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$')
    AND ("fecha" IS NULL OR "fecha" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$')
    AND ("abre" IS NULL OR "fecha" IS NULL OR "abre" < "fecha")
);
-- RLS das tabelas novas (padrão de prisma/sql/rls-seguranca.sql): sem acesso do anon/authenticated
ALTER TABLE public.loja_dias_especiais ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.loja_lembretes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.loja_dias_especiais, public.loja_lembretes FROM anon, authenticated;

-- ROLLBACK (as tabelas ficam vazias até o módulo ser usado):
-- DROP TABLE loja_lembretes, loja_dias_especiais;
