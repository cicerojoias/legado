'use server'

import { z } from 'zod'
import { prisma } from '@/lib/prisma'
import { exigirGerente } from '@/lib/whatsapp/inbox-auth'
import { revalidatePath } from 'next/cache'

const SINGLETON_ID = 'singleton'

type SettingsResult =
  | { success: true }
  | { success: false; code: 'NAO_AUTORIZADO' | 'CAMPOS_INVALIDOS' | 'ERRO_INTERNO'; message?: string }


const WelcomeSchema = z.object({
  enabled: z.boolean(),
  message: z.string().max(1000).transform(v => v.trim()),
})

export async function saveWelcomeSettings(enabled: boolean, message: string): Promise<SettingsResult> {
  const admin = await exigirGerente()
  if (!admin) return { success: false, code: 'NAO_AUTORIZADO' }

  const parsed = WelcomeSchema.safeParse({ enabled, message })
  if (!parsed.success) return { success: false, code: 'CAMPOS_INVALIDOS' }

  // Toggle só pode ser ligado se houver mensagem preenchida
  if (parsed.data.enabled && !parsed.data.message) {
    return { success: false, code: 'CAMPOS_INVALIDOS', message: 'Preencha a mensagem antes de ativar.' }
  }

  try {
    await prisma.waSettings.upsert({
      where:  { id: SINGLETON_ID },
      create: { id: SINGLETON_ID, welcome_enabled: parsed.data.enabled, welcome_message: parsed.data.message || null },
      update: { welcome_enabled: parsed.data.enabled, welcome_message: parsed.data.message || null },
    })
    revalidatePath('/inbox', 'layout')
    return { success: true }
  } catch {
    return { success: false, code: 'ERRO_INTERNO' }
  }
}
