import type { Prisma, WaContact } from '@prisma/client'

/**
 * Acha ou cria o contato de uma mensagem recebida, pelo ID da Meta (BSUID) ou pelo telefone,
 * e guarda o que vier de novo. Roda dentro da transação da mensagem.
 *
 * - Só telefone: igual a antes.
 * - Só ID: usa o contato que já tem esse ID, ou cria um sem telefone.
 * - Os dois: completa o que falta no mesmo contato.
 * - ID e telefone em contatos diferentes: nada é juntado sozinho (ver `escolher`).
 */
export interface Identidade {
  telefone?: string
  metaUserId?: string
  /** Antes da troca de número ou de ID (mensagem `system`). */
  telefoneAnterior?: string
  metaUserIdAnterior?: string
  nome?: string
  username?: string
}

export async function acharOuCriarContato(tx: Prisma.TransactionClient, quem: Identidade): Promise<WaContact> {
  const contato = await acharEAtualizarContato(tx, quem)
  if (contato) return contato
  return tx.waContact.create({
    data: {
      phone: quem.telefone ?? null,
      wa_id: quem.telefone ?? null,
      meta_user_id: quem.metaUserId ?? null,
      username: quem.username ?? null,
      name: quem.nome ?? quem.telefone ?? null,
    },
  })
}

export async function acharEAtualizarContato(
  tx: Prisma.TransactionClient,
  quem: Identidade,
): Promise<WaContact | null> {
  // Só valores preenchidos: `undefined` num filtro do Prisma significa "sem filtro"
  const telefones = preenchidos(quem.telefone, quem.telefoneAnterior)
  const ids = preenchidos(quem.metaUserId, quem.metaUserIdAnterior)
  if (!telefones.length && !ids.length) throw new Error('Mensagem sem telefone e sem ID do remetente')

  // Duas primeiras mensagens do mesmo cliente ao mesmo tempo: a segunda espera e acha o contato.
  // Sempre na mesma ordem, para duas transações não travarem uma à outra.
  for (const chave of [...telefones.map((t) => `tel:${t}`), ...ids.map((i) => `id:${i}`)].sort()) {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${'wa-contato:' + chave}, 0))`
  }

  const achados = await tx.waContact.findMany({
    where: { OR: [{ phone: { in: telefones } }, { meta_user_id: { in: ids } }] },
  })
  const contato = escolher(achados, quem)
  if (!contato) return null

  const outros = achados.filter((c) => c.id !== contato.id)
  if (outros.length) console.warn('[contato] ID e telefone em contatos diferentes', { usado: contato.id, outros: outros.map((c) => c.id) })

  const data: Prisma.WaContactUpdateInput = {}
  if (quem.nome) data.name = quem.nome
  else if (quem.telefone && (!contato.name || contato.name === contato.phone)) data.name = quem.telefone
  if (quem.username) data.username = quem.username

  if (quem.telefone && contato.phone !== quem.telefone && !outros.some((c) => c.phone === quem.telefone)) {
    data.phone = quem.telefone
    data.wa_id = quem.telefone
  }
  if (quem.metaUserId && contato.meta_user_id !== quem.metaUserId) {
    const dono = outros.find((c) => c.meta_user_id === quem.metaUserId)
    // Só acontece na exceção de `escolher`, em que o dono tem telefone e segue alcançável
    if (dono) await tx.waContact.update({ where: { id: dono.id }, data: { meta_user_id: null } })
    data.meta_user_id = quem.metaUserId
  }

  return tx.waContact.update({ where: { id: contato.id }, data })
}

/**
 * O ID vale mais que o telefone: é o que continua chegando quando o telefone some.
 * Exceção: se o contato do ID tem OUTRO telefone e já existe contato com o telefone atual,
 * vale o do telefone atual, para a resposta não sair para o número antigo.
 */
function escolher(achados: WaContact[], quem: Identidade): WaContact | undefined {
  const comId = (id?: string) => (id ? achados.find((c) => c.meta_user_id === id) : undefined)
  const comTelefone = (tel?: string) => (tel ? achados.find((c) => c.phone === tel) : undefined)

  const porId = comId(quem.metaUserId)
  const porTelefone = comTelefone(quem.telefone)
  if (porId && porTelefone && porId.id !== porTelefone.id && porId.phone) return porTelefone
  return porId ?? porTelefone ?? comId(quem.metaUserIdAnterior) ?? comTelefone(quem.telefoneAnterior)
}

function preenchidos(...valores: Array<string | undefined>): string[] {
  return [...new Set(valores.filter((v): v is string => Boolean(v)))]
}
