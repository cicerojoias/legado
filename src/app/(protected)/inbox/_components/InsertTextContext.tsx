'use client'

import { createContext, useContext, useState, useCallback } from 'react'

interface InsertTextContextValue {
  orcamentoOpen: boolean
  setOrcamentoOpen: (open: boolean) => void
  pendingText: string | null
  requestInsert: (text: string) => void
  clearPendingText: () => void
}

const InsertTextContext = createContext<InsertTextContextValue>({
  orcamentoOpen: false,
  setOrcamentoOpen: () => {},
  pendingText: null,
  requestInsert: () => {},
  clearPendingText: () => {},
})

export function InsertTextProvider({ children }: { children: React.ReactNode }) {
  const [orcamentoOpen, setOrcamentoOpen] = useState(false)
  const [pendingText, setPendingText] = useState<string | null>(null)
  const requestInsert = useCallback((text: string) => setPendingText(text), [])
  const clearPendingText = useCallback(() => setPendingText(null), [])

  return (
    <InsertTextContext.Provider value={{ orcamentoOpen, setOrcamentoOpen, pendingText, requestInsert, clearPendingText }}>
      {children}
    </InsertTextContext.Provider>
  )
}

export const useInsertText = () => useContext(InsertTextContext)
