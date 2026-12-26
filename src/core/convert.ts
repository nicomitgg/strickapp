import {
  distribute,
  ratio,
  rowsForCm,
  scaleRows,
  scaleStitches,
  widthCm,
  type Gauge,
  type Repeat,
  type Shaping,
} from './gauge'
import type { Kind, NumberSpan, Parsed, Token } from './parser'

export interface Override {
  kind?: Kind
  /** Von Hand eingetragenes Ergebnis. */
  value?: number
  total?: boolean
}

export interface ConvertOptions {
  from: Gauge
  to: Gauge
  size: number
  repeat?: Repeat
  showRows?: boolean
  overrides?: Record<number, Override>
}

export interface Segment {
  text: string
  /** Originaltext der gewählten Größe, falls es eine Zahlenstelle ist. */
  original?: string
  token?: Token
  kind?: Kind
  changed?: boolean
  manual?: boolean
}

export interface Check {
  level: 'ok' | 'warn'
  text: string
}

export interface WidthRow {
  before: number
  after: number
  cmBefore: number
  cmAfter: number
  context: string
}

export interface Converted {
  segments: Segment[]
  checks: Check[]
  hints: string[]
  widths: WidthRow[]
  sizeTip?: string
}

export const formatNumber = (n: number, digits = 1) =>
  n.toLocaleString('de-DE', { maximumFractionDigits: digits, useGrouping: false })

const pick = (s: NumberSpan, size: number) => s.values[s.values.length > 1 ? size : 0]!
const pickLabel = (s: NumberSpan, size: number) => s.labels[s.labels.length > 1 ? size : 0]!

interface Work {
  token: Token
  kind: Kind
  before: number
  after: number
  total: boolean
  locked: boolean
  shaping?: Shaping
}

export function convert(text: string, parsed: Parsed, o: ConvertOptions): Converted {
  const r = ratio(o.from, o.to)
  const work: Work[] = parsed.tokens.map((token) => {
    const ov = o.overrides?.[token.id]
    const kind = ov?.kind ?? token.kind
    const total = ov?.total ?? token.total
    const before = pick(token, o.size)
    const locked = ov?.value !== undefined
    const w: Work = { token, kind, before, after: before, total, locked }
    if (kind === 'shaping' && token.shaping) {
      const every = pick(token.shaping.every, o.size)
      w.shaping = before > 0 ? distribute(before, every, token.shaping.unit, r, ov?.value) : undefined
      w.after = w.shaping?.times ?? before
    } else if (locked) w.after = ov!.value!
    // „0“ in einer Größenreihe heißt: in dieser Größe nicht arbeiten.
    else if (before === 0) w.after = 0
    else if (kind === 'stitches') w.after = scaleStitches(before, r.st, total ? o.repeat : undefined)
    else if (kind === 'times') w.after = Math.max(1, Math.round(before * r.st))
    else if (kind === 'rows') w.after = scaleRows(before, r.row)
    else if (kind === 'gaugeSt') w.after = o.to.stitches
    else if (kind === 'gaugeRow') w.after = o.to.rows || before
    return w
  })

  const checks = reconcile(text, work, o, r)
  for (const w of work) {
    if (w.shaping && w.token.shaping!.unit !== 'cm') {
      const { wanted, actual } = w.shaping
      if (Math.abs(actual - wanted) > Math.max(2, wanted * 0.12)) {
        const cm = (rows: number) => (o.to.rows ? ` (${formatNumber((rows / o.to.rows) * 10)} cm)` : '')
        checks.push({
          level: 'warn',
          text: `Die ${w.after} Zu-/Abnahmen brauchen ${Math.round(actual)} statt rechnerisch ${Math.round(wanted)} Reihen${cm(actual - wanted)}. Bitte die Länge prüfen.`,
        })
      }
    }
  }

  return {
    segments: render(text, work, o),
    checks,
    hints: hints(text, o),
    widths: work
      .filter((w) => w.kind === 'stitches' && w.total)
      .map((w) => ({
        before: w.before,
        after: w.after,
        cmBefore: widthCm(w.before, o.from),
        cmAfter: widthCm(w.after, o.to),
        context: contextOf(text, w.token),
      })),
    sizeTip: sizeTip(parsed, work, o),
  }
}

