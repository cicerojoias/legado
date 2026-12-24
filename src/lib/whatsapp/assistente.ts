import { z } from 'zod'
import { ofereceChaveAvulsa } from '@/lib/pix/chave-avulsa'
import { temPixAberto } from '@/lib/pix/tela-dados'
import { prisma } from '@/lib/prisma'
import { carregarMarcacoesIA } from '@/lib/loja/marcacoes-ia'
import { carregarContextoAliancas } from '@/lib/aliancas/cotacao'
import { ESTILO, contextoDoDia } from './ai-prompt'
import { MODELO_IA } from './ia-analise'
import { chamarComTeto, custoDeTexto, custoMaximoDeTexto } from './ia-gasto'
import { KNOWLEDGE_BASE_BLOCK } from './knowledge-base'
import { registrarUsoDaIA } from './limite-por-pessoa'
import { criarMascara } from './mascara'
import { clienteOpenAI } from './openai-cliente'

/** Assistente de rascunho: gera um texto para a equipe revisar. Nada vai ao cliente por aqui. */

export const MAX_INSTRUCAO = 1000
export const GERACOES_POR_HORA = 20
const MAX_CONTEXTO = 6000
const MAX_SAIDA_TOKENS = 2000
const TEMPO_LIMITE_MS = 30_000

const SYSTEM_PROMPT = `Voce e o assistente de IA integrado do WhatsApp da Cícero Joias, joalheria familiar de Santa Rita (PB) com mais de 40 anos de tradição. Seu papel e gerar mensagens simpaticas e claras, baseadas no prompt do atendente e no contexto da conversa.

Diretrizes:
- Tom: pessoal e humano, nunca robotico
${ESTILO}
- Formatacao do WhatsApp: negrito e *assim* (um asterisco); nunca use ** nem markdown
- Tamanho: conciso e direto, ideal para WhatsApp (max. 3 paragrafos)
- Se faltar contexto ou a pergunta for sobre um servico nao confirmado, nao invente resposta negativa nem informacao. Use "Vou verificar pra você 😊" e, se ajudar, peca uma foto
- Assunto marcado na base como "só a equipe": quem pede a mensagem e a propria equipe. Use o que o atendente informou na instrucao; se faltar o dado, nao invente
- Trechos como [telefone 1] ou [CPF 1] sao dados ocultos: se precisar deles na mensagem, copie a marca exatamente igual
- Assine como equipe da Cícero Joias quando relevante
- NAO inclua explicacoes ou comentarios - apenas a mensagem final pronta para envio

## BASE DE CONHECIMENTO (fonte de verdade; nao invente fora dela)
${KNOWLEDGE_BASE_BLOCK}`

export const PedidoSchema = z.object({
  prompt: z.string().trim().min(2, 'Escreva o que deseja enviar.').max(MAX_INSTRUCAO, `O pedido pode ter até ${MAX_INSTRUCAO} letras.`),
  conversationContext: z.string().optional(),
  conversationId: z.uuid().optional(),
})

const PIX_ABERTO = 'Este cliente ja tem uma cobranca Pix aberta, com codigo proprio. NAO informe chave Pix, telefone para Pix nem dados bancarios. Se o assunto for pagamento, fale do codigo Pix da cobranca, sem escrever o codigo.'

export type ResultadoRascunho =
  | { ok: true; texto: string }
  | { ok: false; motivo: 'sem_chave' | 'limite_pessoa' | 'teto' | 'falha' | 'pix_aberto' }

export async function gerarRascunho(pedido: z.infer<typeof PedidoSchema>, usuarioId: string): Promise<ResultadoRascunho> {
  const openai = clienteOpenAI()
  if (!openai) return { ok: false, motivo: 'sem_chave' }

  const agora = new Date()
  if (!(await registrarUsoDaIA(prisma, { acao: 'WA_ASSISTENTE_USO', usuarioId, porHora: GERACOES_POR_HORA, agora }))) return { ok: false, motivo: 'limite_pessoa' }

  // Telefone, CPF, CEP e e-mail vão mascarados e voltam no rascunho. Mascarar antes de cortar: um telefone
  // partido ao meio passaria pela máscara.
  const mascara = criarMascara()
  const contexto = mascara.mascarar((pedido.conversationContext ?? '').slice(-10 * MAX_CONTEXTO)).slice(-MAX_CONTEXTO)
  const instrucao = `Instrucao do atendente:\n${mascara.mascarar(pedido.prompt)}`

  // Sem conseguir conferir, vale a regra segura: não oferecer a chave.
  const pixAberto = pedido.conversationId ? await temPixAberto(prisma, pedido.conversationId).catch(() => true) : false

  const mensagens = [
    { role: 'system' as const, content: SYSTEM_PROMPT },
    { role: 'system' as const, content: contextoDoDia(agora, await carregarMarcacoesIA()) },
    { role: 'system' as const, content: await carregarContextoAliancas() },
    ...(pixAberto ? [{ role: 'system' as const, content: PIX_ABERTO }] : []),
    { role: 'user' as const, content: contexto ? `Contexto das ultimas mensagens:\n${contexto}\n\n${instrucao}` : instrucao },
  ]

  try {
    const chamada = await chamarComTeto(prisma, {
      maximo: custoMaximoDeTexto(mensagens.map((m) => m.content), MAX_SAIDA_TOKENS),
      chamar: () => openai.chat.completions.create(
        { model: MODELO_IA, messages: mensagens, max_completion_tokens: MAX_SAIDA_TOKENS, reasoning_effort: 'none', store: false },
        { timeout: TEMPO_LIMITE_MS },
      ),
      custo: (r) => r.usage && custoDeTexto(r.usage),
    })
    if (!chamada.ok) return { ok: false, motivo: 'teto' }
    const texto = chamada.resultado.choices[0]?.message?.content?.trim()
    if (!texto) return { ok: false, motivo: 'falha' }
    const pronto = mascara.restaurar(texto)
    return pixAberto && ofereceChaveAvulsa(pronto) ? { ok: false, motivo: 'pix_aberto' } : { ok: true, texto: pronto }
  } catch (err) {
    console.error('[assistente] falha na OpenAI:', err instanceof Error ? err.message : 'desconhecida')
    return { ok: false, motivo: 'falha' }
  }
}
