# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

```bash
npm run dev        # Start dev server (Turbopack) at localhost:3000
npm run build      # Production build
npm run lint       # ESLint
npx tsc --noEmit   # TypeScript check (run after every implementation)
npx prisma db push # Sync schema changes to Supabase (no migration files — project uses db push)
npx prisma generate # Regenerate Prisma client after schema changes
npx prisma studio  # Local DB browser
```

No test runner is configured. Type-checking with `npx tsc --noEmit` is the verification step.

**Teste no celular do Richard (USB, `adb`):** o app instalado e logado é `org.chromium.webapk.a1d75edd1ade0b219_v2`. É a produção com clientes reais: abrir conversa marca como lida; envio de teste só na conversa do próprio Richard. Capturas têm dados de clientes e ficam fora do repo. Conferir antes se outra sessão está usando o aparelho.

**Versão a cada entrega:** bump em `package.json` (e nas 2 linhas de versão do `package-lock.json`) + nova entrada no topo de `CHANGELOG_RESUMIDO` em `src/app/(protected)/perfil/page.tsx` (fonte oficial; a tela Perfil mostra as 3 últimas). O `CHANGELOG.md` da raiz é só local (`.gitignore`).

`next build` rewrites `tsconfig.json`/`next-env.d.ts` — undo with `git checkout -- tsconfig.json next-env.d.ts`. On Windows the local build doesn't emit font preloads; check fonts in production.

## Architecture

### Route Groups
- `src/app/(auth)/` — Public auth routes: `/login`, `/pin`, `/setup-pin`, logout action
- `src/app/(protected)/` — All guarded routes: `/hoje`, `/lancamentos` (GERENTE+; aba "A pagar" de compras no cartão só ADMIN+, checado na página e nas ações), `/inbox` (GERENTE+), `/dias-da-loja` (GERENTE+; domingo e feriados marcados pela equipe), `/relatorios` (ADMIN+), `/dashboard` (SUPER_ADMIN), `/custos-fixos` (SUPER_ADMIN), `/usuarios` (SUPER_ADMIN), `/logs` (SUPER_ADMIN), `/perfil`
- `src/app/(protected)/layout.tsx` — async Server Component: reads role/lojas via `getPermissoes()` and feeds `PermissoesProvider` (see RBAC)
- `src/app/layout.tsx` — Root layout with Geist font (`--font-geist-sans`, `preload: false` — see P6 in `docs/PLANO-OTIMIZACAO.md`) and Sonner toaster
- `src/app/robots.ts` — `Disallow: /` + `noindex` in metadata (internal app)

### Auth Flow (two-layer)
1. **Supabase session** — validated in `src/lib/supabase/middleware.ts` via `updateSession()` (local JWT check with `getClaims`). Unauthenticated users redirect to `/login`.
2. **PIN cookie** — `pin_verified_{userId}`, HMAC-signed (`src/lib/signed-cookie.ts`, 12h TTL). Set in `src/app/(auth)/pin/actions.ts` after scrypt comparison (`src/lib/pin-utils.ts`). Only a valid signature for that `userId` counts — the cookie cannot be forged. The name includes `userId` to prevent session collision between users on the same device.
3. **Role cookie** — signed cache of `role` (10 min) so the proxy doesn't query `users` on every request. Inactive users (`ativo=false`) get role `INATIVO`: APIs return 403, pages go to `/pin`, PIN cookie is deleted. `pin/actions.ts` also refuses inactive users.

`src/proxy.ts` (Next 16 "proxy", formerly middleware) delegates entirely to `updateSession`. Cron routes (`/api/cron/*`) skip the login filter only if listed in `CRON_ROUTES` (`src/lib/supabase/middleware.ts`); each checks `CRON_SECRET` itself. A new cron route must be added there, or it redirects to `/login` and never runs. PIN-less users with a valid Supabase session are redirected to `/pin`.

