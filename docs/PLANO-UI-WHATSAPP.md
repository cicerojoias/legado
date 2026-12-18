# Interface do WhatsApp

Estado em 18/12/2026: publicada na v0.21.33 e aprovada pelo Richard, com **defeito de rolagem em aberto** (ver Rolagem). A próxima etapa está em `PLANO-PORTFOLIO-WHATSAPP.md`.

## Rolagem

**Defeito confirmado no celular em 18/12/2026, 18h16 (v0.21.34), intermitente.** Dois prints do Richard da mesma conversa: ao abrir, o cabeçalho aparece e a caixa de mensagem fica atrás da navegação; rolando, a caixa aparece e a primeira linha do cabeçalho some. Cabeçalho, notas e mensagens sobem juntos cerca de 109 px da imagem (746 px de largura), perto da altura da caixa (114 px). Portanto a área inteira da conversa rola, e não só o histórico. A barra "Notas internas" estava visível. O ajuste da v0.21.33 não resolveu. Relato: às vezes ocorre ao fechar e reabrir o chat; na maioria das vezes fica certo. Causa ainda não encontrada.

O deslocamento intermitente no aparelho continua sendo uma hipótese. Em Chromium, foco e salto sozinhos não produziram o defeito. Com 80 px extras injetados no main, o antigo overflow hidden aceitou scrollTop de 60 px. Com overflow clip, ficou em zero. Isso confirma o mecanismo possível, sem provar o que gera a sobra no celular.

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

- O Richard aprovou sem detalhar cada passo do teste no aparelho; se a sobra voltar, pedir print e a ação anterior. Roteiro: validar no aparelho com teclado aberto e fechado, arrastar além do fim, saltar para uma mensagem, abrir e fechar orçamento, trocar de conversa e voltar. Verificar se há espaço sob a caixa. A emulação não cobre o teclado real nem o efeito elástico do iOS.
- O ESLint reproduziu os mesmos quatro erros do commit inicial 7ffa07a. ChatWindow tem refs e purity, MessageInput tem set-state-in-effect e immutability. O build passou com valores locais fictícios após a primeira tentativa parar por falta de credenciais.
