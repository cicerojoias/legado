'use client'

import { createContext, useContext, useState, useCallback } from 'react'

/** Sugestão da IA colocada na caixa: entra abaixo do que a pessoa já escreveu e segue com o envio. */
export type SugestaoInserida = { id: string; cotacaoCentavos: number | null }

interface InsertTextContextValue {
  orcamentoOpen: boolean
  setOrcamentoOpen: (open: boolean) => void
  pendingText: string | null
  pendingSugestao: SugestaoInserida | null
  pendingJuntar: boolean
  /** Sugestão usada: o cartão dela fica escondido até a caixa ser esvaziada sem enviar. */
  sugestaoUsada: string | null
  soltarSugestao: () => void
  /** `juntar`: entra abaixo do que já está na caixa, em vez de substituir. */
  requestInsert: (text: string, sugestao?: SugestaoInserida, juntar?: boolean) => void
  clearPendingText: () => void
}

const InsertTextContext = createContext<InsertTextContextValue>({
  orcamentoOpen: false,
  setOrcamentoOpen: () => {},
  pendingText: null,
  pendingSugestao: null,
  pendingJuntar: false,
  sugestaoUsada: null,
  soltarSugestao: () => {},
  requestInsert: () => {},
  clearPendingText: () => {},
})

export function InsertTextProvider({ children }: { children: React.ReactNode }) {
  const [orcamentoOpen, setOrcamentoOpen] = useState(false)
  const [pendingText, setPendingText] = useState<string | null>(null)
  const [pendingSugestao, setPendingSugestao] = useState<SugestaoInserida | null>(null)
  const [sugestaoUsada, setSugestaoUsada] = useState<string | null>(null)
  const [pendingJuntar, setPendingJuntar] = useState(false)
  const requestInsert = useCallback((text: string, sugestao?: SugestaoInserida, juntar = false) => {
    setPendingText(text)
    setPendingSugestao(sugestao ?? null)
    setPendingJuntar(juntar)
    if (!juntar) setSugestaoUsada(sugestao?.id ?? null)
  }, [])
  const soltarSugestao = useCallback(() => setSugestaoUsada(null), [])
  const clearPendingText = useCallback(() => {
    setPendingText(null)
    setPendingSugestao(null)
  }, [])

  return (
    <InsertTextContext.Provider value={{ orcamentoOpen, setOrcamentoOpen, pendingText, pendingSugestao, pendingJuntar, sugestaoUsada, soltarSugestao, requestInsert, clearPendingText }}>
      {children}
    </InsertTextContext.Provider>
  )
}

export const useInsertText = () => useContext(InsertTextContext)