### Server Actions pattern
All mutations live in `actions.ts` files co-located with their route. The security chain for financial mutations is:
```
Auth (supabase.auth.getUser) → Rate limit → Zod validation → dbUser.ativo check
→ prisma.$transaction(Serializable) { read → authorize → write → audit log }
```

`MutacaoError` class (in `hoje/actions.ts`) is thrown inside `$transaction` to trigger rollback while preserving typed error codes. P2034 (serialization conflict) is caught explicitly and returned as `CONFLITO_CONCORRENTE`.

### Data Layer
- **Prisma** with `pg.Pool` + `PrismaPg` adapter (driver adapter pattern). Connection string from `DATABASE_URL` env var pointing to Supabase pooler.
- **Schema sync:** `npx prisma db push` (no `migrate dev` — no migration history).
- **Soft-delete:** `Lancamento.deletado_at DateTime?` — null = active, timestamp = deleted (ADR-0001). All queries must filter `{ deletado_at: null }`.
- **Audit log:** Every financial mutation writes a `Log` record with a JSON snapshot inside the same `$transaction`.
- **RLS (obrigatório):** since 21/10/2026 all tables have RLS on and `anon`/`authenticated` have no grants (`prisma/sql/rls-seguranca.sql`, rollback in `rls-rollback.sql`). The public anon key (shipped in the browser JS) can only read the user's own row in `users` and the inbox tables for GERENTE+ (via `app_role()` SECURITY DEFINER), for Supabase Realtime. Prisma connects as `postgres` (BYPASSRLS), so server code is unaffected. **Any new table created with `db push` must get `ENABLE ROW LEVEL SECURITY` + revoke for anon/authenticated** — otherwise it is open to the internet. Never change production DB without explicit ok and a verified backup.

### RBAC
- Roles: `SUPER_ADMIN` (Richard) | `ADMIN` (Cícero) | `GERENTE` (inbox + lançamentos) | `OPERADOR` (staff)
- `User.lojaAutorizada`: o cadastro, o vínculo e a edição gravam `SANTA_RITA`. O padrão e a restrição no banco são definidos em `prisma/sql/usuarios-santa-rita.sql`.
- Proxy handles view-level RBAC: `/lancamentos`, `/inbox`, `/dias-da-loja` and `/api/whatsapp/*` (except webhook) = GERENTE+; `/relatorios` = ADMIN+; `/dashboard`, `/custos-fixos`, `/usuarios` and `/logs` = SUPER_ADMIN only.
- Inbox: every server action uses `exigirGerente()`/`exigirAdmin()` from `src/lib/whatsapp/inbox-auth.ts` (role + `ativo` read from the DB, allowlist of roles). Clearing/deleting a conversation is ADMIN+ only, logged as `WA_CONVERSA_LIMPA`/`WA_CONVERSA_EXCLUIDA` (R17). Layout reads (settings, tags) live in `src/lib/whatsapp/inbox-dados.ts`, never in a `'use server'` file.
- UI visibility: `src/lib/permissoes.ts` (`getPermissoes`, React `cache`) reads role/lojas on the server; the protected layout passes it to `PermissoesProvider`; `usePermissions()` just reads the context (no fetch, `isLoading` always false, same output on server and client). Server Actions enforce action-level RBAC by reading `dbUser.role` and `dbUser.lojaAutorizada` from the DB — never from the client.

**Tipo novo de push:** todo `type` novo no payload precisa de ramo próprio no `push` de `src/app/sw.ts`; sem isso cai no ramo de mensagem e empilha como se o cliente tivesse escrito (os testes com envio simulado não pegam).

### Rate Limiting
`src/lib/rate-limit.ts` — in-memory `Map`, not persistent across restarts. Auth uses defaults (5/min, 15min lockout). Financial mutations use `rateLimit(key, 30, 15)`. PIN lockout is stored in `User.bloqueado_ate` (database) — not in-memory.