/** Kurze Bezeichnung für die Kontrolltabelle, z. B. „ÄRMEL: nach dem Abnehmen“. */
function contextOf(text: string, t: Token): string {
  const lines = text.slice(0, t.start).split('\n')
  const line = lines[lines.length - 1]!
  const heading = lines
    .slice(0, -1)
    .reverse()
    .find((l) => /^\s*\p{Lu}[^.\d]{2,40}:?\s*$/u.test(l) && (/:\s*$/.test(l) || l === l.toUpperCase()))
  const near = line.slice(-90) + text.slice(t.end, t.end + 40).split('\n')[0]
  let what = 'Maschen'
  if (/=\s*(?:\p{L}+\s+)?$/u.test(line)) {
    if (/abnehm|abnahm|abgenomm/i.test(line.slice(-90))) what = 'nach dem Abnehmen'
    else if (/zunehm|zunahm|zugenomm/i.test(line.slice(-90))) what = 'nach dem Zunehmen'
    else if (/abkett/i.test(line.slice(-90))) what = 'nach dem Abketten'
  } else if (/anschl|schlagen/i.test(near)) what = 'Anschlag'
  const place = heading?.replace(/\(.*?\)/g, '').replace(/:\s*$/, '').trim()
  return place ? `${place}: ${what}` : what
}

const MULTIPLIERS = [1, 2, 4, 8]

/**
 * Sucht im Original Rechnungen wie „180 − 24 = 156“ und sorgt dafür, dass sie
 * auch nach dem Runden aufgehen: Die Zu-/Abnahme gleicht den Rundungsfehler aus.
 */
function reconcile(text: string, work: Work[], o: ConvertOptions, r: { st: number; row: number }): Check[] {
  const checks: Check[] = []
  const totals: Work[] = []
  let changes: Work[] = []

  for (const w of work) {
    if (!w.total || w.kind !== 'stitches') {
      if (w.token.countsStitches || w.kind === 'stitches' || w.kind === 'times' || w.kind === 'shaping') changes.push(w)
      continue
    }
    const isResult = /=\s*(?:insgesamt\s+|total\s+|noch\s+)?$/.test(text.slice(Math.max(0, w.token.start - 14), w.token.start))
    if (isResult && totals.length && changes.length) {
      const hit = findSum(totals, changes, w)
      if (hit) {
        const { from, change, m, sign } = hit
        const adjustable = !change.locked && (change.kind === 'stitches' || change.kind === 'shaping' || change.kind === 'times')
        if (adjustable) {
          const diff = sign * (w.after - from.after)
          change.after = Math.max(change.kind === 'stitches' ? 0 : 1, Math.round(diff / m))
          if (change.kind === 'shaping') {
            const s = change.token.shaping!
            change.shaping = distribute(change.before, pick(s.every, o.size), s.unit, r, change.after)
          }
        }
        const result = from.after + sign * m * change.after
        if (!w.locked) w.after = result
        const op = sign > 0 ? '+' : '−'
        const amount = m > 1 ? `${m} × ${change.after}` : `${change.after}`
        const line = `${from.after} ${op} ${amount} = ${result} Maschen`
        checks.push(
          result === w.after
            ? { level: 'ok', text: `${line} geht auf.` }
            : { level: 'warn', text: `${line}, eingetragen sind aber ${w.after}.` },
        )
      } else {
        checks.push({
          level: 'warn',
          text: `„= ${w.before} Maschen“ (neu: ${w.after}) ließ sich im Original nicht nachrechnen. Bitte die Zu- oder Abnahmen davor prüfen.`,
        })
      }
    }
    totals.push(w)
    changes = []
  }
  const { multiple = 1, extra = 0 } = o.repeat ?? {}
  if (multiple > 1)
    for (const w of totals) {
      const off = (((w.after - extra) % multiple) + multiple) % multiple
      if (off) {
        checks.push({
          level: 'warn',
          text: `${w.after} Maschen (${contextOf(text, w.token)}) sind kein Vielfaches von ${multiple}${extra ? ` plus ${extra}` : ''}. Falls dort das Muster beginnt, passe die Zahl an.`,
        })
      }
    }
  return checks
}

