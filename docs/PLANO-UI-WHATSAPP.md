# Interface do WhatsApp

Estado em 18/12/2026: publicada na v0.21.33 e aprovada pelo Richard, com defeito de rolagem corrigido e publicado na v0.21.35, conferido em produção no aparelho (ver Rolagem). A próxima etapa está em `PLANO-PORTFOLIO-WHATSAPP.md`.

## Rolagem

**Defeito (prints do Richard, 18/12/2026, v0.21.34, intermitente).** Ao abrir, a caixa de mensagem fica atrás da navegação; rolando, ela aparece e a primeira linha do cabeçalho some.

**Medida.** Nos prints a escala é de 1,94 px por px CSS (navegação de 64 px). Tela útil de 777 px, deslocamento de 109 px = 56 px CSS, topo da caixa em 710 px ao abrir e 654 px depois de rolar. Esses valores só fecham se o contêiner do layout protegido tiver 56 px a mais que a tela (777 + 56 − 64 − 59 = 710). A altura dele vinha só de `h-[100dvh]`. A navegação, presa com `fixed bottom-0`, ficou no lugar certo nos dois prints. Conteúdo extra fora do contêiner deixaria a caixa visível ao abrir, o que os prints descartam.

**Causa.** O `100dvh` ficou 56 px maior que a tela, e a página (`html`) passou a rolar essa sobra. O `overflow-clip` da v0.21.33 age dentro do contêiner e não alcança a página. Nenhuma classe sobreposta ou resto de versão antiga participa: no teste, nenhum contêiner interno rolou. O gatilho medido é o carregamento completo da página dentro do app instalado (ver Medição no aparelho).

**Medição no aparelho (18/12/2026, Galaxy S23 Ultra, Chrome 159, app instalado, v0.21.34, por USB).** Em 12 de 12 recargas o contêiner ficou com 831 px numa tela de 775 px (56 a mais), a página rolou 56 px e o erro continuou ao voltar e reabrir a conversa. Um elemento novo com `100dvh`, criado no mesmo momento, media 775: o contêiner guardou a altura do começo do carregamento. Com `fixed inset-0` aplicado só na memória da página, 12 de 12 recargas ficaram com 775 px e sem rolagem. Com a página carregada do jeito certo, 20 ciclos de abrir e voltar, 6 saídas e voltas ao app e 5 usos do teclado não provocaram o erro. Que os 56 px sejam a barra de endereço do Chrome é dedução pela altura. iPhone não foi medido.

**Correção (v0.21.35).** O contêiner usa `fixed inset-0`, a mesma referência da navegação. Não voltar para `100dvh` no layout protegido.

**Teste.** `node scripts/test-rolagem-inbox.mjs` monta os componentes reais com dados fictícios e soma 56 px ao `100dvh`, porque o Chrome do computador não erra sozinho. Cobre 360, 384, 390 e 1280 px: abrir, notas abertas e fechadas, voltar, reabrir, trocar, rolagem forçada e outra tela longa. Antes da correção, 28 falhas, todas com os 56 px; depois, nenhuma.

O main identifica o inbox por CSS e reserva os 64 px da navegação móvel por margem. A conversa ocupa a altura disponível. Saíram o cálculo duplicado, o efeito que alterava estilos globais e o bloqueio de toque. Os saltos rolam apenas o histórico e o foco programático da caixa usa preventScroll.

## Interface e ações

- Busca e configurações dividem uma linha. Os quatro filtros ficam na mesma faixa com rolagem horizontal quando necessário. Etiquetas e busca continuam independentes. Cada conversa reserva 76 px, com uma linha para etiquetas. A distância entre nomes ficou em 76 px com e sem etiquetas em 360, 390, 430 e 1280 px.
- Cabeçalho aprovado (opção 3) com fundo creme, iniciais em verde, telefone e tabela de alianças a um toque. A segunda linha mantém responsável, leitores e ações conforme a permissão. A primeira etiqueta mostra a quantidade das demais no celular e abre o painel. Sem etiqueta, o ícone permite adicionar. No desktop aparecem mais nomes de etiquetas.
- “Livre” indica ausência de responsável no celular. “Finalizado” acompanha o telefone e a seta permite desfazer quando autorizado. A pausa da IA continua indicada nos três pontos.
- Conferência do diff preservou as ações dos três pontos, inclusive IA, silêncio, orçamento, lembrete, busca, dispensa, finalização, limpeza e exclusão. O painel rola em telas baixas.
- O clipe abre anexo e o mesmo orçamento. Assistente, modelos, áudio, resposta, seleção e envio permanecem disponíveis. Sem alterações de autorização ou persistência.

## Medições com dados fictícios

Altura do cabeçalho em pixels, antes → depois, com quatro etiquetas e três leitores.

| Tela | Com responsável ou silenciada | Sem responsável | Finalizada |
| --- | --- | --- | --- |
| 360 × 740 | 203 → 95 | 221 → 95 | 237 → 95 |
| 390 × 844 | 150 → 95 | 150 → 95 | 184 → 95 |
| 1280 × 800 | 106 → 95 | 106 → 95 | 124 → 95 |

Prévia local com componentes reais, classes dos layouts, navegação simulada e rede bloqueada. Nos três tamanhos, quatro filtros alinhados sem corte, ações principais de pelo menos 40 × 40 px e nenhuma rolagem horizontal da página. O foco, o salto pelo evento de busca, a abertura e o fechamento dos painéis, a troca de conversa e o scrollTop forçado mantiveram os ancestrais e a folga inferior em zero. Fora do inbox, conteúdo sintético de 2.000 px rolou até a borda superior da navegação. O anexo abriu o seletor em dois toques. O orçamento abriu pelo clipe.

Na versão final, 12 cenários em cada largura mantiveram duas linhas sem transbordamento, inclusive com nomes longos, IA pausada e combinações de estados. O esqueleto e a conversa coincidiram em altura, posição do nome e caixa de 59 px. Painéis de equipe, passagem e etiquetas abriram nos três tamanhos. As capturas foram apagadas em 18/12/2026, com ok do Richard. Sem envio real, autenticação, mutações ou teste de produção.

## Pendências

- Rolagem: em produção (v0.21.35, S23 Ultra), 12 recargas e 12 reaberturas com cabeçalho e caixa visíveis, notas abertas e fechadas; Hoje, Relatórios e Perfil rolam até o fim. iPhone sem medição.
- O ESLint reproduziu os mesmos quatro erros do commit inicial 7ffa07a. ChatWindow tem refs e purity, MessageInput tem set-state-in-effect e immutability. O build passou com valores locais fictícios após a primeira tentativa parar por falta de credenciais.
