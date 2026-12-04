export const WAB_RETOMADA = 'wab-retomada'

/** Agrupa os sinais que chegam juntos ao voltar para a janela ou à rede. */
export function observarRetomada(recarregar: () => void) {
  let timer: ReturnType<typeof setTimeout> | undefined
  let encerrado = false

  function agendar() {
    clearTimeout(timer)
    if (encerrado || document.visibilityState !== 'visible' || !navigator.onLine) return
    timer = setTimeout(() => {
      if (document.visibilityState === 'visible' && navigator.onLine) recarregar()
    }, 150)
  }

  document.addEventListener('visibilitychange', agendar)
  window.addEventListener('focus', agendar)
  window.addEventListener('pageshow', agendar)
  window.addEventListener('online', agendar)

  return {
    agendar,
    parar() {
      encerrado = true
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', agendar)
      window.removeEventListener('focus', agendar)
      window.removeEventListener('pageshow', agendar)
      window.removeEventListener('online', agendar)
    },
  }
}

/** Quando chega um evento durante a consulta, a resposta pode ter ficado na ordem anterior. */
export function reconciliarAoRetomar<T>(
  consultar: (signal: AbortSignal) => Promise<T>,
  aplicar: (dados: T) => void,
  falhou?: (erro: unknown) => void,
) {
  let emCurso: AbortController | undefined
  let repetir = false
  let encerrada = false

  async function atualizar() {
    if (encerrada) return
    if (emCurso) {
      repetir = true
      return
    }

    const controller = new AbortController()
    emCurso = controller
    try {
      const dados = await consultar(controller.signal)
      if (!controller.signal.aborted && !repetir) aplicar(dados)
    } catch (erro) {
      if (!controller.signal.aborted) falhou?.(erro)
    } finally {
      emCurso = undefined
      if (repetir) {
        repetir = false
        void atualizar()
      }
    }
  }

  return {
    atualizar,
    mudouDuranteConsulta() {
      if (emCurso) repetir = true
    },
    parar() {
      encerrada = true
      emCurso?.abort()
    },
  }
}
