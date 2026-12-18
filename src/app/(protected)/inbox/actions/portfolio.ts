'use server'

import { exigirGerente } from '@/lib/whatsapp/inbox-auth'
import { buscarPortfolio, type PecaPortfolio } from '@/lib/whatsapp/portfolio'

/** Peças do site para o botão Portfólio da conversa; null = sem permissão ou site indisponível. */
export async function listarPortfolioAction(): Promise<PecaPortfolio[] | null> {
  if (!(await exigirGerente())) return null
  try {
    return await buscarPortfolio()
  } catch (e) {
    console.error('[portfolio]', e instanceof Error ? e.message : e)
    return null
  }
}
