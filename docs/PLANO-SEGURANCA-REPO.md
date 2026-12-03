# Plano — Segurança do repositório público

> 03/12/2026. Prioridade decidida pelo Richard: **antes** do desenvolvimento da triagem da IA.

## Auditoria (só leitura)
Busca por formatos comuns de chave e pelos valores atuais dos `.env` locais em todo o histórico Git acessível (exceto mídia e `package-lock`).
- Repositório **público**, 0 forks no momento da consulta.
- **`CRON_SECRET` escrito em 2 documentos** (no histórico desde abr–mai/2026). Se ainda valer, permite chamar o cron de fora; a rota não devolve dados financeiros, só dispara os avisos pendentes.
- Nenhum valor secreto dos `.env` locais apareceu no histórico. `.env` e `.env.local` nunca versionados.
- Limite: chaves que existem só na Vercel (ex.: `META_APP_SECRET`, R2) foram buscadas só por formato, não por valor. Conversas, issues e artefatos de CI não foram auditados.
- E-mails/telefones: só achados pontuais (número da loja, exemplos e um Gmail em `usuarios-content.tsx`); conferir se são fictícios.

## Etapas
| # | Item | Status |
|---|---|---|
| 1 | Retirar o valor dos documentos | feito, publicado em 03/12 (`e3419c2`) |
| 2 | Trocar `CRON_SECRET` na Vercel (produção e preview) e no GitHub + redeploy | feito em 03/12 |
| 3 | Provar a troca | chave exposta = 401; agendador do Supabase com a chave nova = 200 (2 execuções, 03/12). **Falta** a próxima execução do GitHub |
| 4 | Achados de e-mail/telefone | conferido: Gmail é exemplo de formulário; número da loja é público |
| 5 | Decidir se o repo fica privado (a conta `richardgms` não é admin; `cicerojoias` precisa fazer) | aberto |

Reescrever o histórico não substitui a troca: o valor já foi público. Com a chave trocada, o antigo perde a utilidade.

## Agendador (instalado em 03/12/2026)
- **Causa:** o GitHub (`*/5`) rodou só 1 a 5 vezes por dia de 19/11 a 03/12; o cron da Vercel usa GET, que a rota recusa em produção (405).
- **Agora:** Supabase `pg_cron` + `pg_net` a cada 10 min (`prisma/sql/agendador.sql`, com rollback); chave no Vault (`cron_secret`). Histórico de execuções limpo após 7 dias. GitHub mantido como reserva por enquanto.
- **Backup:** `Backups/cicero-joias-public-20261203-antes-agendador.dump`; 18 tabelas restauradas localmente com contagens idênticas.
- **Prova:** 17:30 e 17:40 UTC, resposta 200, 0 envios (nada pendente); 18/18 tabelas com RLS.
- **Trocar a chave:** Vault + Vercel + GitHub com o mesmo valor e redeploy.
- **Risco aceito:** tabelas do `pg_net` são do `supabase_admin` e legíveis para anon/authenticated dentro do banco; não dá para revogar. A API pública recusa o schema (406). **Nunca expor `net`, `cron` ou `vault` na Data API.**
- **Conferir:** `cron.job_run_details` só prova o disparo; o resultado real está em `net._http_response` (guardado 6 h).
