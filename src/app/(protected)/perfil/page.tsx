import { createClient } from '@/lib/supabase/server';
import { prisma } from '@/lib/prisma';
import { redirect } from 'next/navigation';
import { Suspense } from 'react';
import { META_GRATIS_POR_MES, contarEnviadasNoMes } from '@/lib/whatsapp/consumo-avisos';
import { PerfilContent, type ChangelogEntry } from './perfil-content';

// ─── Changelog resumido (SUPER_ADMIN) — definido no Server Component ────────
// para evitar peso no bundle JS do cliente.

const CHANGELOG_RESUMIDO: ChangelogEntry[] = [
    { versao: '0.21.53', data: '25/12/2026', resumo: 'Pix no balcão mais seguro (segue travado): se a internet falhar ao gerar o QR, o próximo cliente com o mesmo valor recebe um QR novo, nunca a tela de "Pagamento confirmado" de outra venda. Na conversa do WhatsApp, o Pix recebido agora diz que já está em Hoje, sem precisar anotar.' },
    { versao: '0.21.52', data: '25/12/2026', resumo: 'Pix no balcão, pronto mas ainda travado: em Registrar, "Cobrar com QR Code" mostra o código na tela, o cliente lê e paga, e a tela muda sozinha para "Pagamento confirmado". Todo Pix confirmado, do balcão ou do WhatsApp, entra sozinho em Hoje, sem anotar. O app não recarrega mais a página quando a internet volta.' },
    { versao: '0.21.51', data: '24/12/2026', resumo: 'Inbox: nova ficha do cliente. Toque no nome ou na foto, em "Ver ficha", para ver e editar nome personalizado, e-mail, informações importantes e as anotações da equipe, que saíram do topo da conversa. A cobrança Pix pelo Mercado Pago está pronta, mas ainda travada: gera o código, envia ao cliente e avisa na lista e na conversa quando o pagamento é confirmado. As mensagens agora mostram o negrito, e a lista mostra quando uma mensagem não foi enviada.' },
    { versao: '0.21.50', data: '22/12/2026', resumo: 'Inbox: os links nas mensagens e nas legendas das fotos agora abrem com um toque, sem precisar copiar. O site da loja abre direto; qualquer outro endereço aparece numa janela para você confirmar antes.' },
    { versao: '0.21.49', data: '21/12/2026', resumo: 'Inbox: o aviso de que a IA não conseguiu responder (envio ainda travado) não se perde mais. Se ele não chegar a nenhum celular, o app tenta de novo por até 30 min, e para se a Meta confirmar o envio ou se a equipe já tiver respondido.' },
    { versao: '0.21.48', data: '21/12/2026', resumo: 'Inbox: mais proteção na resposta automática da IA (ainda travada). Se o envio for interrompido no meio, o app usa a confirmação da Meta para saber se a mensagem chegou ao cliente. Sem confirmação em cerca de 1 min, marca falha e avisa a equipe; se a confirmação chegar depois, a conversa se corrige sozinha. A IA nunca reenvia sozinha.' },
    { versao: '0.21.47', data: '21/12/2026', resumo: 'Inbox: pronta, mas travada, a resposta automática da IA por assunto. Administradores liberam um assunto só depois de 5 acertos seguidos e da revisão, e podem bloquear ou desbloquear no painel IA (com registro). A IA nunca responde por cima da equipe: se alguém abriu a conversa há menos de 2 min, respondeu há menos de 30 min ou está enviando, ela não envia, e se a IA estiver enviando, o app avisa antes de você mandar outra. Falhou? Não reenvia e avisa a equipe. Também: o 👎 trocado por 👍 só vale nos primeiros 15 s, e o painel mostra o texto que a equipe mandou no lugar da sugestão.' },
    { versao: '0.21.46', data: '21/12/2026', resumo: 'Inbox: placar por assunto no painel IA (só para administradores), com contagem até 5 acertos seguidos para revisão, total que a IA teria enviado (nada sai ao cliente) e exemplos marcados com quem avaliou ou usou. Desfazer 👎 em até 15 s destrava o assunto se não houve outro erro. Também mascara CPF/telefone em lembretes de promessa e impede que um cartão de "Finalizar?" fechado volte a aparecer.' },
    { versao: '0.21.45', data: '20/12/2026', resumo: 'Inbox: áudios enviados pela equipe passam a virar texto abaixo do player (com aviso na gravação de que vão inteiros para a OpenAI). A IA também cria lembretes quando detecta promessas em frases variadas ou áudios enviados e sugere "Finalizar?" em conversas paradas há mais de 24 h e 1 expediente completo, com confirmação em 1 toque e Desfazer.' },
    { versao: '0.21.44', data: '20/12/2026', resumo: 'Inbox: a lista de conversas e o cartão do chat agora destacam "Orçamento pendente" (foto pedindo valor) e "Precisa de você" com o motivo curto, sem aba nova e sem notificação extra. Some ao responder, fechar ou finalizar.' },
    { versao: '0.21.43', data: '20/12/2026', resumo: 'Inbox no celular: "Usar" e enviar não abrem mais o teclado sozinhos (ele só fica aberto ao enviar se já estava aberto), e a tela encolhe com o teclado para a caixa de mensagem não ficar coberta.' },
    { versao: '0.21.42', data: '20/12/2026', resumo: 'Inbox: a chave "Sugestões para a equipe" já pode ser ligada pelos administradores em Configurações. Começa em teste, só nas conversas escolhidas; nada vai sozinho ao cliente.' },
    { versao: '0.21.41', data: '20/12/2026', resumo: 'Inbox: pronta, mas ainda desligada, a sugestão de resposta da IA para a equipe revisar (nada vai sozinho ao cliente). Já vale: se a cotação do ouro mudou desde que você abriu a conversa, o app avisa antes de enviar um valor em reais. O chat acompanha a última mensagem quando o teclado abre, e o Assistente aprende a explicar a busca e entrega pela Uber.' },
    { versao: '0.21.40', data: '19/12/2026', resumo: 'Inbox: a IA ganha um limite de R$40 por mês, com aviso a 80% e no limite (Assistente e texto dos áudios param; mensagens e avisos seguem). Administradores veem o gasto e as chaves da IA em Configurações, ainda travadas. O Assistente passa a ter limite de 20 gerações por hora por pessoa. No Perfil, o Super Admin vê quantas mensagens a loja enviou no mês.' },
    { versao: '0.21.39', data: '19/12/2026', resumo: 'Inbox: o selo "Aguardando" também acende quando o cliente responde "ok" ou 👍 a um preço escrito só com centavos ("120,00"), não só com R$.' },
    { versao: '0.21.38', data: '19/12/2026', resumo: 'Inbox: "Retomar contato". Quando a equipe passa um preço (com R$ ou centavos) e o cliente não responde, a equipe recebe um único aviso antes de acabar o prazo de 24 h, e a conversa aparece no filtro "Retomar". Sai ao responder, retomar, finalizar ou marcar "Não precisa".' },
    { versao: '0.21.37', data: '19/12/2026', resumo: 'Inbox: o assistente de rascunho usa os novos preços de solda (prata e folheado a partir de R$20, ouro a partir de R$30), escreve mais solto, varia os emojis e sabe se a loja já fechou hoje.' },
    { versao: '0.21.36', data: '18/12/2026', resumo: 'Inbox: o assistente de rascunho esconde telefone, CPF, CEP e e-mail antes de falar com a OpenAI e usa as respostas revisadas (agendar, garantia, entrada de 50%, consertos). No celular, somem as barras cinza da lista, dos filtros e das etiquetas.' },
    { versao: '0.21.35', data: '18/12/2026', resumo: 'WhatsApp no celular: a conversa não rola mais inteira; cabeçalho e caixa de mensagem ficam sempre na tela' },
    { versao: '0.21.34', data: '18/12/2026', resumo: 'Inbox: "Portfólio" no clipe da conversa. Busca o modelo do site, escolhe a largura e coloca a foto na caixa com nome, largura e link, para revisar antes de enviar.' },
    { versao: '0.21.33', data: '18/12/2026', resumo: 'Inbox: visual novo no WhatsApp. Cabeçalho da conversa em duas linhas, com responsável, quem viu e etiqueta em destaque; lista com conversas da mesma altura e filtros em uma linha; anexo e orçamento juntos no clipe. Ajuste na rolagem para não sobrar espaço embaixo da caixa de mensagem no celular.' },
    { versao: '0.21.32', data: '18/12/2026', resumo: 'Inbox: mensagens de clientes que usam nome de usuário no WhatsApp, sem mostrar o telefone, passam a ser recebidas e podem ser respondidas. Quem troca de número continua na mesma conversa.' },
    { versao: '0.21.31', data: '18/12/2026', resumo: 'Inbox: "Silenciar avisos" nos três pontinhos da conversa (8 horas, 1 semana ou sempre), só para você. A janela de 24 h e as promessas continuam avisando.' },
    { versao: '0.21.30', data: '18/12/2026', resumo: 'Inbox: quando a loja abre, a equipe recebe um aviso das conversas que chegaram com ela fechada e seguem sem resposta. Nada é enviado ao cliente.' },
    { versao: '0.21.29', data: '16/12/2026', resumo: 'Avisos rápidos com as cores do app: botão verde (como "Me lembrar" e "Desfazer") e texto secundário mais legível.' },
    { versao: '0.21.28', data: '14/12/2026', resumo: 'Inbox: "Me lembrar" em cada conversa. Lembrete de retorno ao cliente (2 h de loja, amanhã cedo, 1 dia ou data), com aviso a quem prometeu e ao responsável e, 2 h depois, a todos. Ao enviar "vou verificar" e parecidos, o app sugere o lembrete. Fecha pelo Feito ou ao finalizar.' },
    { versao: '0.21.27', data: '13/12/2026', resumo: 'Inbox: botão Pausar / Retomar IA em cada conversa (gerentes e acima). O modo antigo de resposta automática com IA saiu: só as boas-vindas e o menu 0–5 respondem sozinhos.' },
    { versao: '0.21.26', data: '13/12/2026', resumo: 'Inbox: o servidor passa a saber quem está com a conversa aberta e ativa (aba visível, em foco e com uso nos últimos 5 min); base do aviso de loja fechada. Sem mudança visível.' },
    { versao: '0.21.25', data: '13/12/2026', resumo: 'Inbox: aviso à equipe 2 h antes de fechar a janela de 24 h do WhatsApp (às 20h quando cairia de madrugada); lembretes não se misturam mais com as mensagens do cliente.' },
    { versao: '0.21.24', data: '12/12/2026', resumo: 'Inbox: correção para o verificador dos lembretes conseguir ser chamado pelo agendador.' },
    { versao: '0.21.23', data: '12/12/2026', resumo: 'Inbox: base dos lembretes de 30 min e 2 h para conversas aguardando (conta só o tempo de loja aberta; ainda desligado até o agendador entrar).' },
    { versao: '0.21.22', data: '06/12/2026', resumo: 'Inbox: filtro "Revisar" para a ativação do selo; sai da lista ao responder, finalizar ou marcar "Não precisa".' },
    { versao: '0.21.21', data: '05/12/2026', resumo: 'Perfil: versão do app visível para toda a equipe.' },
    { versao: '0.21.20', data: '05/12/2026', resumo: 'App: o número no ícone mostra as conversas aguardando resposta.' },
    { versao: '0.21.19', data: '04/12/2026', resumo: 'Inbox: finalizar atendimento, com confirmação se o cliente aguarda resposta e opção de desfazer.' },
    { versao: '0.21.18', data: '04/12/2026', resumo: 'Inbox: bolinhas de quem viu lado a lado, sem sobrepor.' },
    { versao: '0.21.17', data: '04/12/2026', resumo: 'Inbox: bolinhas com as iniciais do responsável e de quem viu a conversa.' },
    { versao: '0.21.16', data: '04/12/2026', resumo: 'Inbox: no celular, o nome do responsável aparece inteiro.' },
    { versao: '0.21.15', data: '04/12/2026', resumo: 'Inbox: cada conversa tem um responsável. Quem responde primeiro assume; dá para assumir antes ou passar, com aviso por push.' },
    { versao: '0.21.14', data: '04/12/2026', resumo: 'Notificações: sair pelo menu desliga o push deste aparelho, e os logs não guardam mais nome, texto nem telefone de clientes.' },
    { versao: '0.21.13', data: '04/12/2026', resumo: 'Inbox: o contador de cada conversa usa a mesma consulta que os totais de mensagens e conversas não lidas.' },
    { versao: '0.21.12', data: '04/12/2026', resumo: 'Inbox: a lista, o chat aberto e os contadores recuperam as atualizações ao voltar para o app ou reconectar.' },
    { versao: '0.21.11', data: '04/12/2026', resumo: 'Logs: data e hora agora aparecem no horário da loja.' },
    { versao: '0.21.10', data: '04/12/2026', resumo: 'Tabela de alianças: ouro 18k agora tem 3,5 mm (2,7 g) e 4,0 mm (2,9 g).' },
    { versao: '0.21.9', data: '04/12/2026', resumo: 'Inbox: o tempo do selo Aguardando começa com a primeira pendência recebida desde a publicação do recurso.' },
    { versao: '0.21.8', data: '04/12/2026', resumo: 'Inbox: abrir a conversa marca as mensagens como lidas para toda a equipe. O selo Aguardando mostra há quanto tempo falta responder, tem filtro próprio e pode ser removido com Não precisa.' },
    { versao: '0.21.7', data: '04/12/2026', resumo: 'WAB: mensagem de cliente não se perde mais quando várias chegam juntas ou a gravação falha (a Meta reenvia e nada se repete: aviso, contador ou IA). Ações do Inbox exigem GERENTE ou acima, conferido no banco; limpar e excluir conversa só ADMIN, com registro no log.' },
    { versao: '0.21.6', data: '03/12/2026', resumo: 'WAB: na compra de ouro, a IA orienta a falar diretamente com o Cícero e não cita grama se o cliente não falar primeiro.' },
    { versao: '0.21.5', data: '03/12/2026', resumo: 'WAB: prazo do banho passa a "em média 15 dias úteis" na IA e no menu.' },
    { versao: '0.21.4', data: '03/12/2026', resumo: 'WAB: prazos corrigidos para dias úteis na IA e no menu (banho: normalmente até 15; joia sob medida: em média 15).' },
    { versao: '0.21.3', data: '03/12/2026', resumo: 'WAB: o link da aliança de prata 990 que a IA envia também abre na largura de 3 mm.' },
    { versao: '0.21.2', data: '03/12/2026', resumo: 'WAB: o link da aliança 16k que a IA envia abre na largura de 3 mm, a mesma do valor inicial.' },
    { versao: '0.21.1', data: '03/12/2026', resumo: 'Segurança: Next atualizado para a 16.4.6, fora da faixa com falhas conhecidas.' },
    { versao: '0.21.0', data: '03/12/2026', resumo: 'Tabela de alianças no app: botão 💍 em Hoje e na conversa do WhatsApp, com largura, peso e valor do par em 16k e 18k. ADMIN muda a cotação do ouro (Perfil ou na própria tabela) e os valores e o "a partir de" da IA atualizam juntos.' },
    { versao: '0.20.1', data: '29/11/2026', resumo: 'WAB: corrige o tique único nas mensagens enviadas. O aviso de "entregue" era descartado como duplicado quando vinha logo após o "enviado", podia chegar antes de a mensagem ser gravada, e um aviso atrasado podia fazer o tique voltar para trás. Agora o status só avança (enviado → entregue → lido) e espera a mensagem ser gravada.' },
    { versao: '0.20.0', data: '29/11/2026', resumo: 'Dias da loja: a equipe marca se a loja abre no domingo ou no feriado (aberto com horário ou fechado) num cartão em Hoje e na nova tela Dias da loja (Perfil). A IA do WhatsApp passa a usar o que foi marcado nos próximos 10 dias, sem revelar observações nem quem marcou. Lembrete no celular a partir das 10h quando falta marcar, enviado uma vez só.' },
    { versao: '0.19.14', data: '28/11/2026', resumo: 'WAB: a IA recebe a agenda da loja dos próximos 10 dias (fuso de Recife) com feriados nacionais, móveis e municipais de Santa Rita, e passa a responder certo se a loja abre amanhã ou no feriado, sem chutar. Nova regra de segurança: a IA não informa quem está na loja, dinheiro, estoque nem rotina. O assistente de rascunho também usa a agenda.' },
    { versao: '0.19.13', data: '28/11/2026', resumo: 'WAB: a IA passa a ver as fotos e ouvir os áudios do cliente. Áudio recebido é transcrito na hora (mesmo com a IA desligada) e o texto aparece embaixo do player no Inbox. Pela foto a IA entende o pedido, mas não diz material, quilate nem valor (a equipe avalia). Foto + pergunta em sequência recebem uma resposta só.' },
    { versao: '0.19.12', data: '28/11/2026', resumo: 'WAB: IA automática e assistente de rascunho passam para o gpt-6-luna (modelo leve atual da OpenAI, mais barato; os anteriores gpt-5-mini e gpt-4o serão desligados pela OpenAI). No teste com 40 perguntas reais, acertou todas.' },
    { versao: '0.19.11', data: '28/11/2026', resumo: 'WAB: a IA não responde mais quando o cliente só confirma ou agradece (\"ok\", \"tô no aguardo\", 👍) e pode decidir que não precisa responder; ao ser ativada com mensagens pendentes, responde todas as perguntas.' },
    { versao: '0.19.10', data: '28/11/2026', resumo: 'WAB: IA troca para o gpt-5-mini (modelo leve que errou menos no teste com perguntas reais), sabe quando o cliente mandou foto ou áudio (não pede a foto de novo) e não nega serviço que não está na lista. A IA segue desligada.' },
    { versao: '0.19.9', data: '28/11/2026', resumo: 'WAB: ajustes da IA após teste com 35 perguntas reais: sabe o dia e a hora (diz certo se a loja abre hoje/amanhã), troca ** por * antes de enviar, base mais clara (só compra ouro, sem banho em relógio, aliança 18k sem valor a partir de, envia os 2 links de modelo, busca e entrega depende). A IA segue desligada.' },
    { versao: '0.19.8', data: '28/11/2026', resumo: 'WAB: opção 3 do menu (joias, relógios e óculos) mostra o link do portfólio no site no lugar de \"solicite nosso catálogo\".' },
    { versao: '0.19.7', data: '28/11/2026', resumo: 'WAB: base única de conhecimento do atendimento (30 perguntas e 12 decisões aprovadas a partir das conversas reais) usada pela IA, pelo menu, pelas respostas prontas e pelo assistente de rascunho. A IA passa a informar endereço, horário, prazos médios, pagamento e valores a partir de; responde saudação sem encaminhar e não usa ** no WhatsApp. A IA segue desligada até o teste.' },
    { versao: '0.19.6', data: '28/11/2026', resumo: 'WAB: resposta pronta /endereco só com a loja de Santa Rita (com ponto de referência e horário); /envio com o passo a passo dos Correios; menu com prazos atualizados (alianças em média 7 dias úteis, banho até 15 dias) e link do site /portfolio. IA: nome Cícero corrigido e loja de João Pessoa removida.' },
    { versao: '0.19.5', data: '23/11/2026', resumo: 'Usuários: Santa Rita é a única loja no cadastro, no vínculo de contas e na edição. A escolha de loja saiu do Perfil.' },
    { versao: '0.19.4', data: '12/11/2026', resumo: 'WAB: a resposta automática do menu de boas-vindas (opções 0 a 5) agora vale por 48 horas, e não só 5 minutos. Vale enquanto o menu ainda não foi respondido: "oi?" seguido de "5" funciona; números no meio da conversa (quantidade, tamanho ou depois de já ter escolhido) não disparam.' },
    { versao: '0.19.1', data: '12/11/2026', resumo: 'Compras no cartão (admin): o cadastro agora fica dentro do Registrar (Saída → Crédito parcelado), com parcelas, primeiro vencimento e cartão. Na tela Hoje, um botão redondo com ícone de cartão, acima do fechamento do dia, leva direto para A pagar.' },
    { versao: '0.19.0', data: '12/11/2026', resumo: 'Novo: compras no cartão e parceladas (só admin). Em Lançamentos, a aba "A pagar" mostra as parcelas mês a mês e você confirma cada pagamento com a data real, sem somar a compra duas vezes. Cadastro com titular, banco e bandeira do cartão; edição de parcela pendente e cancelamento da compra. A tela Hoje avisa parcelas que vencem hoje ou estão atrasadas.' },
    { versao: '0.18.92', data: '11/11/2026', resumo: 'WAB: corrigido o aviso de exclusão de mensagens. A integração não permite apagar mensagens já enviadas do WhatsApp do cliente; o módulo agora explica essa limitação e orienta como corrigir o conteúdo.' },
    { versao: '0.18.91', data: '22/10/2026', resumo: 'Velocidade: a fonte do app era baixada duas vezes no login depois da atualização do Next; agora vem uma vez só (29 KB a menos).' },
    { versao: '0.18.90', data: '22/10/2026', resumo: 'Segurança: sistema atualizado (Next 16.4) e bibliotecas corrigidas — os alertas de risco caíram de 48 para 10, nenhum crítico, e os restantes ficam só nas ferramentas de desenvolvimento.' },
    { versao: '0.18.89', data: '21/10/2026', resumo: 'Velocidade: o menu já aparece completo (o papel do usuário vem pronto do servidor, sem 2 buscas a cada tela); o botão Registrar e os gráficos carregam logo depois da tela, deixando cada abertura mais leve.' },
    { versao: '0.18.88', data: '21/10/2026', resumo: 'Visual: a fonte Geist passa a aparecer de verdade (antes era baixada mas o app usava a fonte padrão do celular). Login abre mais rápido: logo e formulário já vêm prontos na página. App fora dos buscadores (robots.txt).' },
    { versao: '0.18.87', data: '21/10/2026', resumo: 'Segurança: webhook do WhatsApp só aceita mensagens assinadas pela Meta; erros técnicos não aparecem mais na tela (mensagens claras para os erros comuns do WhatsApp); cabeçalhos de segurança; usuário desativado perde o acesso em até 10 min e não consegue entrar com o PIN.' },
    { versao: '0.18.86', data: '21/10/2026', resumo: 'Segurança: banco fechado para acesso sem login (a chave pública do Supabase só lê o próprio usuário e o inbox para a equipe); cadastro público desligado. Limpeza: página de teste /sandbox removida, arquivos sem uso e ícone duplicado.' },
    { versao: '0.18.85', data: '17/10/2026', resumo: 'WAB: notificações agora mostram as 3 últimas mensagens de cada conversa (o título continua com o total).' },
    { versao: '0.18.84', data: '16/10/2026', resumo: 'WAB: notificações acumulam como no WhatsApp (uma por conversa, com as últimas mensagens, e somem ao abrir a conversa); horários do tempo real não aparecem mais 3h adiantados; console sem logs de debug. Tela Hoje: corrigido erro de hidratação no horário dos lançamentos.' },
    { versao: '0.18.83', data: '16/10/2026', resumo: 'Performance e segurança: o login passa a ser conferido localmente (sem consultar o Supabase a cada clique) e o cargo fica em cache assinado por 10 min; o cookie do PIN agora é assinado e não pode ser forjado — será pedido o PIN uma vez após a atualização.' },
    { versao: '0.18.82', data: '16/10/2026', resumo: 'Performance: middleware migrado para proxy (Node.js na mesma região do banco), reduzindo a latência de toda navegação e chamada de API; manifest do PWA não é mais redirecionado para o login.' },
    { versao: '0.18.81', data: '16/10/2026', resumo: 'WAB: inbox mais fluido — conversa abre na hora com esqueleto e carrega o histórico ao rolar, lista de conversas permanece montada (voltar é instantâneo), envio de mensagem otimista e medição de latência (Server-Timing + __wabPerfSummary no console).' },
    { versao: '0.18.80', data: '16/10/2026', resumo: 'PWA Android: badge monocromática ajustada para manter o desenho original, aumentar a área visível e reduzir o traço pesado em notificações.' },
    { versao: '0.18.79', data: '16/10/2026', resumo: 'PWA Android: ícone monocromático de notificação reforçado para melhorar a visibilidade em aparelhos Samsung.' },
    { versao: '0.18.78', data: '16/10/2026', resumo: 'Notificações: alertas de WhatsApp para perfis com acesso ao inbox; resumo financeiro restrito a ADMIN/SUPER_ADMIN, com teste por aparelho e ajustes na entrega.' },
    { versao: '0.18.77', data: '13/10/2026', resumo: 'WAB: opção 5 na mensagem de boas-vindas abre o WhatsApp pessoal do Cícero com uma saudação pré-preenchida para o cliente revisar e enviar.' },
    { versao: '0.18.76', data: '29/08/2026', resumo: 'PWA: correção de carregamento infinito ao abrir o app em rede instável — adicionado timeout de 10s nas regras de cache de navegação do Service Worker, que antes esperavam a resposta de rede indefinidamente sem cair para o cache local.' },
    { versao: '0.18.75', data: '13/08/2026', resumo: 'WAB no iOS: vídeos e áudios recebidos agora reproduzem corretamente (suporte a streaming parcial no proxy de mídia), vídeos gravados no iPhone (.mov) podem ser enviados (entregues como arquivo) e validação de tamanho por tipo antes do upload.' },
    { versao: '0.18.74', data: '13/08/2026', resumo: 'Operação: unificação da filial sob a loja de Santa Rita no banco de dados e na interface — histórico consolidado, remoção de seletores de loja redundantes e simplificação da UX de lançamentos.' },
    { versao: '0.18.73', data: '28/07/2026', resumo: 'WAB: correção da rolagem no Android no painel de retomada de atendimento, permitindo acessar o botão de envio quando o template estiver expandido.' },
    { versao: '0.18.72', data: '16/07/2026', resumo: 'Manutenção: limpeza completa de lint e TypeScript — tipagens reforçadas, imports mortos removidos e regras do React Compiler limitadas aos fluxos client-side compatíveis.' },
    { versao: '0.18.71', data: '16/07/2026', resumo: 'Manutenção: rota sandbox agora protegida por login e PIN; remoção da dependência sem uso @upstash/redis e correções técnicas de lint.' },
    { versao: '0.18.70', data: '28/06/2026', resumo: 'WAB: inclusão do perfil de GERENTE no fluxo de incremento do contador de mensagens não lidas, corrigindo bug de badges de mensagens novas que não atualizavam para gerentes' },
    { versao: '0.18.69', data: '11/06/2026', resumo: 'WAB: otimização crítica de infraestrutura com sincronização 100% client-side do Inbox do WhatsApp, eliminando requisições router.refresh() redundantes e reduzindo drasticamente o consumo de GB-horas na Vercel' },
    { versao: '0.18.68', data: '02/06/2026', resumo: 'WAB: remoção definitiva do arquivo de rota [conversationId] do git index, corrigindo o erro de ambiguidade no build da Vercel' },
    { versao: '0.18.67', data: '02/06/2026', resumo: 'WAB: resolução de conflito de rotas dinâmicas do Next.js unificando [conversationId] e [id] sob o mesmo slug [id] no endpoint de busca de mensagens' },
    { versao: '0.18.66', data: '01/06/2026', resumo: 'WAB: correção crítica na validação do token do Webhook (WHATSAPP_VERIFY_TOKEN) tolerando fallback para WHATSAPP_WEBHOOK_VERIFY_TOKEN, restabelecendo a recepção de novas mensagens após deploy' },
    { versao: '0.18.65', data: '26/05/2026', resumo: 'WAB: localizador de mensagens por palavras-chave dentro do chat específico com rolagem automática inteligente, destaque dourado e AbortController para evitar requisições concorrentes obsoletas' },
    { versao: '0.18.64', data: '26/05/2026', resumo: 'WAB: fix scroll infinito — correção do cursor de paginação ignorando conversas vazias sem data de última mensagem (last_message_at: null), permitindo o fluxo infinito com nulos no fim da lista' },
    { versao: '0.18.63', data: '26/05/2026', resumo: 'WAB: fix timezone em tempo real — correção na interpretação do timestamp de mensagens recebidas/enviadas via Supabase Realtime, garantindo que o fuso horário (America/Recife) seja aplicado corretamente e evitando deslocamentos de data/hora' },
    { versao: '0.18.62', data: '26/05/2026', resumo: 'WAB: fix scroll infinito — correção no atrelamento do virtualizador de rolagem ao elemento do DOM pós-montagem, garantindo o carregamento automático de conversas antigas (como as de março/abril)' },
    { versao: '0.18.61', data: '21/05/2026', resumo: 'WAB: correção crítica do loading infinito ao clicar em conversas no desktop — removido router.refresh() imediato no mount da sidebar e adicionado debounce de 800ms nos event handlers do realtime para evitar interferência com navegações ativas do Next.js' },
    { versao: '0.18.60', data: '21/05/2026', resumo: 'WAB: refatoração completa do Realtime em arquitetura centralizada síncrona de evento único via layout, reduzindo conexões Websocket e garantindo sincronização instantânea de mensagens e badges (não lidas) em tempo real sem F5' },
    { versao: '0.18.59', data: '21/05/2026', resumo: 'WAB: correção da condição de corrida na inicialização do realtime e implementação de cliente singleton do Supabase, garantindo conexões autenticadas corretas' },
    { versao: '0.18.58', data: '21/05/2026', resumo: 'WAB: liberação de políticas de RLS para operadores e gerentes no Supabase, corrigindo bug de mensagens e lista de conversas não atualizarem automaticamente em tempo real para não-admins' },
    { versao: '0.18.57', data: '20/05/2026', resumo: 'WAB: invalidação forçada do Next.js Router Cache ao retornar para o Inbox, garantindo atualização instantânea dos badges de não lidas no mobile' },
    { versao: '0.18.56', data: '20/05/2026', resumo: 'WAB: correção e sincronização instantânea dos badges (notificações) de mensagens não lidas no painel e na barra lateral ao abrir e ler chats' },
    { versao: '0.18.55', data: '20/05/2026', resumo: 'WAB: integração com Cloudflare R2 para armazenamento permanente e seguro de mídias recebidas (inbound) e remoção de arquivos mortos' },
    { versao: '0.18.54', data: '20/05/2026', resumo: 'WAB: suporte a rolagem infinita (scroll infinito) com paginação dinâmica baseada em cursor no histórico de conversas da barra lateral' },
    { versao: '0.18.53', data: '20/05/2026', resumo: 'WAB: polimento e refinamento do indicador flutuante de data com fade-out por inatividade, sem sobreposições e visibilidade inteligente apenas sob rolagem' },
    { versao: '0.18.52', data: '20/05/2026', resumo: 'WAB: divisores de data e cabeçalho flutuante (sticky) nas conversas do chat para melhor legibilidade e organização temporal' },
    { versao: '0.18.51', data: '20/05/2026', resumo: 'WAB/PWA: navegação global ao clicar nas notificações push, fuso horário UTC-3 e filtro de deletados no resumo financeiro, correção de timezone de recebimento de mensagens e exibição precisa de ontem/dias da semana no chat/sidebar' },
    { versao: '0.18.50', data: '19/05/2026', resumo: 'Relatórios: módulo de relatório anual premium com visualização de desempenho mensal, gráfico de barras com rolagem horizontal otimizada para mobile e painel com lista de resumo numérico' },
    { versao: '0.18.49', data: '19/05/2026', resumo: 'WAB: remoção da bolinha de status "online" enganosa e implementação de gerador robusto de iniciais de avatares para nomes únicos, emojis e pontuações com fallback inteligente para DDD' },
    { versao: '0.18.48', data: '15/05/2026', resumo: 'WAB: placeholders para todos os tipos de mensagem Meta — figurinha (lightbox), localização (link Maps), contato, pedido, botão/interativo, sistema e não-suportado' },
    { versao: '0.18.47', data: '15/05/2026', resumo: 'WAB: pinch-to-zoom no lightbox — pinça (mobile), scroll de mouse (desktop), arrastar para pan, duplo toque para zoom 2.5x e reset; ESC/backdrop redefine zoom antes de fechar' },
    { versao: '0.18.46', data: '15/05/2026', resumo: 'WAB: fullscreen de imagem — clicar em qualquer foto no chat abre lightbox animado (Framer Motion) com backdrop escuro, botão X e fechamento por ESC ou clique fora' },
    { versao: '0.18.45', data: '14/05/2026', resumo: 'fix: ícone de notificação push no Samsung One UI — badge agora usa badge-96.png monocromático com fundo transparente em vez de icon-192.png (que rendia círculo branco na barra de status)' },
    { versao: '0.18.44', data: '14/05/2026', resumo: 'fix: notificações push WAB — dispatchPushForConversation não exige mais notif_push=true; alertas de mensagens chegam a qualquer usuário com subscription ativa' },
    { versao: '0.18.43', data: '01/05/2026', resumo: 'WAB: simplificação de templates — apenas Retomar Atendimento disponível; removidos Boas-vindas, Peça Pronta e Orçamento do seletor pós-24h' },
    { versao: '0.18.42', data: '01/05/2026', resumo: 'WAB: fix envio de templates WhatsApp — removido componente header para alinhar com configuração do Meta (header opcional); corrige erro de validação da API' },
    { versao: '0.18.41', data: '01/05/2026', resumo: 'WAB: templates pós-24h — validação em tempo real, indicadores visuais (✅/❌/🔄), endpoint validate-template e guia de configuração no Meta Business Manager' },
    { versao: '0.18.40', data: '28/04/2026', resumo: 'GitHub Actions: cron job gratuito configurado para resumo diário — substitui Vercel Cron (Plano Pro); workflow executa diariamente às 18:00 UTC (15:00 BRT) via schedule + workflow_dispatch' },
    { versao: '0.18.39', data: '28/04/2026', resumo: 'WAB: long press no desktop — apertar e segurar mouse sobre mensagem/imagem ativa modo de seleção (igual ao mobile); imagens não disparam mais drag nativo' },
    { versao: '0.18.38', data: '27/04/2026', resumo: 'Perfil: changelog migrado para Server Component — reduz bundle JS do cliente; type guard isAuthError substitui (as any) nos erros do Supabase Auth' },
    { versao: '0.18.37', data: '27/04/2026', resumo: 'WAB: fix resposta automática do menu — quando cliente respondia "1" ou "2" após o welcome, lookup pegava a inbound mais antiga (orçamento, etc.) em vez da mensagem digitada; reverse() indevido removido em tryHandleWelcomeMenu' },
    { versao: '0.18.36', data: '22/04/2026', resumo: 'Lançamentos: categorias separadas por tipo — Entrada (Conserto, Banho de Ouro, Aliança, etc.) e Saída (Despesa Fixa, Fornecedor, Manutenção, Transporte/Frete, Marketing); padrão muda automaticamente ao trocar o tipo' },
    { versao: '0.18.34', data: '15/04/2026', resumo: 'WAB: quando cliente cita uma mensagem no WhatsApp dele, a bolha de resposta exibe o trecho citado — webhook passa a processar o campo context da Meta' },
    { versao: '0.18.33', data: '15/04/2026', resumo: 'WAB: confirmação de leitura — ticks ficam azuis (✓✓ azul) quando o cliente lê a mensagem; tooltip "Lida pelo cliente" ao passar o mouse' },
    { versao: '0.18.32', data: '15/04/2026', resumo: 'RBAC: role GERENTE criada — acessa hoje, lançamentos, WAB e perfil; sem acesso a relatórios, custos fixos, usuários e logs' },
    { versao: '0.18.31', data: '15/04/2026', resumo: 'Usuários: modal "Novo Usuário" com dois modos — criar do zero (Auth + banco) ou vincular conta já existente no Auth pelo e-mail' },
    { versao: '0.18.29', data: '15/04/2026', resumo: 'Assistente IA: migrado de Gemini para GPT-4o, endpoint protegido com autenticação, módulo /assistente removido — IA do atendente consolidada no WAB' },
    { versao: '0.18.28', data: '14/04/2026', resumo: 'Usuários: edição de role (ADMIN/OPERADOR) — Super Admin pode alterar nível de acesso dos usuários no modal de edição' },
    { versao: '0.18.27', data: '12/04/2026', resumo: 'Assistente IA integrado ao chat — botão ✨ no MessageInput gera mensagens contextuais com opções aceitar/editar/rejeitar, injetando direto no campo de texto' },
    { versao: '0.18.26', data: '11/04/2026', resumo: 'WAB: correção do status de leitura — marca mensagens como lidas na API da Meta ao abrir conversa (dois traços dourados)' },
    { versao: '0.18.25', data: '11/04/2026', resumo: 'WAB: orçamento de aliança — seleção múltipla de materiais (Prata 990, Ouro 16k, Ouro 18k), cálculo 6x sem juros, largura customizável' },
    { versao: '0.18.24', data: '11/04/2026', resumo: 'Segurança: rate limiter migrado de memória volátil para Upstash Redis — bloqueio de PIN e login agora persiste entre instâncias serverless e cold starts' },
    { versao: '0.18.23', data: '10/04/2026', resumo: 'Hoje: input valor foca e seleciona automaticamente após lançamento — sem precisar clicar' },
    { versao: '0.18.22', data: '10/04/2026', resumo: 'WAB: 4 ícones de ação na conversa condensados em menu de 3 pontinhos (IA, orçamento, limpar, excluir)' },
    { versao: '0.18.21', data: '10/04/2026', resumo: 'WAB: modal de configurações — corrige import AnimatePresence e layout colapsado (flex-1 sem altura explícita)' },
    { versao: '0.18.16', data: '10/04/2026', resumo: 'Hoje: peso do valor do saldo reduzido de black para semibold' },
    { versao: '0.18.15', data: '10/04/2026', resumo: 'Hoje: fechamento do dia começa fechado por padrão; seta corrigida' },
    { versao: '0.18.14', data: '10/04/2026', resumo: 'Hoje: fechamento do dia recolhível — tap para expandir/recolher detalhes; preferência salva no dispositivo' },
    { versao: '0.18.13', data: '10/04/2026', resumo: 'WAB: Enter envia mensagem em qualquer dispositivo; Shift+Enter pula linha' },
    { versao: '0.18.12', data: '10/04/2026', resumo: 'Hoje: fechamento do dia no mobile compactado — menos espaço vertical, formas de pagamento em linha única' },
    { versao: '0.18.11', data: '09/04/2026', resumo: 'WAB: prompt da IA passou a usar bloco JSON oficial de servicos compartilhado entre o atendimento e o gerador de respostas' },
    { versao: '0.18.10', data: '09/04/2026', resumo: 'WAB: prompt da IA formalizado com mapa oficial de servicos em Fazemos, Nao fazemos e Depende para evitar negativas por suposicao' },
    { versao: '0.18.9', data: '09/04/2026', resumo: 'WAB: system prompt da IA refinado com contexto operacional mais completo, regras mais fortes de escalonamento e respostas mais consistentes' },
    { versao: '0.18.8', data: '09/04/2026', resumo: 'WAB: IA agora espaça mensagens segmentadas com intervalo humano entre respostas' },
    { versao: '0.18.7', data: '09/04/2026', resumo: 'WAB: janela de elegibilidade da IA ampliada para 36h, mantendo preview e resposta segura do backlog' },
    { versao: '0.18.6', data: '09/04/2026', resumo: 'WAB: módulo de notas compactado — painel recolhível e mais enxuto para ocupar menos espaço no chat' },
    { versao: '0.18.5', data: '09/04/2026', resumo: 'WAB: correção do preview de ativação da IA — backlog agora considera a última mensagem humana, não qualquer outbound' },
    { versao: '0.18.4', data: '09/04/2026', resumo: 'WAB: IA com confirmação visual e modo pendências — responde backlog das últimas 24h com contexto das últimas 20 msgs, múltiplas mensagens curtas e emojis moderados' },
    { versao: '0.18.3', data: '09/04/2026', resumo: 'WAB: notas internas por conversa — painel recolhível no mobile, visível para todos os atendentes, com criação, edição e exclusão dentro do chat' },
    { versao: '0.18.2', data: '06/04/2026', resumo: 'WAB: system prompt da IA enriquecido com contexto completo da Cícero Joias — serviços, diferenciais, garantias, tom caloroso e regras de escalonamento para humano' },
    { versao: '0.18.1', data: '06/04/2026', resumo: 'WAB: modais (configurações, tags, templates) migrados para React Portal — corrige bottom sheet não aparecendo no Chrome Android' },
    { versao: '0.18.0', data: '05/04/2026', resumo: 'WAB: resposta automática com IA (GPT-4o Mini) — toggle por conversa no header; histórico das últimas 20 msgs como contexto; roda em background após ack ao Meta' },
    { versao: '0.17.0', data: '04/04/2026', resumo: 'WAB: modal de configurações (⋮) — boas-vindas automática após 7 dias de silêncio (toggle + mensagem configurável); mensagens rápidas e tags migram para dentro do settings; ⚡ e 🏷️ removidos do header' },
    { versao: '0.16.1', data: '04/04/2026', resumo: 'WAB: fix over-scroll no chat (espaço fantasma após teclado); seleção de cor da tag com checkmark branco em vez de ring grosso; nome da tag preserva capitalização' },
    { versao: '0.16.0', data: '04/04/2026', resumo: 'WAB: módulo de tags — categorize conversas com labels coloridas; filtro por tag na lista; badges no item; painel de tags no header da conversa; gerenciador CRUD via ícone Tag (ADMIN+)' },
    { versao: '0.15.5', data: '04/04/2026', resumo: 'WAB: menu de templates scrollável — max-height dinâmico (40dvh) com teclado aberto; touch-scroll desbloqueado no menu' },
    { versao: '0.15.4', data: '04/04/2026', resumo: 'WAB: filtro "Não lidas" — tabs Todas/Não lidas abaixo da busca com badge de contagem; ocultas durante pesquisa' },
    { versao: '0.15.3', data: '04/04/2026', resumo: 'WAB: gerenciador de mensagens rápidas — ícone ⚡ no header abre modal CRUD; templates persistidos por dispositivo' },
    { versao: '0.15.2', data: '04/04/2026', resumo: 'WAB: templates de mensagem — digita / no chat para inserir respostas rápidas; Formatura habilitada no modal de orçamento' },
    { versao: '0.15.1', data: '03/04/2026', resumo: 'PIN: teclado some durante verificação e exibe círculo de loading centralizado' },
    { versao: '0.15.0', data: '31/03/2026', resumo: 'WAB: módulo de orçamentos — botão 📋 no chat abre preset de Banho de Ouro; parcelas auto-calculadas; insere direto no textarea' },
    { versao: '0.14.6', data: '31/03/2026', resumo: 'WAB: fix AudioPlayer — duration 0:00 em proxy streams; load() explícito no mount + onDurationChange/onCanPlay' },
    { versao: '0.14.5', data: '31/03/2026', resumo: 'WAB: fix alinhamento bolhas (max-w no flex item, não no filho); player de áudio customizado (play/pause/barra); deleted message corrigido' },
    { versao: '0.14.4', data: '31/03/2026', resumo: 'WAB: fix alinhamento das bolhas — substituído flex-row-reverse por flex-row + ml-auto; margem esquerda/direita agora sempre consistente' },
    { versao: '0.14.3', data: '31/03/2026', resumo: 'WAB: fix encaminhar mídia — salva mediaUrl na mensagem encaminhada; imagens/vídeos não aparecem mais como [Imagem indisponível]' },
    { versao: '0.14.2', data: '31/03/2026', resumo: 'WAB: reagir em modo seleção — barra flutuante de emojis estilo WhatsApp (aparece com 1 msg selecionada); botão Smile oculto no mobile' },
    { versao: '0.14.1', data: '31/03/2026', resumo: 'WAB: fix encaminhar — botão visível (z-index acima do BottomNav); fix reações — Smile visível no mobile e fecha ao entrar no modo seleção' },
    { versao: '0.14.0', data: '31/03/2026', resumo: 'WAB: encaminhar mensagens — selecionar → ↗ → bottom sheet estilo WhatsApp com busca, multi-conversa e indicador "Encaminhada" na bolha' },
    { versao: '0.13.2', data: '31/03/2026', resumo: 'WAB: fix overscroll — listener nativo non-passive no container do input impede drag na área de padding scrollar a página' },
    { versao: '0.13.1', data: '31/03/2026', resumo: 'WAB: fix seleção — sem borda cinza em msgs recebidas, "Cícero Joias" no copy, imagem+legenda copiados; Perfil: changelog limitado a 3 entradas' },
    { versao: '0.13.0', data: '31/03/2026', resumo: 'WAB: selecionar mensagens — long press seleciona, copiar e deletar (janela 60h) com feedback granular' },
    { versao: '0.12.9', data: '31/03/2026', resumo: 'WAB: fix ícone de reply duplicado no mobile — swipe centralizado' },
    { versao: '0.12.7', data: '31/03/2026', resumo: 'WAB: reações às mensagens — segurar para reagir com ✅💚🤝🙏' },
    { versao: '0.12.6', data: '31/03/2026', resumo: 'WAB: fix horário das mensagens — fuso America/Recife em lista e chat' },
    { versao: '0.12.5', data: '31/03/2026', resumo: 'WAB: fix espaço abaixo do input e header sumindo ao scrollar' },
    { versao: '0.12.4', data: '31/03/2026', resumo: 'WAB: fix layout mobile — header e input sempre fixos, scroll só nas mensagens' },
    { versao: '0.12.3', data: '31/03/2026', resumo: 'WAB: fix scroll horizontal durante swipe-to-reply' },
    { versao: '0.12.2', data: '31/03/2026', resumo: 'WAB: swipe para direita ativa reply (igual WhatsApp)' },
    { versao: '0.12.1', data: '31/03/2026', resumo: 'WAB: fix reply — citação aparece corretamente no WhatsApp do cliente' },
    { versao: '0.12.0', data: '31/03/2026', resumo: 'WAB: scroll inteligente com botão flutuante de novas mensagens' },
    { versao: '0.11.0', data: '31/03/2026', resumo: 'WAB: Realtime, não lidas, infinite scroll, reply e busca' },
    { versao: '0.10.0', data: '31/03/2026', resumo: 'WAB: push notifications nativas via Web Push / VAPID' },
];

