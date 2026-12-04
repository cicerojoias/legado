import { Prisma, type PrismaClient, type Role } from '@prisma/client'
import { agoraEmRecife, houveExpedienteCompleto, somarDias, type MarcacaoDia } from './agenda-loja'
import { marcacoesEntre } from '@/lib/loja/dias-core'
import { ehEnvioAceito } from './aguardando'
import { travarConversa } from './conversa-lock'

/**
 * Responsável pela conversa (etapa 6 da entrega A: M3–M5, M13e/R22, R16).
 * O banco guarda quem assumiu; quem vale agora é calculado na leitura, sem agendador:
 * - pessoa inativa ou fora de GERENTE+ = sem responsável;
 * - R16: última mensagem é envio nosso aceito, sem Aguardando, e desde o piso (o mais tarde entre
 *   o registro da última mensagem e `responsavel_desde`) passaram 24 h e um expediente completo.
 */

type Db = PrismaClient | Prisma.TransactionClient

export const PAPEIS_RESPONSAVEL: readonly Role[] = ['GERENTE', 'ADMIN', 'SUPER_ADMIN']
const DIA_MS = 24 * 60 * 60 * 1000
/** Teto de dias de marcações lidas para a R16; acima disso o piso é antigo e há dias úteis no meio. */
const TETO_DIAS = 60

export type ResponsavelEfetivo = { id: string; nome: string }

export type DadosResponsavel = {
  responsavel: { id: string; nome: string; role: Role; ativo: boolean } | null
  responsavelDesde: Date | null
  aguardandoDesde: Date | null
  ultima: { direction: string; type: string; status: string; wa_message_id: string | null; created_at: Date } | null
}

/** Puro: quem vale agora, a partir do que o banco guarda. */
export function calcularResponsavel(d: DadosResponsavel, agora: Date, marcacoes: MarcacaoDia[]): ResponsavelEfetivo | null {
  const r = d.responsavel
  if (!r || !r.ativo || !PAPEIS_RESPONSAVEL.includes(r.role)) return null
  const u = d.ultima
  if (u && u.direction === 'outbound' && ehEnvioAceito(u) && !d.aguardandoDesde) {
    const piso = new Date(Math.max(u.created_at.getTime(), d.responsavelDesde?.getTime() ?? 0))
    if (agora.getTime() - piso.getTime() >= DIA_MS && houveExpedienteCompleto(piso, agora, marcacoes)) return null
  }
  return { id: r.id, nome: primeiroNome(r.nome) }
}

export function primeiroNome(nome: string) {
  return nome.trim().split(/\s+/)[0] || nome
}

/** Responsável que vale agora para cada conversa (uma consulta por tipo, para listas). */
export async function responsaveisEfetivos(
  db: Db,
  conversationIds: string[],
  agora: Date = new Date(),
): Promise<Map<string, ResponsavelEfetivo | null>> {
  const resultado = new Map<string, ResponsavelEfetivo | null>()
  if (conversationIds.length === 0) return resultado

  const conversas = await db.waConversation.findMany({
    where: { id: { in: conversationIds }, responsavel_id: { not: null } },
    select: {
      id: true, responsavel_desde: true, aguardando_desde: true,
      responsavel: { select: { id: true, nome: true, role: true, ativo: true } },
    },
  })
  for (const id of conversationIds) resultado.set(id, null)
  if (conversas.length === 0) return resultado

  // Última mensagem pelo registro no servidor (T-R2.17), não pela hora da Meta.
  const ultimas = await db.$queryRaw<Array<NonNullable<DadosResponsavel['ultima']> & { conversation_id: string }>>`
    SELECT DISTINCT ON (conversation_id) conversation_id, direction, type, status, wa_message_id, created_at
    FROM public.wa_messages
    WHERE conversation_id IN (${Prisma.join(conversas.map((c) => c.id))})
    ORDER BY conversation_id, created_at DESC, id DESC
  `
  const ultimaPor = new Map(ultimas.map((u) => [u.conversation_id, u]))

  const hoje = agoraEmRecife(agora).iso
  const pisos = conversas.flatMap((c) => {
    const u = ultimaPor.get(c.id)
    return u ? [Math.max(u.created_at.getTime(), c.responsavel_desde?.getTime() ?? 0)] : []
  })
  const inicio = pisos.length ? agoraEmRecife(new Date(Math.min(...pisos))).iso : hoje
  const limite = somarDias(hoje, -TETO_DIAS)
  const marcacoes = await marcacoesEntre(db, inicio < limite ? limite : inicio, hoje)

  for (const c of conversas) {
    resultado.set(c.id, calcularResponsavel({
      responsavel: c.responsavel,
      responsavelDesde: c.responsavel_desde,
      aguardandoDesde: c.aguardando_desde,
      ultima: ultimaPor.get(c.id) ?? null,
    }, agora, marcacoes))
  }
  return resultado
}