### Key Files
| File | Purpose |
|---|---|
| `src/lib/supabase/middleware.ts` | Full auth + PIN + role/ativo logic (called by `src/proxy.ts`) |
| `src/lib/signed-cookie.ts` | HMAC-signed PIN and role cookies |
| `src/lib/permissoes.ts` | `getPermissoes()` — role/lojas on the server for the UI |
| `src/lib/prisma.ts` | Singleton Prisma client with pg.Pool adapter |
| `src/lib/validations/index.ts` | All Zod schemas (`CriarLancamentoSchema`, `EditarLancamentoSchema`, `DeleteQuerySchema`, etc.) |
| `src/lib/rate-limit.ts` | Parametrized in-memory rate limiter |
| `src/app/(protected)/hoje/actions.ts` | `createLancamento`, `deletarLancamento`, `editarLancamento` with `MutacaoError` pattern |
| `src/app/(auth)/pin/actions.ts` | `setupPinAction`, `verifyPinAction` with DB-backed lockout |
| `src/components/financeiro/lancamento-modal.tsx` | Modal for creating lancamentos |
| `src/components/financeiro/editar-lancamento-modal.tsx` | Modal for editing/deleting lancamentos |
| `src/lib/financeiro/compras-core.ts` | Compras no cartão/parceladas: criar, editar parcela, cancelar, confirmar pagamento (Serializable; `ParcelaCompra.lancamento_id @unique` impede confirmar duas vezes). Previsões NÃO são `Lancamento` |
| `src/app/(protected)/lancamentos/compras-actions.ts` | Wrappers `'use server'` ADMIN+ do core acima + `listarCartoes()` |
| `src/lib/financeiro/parcelas.ts` | Divisão em centavos e vencimentos (clamp de fim de mês) das parcelas |
| `docs/PLANO-COMPRAS-PARCELADAS.md` | Regras fechadas, banco aplicado e andamento do módulo de cartão |
| `src/hooks/use-permissions.ts` | `PermissoesProvider` + `usePermissions()` (reads server-provided context) |
| `src/app/(protected)/relatorios/relatorios-content.tsx` | Relatórios data fetching + metrics + chart |
| `src/app/(protected)/dashboard/page.tsx` | SUPER_ADMIN desktop dashboard |
| `src/app/(protected)/custos-fixos/actions.ts` | CRUD for fixed costs (SUPER_ADMIN) |
| `src/app/(protected)/perfil/actions.ts` | Trocar PIN, alterar senha, encerrar sessão, notificações |
| `src/app/(protected)/usuarios/actions.ts` | Cadastro, vínculo e gerenciamento de acessos em Santa Rita (SUPER_ADMIN) |
| `src/app/(protected)/logs/page.tsx` | Audit log viewer with filters + pagination (SUPER_ADMIN) |
| `src/lib/pin-utils.ts` | Shared `hashPin`/`comparePin` (scrypt + timing-safe) |
| `src/app/(protected)/inbox/` | WhatsApp inbox — lista de conversas + chat window com polling |
| `src/app/(protected)/inbox/_components/ChatWindow.tsx` | Polling 5s, reprocess-media on mount, detecção de mudanças em mediaUrl |
| `src/app/(protected)/inbox/_components/MessageBubble.tsx` | Renderiza texto, imagem, áudio, vídeo e documento com fallback |
| `src/app/(protected)/inbox/_components/MessageInput.tsx` | Envio de texto e mídias (upload + gravação de voz) |
| `src/app/api/whatsapp/webhook/route.ts` | Recebe eventos Meta (assinatura) e chama o núcleo; devolve 500 se algo não gravou, para a Meta reenviar |
| `src/lib/whatsapp/webhook-core.ts` | Núcleo testável do webhook: lê todos os entry/changes, mensagens em sequência, `wa_message_id` único é a trava contra repetição; efeitos (boas-vindas, push, contador, IA) só para mensagem gravada agora. Teste local: `scripts/test-webhook.ts` |
| `src/app/api/whatsapp/media/[mediaId]/route.ts` | Proxy autenticado: resolve URL assinada Meta on-demand e faz stream |
| `src/app/api/whatsapp/send-media/route.ts` | Outbound: Storage → buffer → Meta upload → `sendMediaByMediaId` |
| `src/app/api/storage/signed-url/route.ts` | Gera signed upload URL para `outbound/` no bucket `whatsapp-media` |
| `src/app/api/whatsapp/reprocess-media/route.ts` | Migra mensagens com `mediaId` mas `mediaUrl` nulo para proxy URL |
| `src/lib/whatsapp/contato-core.ts` + `contato.ts` | Contato pode vir **sem telefone**, só com o ID da Meta (`meta_user_id`, BSUID). Achar/criar contato e destino de envio passam por aqui; nas telas use `nomeDoContato`/`telefoneOuUsuario`, nunca o ID. Filtro do Prisma com `phone: undefined` = sem filtro |
| `src/lib/whatsapp/meta-client.ts` | `sendTextMessage`, `sendMediaByMediaId`, `uploadMediaToMeta`, `downloadMediaBuffer`, `markAsRead` |
| `src/lib/whatsapp/media-handler.ts` | Download Meta → magic bytes → Supabase Storage (usado apenas em contextos futuros de arquivo permanente) |
| `src/lib/whatsapp/knowledge-base.ts` | **Base única do atendimento** (serviços, FAQ, pagamento, "nunca"), aprovada pelo Richard (`docs/ATENDENTE-IA-FAQ.md`). Para mudar o que a IA/rascunho sabem, editar aqui, não o prompt |
| `src/lib/aliancas/` | Tabela de alianças (pesos em `tabela.ts`, cotação da loja em `cotacao.ts`/tabela `cotacoes_ouro`, só ADMIN+ muda). Fonte dos valores na tela `/tabela-aliancas`, no chat e no "a partir de" da IA; não escrever preço de ouro na base |
| `src/lib/whatsapp/links-no-texto.ts` + `inbox/_components/TextoComLinks.tsx` | Links clicáveis na conversa (texto e legenda de foto): `cicerojoias.com` abre direto, os outros pedem confirmação mostrando o domínio real. Durante a seleção de mensagens o link não abre. Testes locais: `scripts/test-links.ts` e `scripts/test-links-tela.mjs` |
| `src/lib/whatsapp/portfolio.ts` + `portfolio-texto.ts` | Botão Portfólio do clipe: lê a API pública do site (`link`, `defaultWidth`, `widths`), busca e legenda. Mudar esses campos no site quebra a janela. Teste: `scripts/test-portfolio.ts`. Plano: `docs/PLANO-PORTFOLIO-WHATSAPP.md` |
| `src/lib/whatsapp/loja-info.ts` | Endereço, horário, links (site, modelos de aliança, Cícero) — usado pela base, menu e respostas prontas |
| `src/lib/whatsapp/menu-templates.ts` | Textos das opções 0–5 do menu e do /endereco (ai-responder e `inbox/_components/templates.ts`) |
| `src/lib/whatsapp/agenda-loja.ts` | Agenda da loja p/ a IA: horário semanal, feriados (nacionais, móveis, municipais), domingo via env, marcações da equipe; tudo no fuso de Recife. Plano: `docs/PLANO-CALENDARIO-LOJA.md` |
| `src/lib/loja/dias-core.ts` | Núcleo dos dias da loja (tabelas `loja_dias_especiais` e `loja_lembretes`): marcar/apagar (Serializable + Log), pendências, marcações para a IA (só data/aberto/abre/fecha), reivindicação idempotente do lembrete. Plano: `docs/PLANO-CALENDARIO-LOJA.md` |
| `src/app/(protected)/dias-da-loja/` | Tela e server actions (GERENTE+, papel lido do banco) para marcar domingo/feriado; cartão em Hoje: `components/financeiro/aviso-dia-loja.tsx` + `cartao-dia-loja.tsx` |
| `src/lib/loja/lembrete.ts` | Push "domingo/feriado vai abrir?" a partir das 10h de Recife, chamado pelo cron de 5 min (`/api/cron/daily-summary`); uma vez por dia alvo |
| `src/lib/whatsapp/ai-prompt.ts` | Prompt da decisão da IA (responder, acionar ou ignorar) e agenda do dia, sem efeitos colaterais |
| `src/lib/whatsapp/ia-analise.ts` + `ia-conferencia.ts` | Entrega C: regras grátis, chamada em formato fixo e trava de valor, prazo, link, promessa e "grama". Usada só por `sugestoes.ts`. Teste local sem custo: `scripts/test-ia-travas.ts` |
| `src/lib/whatsapp/sugestoes.ts` | Sugestões da IA para a equipe (M14; **nada vai ao cliente**): portões (chave, lista de teste, teto), uma análise por vez por conversa, estado do cartão, uso no envio. Gerada pelo cron de 1 min (`/api/cron/avisos`, em `after`) ou pelo "Sugerir agora". Teste local sem custo: `scripts/test-sugestoes.ts` |
| `src/lib/whatsapp/placar.ts` | Entrega C etapa 9: registro M11 (`enviaria_em`, só banco no `after()` do cron, exclui `abre_pendencia` R6) e placar M15k/R8 (`wa_placar_assuntos`, erro vence acerto, desfazer 👎 em até 15 s, `pg_advisory_xact_lock` + releitura). Visão/revisão ADMIN+ com quem marcou em `PainelIA.tsx`; liberar (5/5), bloquear e desbloquear em `mudarAssunto` (Log `WA_ASSUNTO_*`). Trocar 👎 por 👍 só vale em até 15 s. Teste local: `scripts/test-etapa9.ts` |
| `src/lib/whatsapp/envio-automatico.ts` | Entrega C etapa 10 (C2): a IA responde o cliente sozinha por assunto liberado. Portões (chave `chave_envio_automatico` + sugestões, `IA_SUGESTOES_CONVERSAS` e `IA_ENVIO_AUTO_CONVERSAS`, assunto liberado sem bloqueio, mensagem depois da liberação, Meta < `META_LIMITE_IA` 850, um bloco, sem R6) e a regra M11 inteira (`motivoParaNaoEnviar` em `placar.ts`). Trava a conversa → recheca → grava "enviando" → 1 envio → enviada/falhou (sem reenvio, push `wa-ia-falhou`). `criarRascunhoHumano`: todo envio da equipe (texto, mídia, encaminhar) grava o rascunho com a trava e recusa (409) se a IA estiver enviando. Grava `sent_by 'ai'` + `automatica 'resposta_ia'` (limpa o selo, não conta como pessoa). Prazo da função contado do início do POST; reserva "enviando" sem status há > 1 min vira falhou (varredura). Push de falha que se perdeu é refeito por até 30 min (`reavisarFalhas`), só se a falha ainda vale. Teste local: `scripts/test-etapa10.ts` |
| `src/lib/whatsapp/envio-ia-status.ts` | Fecha o envio da IA (`concluirEnvioIa`, nunca volta status) e, no webhook, completa pelo rastreio `biz_opaque_callback_data` = `ia:<mensagem>:<sugestão>` quando a função caiu depois do "ok" da Meta. Módulo leve: o webhook importa daqui |
| `src/lib/whatsapp/marca-analise.ts` | Significado de `wa_conversations.analisar_em` (espera de 1 min **e** trava da análise). Tudo que resolve a conversa precisa zerar esse campo |
| `src/app/(protected)/inbox/_components/SugestaoCard.tsx` + `inbox/actions/sugestoes.ts` | Cartão da sugestão acima da caixa e as ações (GERENTE+). Teste de tela com dados fictícios: `scripts/test-cartao-sugestao.mjs` |
| `src/lib/whatsapp/ia-gasto.ts` | Teto mensal da IA (R$40, `wa_settings.teto_ia_centavos`). **Toda chamada paga à OpenAI passa por `chamarComTeto`** (reserva no banco antes, acerto depois) com o cliente de `openai-cliente.ts` (sem repetição automática). Teste local sem custo: `scripts/test-ia-gasto.ts` |
| `src/lib/whatsapp/chaves-ia.ts` | Três chaves da IA (ADMIN+, com Log). Uma chave só pode ser ligada depois de entrar em `CHAVES_LIBERADAS`, com ok do Richard |
| `src/lib/whatsapp/consumo-avisos.ts` | Push de consumo do mês (`wa-consumo`): IA a 80% e no teto (ADMIN+), 800 mensagens na Meta (SUPER_ADMIN). Contagem usada também no Perfil |
| `src/lib/whatsapp/assistente.ts` | Assistente de rascunho (rota `generate-chat`, GERENTE+ lido do banco): máscara, 20 gerações por hora por pessoa e teto |
| `src/lib/whatsapp/retomar.ts` + `valor-no-texto.ts` | "Retomar contato" (R21), sem IA: preço da equipe ("R$" ou centavos) sem resposta do cliente, com a janela de 24 h fechando. A mesma função alimenta o filtro "Retomar" e o push único à equipe (`wa-retomar`). Teste local: `scripts/test-retomar.ts` |
| `src/lib/pix/` + `src/app/api/pix/webhook` | Cobrança Pix (Mercado Pago Orders). **Só `reconciliar` (consulta ao provedor) muda a situação**; aviso, print ou mensagem não confirmam. O `id` da cobrança é a referência e a chave de repetição. Envio sem resposta da Meta é "sem confirmação" (não "falhou"): o webhook completa pelo rastreio `pix:<mensagem>` (`envio.ts`). Marcas novas em `WaMessage.automatica` exigem ampliar `wa_messages_automatica_chk` no banco. Teste local: `scripts/test-pix.ts`. Plano: `docs/PLANO-PIX-WHATSAPP.md` |
| `src/lib/pix/balcao-core.ts` + `balcao.ts`, `hoje/pix-actions.ts`, `api/pix/balcao/[id]`, `components/financeiro/qr-pix.tsx` | QR Pix do balcão (Orders `type: qr`), em Registrar (Entrada + PIX). Toda a equipe, inclusive OPERADOR (`exigirEquipe`). `pix_cobrancas.origem = 'balcao'`: sem contato nem e-mail (regra no banco). A tela consulta a cada 3 s; o cron é a reserva. Com o QR aberto, nenhum aviso de outro pagamento pode cobri-lo. SQL: `prisma/sql/pix-balcao.sql`. Testes locais: `scripts/test-pix-balcao.ts` e `scripts/tela-pix/balcao.sh` |
| `src/lib/pix/lancamento.ts` | Pix confirmado (balcão e WhatsApp) vira entrada em Hoje na mesma transação que marca "pago", uma vez só (`lancamento_id` único). Excluir o lançamento não o recria; editar só muda a descrição; devolução avisa e não apaga |
| `inbox/actions/pix.ts` + `inbox/_components/PixContext.tsx`, `PixPaineis.tsx`, `FaixasPix.tsx`, `FichaCliente.tsx` | Cobrança Pix e ficha do cliente no inbox (GERENTE+; emitir só com `PIX_COBRANCA_CONVERSAS`). `pix_cobrancas` e `wa_fichas` são fechadas ao Realtime: quem muda a cobrança chama `avisarTelas`, e a tela relê por `GET /api/whatsapp/conversations/[id]/pix`. Notas internas ficam só na ficha. Camada nova que fecha com o voltar do Android usa `useVoltarFecha`. Teste no app real com tudo simulado: `scripts/tela-pix/` |
| `src/lib/whatsapp/mascara.ts` | Esconde telefone, CPF, CEP e e-mail. Todo texto de conversa passa por aqui antes da OpenAI, sempre com `store: false` |
| `src/lib/whatsapp/audio-transcriber.ts` | Transcreve áudio recebido (`gpt-transcribe`) e grava no `content` como `[Áudio] Transcrição: …` (formato em `transcricao.ts`). A IA não recebe fotos, só sabe que chegou uma |

