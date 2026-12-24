import { after, type NextRequest } from 'next/server'
import { prisma } from '@/lib/prisma'
import { avisarCliente, reconciliar } from '@/lib/pix/cobranca-core'
import { depsPix } from '@/lib/pix/deps'
import { assinaturaValida } from '@/lib/pix/mercado-pago'

/**
 * Aviso do Mercado Pago (tópico `order`). É só um "vá conferir": o conteúdo é ignorado e a situação vem da consulta
 * do pedido. Falha devolve 500 para ele repetir; o cron de 1 min confere de qualquer jeito.
 */
export async function POST(req: NextRequest) {
  const dataId = req.nextUrl.searchParams.get('data.id')
  if (!assinaturaValida({ assinatura: req.headers.get('x-signature'), requestId: req.headers.get('x-request-id'), dataId })) {
    // O cron confere mesmo assim, então este log é o único sinal de segredo errado.
    console.warn('[pix/webhook] assinatura recusada')
    return Response.json({ error: 'Não autorizado' }, { status: 401 })
  }
  const cobranca = await prisma.pixCobranca.findUnique({ where: { order_id: dataId!.toUpperCase() }, select: { id: true } })
  // Pedido de fora do app (Mercado Livre, balcão): nada a fazer, e sem erro para não repetir.
  if (!cobranca) return Response.json({ ok: true })
  const deps = depsPix()
  try {
    const depois = await reconciliar(prisma, cobranca.id, deps)
    if (depois?.estado === 'pago') {
      after(() => avisarCliente(prisma, cobranca.id, deps).catch((e) =>
        console.error('[pix/webhook] aviso ao cliente:', e instanceof Error ? e.message.slice(0, 200) : 'erro')))
    }
    return Response.json({ ok: true })
  } catch (e) {
    console.error('[pix/webhook] conferência falhou:', e instanceof Error ? e.message.slice(0, 200) : 'erro')
    return Response.json({ error: 'Tente de novo' }, { status: 500 })
  }
}
