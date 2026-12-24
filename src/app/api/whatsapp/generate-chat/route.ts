import { NextRequest, NextResponse } from 'next/server'
import { GERACOES_POR_HORA, PedidoSchema, gerarRascunho } from '@/lib/whatsapp/assistente'
import { exigirGerente } from '@/lib/whatsapp/inbox-auth'

const RECUSAS = {
  sem_chave: { status: 503, error: 'O Assistente está desligado no momento.' },
  limite_pessoa: { status: 429, error: `Você já gerou ${GERACOES_POR_HORA} mensagens na última hora. Espere um pouco e tente de novo.` },
  teto: { status: 429, error: 'A IA chegou ao limite de gasto do mês e volta no dia 1º. As mensagens continuam funcionando normalmente.' },
  pix_aberto: { status: 409, error: 'Há uma cobrança Pix aberta nesta conversa. Use o código dela em vez da chave.' },
  falha: { status: 502, error: 'A IA não respondeu. Tente de novo em instantes.' },
} as const

export async function POST(req: NextRequest) {
  const usuario = await exigirGerente()
  if (!usuario) return NextResponse.json({ error: 'Sem permissão para usar o Assistente.' }, { status: 403 })

  const pedido = PedidoSchema.safeParse(await req.json().catch(() => null))
  if (!pedido.success) {
    return NextResponse.json({ error: pedido.error.issues[0]?.message ?? 'Pedido inválido.' }, { status: 400 })
  }

  try {
    const r = await gerarRascunho(pedido.data, usuario.id)
    if (r.ok) return NextResponse.json({ generated: r.texto })
    const { status, error } = RECUSAS[r.motivo]
    return NextResponse.json({ error }, { status })
  } catch (err) {
    console.error('[generate-chat]', err)
    return NextResponse.json({ error: RECUSAS.falha.error }, { status: 500 })
  }
}