### UI Conventions
- **Color system:** Background `#F7F5F0` (creme), Primary `#184434` (dark green), Accent `#C79A34` (gold). ENTRADA = emerald, SAIDA = rose.
- **Tailwind v4** CSS-first config in `src/app/globals.css` (`@theme` block). No `tailwind.config.ts`.
- **Framer Motion** for list/card animations.
- **Streaming:** Heavy data pages use `<Suspense>` with `key` prop for dynamic invalidation.
- `revalidatePath('/lancamentos', 'layout')` — use `'layout'` scope to invalidate all query-param variants.

### Hydration — regras obrigatórias
Erros de hidratação quebram a UX e são difíceis de debugar. Siga estas regras ao criar/editar componentes:

1. **`useSearchParams()` exige `<Suspense>`** — Todo componente `'use client'` que chama `useSearchParams()` DEVE ser envolvido em `<Suspense>` no ponto onde é renderizado. Sem isso, o Next.js faz fallback para client-side rendering e gera mismatch. Exemplo correto:
   ```tsx
   <Suspense fallback={null}>
     <MeuComponenteQueUsaSearchParams />
   </Suspense>
   ```
2. **`toLocaleDateString` / `Intl.DateTimeFormat`** — Formatação de datas pode diferir entre Node.js (server) e browser (client). Use `suppressHydrationWarning` no elemento que exibe a data formatada, ou formate no server e passe como prop.
3. **shadcn/ui `ChartContainer`** — O default inclui classes que podem conflitar com classes passadas via `className` (ex: `aspect-video` vs `aspect-auto`). O `tailwind-merge` no Tailwind v4 resolve esses conflitos de forma inconsistente entre server e client. Já removemos `aspect-video` do default — ao atualizar o componente via shadcn CLI, verificar se o conflito volta.
4. **Renderização condicional com dados async** — Hooks que fazem fetch em `useEffect` começam com estado default. Nunca renderize conteúdo diferente baseado no estado carregado sem proteger com `<Suspense>` ou mostrar o mesmo layout skeleton no server e client. Para dados do usuário (papel, lojas), prefira ler no servidor e passar por props/contexto, como `usePermissions()` faz desde a v0.18.89.
6. **`<Suspense fallback={null}>` em volta da página inteira** deixa o HTML do servidor vazio (a tela só aparece depois do JS). Envolva só o pedaço que usa `useSearchParams` — veja `LoginAvisos` em `src/app/(auth)/login/page.tsx`.
7. **Bibliotecas pesadas** (Recharts, modais grandes) entram com `next/dynamic` + espaço reservado do mesmo tamanho, para não pesar a primeira carga nem pular a tela — ex.: `relatorios-chart.tsx` / `relatorios-chart-barras.tsx`.
5. **Ao criar novo componente client** — Pergunte: "Este componente usa `useSearchParams`, `usePathname`, ou dados que mudam entre server/client?" Se sim, envolva em `<Suspense>` onde for renderizado.

