// Sem servidor nem banco: usado pela tela e pelas ações.
export const PRAZOS_DE_SILENCIO = {
  '8h': { rotulo: '8 horas', ms: 8 * 60 * 60 * 1000 },
  '1sem': { rotulo: '1 semana', ms: 7 * 24 * 60 * 60 * 1000 },
  sempre: { rotulo: 'Sempre', ms: null },
} as const

export type PrazoDeSilencio = keyof typeof PRAZOS_DE_SILENCIO
