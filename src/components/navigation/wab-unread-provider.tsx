'use client'

import { createContext, useContext, type ReactNode } from 'react'
import { usePermissions } from '@/hooks/use-permissions'
import { useWabUnreadTotal, type WabUnreadCounts } from '@/hooks/use-wab-unread-total'

const WabUnreadContext = createContext<WabUnreadCounts | null>(null)

export function WabUnreadProvider({ children }: { children: ReactNode }) {
  const { isGerente } = usePermissions()
  const totais = useWabUnreadTotal(isGerente)

  return <WabUnreadContext.Provider value={totais}>{children}</WabUnreadContext.Provider>
}

export function useWabUnread() {
  return useContext(WabUnreadContext)
}
