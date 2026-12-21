-- Entrega C, etapa 10 (docs/PLANO-ENTREGA-C.md, decisão 1 de 21/12/2026). Só aditivo: 2 colunas novas, nulas.
-- Nenhuma tabela nova (RLS já ligado nas duas) e nenhum dado alterado.
-- wa_presencas.saiu_em: quem abriu e saiu da conversa segura o envio automático por mais 2 min (M11).
-- wa_sugestoes.texto_enviado: texto que a equipe mandou no lugar da sugestão (erro), mascarado, para revisão ADMIN+.
-- Aplicar ANTES de publicar o código (e o schema.prisma) que usa. Desfazer: voltar o código e rodar o ROLLBACK.
BEGIN;
SET LOCAL lock_timeout = '5s';

-- AlterTable
ALTER TABLE "wa_presencas" ADD COLUMN "saiu_em" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "wa_sugestoes" ADD COLUMN "texto_enviado" TEXT;

COMMIT;

-- ROLLBACK (depois de voltar o código; perde só as saídas e os textos enviados gravados):
-- BEGIN;
-- SET LOCAL lock_timeout = '5s';
-- ALTER TABLE "wa_presencas" DROP COLUMN "saiu_em";
-- ALTER TABLE "wa_sugestoes" DROP COLUMN "texto_enviado";
-- COMMIT;
