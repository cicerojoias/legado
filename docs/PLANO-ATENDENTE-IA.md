# Plano — Aprimorar o atendente de IA do WhatsApp

> Início: 27/11/2026. Objetivo: a IA passar a responder as dúvidas frequentes que hoje respondemos à mão.

## Situação em 27/11/2026
- **Menu de boas-vindas** (0–5, texto fixo, sem IA): 380 respostas enviadas — é o que mais responde hoje.
- **IA automática** (`src/lib/whatsapp/ai-responder.ts`, gpt-4o-mini): só responde se ligada na conversa; ligada em **0 de 642** conversas; 23 mensagens livres desde março.
- **Assistente de rascunho** da Inbox (`src/app/api/whatsapp/generate-chat/route.ts`, gpt-4o): só rascunha.
- **Conhecimento da IA:** prompt no `ai-responder.ts` + `src/lib/whatsapp/service-policy.ts`. O `docs/LEGADO_atendimento.md` **não** é lido pela IA.
- A IA só lê mensagens de texto (fotos/áudios ficam de fora).

## Contradições/erros já encontrados
- Prompt escreve "Cicer Joias" / "ourives Cicer".
- Prazo do banho: menu "sob consulta" × atendimento.md "14 dias úteis".
- Garantia: policy "manutenção gratuita 12 meses" × atendimento.md "garantia eterna do ouro".
- Loja de 1985: prompt diz Santa Rita × soul.md diz João Pessoa.
- Prompt não tem endereço de Santa Rita, envio pelos Correios nem catálogo.

## Método
1. **Ler as conversas** (export anônimo fora do repo) e levantar perguntas frequentes, com a resposta humana real, frequência e data. — *feito em 27/11: 532 conversas → `docs/ATENDENTE-IA-FAQ.md`*
2. **Aprovação** do Richard item a item (ok / corrige / nunca dizer). — *D1–D12 aprovadas em 28/11; 30 perguntas aprovadas em 28/11*
3. **Base única de conhecimento** — *28/11: correção rápida publicada na v0.19.6 (respostas prontas /endereco e /envio, prazos e site no menu, prompt sem JP e com "Cícero"); 28/11: base única criada na v0.19.7 — `src/lib/whatsapp/knowledge-base.ts` (serviços, FAQ, pagamento, "nunca") + `loja-info.ts` + `menu-templates.ts`, usada pela IA, pelo menu, pelas respostas prontas e pelo rascunho; `service-policy.ts` removido; `LEGADO_atendimento.md` arquivado. Limite de tokens da IA subiu de 5 mil para 40 mil por conversa/hora (o prompt cresceu para ~3 mil).* no código alimentando IA, menu e rascunho (fim das contradições). O `LEGADO_atendimento.md` (ainda com endereço/horário de JP) é fundido nela ou aposentado.
4. **Teste** com perguntas reais antigas × resposta humana antes de ligar a IA em mais conversas. — *28/11: 3 rodadas (35 casos: 27 perguntas reais recentes + 8 situações críticas; gpt-4o-mini; US$0,055 no total). Rodada 1: 7 erros reais (dizia comprar prata, preço/link de 16k para 18k, "aberto amanhã" sem saber o dia, pedia foto p/ banho em relógio, negava busca/entrega e serviço fora da lista, usava **). Corrigido na v0.19.9: dia/hora no prompt, troca de ** por * no código, base mais explícita. Rodada 3: 34/35 ok; ainda instável: às vezes nega serviço fora da lista ("não fazemos conserto de canetas"). Rodada 4 (v0.19.10): a IA passa a receber aviso de foto/áudio (não pede de novo) e regra firme para serviço fora da lista; comparados 3 modelos leves (37 casos): gpt-5-mini 1 erro (~R$0,006/resposta), gpt-4o-mini 3 erros (~R$0,003), gpt-5-nano vários. **Escolhido gpt-5-mini** (raciocínio mínimo) pelo Richard em 28/11. **Trocado no mesmo dia pelo gpt-6-luna** (v0.19.12): o gpt-5-mini é desligado pela OpenAI em 11/12/2026; o luna é o substituto indicado, mais barato (US$0,10/0,50 por 1M tokens, ~R$0,002 por resposta) e acertou 40/40 no teste. O assistente de rascunho também passou do gpt-4o (desligado em 14/01/2027) para o gpt-6-luna. Antes de trocar de modelo, checar a página de descontinuação da OpenAI. Custo total dos testes ≈ R$0,70. Roteiro e respostas (com dados de clientes) ficam fora do repo.*

5. **Piloto** — *28/11: aprovado pelo Richard. Chave da OpenAI na Vercel confirmada (rascunho funciona). A equipe liga a IA em 3 a 5 conversas novas (Inbox → menu da conversa → Ativar IA) e acompanha 2–3 dias; depois leio no banco (só leitura) as respostas com sent_by=ai e trago ajustes. Atenção: com a IA ligada ela responde toda mensagem de texto da conversa, mesmo com humano atendendo — desligar ao assumir.*
   - *28/11 (v0.19.11), após teste do Richard: a IA não responde quando a mensagem é só confirmação/agradecimento/emoji ("ok", "tô no aguardo", 👍 — filtro no código, sem chamar a OpenAI); nos outros casos o modelo pode devolver SEM_RESPOSTA e nada é enviado. Ao ativar com pendências, responde todas as perguntas, não só a última.*

6. **Foto e áudio** — *28/11: aprovado pelo Richard usar a API da OpenAI (transcrição local/VPS descartada: na Vercel não roda Whisper e um servidor custaria mais que a API no nosso volume, ~R$3/mês).*
   - **Foto:** o gpt-6-luna recebe as até 2 últimas fotos do cliente (depois da última resposta humana), baixadas da Meta na hora, em resolução baixa. Nada é gravado. Regra no prompt: usar a foto só para entender o pedido; nunca afirmar material, quilate, autenticidade, peso ou valor pela foto — valor fechado continua com a equipe.
   - **Áudio:** transcrito uma vez pelo `gpt-transcribe` (US$0,0045/min) ao chegar, mesmo com a IA desligada; o texto fica no `content` da mensagem (`[Áudio] Transcrição: …`), sem mudar o banco, e aparece embaixo do player no Inbox. A IA lê a transcrição como se fosse texto.
   - *Teste 28/11 (v0.19.13, ~R$0,15): 3 áudios sintéticos OGG/Opus (voz pt-BR) transcritos sem erro e respondidos certo (horário, solda a partir de R$15, "obrigada" → sem resposta); 4 casos com foto ok, sem afirmar material/quilate/valor; regressão 40/40. Com a primeira regra ("vi que…") a IA chamou alianças na caixinha de "brincos" → regra trocada para só descrever a peça se for óbvio. Resolução `low` bastou (auto custou ~20% mais sem ganho). Falta testar um áudio real do WhatsApp em produção.*
   - Foto e áudio também disparam a IA (antes só texto). A IA espera alguns segundos e só responde se não chegou mensagem mais nova, para não responder duas vezes a "foto + quanto fica?".
   - *Pendente: o Richard mandar um áudio de voz real do celular para o número da loja e conferir a transcrição no Inbox.*

7. **Domingo e feriados** — plano em [PLANO-CALENDARIO-LOJA.md](./PLANO-CALENDARIO-LOJA.md) (28/11: decisões fechadas; Etapa 1 no código, veja o plano).

## Regras
- Dados de clientes ficam fora do repo (rascunho/`Documentos/Cícero Joias`); no repo só perguntas e respostas genéricas aprovadas.
- Leitura do banco de produção apenas em modo somente leitura.