export default async function PerfilPage() {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();

    if (!user) redirect('/login');

    const dbUser = await prisma.user.findUnique({
        where: { id: user.id },
        select: {
            id: true,
            nome: true,
            email: true,
            role: true,
            notif_push: true,
            notif_horario: true,
        },
    });

    if (!dbUser) redirect('/login');

    // Uso do mês na Meta: só para o SUPER_ADMIN (decisão 4 da entrega C).
    const enviadas = dbUser.role === 'SUPER_ADMIN' ? await contarEnviadasNoMes(prisma, new Date()) : null;

    return (
        <div className="min-h-full">
            <Suspense fallback={null}>
                <div className="mx-auto max-w-2xl px-4 md:px-0">
                    <PerfilContent
                        nome={dbUser.nome}
                        email={dbUser.email}
                        role={dbUser.role}
                        notifPush={dbUser.notif_push}
                        notifHorario={dbUser.notif_horario}
                        versao={CHANGELOG_RESUMIDO[0].versao}
                        usoMeta={enviadas === null ? null : { enviadas, gratis: META_GRATIS_POR_MES }}
                        // O histórico só vai para o SUPER_ADMIN (não pesa nem aparece para os demais).
                        changelog={dbUser.role === 'SUPER_ADMIN' ? CHANGELOG_RESUMIDO.slice(0, 3) : []}
                    />
                </div>
            </Suspense>
        </div>
    );
}
