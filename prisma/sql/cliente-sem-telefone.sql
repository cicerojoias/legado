-- Entrega C etapa 0 (docs/PLANO-ENTREGA-C.md): cliente do WhatsApp que chega sem telefone, só com o ID da Meta.
-- 2 colunas novas vazias em wa_contacts, telefone e wa_id deixam de ser obrigatórios. Nenhum dado alterado.
-- RLS e permissões da tabela não mudam (a tabela já existe, com RLS ligado).
-- Aplicar ANTES de publicar o código: o código antigo continua funcionando (ele sempre grava o telefone).
BEGIN;
SET LOCAL lock_timeout = '5s';

ALTER TABLE public.wa_contacts ADD COLUMN "meta_user_id" TEXT;
ALTER TABLE public.wa_contacts ADD COLUMN "username" TEXT;
ALTER TABLE public.wa_contacts ALTER COLUMN "phone" DROP NOT NULL;
ALTER TABLE public.wa_contacts ALTER COLUMN "wa_id" DROP NOT NULL;

CREATE UNIQUE INDEX "wa_contacts_meta_user_id_key" ON public.wa_contacts("meta_user_id");

-- Contato sem telefone e sem ID não teria como receber resposta
ALTER TABLE public.wa_contacts ADD CONSTRAINT "wa_contacts_phone_ou_meta_user_id"
  CHECK ("phone" IS NOT NULL OR "meta_user_id" IS NOT NULL);

COMMIT;

-- ROLLBACK. Normalmente basta voltar o código e DEIXAR estas colunas: elas não atrapalham o código antigo,
-- desde que não exista contato sem telefone (as telas antigas quebram com ele). Conferir antes:
--   SELECT count(*) FROM wa_contacts WHERE phone IS NULL;
-- Se for 0, dá para desfazer tudo:
--   BEGIN;
--   ALTER TABLE public.wa_contacts DROP CONSTRAINT "wa_contacts_phone_ou_meta_user_id";
--   ALTER TABLE public.wa_contacts ALTER COLUMN "phone" SET NOT NULL, ALTER COLUMN "wa_id" SET NOT NULL;
--   ALTER TABLE public.wa_contacts DROP COLUMN "meta_user_id", DROP COLUMN "username";
--   COMMIT;
-- Se não for 0, NÃO apagar os contatos (levaria as conversas junto): corrigir o código em vez de voltar.
