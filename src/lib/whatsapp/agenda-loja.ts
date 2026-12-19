// Agenda da loja para a IA: horário semanal, feriados e marcações da equipe.
// Puro (sem servidor/banco). Todo cálculo de dia/hora é no fuso de Recife.
//
// SEGURANÇA (repositório público): o horário habitual de domingo NUNCA fica no
// código. Ele vem da variável de ambiente LOJA_HORARIO_DOMINGO (Vercel, sensível),
// no formato "Xh às Yh". Só a IA usa; não vai para menu, site nem LOJA.horario.
// Regras completas: docs/PLANO-CALENDARIO-LOJA.md.

const FUSO = 'America/Recife'

/** Dia marcado pela equipe (Etapa 2 lê da tabela; na Etapa 1 a lista vem vazia). */
export type MarcacaoDia = {
  /** AAAA-MM-DD */
  data: string
  aberto: boolean
  /** "9h", "12h30"... Se faltar, vale o horário normal do dia. */
  abre?: string | null
  fecha?: string | null
}

type StatusDia =
  | { tipo: 'aberto_confirmado'; abre: string | null; fecha: string | null; texto: string }
  | { tipo: 'fechado_confirmado' }
  | { tipo: 'feriado_fechado'; nome: string }
  | { tipo: 'domingo_sem_marcacao'; habitual: string | null } // habitual: só para os lembretes da equipe
  | { tipo: 'normal'; abre: string; fecha: string }

// Seg–sex 9h–17h, sáb 9h–16h (índice = dia da semana, 0 = domingo). Domingo fica de fora de propósito.
const HORARIO_SEMANA: Record<number, { abre: string; fecha: string } | undefined> = {
  1: { abre: '9h', fecha: '17h' },
  2: { abre: '9h', fecha: '17h' },
  3: { abre: '9h', fecha: '17h' },
  4: { abre: '9h', fecha: '17h' },
  5: { abre: '9h', fecha: '17h' },
  6: { abre: '9h', fecha: '16h' },
}

const DIAS_SEMANA = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado']

// ─── Datas (AAAA-MM-DD) ─────────────────────────────────────────────────────
const pad = (n: number) => String(n).padStart(2, '0')

function isoDe(ano: number, mes: number, dia: number): string {
  return `${ano}-${pad(mes)}-${pad(dia)}`
}

function paraUTC(iso: string): Date {
  const [a, m, d] = iso.split('-').map(Number)
  return new Date(Date.UTC(a, m - 1, d))
}

function deUTC(d: Date): string {
  return isoDe(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate())
}

export function somarDias(iso: string, n: number): string {
  const d = paraUTC(iso)
  d.setUTCDate(d.getUTCDate() + n)
  return deUTC(d)
}

export function diaDaSemana(iso: string): number {
  return paraUTC(iso).getUTCDay()
}

