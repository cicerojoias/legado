import { prisma } from '@/lib/prisma'
import { createClient } from '@/lib/supabase/server'
import { createServerTiming } from '@/lib/server-timing'
import { exigirAdmin, exigirGerente } from '@/lib/whatsapp/inbox-auth'
import { travarConversa } from '@/lib/whatsapp/conversa-lock'

interface RouteParams {
  params: Promise<{ id: string }>
}

const DEFAULT_PAGE_SIZE = 100
const MAX_PAGE_SIZE = 100

// GET /api/whatsapp/conversations/[id]?before=<ISO>&limit=<n>
// Sem before: retorna as últimas `limit` mensagens (mais recentes).
// Com before: retorna `limit` mensagens anteriores ao cursor (cursor-based pagination).
// Resposta inclui hasMore para o cliente saber se deve exibir "carregar mais".
export async function GET(req: Request, { params }: RouteParams) {
  const timing = createServerTiming('api/whatsapp/conversation-messages')
  const supabase = await createClient()
  const { data: { user } } = await timing.measure('auth', supabase.auth.getUser())
  if (!user) return new Response('Unauthorized', { status: 401 })

  const { id } = await params
  const { searchParams } = new URL(req.url)
  const beforeParam = searchParams.get('before')
  const before = beforeParam ? new Date(beforeParam) : null
  const limitParam = Number.parseInt(searchParams.get('limit') ?? '', 10)
  const pageSize = Number.isFinite(limitParam)
    ? Math.min(Math.max(limitParam, 1), MAX_PAGE_SIZE)
    : DEFAULT_PAGE_SIZE

  // Conversa e mensagens em paralelo; busca pageSize + 1 para detectar se há mais páginas (sem COUNT extra)
  const [conversation, rawMessages] = await timing.measure('db', Promise.all([
    prisma.waConversation.findUnique({
      where: { id },
      include: { contact: true },
    }),
    prisma.waMessage.findMany({
      where: {
        conversation_id: id,
        ...(before ? { timestamp: { lt: before } } : {}),
      },
      orderBy: { timestamp: 'desc' },
      take: pageSize + 1,
    }),
  ]))

  if (!conversation) {
    return Response.json({ error: 'Não encontrada' }, { status: 404 })
  }

  const hasMore = rawMessages.length > pageSize
  // Retorna no máximo pageSize, ordenado ASC para renderização
  const messages = rawMessages.slice(0, pageSize).reverse()

  return Response.json(
    { conversation: { ...conversation, messages }, hasMore },
    { headers: { 'Server-Timing': timing.header() } }
  )
}

// POST /api/whatsapp/conversations/[id]/resolve — marca como resolvida
export async function POST(_req: Request, { params }: RouteParams) {
  if (!(await exigirGerente())) return Response.json({ error: 'Sem permissão' }, { status: 403 })

  const { id } = await params

  const conversation = await prisma.waConversation.update({
    where: { id },
    data: { status: 'resolved', aguardando_desde: null, finalizada_em: new Date() },
  })

  return Response.json({ conversation })
}

// DELETE /api/whatsapp/conversations/[id]?action=clear|delete
// R17: só ADMIN+ (lido do banco), com registro de quem fez na mesma transação.
export async function DELETE(req: Request, { params }: RouteParams) {
  const usuario = await exigirAdmin()
  if (!usuario) return Response.json({ error: 'Só ADMIN pode limpar ou excluir conversas' }, { status: 403 })

  const { id } = await params
  const action = new URL(req.url).searchParams.get('action')
  // Antes, sem ação (ou com qualquer outra) excluía tudo
  if (action !== 'clear' && action !== 'delete') {
    return Response.json({ error: 'Ação inválida' }, { status: 400 })
  }

  const apagadas = await prisma.$transaction(async (tx) => {
    if (!(await travarConversa(tx, id))) return null
    const conversa = await tx.waConversation.findUnique({ where: { id }, select: { contact_id: true } })
    if (!conversa) return null

    // Mensagens não têm cascata no schema: apagar antes da conversa
    const { count } = await tx.waMessage.deleteMany({ where: { conversation_id: id } })
    if (action === 'delete') {
      await tx.waConversation.delete({ where: { id } })
    } else {
      await tx.waConversation.update({ where: { id }, data: { aguardando_desde: null } })
      await tx.waConversationRead.updateMany({ where: { conversationId: id }, data: { unreadCount: 0 } })
    }

    // Só ids e quantidade: nada de texto, nome ou telefone do cliente
    await tx.log.create({
      data: {
        acao: action === 'delete' ? 'WA_CONVERSA_EXCLUIDA' : 'WA_CONVERSA_LIMPA',
        detalhe: JSON.stringify({ conversaId: id, contatoId: conversa.contact_id, mensagens: count }),
        usuario_id: usuario.id,
      },
    })
    return count
  })

  if (apagadas === null) return Response.json({ error: 'Não encontrada' }, { status: 404 })
  return Response.json({ success: true, action })
}
