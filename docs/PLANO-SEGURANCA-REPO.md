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
| 1 | Retirar o valor dos documentos | feito no código; falta push |
| 2 | Trocar `CRON_SECRET` na Vercel (produção e preview) e no GitHub + redeploy | **pendente** (bloqueado pela permissão da ferramenta) |
| 3 | Provar: chave antiga = 401; próxima execução do GitHub = 200 | pendente |
| 4 | Conferir os achados pontuais de e-mail/telefone | pendente |
| 5 | Decidir se o repo fica privado (a conta `richardgms` não é admin; `cicerojoias` precisa fazer) | aberto |

Reescrever o histórico não substitui a troca: o valor já foi público. Com a chave trocada, o antigo perde a utilidade.

## Achado à parte: agendador
`*/5` no GitHub não está sendo cumprido: de 19/11 a 03/12 rodou de 1 a 5 vezes por dia. O cron da Vercel usa GET e a rota recusa GET em produção (405). Resumo diário e lembrete da loja podem não sair na hora. Corrigir antes dos lembretes da IA.
