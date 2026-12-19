import { APIConnectionTimeoutError, APIError } from 'openai'
import type { PrismaClient } from '@prisma/client'
import { agoraEmRecife } from './agenda-loja'

/**
 * Teto mensal da IA (R3, T-R2.8). TODA chamada paga passa por `chamarComTeto`: reserva o custo máximo no banco
 * antes, acerta pelo custo real depois. Valores em micro-reais (1 real = 1.000.000); mês no fuso de Recife.
 * Queda no meio deixa a reserva presa até virar o mês: erra para o lado seguro.
 */
type Db = Pick<PrismaClient, '$queryRaw' | '$executeRaw' | 'waSettings' | 'waGastoIa'>

export const TETO_PADRAO_CENTAVOS = 4000
const MICRO_POR_CENTAVO = 10_000

// Dólar acima do câmbio de propósito: cobre variação e imposto. A fatura da OpenAI é que vale.
const DOLAR_EM_REAIS = 6
const microReais = (dolares: number) => Math.ceil(dolares * DOLAR_EM_REAIS * 1_000_000)

// gpt-6-luna, US$ por 1M de tokens (18/12/2026). Entrada fora do cache usa o preço de gravação, o mais alto.
const DOLAR_ENTRADA = 0.125 / 1_000_000
const DOLAR_ENTRADA_EM_CACHE = 0.01 / 1_000_000
const DOLAR_SAIDA = 0.5 / 1_000_000
// gpt-transcribe: US$0,0045 por minuto, cobrado pela duração.
const DOLAR_POR_SEGUNDO = 0.0045 / 60

type UsoDeTexto = {
  prompt_tokens: number
  completion_tokens: number
  prompt_tokens_details?: { cached_tokens?: number | null } | null
}

export function custoDeTexto(uso: UsoDeTexto): number {
  const emCache = uso.prompt_tokens_details?.cached_tokens ?? 0
  return microReais(
    (uso.prompt_tokens - emCache) * DOLAR_ENTRADA + emCache * DOLAR_ENTRADA_EM_CACHE + uso.completion_tokens * DOLAR_SAIDA,
  )
}

/** Custo máximo: em português são 3 a 4 letras por token; contar 2 bytes por token sobra com folga. */
export function custoMaximoDeTexto(textos: string[], maxSaida: number): number {
  const bytes = textos.reduce((soma, t) => soma + Buffer.byteLength(t), 0)
  return microReais(Math.ceil(bytes / 2) * DOLAR_ENTRADA + maxSaida * DOLAR_SAIDA)
}

export function custoDeAudio(segundos: number): number {
  return microReais(segundos * DOLAR_POR_SEGUNDO)
}

const FOLGA_AUDIO_S = 5

/**
 * Duração estimada para cima. OGG Opus (áudio do WhatsApp) traz a posição final na última página, a 48 kHz;
 * o tamanho serve de piso contra cabeçalho errado. Outros formatos (arquivo encaminhado): supõe 32 kbps;
 * o acerto usa a duração que a OpenAI informar.
 */
export function segundosEstimadosDoAudio(audio: Buffer): number {
  if (audio.subarray(0, 4).toString('latin1') === 'OggS' && audio.subarray(0, 100).includes('OpusHead')) {
    const ultima = audio.lastIndexOf('OggS')
    if (ultima >= 0 && ultima + 14 <= audio.length) {
      const segundos = Number(audio.readBigInt64LE(ultima + 6)) / 48_000
      if (segundos > 0) return Math.max(segundos, audio.length / 8_000) + FOLGA_AUDIO_S
    }
  }
  return audio.length / 4_000 + FOLGA_AUDIO_S
}

export function mesDeRecife(agora: Date): string {
  return agoraEmRecife(agora).iso.slice(0, 7)
}

export type Reserva = { mes: string; valor: number }

/** Uma única instrução: o banco trava a linha do mês e confere o teto, então chamadas simultâneas não passam dele. */
export async function reservarGasto(db: Db, valor: number, agora: Date): Promise<Reserva | null> {
  if (!Number.isSafeInteger(valor) || valor <= 0) throw new Error('Valor de reserva inválido')
  const mes = mesDeRecife(agora)
  const linhas = await db.$queryRaw<{ mes: string }[]>`
    WITH limite AS (
      SELECT COALESCE((SELECT teto_ia_centavos FROM public.wa_settings WHERE id = 'singleton'), ${TETO_PADRAO_CENTAVOS}::int)::bigint
        * ${MICRO_POR_CENTAVO}::bigint AS teto
    )
    INSERT INTO public.wa_gasto_ia AS g (mes, reservado_micro_reais, updated_at)
    SELECT ${mes}, ${valor}::int, ${agora} FROM limite WHERE ${valor}::bigint <= teto
    ON CONFLICT (mes) DO UPDATE
      SET reservado_micro_reais = g.reservado_micro_reais + EXCLUDED.reservado_micro_reais, updated_at = EXCLUDED.updated_at
      WHERE g.reservado_micro_reais::bigint + g.gasto_micro_reais + EXCLUDED.reservado_micro_reais <= (SELECT teto FROM limite)
    RETURNING mes`
  return linhas.length > 0 ? { mes, valor } : null
}

