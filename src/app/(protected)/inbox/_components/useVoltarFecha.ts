'use client'

import { useEffect, useRef } from 'react'

/**
 * Botão voltar do Android fecha a folha de cima, sem sair da conversa. Cada camada aberta guarda uma entrada no
 * histórico; fechar pelo X devolve essa entrada, para o próximo "voltar" sair da conversa de uma vez.
 */

type Camada = { caminho: string; fechar: () => void }
const camadas: Camada[] = []
let devolver: Camada[] = [] // fechadas pela tela, com a entrada ainda no histórico
let retornosNossos = 0 // `popstate` causados por nós
let ouvindo = false

function aoVoltar() {
  if (retornosNossos > 0) { retornosNossos--; return }
  camadas.pop()?.fechar()
}

function abrirCamada(c: Camada) {
  if (!ouvindo) { ouvindo = true; window.addEventListener('popstate', aoVoltar) }
  // Fechou uma e abriu outra no mesmo toque: aproveita a entrada em vez de voltar e avançar.
  if (devolver.pop() === undefined) window.history.pushState({ camada: true }, '')
  camadas.push(c)
}

function fecharCamada(c: Camada) {
  const i = camadas.indexOf(c)
  if (i < 0) return // o próprio voltar já fechou
  camadas.splice(i, 1)
  devolver.push(c)
  if (devolver.length > 1) return
  setTimeout(() => {
    // Foi para outra página com a folha aberta: voltar aqui desfaria a navegação.
    const n = devolver.filter((d) => d.caminho === window.location.pathname).length
    devolver = []
    if (n > 0) { retornosNossos++; window.history.go(-n) }
  }, 0)
}

export function useVoltarFecha(aberta: boolean, fechar: () => void) {
  const ref = useRef(fechar)
  useEffect(() => { ref.current = fechar })
  useEffect(() => {
    if (!aberta) return
    const camada: Camada = { caminho: window.location.pathname, fechar: () => ref.current() }
    abrirCamada(camada)
    return () => fecharCamada(camada)
  }, [aberta])
}

/** `history.length` conta entradas à frente: depois de abrir e fechar uma folha ele passa de 1 sem haver para onde voltar. */
export function temParaOndeVoltar(): boolean {
  const nav = (window as { navigation?: { canGoBack?: boolean } }).navigation
  return nav?.canGoBack ?? window.history.length > 1
}
