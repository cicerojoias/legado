import { prisma } from '@/lib/prisma'
import { paraQr } from '@/lib/pix/balcao'
import { pendenciasDoBalcao } from '@/lib/pix/balcao-core'
import { CartaoPixBalcao } from './cartao-pix-balcao'

/** Em Hoje, para toda a equipe: QR ainda aberto (alguém fechou a tela) e o que precisa de conferência. */
export async function AvisoPixBalcao() {
  const agora = new Date()
  const pendencias = await pendenciasDoBalcao(prisma)
  return pendencias.map((c) => <CartaoPixBalcao key={`${c.id}-${c.estado}`} inicial={paraQr(c, agora)} />)
}