function findSum(totals: Work[], changes: Work[], w: Work) {
  for (const from of totals.slice(-6).reverse()) {
    const sign = w.before >= from.before ? 1 : -1
    const diff = Math.abs(w.before - from.before)
    if (!diff) continue
    for (const m of MULTIPLIERS) {
      const change = [...changes].reverse().find((c) => c.before * m === diff)
      if (change) return { from, change, m, sign }
    }
  }
  return undefined
}

function render(text: string, work: Work[], o: ConvertOptions): Segment[] {
  const out: Segment[] = []
  let pos = 0
  for (const w of work) {
    const t = w.token
    if (t.start > pos) out.push({ text: text.slice(pos, t.start) })
    const original = t.shaping ? shapingOriginal(text, t, o.size) : pickLabel(t, o.size)
    let next = original
    if (w.kind === 'shaping' && w.shaping) next = shapingText(text, t, w.shaping, o.size)
    else if (w.after !== w.before) next = formatNumber(w.after, 2)
    if (w.kind === 'cm' && o.showRows && o.to.rows > 0 && isKnittedLength(text, t)) {
      const unit = /^\s*cm/.exec(text.slice(t.end))
      if (unit) {
        const cm = w.after
        out.push({ text: next, original, token: t, kind: w.kind, changed: w.after !== w.before, manual: w.locked })
        out.push({ text: `${unit[0]} (≈ ${rowsForCm(cm, o.to)} R)` })
        pos = t.end + unit[0].length
        continue
      }
    }
    out.push({ text: next, original, token: t, kind: w.kind, changed: next !== original, manual: w.locked })
    pos = t.end
  }
  if (pos < text.length) out.push({ text: text.slice(pos) })
  return out
}

/** Nur gestrickte Längen in Reihen umrechnen, keine Nadellängen, Weiten oder Maßangaben. */
function isKnittedLength(text: string, t: Token): boolean {
  const lineStart = text.lastIndexOf('\n', t.start - 1) + 1
  const before = text.slice(Math.max(lineStart, t.start - 60), t.start).split(/(?<!Nr|ca|Rd|bzw)[.;]\s+/).pop()!
  const after = text.slice(t.end, t.end + 25)
  return (
    pick(t, 0) > 0 &&
    !/nadel|nr\.|umfang|breit|weite|maße|Ø|durchmesser|knopf/i.test(before) &&
    !/^\s*cm\s*(?:breit|weit|umfang|Ø|x)/i.test(after)
  )
}

/** Ersetzt die beiden Zahlen innerhalb der Wendung, der übrige Wortlaut bleibt. */
function fillShaping(text: string, t: Token, times: string, every: string): string {
  const s = t.shaping!
  const parts = [
    { ...s.times, to: times },
    { ...s.every, to: every },
  ].sort((a, b) => a.start - b.start)
  const [a, b] = parts as [(typeof parts)[0], (typeof parts)[0]]
  return text.slice(t.start, a.start) + a.to + text.slice(a.end, b.start) + b.to + text.slice(b.end, t.end)
}

const shapingOriginal = (text: string, t: Token, size: number) =>
  fillShaping(text, t, pickLabel(t.shaping!.times, size), pickLabel(t.shaping!.every, size))

