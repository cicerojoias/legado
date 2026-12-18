# Portfólio dentro da conversa do WhatsApp

Resumo: botão "Portfólio" no menu do clipe da conversa. O atendente busca o modelo, escolhe a largura, vê a prévia e envia a foto com legenda. Estado em 18/12/2026: tela aprovada pelo Richard, código pronto e testado no computador (v0.21.34). Site e Legado **publicados**; falta conferir o primeiro envio real. O visual novo do inbox (v0.21.33) está no ar e foi aprovado pelo Richard.

## Decidido pelo Richard

- Fluxo: clipe → Portfólio → buscar modelo → escolher largura → prévia → enviar.
- Formato: foto da largura escolhida com legenda contendo nome, largura e link.
- Na interface, o ícone é o clipe (não "+"). Foi informado a ele que o Portfólio entra nesse menu.

## Site (repo `C:\Users\joalh\Documentos\Workspace\cicero-joias`, push na `main` publica)

- `GET https://cicerojoias.com/api/public/portfolio?page&limit&category&featured`: 33 peças em 18/12, 12 por página, cache de 60 s. Campos: id, title, description, category, mainImage, createdAt. **Não traz larguras nem o link.**
- Cada largura é um `PortfolioItem` com `variantParentId` e `widthHundredthsMm`. Regras de capa, agrupamento, ordem e largura padrão: `getPortfolioItem` em `app/portfolio/[slug]/page.tsx`; visibilidade em `lib/portfolio-visibility.ts`; link em `generatePortfolioSlug` (`lib/slug-utils.ts`).
- Link: `/portfolio/<slug>?largura=4.5` (largura dividida por 100); peça sem largura não leva o parâmetro. O modelo pai também é uma largura.
- Caminho provável: acrescentar à resposta pública o link e as larguras (largura, foto, link), sem mudar os campos atuais. Só leitura, sem mudança no banco. Push no site exige ok do Richard.

## Fotos: conferido em 18/12/2026

- A Meta aceita WEBP estático em foto e converte para JPEG do lado dela: até 5 MB e 4.096 px por lado, legenda de até 1.024 caracteres. WEBP animado é recusado. Fontes: https://developers.facebook.com/docs/whatsapp/cloud-api/reference/media/ e https://developers.facebook.com/documentation/business-messaging/whatsapp/messages/image-messages
- As 62 fotos (33 capas e 29 de outras larguras) são WEBP estático RGB, no máximo 140 KB e 2048 × 2080 px. Vão na qualidade original, **sem conversão**. Falta confirmar com o envio real do Richard; converter para JPEG só se a Meta recusar.
- Só 4 das 33 peças têm escolha de largura (8, 8, 11 e 6 larguras). Nas outras 29, o caminho normal é sem essa etapa.
- O servidor das fotos libera leitura pelo navegador (`Access-Control-Allow-Origin: *`), então a foto passa pelo upload atual para `outbound/`.

## Legado

- `MessageInput.tsx`: menu do clipe (`DropdownMenu`, `menuItemClass`); `handleFileSelected` pede URL assinada, sobe o arquivo e abre `mediaPreview`; `handleSend` envia o preview com o texto da caixa como legenda.
- Ideia principal: o Portfólio baixa a foto original, passa pelo mesmo upload e cai no mesmo preview, com a legenda já na caixa para o atendente revisar. Não perder um rascunho já digitado.
- `send-media` só aceita arquivo do Supabase em `outbound/` (proteção contra URL arbitrária): manter assim.
- Referência de janela com carregamento e erro: `TabelaAliancasButton.tsx`.
- A API do site não libera leitura por outro domínio (sem CORS): ler pelo servidor do Legado, com endereço fixo e `exigirGerente()`. `limit=100` traz as 33 peças; a busca filtra na tela.

## Implementação

- Site, no ar: Cada peça da API ganhou `link`, `defaultWidth` e `widths` (`width`, `mainImage`, `link`). Regra única em `portfolioWidths` (`lib/portfolio-visibility.ts`), usada também pela página da peça.
- Legado: leitura em `src/lib/whatsapp/portfolio.ts`, busca e legenda em `portfolio-texto.ts`, permissão em `inbox/actions/portfolio.ts`, janela em `PortfolioDialog.tsx` e upload em `usarFotoPortfolio` (`MessageInput.tsx`).
- O link sempre leva `?largura=`, inclusive na principal: continua certo se a largura principal mudar no site.
- Legenda acima de 1.024 caracteres é barrada antes do envio, para qualquer anexo.
- **Ordem de publicação: primeiro o site.** Sem os campos novos, a janela do Legado mostra erro de carregamento.

## Testes

- Site compilado sobre cópia local do banco: as 32 peças da API conferem com as páginas (largura, foto e link).
- `npx tsx scripts/test-portfolio.ts`: paginação, peça inválida, site fora do ar, busca e legenda.
- Janela com rede simulada em 320, 360, 390 e 1280 px: lista com erro e nova tentativa, busca, todas as larguras, peça sem largura, falha da foto e da subida, rascunho mantido, foto enviada byte a byte igual e envio único.
- Não testado: login, Storage e Meta reais. Banco local para o site: `cicero_abauladas_teste` (o `cicero_teste` não tem as larguras).

## Andamento

1. [x] Desenho aprovado.
2. [x] Site publicado em 18/12/2026 (commit 9fccd75): as 33 peças da API conferem com as páginas no ar.
3. [x] Legado: código pronto.
4. [x] Testes no computador.
5. [x] Legado publicado em 18/12/2026 (v0.21.34, commit 9000dbf). [ ] Conferir nos logs o primeiro envio real da equipe.

## Pendência

- No primeiro envio real pelo Portfólio, conferir nos logs da Vercel `[send-media] ok` e a ausência de `[webhook] Meta entrega falhou`. Até 18/12/2026 não houve envio. Se a Meta recusar o WEBP, converter para JPEG em `usarFotoPortfolio`.
- A equipe foi avisada pelo Richard no grupo da loja em 18/12/2026, com o print. Prévias e testes de tela foram apagados com ok dele.