### Adding New Users
New users must exist in **both** Supabase Auth (`auth.users`) and the app's `public.users` table with the same UUID. Use **Novo Usuário** in `/usuarios` to create the account, or **Já existe no Auth** to link an existing one. Both flows assign Santa Rita on the server.

### WhatsApp Inbox — Arquitetura de Mídias

**Inbound (recebido):**
1. Meta envia webhook → `/api/whatsapp/webhook` salva `WaMessage` com `mediaUrl = /api/whatsapp/media/<mediaId>` e `mediaId` no banco
2. Browser carrega `<img src="/api/whatsapp/media/<id>">` → proxy resolve URL assinada fresh da Meta → stream binário
3. Meta mantém mídias por ~30 dias. O `mediaId` não expira; apenas a URL assinada (5 min) expira — o proxy re-resolve a cada request
4. `Cache-Control: private, max-age=3600` evita fetches repetidos no mesmo browser

**Outbound (enviado):**
1. `MessageInput` faz POST em `/api/storage/signed-url` → recebe `uploadUrl` (signed) e `publicUrl`
2. Browser faz PUT direto no Supabase Storage (path `outbound/`)
3. Frontend chama `/api/whatsapp/send-media` com `{ conversationId, mediaUrl, mimeType }`
4. Server baixa o buffer via SDK admin, valida tamanho, faz upload para Meta, envia via `sendMediaByMediaId`, persiste `WaMessage`