function shapingText(text: string, t: Token, s: Shaping, size: number): string {
  if (s.parts.length === 1) {
    const p = s.parts[0]!
    const sameEvery = p.every === pick(t.shaping!.every, size)
    const every = sameEvery ? pickLabel(t.shaping!.every, size) : formatNumber(p.every)
    // „alle 4 Reihen“ passt nicht zu „alle 1 Reihen“, ist aber noch verständlich.
    return fillShaping(text, t, String(p.times), every)
  }
  const unit = t.shaping!.unit === 'round' ? 'Runde' : 'Reihe'
  const list = s.parts.map((p) => `${p.times} x in jeder ${p.every}. ${unit}`).join(', dann ')
  const word = /^\p{Lu}/u.test(text.slice(t.start)) ? 'Insgesamt' : 'insgesamt'
  return `${word} ${s.times} x (${list})`
}

function hints(text: string, o: ConvertOptions): string[] {
  const out: string[] = []
  const has = (re: RegExp) => re.test(text)
  if (has(/raglan/i)) {
    out.push(
      'Raglan: Hier hängen Breite und Höhe zusammen. Prüfe nach dem Umrechnen, ob die Passe hoch genug wird und die Maschen für Ärmel und Rumpf passen.',
    )
  }
  if (has(/(?:rund)?passe/i)) {
    out.push('Passe: Abnahme- oder Zunahmerunden müssen zum Muster passen. Prüfe Maschenzahl und Passenhöhe vor dem Weiterstricken.')
  }
  if (has(/(?<!\p{L})A\.\s?\d/u) || has(/diagramm|rapport|zopf|zöpfe|lochmuster|norweger|jacquard/i)) {
    out.push(
      'Muster: Die Maschenzahl muss ein Vielfaches des Rapports sein. Der Rapport lässt sich beim Umrechnen unter „Rapport und weitere Einstellungen“ eintragen. Diagramme werden nicht umgerechnet.',
    )
  }
  if (has(/ärmel(?:kugel)|armkugel|armausschnitt|armloch/i)) {
    out.push('Armausschnitt und Ärmelkugel müssen gleich lang werden. Miss beide nach, bevor du zusammennähst.')
  }
  if (!o.from.rows || !o.to.rows) {
    out.push('Ohne Reihen in beiden Maschenproben bleiben Reihenzahlen unverändert.')
  }
  const change = o.to.stitches / o.from.stitches
  if (change < 0.75 || change > 1.33) {
    out.push('Der Unterschied zwischen den Maschenproben ist groß. Der Stoff wird deutlich dichter oder lockerer fallen als im Original.')
  }
  return out
}

/** Prüft, ob eine andere Originalgröße mit der neuen Maschenprobe schon passt. */
function sizeTip(parsed: Parsed, work: Work[], o: ConvertOptions): string | undefined {
  const main = work.find((w) => w.total && w.kind === 'stitches' && w.token.values.length > 1)
  if (!main || o.from.stitches === o.to.stitches) return undefined
  const target = widthCm(main.before, o.from)
  const options = main.token.values.map((v, i) => ({ i, cm: widthCm(v, o.to) }))
  const best = options.sort((a, b) => Math.abs(a.cm - target) - Math.abs(b.cm - target))[0]!
  if (best.i === o.size || Math.abs(best.cm - target) > target * 0.03) return undefined
  return `Mit deiner Maschenprobe ergeben die Original-Maschenzahlen der Größe ${parsed.sizes[best.i]} etwa ${formatNumber(best.cm, 0)} cm Weite, für ${parsed.sizes[o.size]} sind es im Original ${formatNumber(target, 0)} cm. Du kannst also auch Größe ${parsed.sizes[best.i]} stricken und nur die Längen von ${parsed.sizes[o.size]} nehmen.`
}

export const plainText = (c: Converted, withOriginal = false) =>
  c.segments.map((s) => s.text + (withOriginal && s.changed ? ` [${s.original}]` : '')).join('')
