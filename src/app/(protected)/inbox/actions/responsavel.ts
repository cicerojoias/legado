'use server'

import { revalidatePath } from 'next/cache'
import { after } from 'next/server'
import { z } from 'zod'
import { prisma } from '@/lib/prisma'
import { exigirGerente } from '@/lib/whatsapp/inbox-auth'
import { nomeDoContato } from '@/lib/whatsapp/contato'
import { dispatchPushParaUsuarios } from '@/lib/whatsapp/push-dispatcher'
import {
  assumirConversa, passarConversa, primeiroNome, responsavelEfetivo,
  type ErroResponsavel, type ResponsavelEfetivo,
} from '@/lib/whatsapp/responsavel'

export type ResultadoAcaoResponsavel =
  | { success: true; responsavel: ResponsavelEfetivo | null; anteriorId?: string | null }
  | { success: false; code: ErroResponsavel | 'NAO_AUTORIZADO' | 'ERRO_INTERNO'; responsavel?: ResponsavelEfetivo | null }

const uuid = z.string().uuid()

/** M3: assumir a conversa sem responsável. Papel lido do banco. */
export async function assumirConversaAction(conversationId: string): Promise<ResultadoAcaoResponsavel> {
  const usuario = await exigirGerente()
  if (!usuario || !uuid.safeParse(conversationId).success) return { success: false, code: 'NAO_AUTORIZADO' }
  return executar(conversationId, () => assumirConversa(prisma, conversationId, usuario.id))
}

/** M4, M13e/R22: passar para outra pessoa da equipe (responsável atual ou ADMIN+). */
export async function passarConversaAction(conversationId: string, destinoId: string): Promise<ResultadoAcaoResponsavel> {
  const usuario = await exigirGerente()
  if (!usuario || !uuid.safeParse(conversationId).success || !uuid.safeParse(destinoId).success) {
    return { success: false, code: 'NAO_AUTORIZADO' }
  }
  const resultado = await executar(conversationId, () => passarConversa(prisma, conversationId, usuario, destinoId))
  if (resultado.success && resultado.anteriorId !== undefined) {
    const anteriorId = resultado.anteriorId
    after(() => avisarPassagem(conversationId, usuario.id, anteriorId, destinoId))
  }
  return resultado
}

/** R22: push para quem recebe e para quem perde a conversa, menos para quem passou. */
async function avisarPassagem(conversationId: string, autorId: string, anteriorId: string | null, novoId: string) {
  const avisados = [...new Set([novoId, anteriorId].filter((id): id is string => Boolean(id) && id !== autorId))]
  if (avisados.length === 0) return
  const [conversa, pessoas] = await Promise.all([
    prisma.waConversation.findUnique({ where: { id: conversationId }, select: { contact: { select: { name: true, phone: true, username: true, nome_personalizado: true } } } }),
    prisma.user.findMany({ where: { id: { in: [autorId, novoId] } }, select: { id: true, nome: true } }),
  ])
  const nome = (id: string) => primeiroNome(pessoas.find((p) => p.id === id)?.nome ?? 'Alguém')
  const cliente = conversa ? nomeDoContato(conversa.contact) : 'um cliente'
  await dispatchPushParaUsuarios(avisados, conversationId, (userId) => userId === novoId
    ? { title: 'Conversa passada para você', body: `${nome(autorId)} passou a conversa com ${cliente} para você.` }
    : { title: 'Conversa passada', body: `${nome(autorId)} passou a conversa com ${cliente} para ${nome(novoId)}.` })
}

async function executar(
  conversationId: string,
  acao: () => ReturnType<typeof assumirConversa>,
): Promise<ResultadoAcaoResponsavel> {
  try {
    const resultado = await acao()
    const responsavel = await responsavelEfetivo(prisma, conversationId)
    if (!resultado.ok) return { success: false, code: resultado.erro, responsavel }
    revalidatePath(`/inbox/${conversationId}`)
    return { success: true, responsavel, anteriorId: resultado.anteriorId }
  } catch {
    return { success: false, code: 'ERRO_INTERNO' }
  }
}