**Gravação de áudio — pipeline de conversão:**
- `MediaRecorder` tenta MIMEs em ordem: `audio/ogg;codecs=opus` → `audio/webm;codecs=opus` → `audio/mp4`
  - Firefox: usa OGG nativo (sem conversão)
  - Chrome Android: usa WebM (válido) → converte para OGG Opus via WebCodecs
  - Safari/iOS: usa MP4 (válido, aceito diretamente pela Meta)
- Antes de converter, verifica magic bytes do blob gravado (`OggS` = OGG, `ftyp` em bytes 4-7 = MP4 válido, resto = precisa conversão)
- `audio-converter.ts` implementa OGG Opus muxer em TypeScript puro usando WebCodecs `AudioEncoder`
  - `AudioSampleFormat`: usar `'f32-planar'` — `'f32-interleaved'` não é suportado em Chrome Android
  - Granule position dos headers OGG deve ser `0` (RFC 7845 §3.1)
  - Granule da última página = `PRE_SKIP + decoded.length` (não inclui zero-padding)
  - Granule das páginas intermediárias = `PRE_SKIP + chunk.endSample` (timestamp real do encoder)
- Após conversão: valida magic bytes `OggS` + tamanho mínimo 200 bytes antes de fazer upload
- Webhook loga código de erro Meta quando status `failed` chega (buscar `[webhook] Meta entrega falhou` nos logs do Vercel para diagnóstico)