/** Dia (AAAA-MM-DD) e hora/minuto de Recife para um instante. */
export function agoraEmRecife(now: Date): { iso: string; hora: number; minuto: number } {
  const partes = new Intl.DateTimeFormat('en-CA', {
    timeZone: FUSO,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now)
  const v = (tipo: string) => Number(partes.find((p) => p.type === tipo)?.value)
  return { iso: isoDe(v('year'), v('month'), v('day')), hora: v('hour'), minuto: v('minute') }
}

function ddmm(iso: string): string {
  return `${iso.slice(8, 10)}/${iso.slice(5, 7)}`
}

// ─── Feriados ───────────────────────────────────────────────────────────────
/** Domingo de Páscoa (algoritmo de Meeus/Jones/Butcher), como AAAA-MM-DD. */
export function pascoa(ano: number): string {
  const a = ano % 19
  const b = Math.floor(ano / 100)
  const c = ano % 100
  const d = Math.floor(b / 4)
  const e = b % 4
  const f = Math.floor((b + 8) / 25)
  const g = Math.floor((b - f + 1) / 3)
  const h = (19 * a + b - d - g + 15) % 30
  const i = Math.floor(c / 4)
  const k = c % 4
  const l = (32 + 2 * e + 2 * i - h - k) % 7
  const m = Math.floor((a + 11 * h + 22 * l) / 451)
  const mes = Math.floor((h + l - 7 * m + 114) / 31)
  const dia = ((h + l - 7 * m + 114) % 31) + 1
  return isoDe(ano, mes, dia)
}

// Fixos: nacionais + municipais de Santa Rita (22/05 Santa Rita de Cássia; 08/12 N. Sra. da Conceição).
const FERIADOS_FIXOS: { mmdd: string; nome: string }[] = [
  { mmdd: '01-01', nome: 'Confraternização Universal' },
  { mmdd: '04-21', nome: 'Tiradentes' },
  { mmdd: '05-01', nome: 'Dia do Trabalho' },
  { mmdd: '05-22', nome: 'Santa Rita de Cássia (feriado municipal)' },
  { mmdd: '09-07', nome: 'Independência do Brasil' },
  { mmdd: '10-12', nome: 'Nossa Senhora Aparecida' },
  { mmdd: '11-02', nome: 'Finados' },
  { mmdd: '11-15', nome: 'Proclamação da República' },
  { mmdd: '11-20', nome: 'Consciência Negra' },
  { mmdd: '12-08', nome: 'Nossa Senhora da Conceição (feriado municipal)' },
  { mmdd: '12-25', nome: 'Natal' },
]

const cacheFeriados = new Map<number, Map<string, string>>()

/** Feriados do ano: data (AAAA-MM-DD) → nome. */
export function feriadosDoAno(ano: number): Map<string, string> {
  const guardado = cacheFeriados.get(ano)
  if (guardado) return guardado
  const mapa = new Map<string, string>()
  for (const f of FERIADOS_FIXOS) mapa.set(`${ano}-${f.mmdd}`, f.nome)
  const p = pascoa(ano)
  mapa.set(somarDias(p, -48), 'Carnaval (segunda-feira)')
  mapa.set(somarDias(p, -47), 'Carnaval (terça-feira)')
  mapa.set(somarDias(p, -2), 'Sexta-feira Santa')
  mapa.set(somarDias(p, 60), 'Corpus Christi')
  cacheFeriados.set(ano, mapa)
  return mapa
}

export function nomeDoFeriado(iso: string): string | null {
  return feriadosDoAno(Number(iso.slice(0, 4))).get(iso) ?? null
}

// ─── Horário de domingo (só por variável de ambiente) ───────────────────────
/** Ex.: "Xh às Yh". Lida a cada chamada; null se faltar ou não parecer um horário. */
export function horarioHabitualDomingo(): string | null {
  const bruto = process.env.LOJA_HORARIO_DOMINGO
  if (!bruto) return null
  const limpo = bruto.replace(/[\r\n"`]/g, ' ').trim()
  if (!limpo || limpo.length > 40 || !/\d/.test(limpo)) return null
  return limpo
}

// ─── Status de um dia ───────────────────────────────────────────────────────
function statusDoDia(iso: string, marcacoes: MarcacaoDia[]): StatusDia {
  const dow = diaDaSemana(iso)
  const marcado = marcacoes.find((m) => m.data === iso)
  if (marcado) {
    if (!marcado.aberto) return { tipo: 'fechado_confirmado' }
    const base = HORARIO_SEMANA[dow]
    const abre = marcado.abre || base?.abre || null
    const fecha = marcado.fecha || base?.fecha || null
    if (abre && fecha) return { tipo: 'aberto_confirmado', abre, fecha, texto: `das ${abre} às ${fecha}` }
    // Domingo/feriado marcado aberto sem horário completo: usa o habitual se existir.
    const habitual = dow === 0 ? horarioHabitualDomingo() : null
    return {
      tipo: 'aberto_confirmado',
      abre,
      fecha,
      texto: habitual ? `das ${habitual}` : '(horário não informado: só a equipe diz o horário)',
    }
  }
  const feriado = nomeDoFeriado(iso)
  if (feriado) return { tipo: 'feriado_fechado', nome: feriado }
  if (dow === 0) return { tipo: 'domingo_sem_marcacao', habitual: horarioHabitualDomingo() }
  const h = HORARIO_SEMANA[dow]!
  return { tipo: 'normal', abre: h.abre, fecha: h.fecha }
}

/**
 * Próximo dia de funcionamento depois de `iso`: só segunda a sábado, sem feriado e sem
 * marcação de fechado. Domingo nunca entra (discrição). Null se não achar em 14 dias.
 */
export function proximoDiaDeFuncionamento(
  iso: string,
  marcacoes: MarcacaoDia[] = [],
): { iso: string; abre: string } | null {
  for (let i = 1; i <= 14; i++) {
    const dia = somarDias(iso, i)
    if (diaDaSemana(dia) === 0) continue
    const s = statusDoDia(dia, marcacoes)
    if (s.tipo === 'normal') return { iso: dia, abre: s.abre }
    if (s.tipo === 'aberto_confirmado' && s.abre) return { iso: dia, abre: s.abre }
  }
  return null
}

function descreverVolta(iso: string, marcacoes: MarcacaoDia[]): string {
  const prox = proximoDiaDeFuncionamento(iso, marcacoes)
  if (!prox) return 'sem data de volta: só a equipe responde'
  return `volta ${DIAS_SEMANA[diaDaSemana(prox.iso)]} ${ddmm(prox.iso)} às ${prox.abre}`
}

function linhaDoDia(iso: string, marcacoes: MarcacaoDia[]): string {
  const s = statusDoDia(iso, marcacoes)
  switch (s.tipo) {
    case 'aberto_confirmado':
      return `ABERTO ${s.texto} (confirmado pela equipe: responda com certeza)`
    case 'fechado_confirmado':
      return `FECHADO (confirmado pela equipe: responda com certeza; ${descreverVolta(iso, marcacoes)})`
    case 'feriado_fechado':
      return `FECHADO, feriado: ${s.nome} (${descreverVolta(iso, marcacoes)})`
    case 'domingo_sem_marcacao':
      // M15b: sem marcação, só uma pessoa responde. O horário habitual não vai para a IA.
      return 'SEM CONFIRMAÇÃO: só a equipe responde sobre este dia. Nunca diga que a loja abre, fecha ou em que horário'
    case 'normal':
      return `aberto das ${s.abre} às ${s.fecha}`
  }
}

// ─── Etapa 2: o que a equipe ainda precisa marcar ───────────────────────────
/** "09:00" → "9h", "12:30" → "12h30" (formato que a agenda da IA usa). */
export function hhmmParaTexto(hhmm: string): string {
  const [h, m] = hhmm.split(':').map(Number)
  return m ? `${h}h${pad(m)}` : `${h}h`
}

/** Domingo e feriado não têm horário normal: marcar "aberto" exige abre e fecha. */
export function exigeHorarioCompleto(iso: string): boolean {
  return diaDaSemana(iso) === 0 || nomeDoFeriado(iso) !== null
}

export type DiaPendente = { data: string; tipo: 'domingo' | 'feriado'; nome: string | null }

/**
 * Domingos e feriados sem marcação nos próximos `antecedencia` dias (a partir de amanhã, em Recife).
 * Serve ao cartão do /hoje (2 dias), ao lembrete e à tela de dias (60 dias).
 * Feriado que cai no domingo conta como feriado.
 */
export function diasPendentesDeMarcacao(
  now: Date,
  marcacoes: { data: string }[],
  antecedencia = 2,
): DiaPendente[] {
  const hoje = agoraEmRecife(now).iso
  const marcados = new Set(marcacoes.map((m) => m.data))
  const pendentes: DiaPendente[] = []
  for (let i = 1; i <= antecedencia; i++) {
    const iso = somarDias(hoje, i)
    if (marcados.has(iso)) continue
    const nome = nomeDoFeriado(iso)
    if (nome) pendentes.push({ data: iso, tipo: 'feriado', nome })
    else if (diaDaSemana(iso) === 0) pendentes.push({ data: iso, tipo: 'domingo', nome: null })
  }
  return pendentes
}

/**
 * Quais pendências já devem virar lembrete no celular hoje (C2: "no sábado"). Vale a véspera; o dia
 * seguinte a um domingo também entra (feriado na segunda avisa no sábado). Sexta não adianta o domingo.
 * O cartão do /hoje continua olhando 2 dias.
 */
export function diasParaLembrar(now: Date, pendentes: DiaPendente[]): DiaPendente[] {
  const hoje = agoraEmRecife(now).iso
  const amanha = somarDias(hoje, 1)
  return pendentes.filter((p) => p.data === amanha || (diaDaSemana(amanha) === 0 && p.data === somarDias(hoje, 2)))
}

/** Rótulo curto do dia da semana ("domingo", "terça-feira") para telas e avisos. */
export function nomeDoDiaDaSemana(iso: string): string {
  return DIAS_SEMANA[diaDaSemana(iso)]
}

/** Linhas prontas da agenda: hoje + próximos dias (padrão 10 dias contando hoje). */
export function agendaDosProximosDias(now: Date, marcacoes: MarcacaoDia[] = [], dias = 10): string[] {
  const hoje = agoraEmRecife(now).iso
  const linhas: string[] = []
  for (let i = 0; i < dias; i++) {
    const iso = somarDias(hoje, i)
    const rotulo = i === 0 ? 'hoje, ' : i === 1 ? 'amanhã, ' : ''
    linhas.push(`- ${rotulo}${DIAS_SEMANA[diaDaSemana(iso)]} ${ddmm(iso)}: ${linhaDoDia(iso, marcacoes)}`)
  }
  return linhas
}

// ─── Expediente em instantes (T-R2.5; responsável R16 e avisos da entrega B) ─────

/** "9h", "12h30" → minutos do dia. Formato desconhecido = null (o dia não conta). */
function minutosDoTexto(texto: string | null | undefined): number | null {
  const m = texto?.trim().match(/^(\d{1,2})h(\d{2})?$/)
  if (!m) return null
  const h = Number(m[1])
  const min = Number(m[2] ?? 0)
  return h <= 23 && min <= 59 ? h * 60 + min : null
}

/**
 * Janela de funcionamento do dia em minutos de Recife. Null = o dia não tem expediente certo:
 * domingo ou feriado sem marcação, marcado fechado, ou aberto sem abre e fecha.
 */
export function janelaDoDia(iso: string, marcacoes: MarcacaoDia[] = []): { abre: number; fecha: number } | null {
  const s = statusDoDia(iso, marcacoes)
  if (s.tipo !== 'normal' && s.tipo !== 'aberto_confirmado') return null
  const abre = minutosDoTexto(s.abre)
  const fecha = minutosDoTexto(s.fecha)
  return abre !== null && fecha !== null && abre < fecha ? { abre, fecha } : null
}

/** Instante de um horário de Recife (dia AAAA-MM-DD + minutos), sem fixar o fuso no código. */
export function instanteEmRecife(iso: string, minutos: number): Date {
  const [a, m, d] = iso.split('-').map(Number)
  const alvo = Date.UTC(a, m - 1, d, 0, minutos)
  let instante = alvo
  for (let i = 0; i < 3; i++) {
    const r = agoraEmRecife(new Date(instante))
    const [ra, rm, rd] = r.iso.split('-').map(Number)
    const visto = Date.UTC(ra, rm - 1, rd, r.hora, r.minuto)
    if (visto === alvo) break
    instante += alvo - visto
  }
  return new Date(instante)
}

/** A loja está no horário de funcionamento agora? */
export function abertaAgora(now: Date, marcacoes: MarcacaoDia[] = []): boolean {
  const { iso, hora, minuto } = agoraEmRecife(now)
  const janela = janelaDoDia(iso, marcacoes)
  const agora = hora * 60 + minuto
  return Boolean(janela && agora >= janela.abre && agora < janela.fecha)
}

/** Frase para a IA não dizer "hoje abrimos" depois de fechar. Vazia em dia sem expediente certo (a agenda explica). */
export function situacaoAgora(now: Date, marcacoes: MarcacaoDia[] = []): string {
  const { iso, hora, minuto } = agoraEmRecife(now)
  const janela = janelaDoDia(iso, marcacoes)
  if (!janela) return ''
  const agora = hora * 60 + minuto
  const texto = (min: number) => hhmmParaTexto(`${Math.floor(min / 60)}:${min % 60}`)
  if (agora < janela.abre) return ` AGORA a loja ainda não abriu: hoje abre às ${texto(janela.abre)} e fecha às ${texto(janela.fecha)}.`
  if (agora < janela.fecha) return ` AGORA a loja está aberta e fecha às ${texto(janela.fecha)}.`
  return ` AGORA a loja já fechou: hoje fechou às ${texto(janela.fecha)} e ${descreverVolta(iso, marcacoes)}.`
}

/**
 * Próxima abertura a partir de agora, contando hoje (madrugada de segunda = segunda 9h).
 * Se já está aberta, devolve a abertura de hoje. Null se não achar em 14 dias.
 */
export function proximaAbertura(now: Date, marcacoes: MarcacaoDia[] = []): Date | null {
  const hoje = agoraEmRecife(now).iso
  for (let i = 0; i <= 14; i++) {
    const iso = somarDias(hoje, i)
    const janela = janelaDoDia(iso, marcacoes)
    if (!janela) continue
    if (i > 0 || instanteEmRecife(iso, janela.fecha) > now) return instanteEmRecife(iso, janela.abre)
  }
  return null
}

/**
 * Houve um expediente inteiro (da abertura ao fechamento) entre `desde` e `ate`?
 * Dia sem expediente certo não conta (R16/M13d). Olha no máximo 60 dias depois de `desde`.
 */
export function houveExpedienteCompleto(desde: Date, ate: Date, marcacoes: MarcacaoDia[] = []): boolean {
  if (ate <= desde) return false
  const primeiro = agoraEmRecife(desde).iso
  const ultimo = agoraEmRecife(ate).iso
  for (let i = 0, iso = primeiro; i <= 60 && iso <= ultimo; i++, iso = somarDias(primeiro, i)) {
    const janela = janelaDoDia(iso, marcacoes)
    if (!janela) continue
    if (instanteEmRecife(iso, janela.abre) >= desde && instanteEmRecife(iso, janela.fecha) <= ate) return true
  }
  return false
}

// ─── Tempo de loja aberta para os lembretes da equipe (entrega B, M8) ───────

/** Plano B do domingo sem marcação quando LOJA_HORARIO_DOMINGO falta ou está malformada: horário de semana. */
const JANELA_DOMINGO_PADRAO = { abre: 9 * 60, fecha: 17 * 60 }

/** "Xh às Yh" → minutos do dia; fora desse formato = null. */
function janelaDoTextoHabitual(texto: string | null): { abre: number; fecha: number } | null {
  if (!texto) return null
  const [a, f, ...resto] = texto.split(/\s+às\s+/)
  if (resto.length || !a || !f) return null
  const abre = minutosDoTexto(a)
  const fecha = minutosDoTexto(f)
  return abre !== null && fecha !== null && abre < fecha ? { abre, fecha } : null
}

/**
 * Janela do dia SÓ para os lembretes da equipe: igual a `janelaDoDia`, mas domingo sem marcação conta
 * como aberto no horário habitual (M8, "melhor ser chato do que perder cliente"). Feriado, mesmo no
 * domingo, segue fechado sem marcação. Não altera `janelaDoDia` (R16 e M13d dependem dela).
 */
export function janelaParaLembretes(iso: string, marcacoes: MarcacaoDia[] = []): { abre: number; fecha: number } | null {
  const s = statusDoDia(iso, marcacoes)
  if (s.tipo === 'domingo_sem_marcacao') return janelaDoTextoHabitual(s.habitual) ?? JANELA_DOMINGO_PADRAO
  return janelaDoDia(iso, marcacoes)
}

/**
 * Expediente em andamento (janela dos lembretes) e o fechamento anterior: entre os dois a loja esteve
 * fechada. Null se a loja está fechada agora. Sem expediente anterior em 14 dias, conta os 14 dias.
 */
export function aberturaAtual(now: Date, marcacoes: MarcacaoDia[] = []): { abriu: Date; fechouAntes: Date } | null {
  const hoje = agoraEmRecife(now).iso
  const janela = janelaParaLembretes(hoje, marcacoes)
  if (!janela) return null
  const abriu = instanteEmRecife(hoje, janela.abre)
  if (now < abriu || now >= instanteEmRecife(hoje, janela.fecha)) return null
  for (let i = 1; i <= 14; i++) {
    const iso = somarDias(hoje, -i)
    const anterior = janelaParaLembretes(iso, marcacoes)
    if (anterior) return { abriu, fechouAntes: instanteEmRecife(iso, anterior.fecha) }
  }
  return { abriu, fechouAntes: instanteEmRecife(somarDias(hoje, -14), 0) }
}

/** Minutos de loja aberta entre dois instantes (janela dos lembretes). Olha no máximo 60 dias. */
export function minutosAbertosEntre(desde: Date, ate: Date, marcacoes: MarcacaoDia[] = []): number {
  if (ate <= desde) return 0
  const primeiro = agoraEmRecife(desde).iso
  const ultimo = agoraEmRecife(ate).iso
  let ms = 0
  for (let i = 0, iso = primeiro; i <= 60 && iso <= ultimo; i++, iso = somarDias(primeiro, i)) {
    const janela = janelaParaLembretes(iso, marcacoes)
    if (!janela) continue
    const ini = Math.max(desde.getTime(), instanteEmRecife(iso, janela.abre).getTime())
    const fim = Math.min(ate.getTime(), instanteEmRecife(iso, janela.fecha).getTime())
    if (fim > ini) ms += fim - ini
  }
  return ms / 60000
}
