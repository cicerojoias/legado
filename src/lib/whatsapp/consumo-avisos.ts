import type { PrismaClient, Role } from '@prisma/client'
import { instanteEmRecife } from './agenda-loja'
import { concluirAviso, liberarAviso, reservarAviso, type EnviarPush } from './avisos'
import { mesDeRecife, situacaoDoGasto } from './ia-gasto'

/**
 * Avisos de consumo do mês, uma vez cada: IA a 80% e no teto para ADMIN+ (R3, R14); mensagens pela Meta a 800
 * só para o SUPER_ADMIN (decisão 4). Rodam na tarefa de 1 min, com a reserva de `wa_avisos`.
 */
export const META_GRATIS_POR_MES = 1000
export const META_AVISO = 800

/** Envios aceitos pela Meta no mês de Recife. Aproximado: conversa limpa ou excluída sai da conta. */
export function contarEnviadasNoMes(db: Pick<PrismaClient, 'waMessage'>, agora: Date): Promise<number> {
  return db.waMessage.count({
    where: {
      direction: 'outbound',
      timestamp: { gte: instanteEmRecife(`${mesDeRecife(agora)}-01`, 0) },
      wa_message_id: { not: null },
      status: { notIn: ['pending', 'failed'] },
    },
  })
}

const reais = (centavos: number) => (centavos / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })

type Aviso = { chave: string; papeis: Role[]; title: string; body: string; url: string }

async function avisar(db: PrismaClient, agora: Date, enviar: EnviarPush, aviso: Aviso): Promise<number> {
  if (!(await reservarAviso(db, { chave: aviso.chave, tipo: 'consumo', conversaId: null, agora }))) return 0
  const aparelhos = await db.waPushSubscription.findMany({
    where: { user: { ativo: true, role: { in: aviso.papeis } } },
    select: { endpoint: true, p256dh: true, auth: true },
  })
  const payload = {
    type: 'wa-consumo', chave: aviso.chave, title: aviso.title, body: aviso.body, url: aviso.url,
    icon: '/icon-192.png', badge: '/notification-badge-v2.png',
  }
  const envios = await Promise.allSettled(aparelhos.map((a) => enviar(a, payload)))
  const chegou = envios.filter((e) => e.status === 'fulfilled').length
  // Nada entregue: libera para o próximo minuto tentar de novo (T-R2.10).
  if (chegou === 0) await liberarAviso(db, aviso.chave)
  else await concluirAviso(db, aviso.chave, chegou, agora)
  return chegou
}

export async function processarAvisosDeConsumo(db: PrismaClient, agora: Date, enviar: EnviarPush) {
  const gasto = await situacaoDoGasto(db, agora)
  let ia = 0
  if (gasto.nivel === 'teto') {
    ia = await avisar(db, agora, enviar, {
      chave: `consumo:ia-teto:${gasto.mes}`, papeis: ['ADMIN', 'SUPER_ADMIN'], url: '/inbox',
      title: 'A IA chegou ao limite do mês',
      body: `Usou os ${reais(gasto.tetoCentavos)} do mês. Assistente e texto dos áudios voltam no dia 1º. Mensagens e avisos seguem normais.`,
    })
  } else if (gasto.nivel === 'oitenta') {
    ia = await avisar(db, agora, enviar, {
      chave: `consumo:ia-80:${gasto.mes}`, papeis: ['ADMIN', 'SUPER_ADMIN'], url: '/inbox',
      title: 'IA: mais de 80% do limite do mês',
      body: `Já usou ${reais(gasto.usadoCentavos)} de ${reais(gasto.tetoCentavos)}. No limite, a IA para até o dia 1º.`,
    })
  }

  const enviadas = await contarEnviadasNoMes(db, agora)
  const meta = enviadas < META_AVISO ? 0 : await avisar(db, agora, enviar, {
    chave: `consumo:meta-800:${gasto.mes}`, papeis: ['SUPER_ADMIN'], url: '/perfil',
    title: 'WhatsApp: perto do limite grátis do mês',
    body: `A loja já enviou cerca de ${enviadas} de ${META_GRATIS_POR_MES} mensagens. Acima disso a Meta cobra.`,
  })
  return { ia, meta }
}