**Env vars necessárias para WhatsApp:**
- `WHATSAPP_TOKEN` — token de acesso permanente da Meta
- `WHATSAPP_PHONE_ID` — ID do número de telefone
- `WHATSAPP_VERIFY_TOKEN` — token de verificação do webhook
- `LOJA_HORARIO_DOMINGO` — horário habitual de domingo ("Xh às Yh"), **sensível e só na Vercel/.env.local** (repo público): lido por `agenda-loja.ts`, usado nos lembretes da equipe e no domingo marcado aberto sem horário. Domingo sem marcação: a IA não responde, só a equipe
- `META_APP_SECRET` — segredo do app Meta; o webhook confere a assinatura `X-Hub-Signature-256` com ele (`src/lib/whatsapp/validate-signature.ts`). Sem ele, em produção o webhook recusa tudo (401)
- `IA_SUGESTOES_CONVERSAS` — quais conversas recebem sugestão da IA: ausente = nenhuma; `todos` = todas; ou ids de conversa separados por vírgula (nunca telefone). Só vale com a chave de sugestões ligada; mudança exige publicação nova
- `IA_ENVIO_AUTO_CONVERSAS` — canário do envio automático da IA (etapa 10): ausente ou vazia = nenhuma conversa; ids de conversa separados por vírgula = só essas; `todos` = todas. Vale junto com `IA_SUGESTOES_CONVERSAS`, a chave `chave_envio_automatico` e um assunto liberado no painel IA
- `PIX_BALCAO_USUARIOS` — quem pode gerar o QR do balcão: ausente = ninguém; `todos` = toda a equipe; ou ids de usuário separados por vírgula (piloto). Conferir, cancelar e lançar seguem ligados
- `LOJA_LEMBRETE_DESTINOS` — liga o lembrete dos dias da loja: ausente = desligado; `todos` = todo GERENTE+ com push inscrito; ou ids de usuário separados por vírgula (teste)
- `SUPABASE_SERVICE_ROLE_KEY` — necessária apenas para outbound (download do Storage com bypass de RLS)

### ADRs
- `docs/adr/0001-soft-delete-lancamentos.md` — why soft-delete
- `docs/adr/0002-trava-24h-sem-override-super-admin.md` — 24h edit window, no role override in MVP