/** Troca a reserva pelo custo real, no mês em que foi reservada. Custo 0 = só devolve. */
export async function acertarGasto(db: Db, reserva: Reserva, custo: number): Promise<void> {
  await db.$executeRaw`
    UPDATE public.wa_gasto_ia
    SET reservado_micro_reais = GREATEST(0, reservado_micro_reais - ${reserva.valor}::int),
        gasto_micro_reais = gasto_micro_reais + ${custo}::int,
        updated_at = NOW()
    WHERE mes = ${reserva.mes}`
}

/** Resposta de erro da OpenAI não é cobrada. Sem resposta (demora, conexão caída) não dá para saber: conta como gasta. */
const recusadaPelaOpenAI = (err: unknown) => err instanceof APIError && typeof err.status === 'number'

function valeTentarDeNovo(err: unknown): boolean {
  if (!(err instanceof APIError) || err instanceof APIConnectionTimeoutError) return false
  if (err.code === 'insufficient_quota') return false
  return err.status === undefined || err.status === 429 || err.status >= 500
}

export type ResultadoComTeto<T> = { ok: true; resultado: T; custo: number } | { ok: false }

/** `ok: false` = não coube no teto e nada foi chamado. Erro da OpenAI é lançado, já com o gasto acertado. */
export async function chamarComTeto<T>(
  db: Db,
  { maximo, tentativas = 1, chamar, custo }: {
    maximo: number
    tentativas?: number
    chamar: () => Promise<T>
    /** Custo real pela resposta; undefined = a resposta não informou, vale o máximo. */
    custo: (resultado: T) => number | undefined
  },
): Promise<ResultadoComTeto<T>> {
  for (let tentativa = 1; ; tentativa++) {
    const reserva = await reservarGasto(db, maximo, new Date())
    if (!reserva) return { ok: false }
    // Falha ao acertar não derruba a resposta já paga: a reserva continua contando no teto.
    const acertar = (valor: number) => acertarGasto(db, reserva, valor).catch((err) => {
      console.error('[ia-gasto] falha ao acertar a reserva:', err instanceof Error ? err.message : 'desconhecida')
    })

    let resultado: T
    try {
      resultado = await chamar()
    } catch (err) {
      await acertar(recusadaPelaOpenAI(err) ? 0 : maximo)
      if (tentativa >= tentativas || !valeTentarDeNovo(err)) throw err
      await new Promise((r) => setTimeout(r, 1_000 * tentativa))
      continue
    }
    const real = custo(resultado) ?? maximo
    await acertar(real)
    return { ok: true, resultado, custo: real }
  }
}

/** Sobra que já não paga com folga uma chamada comum: abaixo disso a IA está, na prática, parada. */
const SOBRA_MINIMA = 5 * MICRO_POR_CENTAVO

export type SituacaoDoGasto = { mes: string; usadoCentavos: number; tetoCentavos: number; nivel: 'normal' | 'oitenta' | 'teto' }

/** Gasto mais reservas em andamento: é esse total que a trava compara com o teto. */
export async function situacaoDoGasto(db: Db, agora: Date): Promise<SituacaoDoGasto> {
  const mes = mesDeRecife(agora)
  const [linha, ajustes] = await Promise.all([
    db.waGastoIa.findUnique({ where: { mes } }),
    db.waSettings.findUnique({ where: { id: 'singleton' }, select: { teto_ia_centavos: true } }),
  ])
  const tetoCentavos = ajustes?.teto_ia_centavos ?? TETO_PADRAO_CENTAVOS
  const teto = tetoCentavos * MICRO_POR_CENTAVO
  const usado = (linha?.gasto_micro_reais ?? 0) + (linha?.reservado_micro_reais ?? 0)
  return {
    mes,
    usadoCentavos: Math.ceil(usado / MICRO_POR_CENTAVO),
    tetoCentavos,
    nivel: teto - usado < SOBRA_MINIMA ? 'teto' : usado >= teto * 0.8 ? 'oitenta' : 'normal',
  }
}
