# Portfólio dentro da conversa do WhatsApp

Resumo: botão "Portfólio" no menu do clipe da conversa. O atendente busca o modelo, escolhe a largura, vê a prévia e envia a foto com legenda. Estado em 18/12/2026: levantamento pronto, **nenhum código escrito**. O visual novo do inbox (v0.21.33) está no ar e foi aprovado pelo Richard.

## Decidido pelo Richard

- Fluxo: clipe → Portfólio → buscar modelo → escolher largura → prévia → enviar.
- Formato: foto da largura escolhida com legenda contendo nome, largura e link.
- Na interface, o ícone é o clipe (não "+"). Foi informado a ele que o Portfólio entra nesse menu.

## Site (repo `C:\Users\joalh\Documentos\Workspace\cicero-joias`, push na `main` publica)

- `GET https://cicerojoias.com/api/public/portfolio?page&limit&category&featured`: 33 peças em 18/12, 12 por página, cache de 60 s. Campos: id, title, description, category, mainImage, createdAt. **Não traz larguras nem o link.**
- Cada largura é um `PortfolioItem` com `variantParentId` e `widthHundredthsMm`. Regras de capa, agrupamento, ordem e largura padrão: `getPortfolioItem` em `app/portfolio/[slug]/page.tsx`; visibilidade em `lib/portfolio-visibility.ts`; link em `generatePortfolioSlug` (`lib/slug-utils.ts`).
- Link: `/portfolio/<slug>?largura=4.5` (largura dividida por 100); peça sem largura não leva o parâmetro. O modelo pai também é uma largura.
- Caminho provável: acrescentar à resposta pública o link e as larguras (largura, foto, link), sem mudar os campos atuais. Só leitura, sem mudança no banco. Push no site exige ok do Richard.

## Fotos: ponto de atenção

- As 12 capas conferidas são **WEBP** (13 a 83 KB), em `1suvrvexth.ufs.sh`. As fotos das outras larguras não foram conferidas.
- Pela documentação da Meta, foto de mensagem é JPEG ou PNG; WEBP é só para figurinha. Confirmar na fonte oficial. `send-media` hoje aceita `image/webp`, então o anexo comum de WEBP pode falhar também: verificar, ainda não testado.
- O servidor das fotos responde com `Access-Control-Allow-Origin: *`, o que permite converter para JPEG no navegador (canvas) e reaproveitar o envio atual. `/_next/image` do site devolveu WEBP mesmo pedindo JPEG. Conversão ainda não testada.

## Legado

- `MessageInput.tsx`: menu do clipe (`DropdownMenu`, `menuItemClass`); `handleFileSelected` pede URL assinada, sobe o arquivo e abre `mediaPreview`; `handleSend` envia o preview com o texto da caixa como legenda.
- Ideia principal: o Portfólio gera um JPEG, passa pelo mesmo upload e cai no mesmo preview, com a legenda já na caixa para o atendente revisar. Não perder um rascunho já digitado.
- `send-media` só aceita arquivo do Supabase em `outbound/` (proteção contra URL arbitrária): manter assim.
- Referência de janela com carregamento e erro: `TabelaAliancasButton.tsx`.
- A chamada à API do site a partir do navegador depende de CORS, não conferido; a alternativa é uma leitura pelo servidor do Legado com `exigirGerente()`.

## Andamento

1. [ ] Fechar o desenho e mostrar a prévia da tela ao Richard.
2. [ ] Site: larguras e link na API pública (push com ok).
3. [ ] Legado: janela do Portfólio, conversão e legenda.
4. [ ] Testar busca, peça sem largura, várias larguras, falha de rede, rascunho já digitado e celular estreito.
5. [ ] Publicar com versão nova e conferir um envio real feito pelo Richard.

## Trabalho em paralelo

Outro chat trabalha na entrega C pela pasta principal do Legado. Este assunto usa a cópia `C:\Users\joalh\orca\workspaces\Legado - Cicero Joias\ui-whatsapp` (branch `richardgms/ui-whatsapp`). Antes de publicar: `git fetch`, unir `origin/main`, conferir a versão e então `git push origin HEAD:main`.
