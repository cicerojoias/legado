# Interface do WhatsApp

## Rolagem

O deslocamento intermitente no aparelho continua sendo uma hipótese. Em Chromium, foco e salto sozinhos não produziram o defeito. Com 80 px extras injetados no main, o antigo overflow hidden aceitou scrollTop de 60 px. Com overflow clip, ficou em zero. Isso confirma o mecanismo possível, sem provar o que gera a sobra no celular.

O main identifica o inbox por CSS e reserva os 64 px da navegação móvel por margem. A conversa ocupa a altura disponível. Saíram o cálculo duplicado, o efeito que alterava estilos globais e o bloqueio de toque. Os saltos rolam apenas o histórico e o foco programático da caixa usa preventScroll.

## Interface e ações

- Busca e configurações dividem uma linha. Os quatro filtros ficam na mesma faixa com rolagem horizontal quando necessário. Etiquetas e busca continuam independentes. Cada conversa reserva 76 px, com uma linha para etiquetas. A distância entre nomes ficou em 76 px com e sem etiquetas em 360, 390, 430 e 1280 px.
- Cabeçalho com contato e tabela de alianças a um toque. A segunda linha mantém responsável, assumir e passar conforme a permissão. Os contadores abrem os detalhes de leitura e a gestão de etiquetas. A finalização mantém a opção de desfazer quando permitida.
- Conferência do diff preservou as ações dos três pontos, inclusive IA, silêncio, orçamento, lembrete, busca, dispensa, finalização, limpeza e exclusão. O painel rola em telas baixas.
- O clipe abre anexo e o mesmo orçamento. Assistente, modelos, áudio, resposta, seleção e envio permanecem disponíveis. Sem alterações de autorização ou persistência.

## Medições com dados fictícios

Altura do cabeçalho em pixels, antes → depois, com quatro etiquetas e três leitores.

| Tela | Com responsável ou silenciada | Sem responsável | Finalizada |
| --- | --- | --- | --- |
| 360 × 740 | 203 → 87 | 221 → 87 | 237 → 127 |
| 390 × 844 | 150 → 87 | 150 → 87 | 184 → 127 |
| 1280 × 800 | 106 → 87 | 106 → 87 | 124 → 127 |

Prévia local com componentes reais, classes dos layouts, navegação simulada e rede bloqueada. Nos três tamanhos, quatro filtros alinhados sem corte, ações principais de pelo menos 40 × 40 px e nenhuma rolagem horizontal da página. O foco, o salto pelo evento de busca, a abertura e o fechamento dos painéis, a troca de conversa e o scrollTop forçado mantiveram os ancestrais e a folga inferior em zero. Fora do inbox, conteúdo sintético de 2.000 px rolou até a borda superior da navegação. O anexo abriu o seletor em dois toques. O orçamento abriu pelo clipe.

Capturas locais em rascunho/ui-whatsapp/{antes,depois}. As capturas de 18/12 em opcoes mostram o clipe e a lista atualizados. Os três cabeçalhos são apenas propostas. Sem envio real, autenticação, mutações ou teste de produção.

## Pendências

- Validar no aparelho com teclado aberto e fechado, arrastar além do fim, saltar para uma mensagem, abrir e fechar orçamento, trocar de conversa e voltar. Verificar se há espaço sob a caixa. A emulação não cobre o teclado real nem o efeito elástico do iOS.
- O ESLint reproduziu os mesmos quatro erros do commit inicial 7ffa07a. ChatWindow tem refs e purity, MessageInput tem set-state-in-effect e immutability. O build passou com valores locais fictícios após a primeira tentativa parar por falta de credenciais.
