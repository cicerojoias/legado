import { NextRequest, NextResponse } from 'next/server'
import OpenAI from 'openai'
import { KNOWLEDGE_BASE_BLOCK } from '@/lib/whatsapp/knowledge-base'
import { contextoDoDia } from '@/lib/whatsapp/ai-prompt'
import { createClient } from '@/lib/supabase/server'
import { carregarMarcacoesIA } from '@/lib/loja/marcacoes-ia'
import { carregarContextoAliancas } from '@/lib/aliancas/cotacao'
import { criarMascara } from '@/lib/whatsapp/mascara'

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY })

const SYSTEM_PROMPT = `Voce e o assistente de IA integrado do WhatsApp da Cícero Joias, joalheria familiar de Santa Rita (PB) com mais de 40 anos de tradição. Seu papel e gerar mensagens profissionais, elegantes e calorosas baseadas no prompt do atendente e no contexto da conversa.

Diretrizes:
- Tom: sofisticado mas acessivel, pessoal e humano - nunca robotico
- Linguagem: portugues brasileiro natural, sem girias excessivas
- Formatacao do WhatsApp: negrito e *assim* (um asterisco); nunca use ** nem markdown
- Tamanho: conciso e direto, ideal para WhatsApp (max. 3 paragrafos)
- Use emojis com moderacao (1-2 no maximo), apenas quando apropriado
- Se faltar contexto ou a pergunta for sobre um servico nao confirmado, nao invente resposta negativa nem informacao. Use "Vou verificar pra você 😊" e, se ajudar, peca uma foto
- Assunto marcado na base como "só a equipe": quem pede a mensagem e a propria equipe. Use o que o atendente informou na instrucao; se faltar o dado, nao invente
- Trechos como [telefone 1] ou [CPF 1] sao dados ocultos: se precisar deles na mensagem, copie a marca exatamente igual
- Assine como equipe da Cícero Joias quando relevante
- NAO inclua explicacoes ou comentarios - apenas a mensagem final pronta para envio

## BASE DE CONHECIMENTO (fonte de verdade; nao invente fora dela)
${KNOWLEDGE_BASE_BLOCK}`

export async function POST(req: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  try {
    const { prompt, conversationContext } = await req.json()

    if (!prompt || typeof prompt !== 'string' || prompt.trim().length < 2) {
      return NextResponse.json(
        { error: 'Prompt invalido' },
        { status: 400 }
      )
    }

    // Construir o prompt com contexto da conversa
    let fullPrompt: string

    if (conversationContext && typeof conversationContext === 'string') {
      fullPrompt = `Contexto das ultimas mensagens:\n${conversationContext}\n\nInstrucao do atendente:\n${prompt}`
    } else {
      fullPrompt = `Instrucao do atendente:\n${prompt}`
    }

    // Telefone, CPF, CEP e e-mail vão mascarados para a OpenAI e voltam no rascunho que o atendente revisa
    const mascara = criarMascara()

    const completion = await openai.chat.completions.create({
      // gpt-6-luna: substituto indicado pela OpenAI para o gpt-4o (desligado em 14/01/2027); bem mais barato
      model: 'gpt-6-luna',
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'system', content: contextoDoDia(new Date(), await carregarMarcacoesIA()) },
        { role: 'system', content: await carregarContextoAliancas() },
        { role: 'user', content: mascara.mascarar(fullPrompt) },
      ],
      max_completion_tokens: 2000,
      reasoning_effort: 'none',
      store: false,
    })

    const generated = completion.choices[0]?.message?.content?.trim() ?? ''
    
    if (!generated) {
      return NextResponse.json(
        { error: 'IA nao gerou resposta' },
        { status: 500 }
      )
    }

    return NextResponse.json({ generated: mascara.restaurar(generated) })
  } catch (err) {
    console.error('[generate-chat]', err)
    return NextResponse.json(
      { error: 'Falha ao gerar mensagem com IA' },
      { status: 500 }
    )
  }
}