export async function responsavelEfetivo(db: Db, conversationId: string, agora: Date = new Date()) {
  return (await responsaveisEfetivos(db, [conversationId], agora)).get(conversationId) ?? null
}

/** GERENTE+ ativo? Lido do banco. */
async function podeSerResponsavel(db: Db, userId: string) {
  const u = await db.user.findUnique({ where: { id: userId }, select: { role: true, ativo: true } })
  return Boolean(u?.ativo && PAPEIS_RESPONSAVEL.includes(u.role))
}

/**
 * M3: quem responde primeiro assume. Chamar dentro da transação que detém a trava da conversa,
 * depois de gravar o envio aceito. Não troca um responsável que ainda vale.
 */
export async function assumirAoResponder(tx: Prisma.TransactionClient, conversationId: string, userId: string, agora = new Date()) {
  if (await responsavelEfetivo(tx, conversationId, agora)) return false
  if (!(await podeSerResponsavel(tx, userId))) return false
  await tx.waConversation.update({
    where: { id: conversationId },
    data: { responsavel_id: userId, responsavel_desde: agora },
  })
  return true
}

export type ErroResponsavel = 'NAO_ENCONTRADA' | 'JA_TEM_RESPONSAVEL' | 'SEM_PERMISSAO' | 'DESTINO_INVALIDO' | 'MESMO_RESPONSAVEL'
export type ResultadoResponsavel =
  | { ok: true; anteriorId: string | null; novoId: string }
  | { ok: false; erro: ErroResponsavel }

const ADMIN_OU_MAIS: readonly Role[] = ['ADMIN', 'SUPER_ADMIN']

/** Botão "Assumir" (M3): só quando ninguém responde pela conversa agora. */
export async function assumirConversa(db: PrismaClient, conversationId: string, autorId: string): Promise<ResultadoResponsavel> {
  return db.$transaction(async (tx) => {
    if (!(await travarConversa(tx, conversationId))) return { ok: false, erro: 'NAO_ENCONTRADA' as const }
    if (await responsavelEfetivo(tx, conversationId)) return { ok: false, erro: 'JA_TEM_RESPONSAVEL' as const }
    if (!(await podeSerResponsavel(tx, autorId))) return { ok: false, erro: 'SEM_PERMISSAO' as const }
    await tx.waConversation.update({
      where: { id: conversationId },
      data: { responsavel_id: autorId, responsavel_desde: new Date() },
    })
    await tx.log.create({
      data: { acao: 'WA_RESPONSAVEL_ASSUMIDO', detalhe: JSON.stringify({ conversaId: conversationId }), usuario_id: autorId },
    })
    return { ok: true as const, anteriorId: null, novoId: autorId }
  })
}

/**
 * Botão "Passar" (M4, M13e/R22): o responsável que vale agora, ou ADMIN+ a qualquer momento,
 * para outra pessoa GERENTE+ ativa. Registrado em `logs` na mesma transação (só ids).
 */
export async function passarConversa(
  db: PrismaClient,
  conversationId: string,
  autor: { id: string; role: Role },
  destinoId: string,
): Promise<ResultadoResponsavel> {
  return db.$transaction(async (tx) => {
    if (!(await travarConversa(tx, conversationId))) return { ok: false, erro: 'NAO_ENCONTRADA' as const }
    const atual = await responsavelEfetivo(tx, conversationId)
    const porAdmin = ADMIN_OU_MAIS.includes(autor.role)
    if (atual?.id !== autor.id && !porAdmin) return { ok: false, erro: 'SEM_PERMISSAO' as const }
    if (atual?.id === destinoId) return { ok: false, erro: 'MESMO_RESPONSAVEL' as const }
    if (!(await podeSerResponsavel(tx, destinoId))) return { ok: false, erro: 'DESTINO_INVALIDO' as const }
    await tx.waConversation.update({
      where: { id: conversationId },
      data: { responsavel_id: destinoId, responsavel_desde: new Date() },
    })
    await tx.log.create({
      data: {
        acao: 'WA_RESPONSAVEL_PASSADO',
        detalhe: JSON.stringify({ conversaId: conversationId, de: atual?.id ?? null, para: destinoId, porAdmin: atual?.id !== autor.id }),
        usuario_id: autor.id,
      },
    })
    return { ok: true as const, anteriorId: atual?.id ?? null, novoId: destinoId }
  })
}
