import type { Gauge, ShapingUnit } from './gauge'

export type Kind = 'stitches' | 'rows' | 'cm' | 'keep' | 'times' | 'shaping' | 'gaugeSt' | 'gaugeRow'

/** Zahl oder Größenreihe innerhalb des Textes. */
export interface NumberSpan {
  start: number
  end: number
  values: number[]
  /** Schreibweise im Original, z. B. „3½“. */
  labels: string[]
}

export interface Token extends NumberSpan {
  /** Position im Text, bleibt bei gleichem Text stabil. */
  id: number
  kind: Kind
  /** false: Die App ist sich nicht sicher, bitte prüfen. */
  sure: boolean
  /** Gesamte Maschenzahl auf der Nadel (Anschlag, „= 156 Maschen“). */
  total: boolean
  /** Die Zahl zählt Maschen, auch wenn sie nicht umgerechnet wird. */
  countsStitches: boolean
  note?: string
  shaping?: { times: NumberSpan; every: NumberSpan; unit: ShapingUnit; unitText: string }
}

export interface Parsed {
  gauge?: Gauge
  sizes: string[]
  tokens: Token[]
}

const N = String.raw`(?:\d+(?:[.,]\d+)?[½¼¾]?|[½¼¾])`
const P = String.raw`\(?${N}\)?`
const LIST = String.raw`(?:${N}\s*\(\s*${N}(?:\s*[,;:–-]\s*${N})*\s*\)(?:\s*${N}\s*\(\s*${N}\s*\))*(?:\s*${N}(?![\d.,]*\s*[(\p{L}]*\)))?|${P}(?:\.?\s*[–-]\s*${P})+|${N})`
const X = String.raw`(?:x(?!\p{L})|×|[Mm]al(?!\p{L}))`
const ROW_UNIT = String.raw`(?:Reihen?|Runden?|Krausrippen?|Rd|R)(?!\p{L})`

const FRACTION: Record<string, number> = { '½': 0.5, '¼': 0.25, '¾': 0.75 }

export function toNumber(label: string): number {
  const last = FRACTION[label.slice(-1)]
  if (last === undefined) return Number(label.replace(',', '.'))
  return (label.length > 1 ? Number(label.slice(0, -1).replace(',', '.')) : 0) + last
}

function numberSpan(text: string, start: number, end: number): NumberSpan {
  let raw = text.slice(start, end)
  // Klammern, die zum Satz und nicht zur Größenreihe gehören, abschneiden.
  const count = (c: string) => raw.split(c).length - 1
  if (raw.startsWith('(') && count('(') > count(')')) {
    raw = raw.slice(1)
    start++
  }
  if (raw.endsWith(')') && count(')') > count('(')) {
    raw = raw.slice(0, -1)
    end--
  }
  const labels = raw.match(new RegExp(N, 'g')) ?? []
  return { start, end, labels, values: labels.map(toNumber) }
}

const SIZE = String.raw`(?:X{0,4}S|M|X{0,5}L|[2-6]XL|XS)`
const SIZE_ITEM = String.raw`\(?${SIZE}(?:\/${SIZE})?\)?`

interface Range {
  start: number
  end: number
}

export function findSizes(text: string): { sizes: string[]; range?: Range } {
  const letters = new RegExp(
    String.raw`(?<![\p{L}\d])${SIZE_ITEM}(?:\s*[–,-]\s*${SIZE_ITEM}|\s*\(${SIZE}\)|\s+(?:und\s+)?${SIZE}(?=[\s(]|$)|\s+und\s+${SIZE})+(?![\p{L}\d])`,
    'u',
  ).exec(text)
  if (letters) {
    const sizes = letters[0].match(new RegExp(String.raw`${SIZE}(?:\/${SIZE})?`, 'g')) ?? []
    return { sizes, range: { start: letters.index, end: letters.index + letters[0].length } }
  }
  const line = /(?:Größen?|GRÖSSEN?|Grössen?|GRÖẞEN?|Alter)\s*:?[ \t]*\n?[ \t]*([^\n\p{L}]*\d[^\n\p{L}]*)/u.exec(text)
  if (line?.[1]) {
    const sizes = line[1]
      .split(/\s+[–-]\s+|(?<=\d)[–-](?=\d)|\s*,\s+|\s*[()]\s*/)
      .map((s) => s.trim())
      .filter((s) => /\d/.test(s))
    if (sizes.length > 1) {
      const end = line.index + line[0].length
      return { sizes, range: { start: end - line[1].length, end } }
    }
  }
  return { sizes: [] }
}

interface GaugeHit extends Range {
  gauge: Gauge
  st: NumberSpan
  row?: NumberSpan
}

export function findGauges(text: string): GaugeHit[] {
  const st = String.raw`(?<st>${N})\s*(?:Maschen|M)(?!\p{L})`
  const row = String.raw`(?<row>${N})\s*(?:Reihen|Runden|Rd|R)(?!\p{L})`
  const square = String.raw`(?<cm>${N})(?:\s*cm)?\s*[x×]\s*(?<cm2>${N})\s*cm`
  const sources = [
    String.raw`${st}[^\d]{0,45}?${row}[\s\S]{0,90}?${square}`,
    String.raw`${square}[\s\S]{0,60}?${st}[^\d]{0,45}?${row}`,
    String.raw`${st}[^\d]{0,45}?${row}[^\d\n]{0,40}?(?<cm>${N})\s*cm`,
    String.raw`Maschenprobe[^\d]{0,40}${st}[^\d\n]{0,60}?(?<cm>10)\s*cm`,
  ]
  const hits: GaugeHit[] = []
  for (const source of sources) {
    for (const m of text.matchAll(new RegExp(source, 'dgu'))) {
      const start = m.index
      const end = start + m[0].length
      if (hits.some((h) => start < h.end && end > h.start)) continue
      const g = m.groups!
      const at = m.indices!.groups!
      const cm = toNumber(g.cm!)
      const cm2 = g.cm2 ? toNumber(g.cm2) : cm
      const sts = (toNumber(g.st!) / cm) * 10
      const rows = g.row ? (toNumber(g.row) / cm2) * 10 : 0
      // Sonst ist es eher eine normale Textstelle als eine Maschenprobe.
      if (sts < 4 || sts > 60 || rows > 90) continue
      hits.push({
        start,
        end,
        gauge: { stitches: round1(sts), rows: round1(rows) },
        st: numberSpan(text, ...at.st!),
        row: at.row && numberSpan(text, ...at.row),
      })
    }
  }
  return hits.sort((a, b) => a.start - b.start)
}

const round1 = (n: number) => Math.round(n * 10) / 10

/** Häufigste Länge der Zahlenreihen, falls keine Größenzeile gefunden wurde. */
function guessSizeCount(text: string): number {
  const counts = new Map<number, number>()
  for (const m of text.matchAll(new RegExp(LIST, 'gu'))) {
    const n = numberSpan(text, m.index, m.index + m[0].length).values.length
    if (n >= 3) counts.set(n, (counts.get(n) ?? 0) + 1)
  }
  return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 1
}

const AFTER = {
  times: new RegExp(String.raw`^\s*${X}`, 'u'),
  square: new RegExp(String.raw`^\s*${X}\s*${N}\s*cm`, 'u'),
  timesStitches: new RegExp(String.raw`^\s*${X}\s*${LIST}\s*(?:Maschen?|M)(?!\p{L})`, 'u'),
  cm: /^\s*cm(?!\p{L})/u,
  other: /^\s*(?:mm|g|kg|Gramm|m|Meter|%|°|€|Knäuel|Jahre?|Monate?|Knöpfe?|Stück|Fäden|Nadeln?|rechts|links|re|li)(?!\p{L})/u,
  ordinalRow: new RegExp(String.raw`^\.\s*(?:und\s+\d+\.\s*)?(?:\p{L}+-?)?${ROW_UNIT}`, 'u'),
  ordinalStitch: /^\.\s*(?:und\s+\d+\.\s*)?(?:Maschen?|M)(?!\p{L})/u,
  rows: new RegExp(String.raw`^\s*(?:\p{Ll}+\s+)?(?:\p{L}+-)?${ROW_UNIT}`, 'u'),
  stitches:
    /^\s*(?:(?!(?:und|oder|die|der|über|bis|von|auf|mit|alle|cm|x|mal)\s)[\p{Ll}-]+\s+){0,2}?(?:(?:\p{L}+-)?(?:\p{L}*maschen?|Maschen?)|M)(?!\p{L})/u,
}
const BEFORE = {
  number: /(?:Nr\.?|Nadelstärke|Nadeln?\s+Nr\.?|Größe|GRÖSSE|Gr\.|Modell|Diagramm|Seite|Abb\.|Design|Qualität|Farbe|Garngruppe|Schritt|Punkt)\s*:?\s*$/u,
  label: /(?:Nadeln?|Rundnadel|Nadelspiel|Reihe|Runde|R|Rd|Teil)\s*$/u,
  every: /(?:jede[rnm]?|alle)\s*$/iu,
}

interface Verdict {
  kind: Kind
  sure: boolean
  total?: boolean
  countsStitches?: boolean
  note?: string
}

const keep = (sure = true, note?: string): Verdict => ({ kind: 'keep', sure, note })

function classify(text: string, span: NumberSpan, perSize: boolean): Verdict {
  const before = text.slice(Math.max(0, span.start - 60), span.start)
  const after = text.slice(span.end, span.end + 90)
  const max = Math.max(...span.values)
  const varies = perSize && new Set(span.values).size > 1

  if (BEFORE.number.test(before) || AFTER.square.test(after)) return keep()
  if (new RegExp(String.raw`${N}\s*${X}\s*$`, 'u').test(before) && /^\s*cm/.test(after)) return keep()

  if (AFTER.timesStitches.test(after)) {
    if (max === 1) return keep()
    return { kind: 'times', sure: false, note: 'Anzahl der Wiederholungen' }
  }
  if (AFTER.times.test(after)) {
    const clause = nearby(text, span)
    if (max > 1 && /zu(?:nehm|genomm|nahme)|ab(?:nehm|genomm|nahme|kett)/i.test(clause)) {
      return { kind: 'times', sure: false, note: 'Anzahl der Zu- oder Abnahmen' }
    }
    return keep(max <= 2, 'Wiederholung')
  }
  if (AFTER.cm.test(after)) return { kind: 'cm', sure: true }
  if (AFTER.ordinalStitch.test(after)) return keep(false, 'Abstand in Maschen')
  if (AFTER.ordinalRow.test(after)) {
    if (!BEFORE.every.test(before) || max <= 2) return keep()
    return { kind: 'rows', sure: false, note: 'Abstand in Reihen' }
  }
  if (AFTER.rows.test(after)) {
    if (max <= 4 && !varies) return keep()
    if (/(?:Rapport|[Mm]uster über)[^.]{0,30}$/.test(before)) return keep(false, 'Musterrapport')
    return { kind: 'rows', sure: varies || max > 12 }
  }

  const unit = AFTER.stitches.exec(after)
  if (unit) return classifyStitches(text, span, before, after.slice(unit[0].length), unit[0], max, varies)

  if (AFTER.other.test(after) || BEFORE.label.test(before)) return keep()
  return keep(!perSize || !varies, 'Einheit nicht erkannt')
}

function classifyStitches(
  text: string,
  span: NumberSpan,
  before: string,
  rest: string,
  unit: string,
  max: number,
  varies: boolean,
): Verdict {
  const fixed = (sure = true, note?: string): Verdict => ({ ...keep(sure, note), countsStitches: true })
  const clause = rest.split(/[.;,\n]/)[0]!
  const paragraph = text.slice(text.lastIndexOf('\n', span.start - 1) + 1, span.start)
  const insideStars = (paragraph.split('*').length - 1) % 2 === 1

  if (/rand-?masche/i.test(unit)) return fixed()
  if (!varies) {
    if (max <= 4) return fixed()
    if (insideStars) return fixed(false, 'Teil eines Musterrapports')
    if (/(?:A\.\s?\d+|Rapport|Diagramm)[^.\d]{0,25}$|A\.\s?\d+[^.]*\(=\s*$|[Mm]uster über\s*$/.test(before)) return fixed(false, 'Musterrapport')
    if (/zusammen|verschr|überz/i.test(clause) && max <= 9) return fixed(false)
    if (max <= 8 && /zugenommen|abgenommen/i.test(clause)) return fixed(false, 'Zu-/Abnahmen pro Runde')
  }
  const castOn = /anschl|angeschlagen|schlagen/i.test(before.slice(-45) + ' ' + clause)
  const equals = /=\s*(?:insgesamt\s+|total\s+|noch\s+)?$/.test(before)
  const onNeedle = /^\s*(?:auf|sind|übrig)/.test(clause) && /auf der (?:Nadel|Rundnadel)|übrig/.test(clause)
  const total = max > 12 && !insideStars && (castOn || equals || onNeedle)
  return { kind: 'stitches', sure: varies || max > 12, total, countsStitches: true }
}

function nearby(text: string, span: Range): string {
  const from = text.lastIndexOf('\n', span.start - 1) + 1
  return text.slice(Math.max(from, span.start - 160), span.end + 80).split('\n')[0]!
}

export function parse(text: string, sizeOverride?: string[]): Parsed {
  const gauges = findGauges(text)
  const found = findSizes(text)
  const sizes = sizeOverride?.length ? sizeOverride : found.sizes
  const sizeCount = sizes.length || guessSizeCount(text)
  const taken: Range[] = found.range ? [found.range] : []
  const tokens: Omit<Token, 'id'>[] = []
  const free = (r: Range) => !taken.some((t) => r.start < t.end && r.end > t.start)
  const perSize = (s: NumberSpan) => sizeCount > 1 && s.values.length === sizeCount
  const usable = (s: NumberSpan) => s.values.length === 1 || perSize(s)

  for (const hit of gauges) {
    const same = hit.gauge.stitches === gauges[0]!.gauge.stitches && hit.gauge.rows === gauges[0]!.gauge.rows
    const note = same ? undefined : 'Zweite Maschenprobe, bitte selbst anpassen'
    const kind = (k: Kind) => (same ? k : 'keep')
    tokens.push({ ...hit.st, kind: kind('gaugeSt'), sure: same, total: false, countsStitches: false, note })
    if (hit.row) {
      tokens.push({ ...hit.row, kind: kind('gaugeRow'), sure: same, total: false, countsStitches: false, note })
    }
    taken.push(hit)
  }

  // „in jeder 4. Reihe insgesamt 12 x“ und „12 x in jeder 4. Reihe“
  const every = String.raw`(?:[Ii]n\s+jede[rm]|[Jj]ede|[Aa]lle|[Nn]ach\s+jede[rm]|[Nn]ach\s+je)\s+(?<every>${LIST})\.?\s*(?<unit>${ROW_UNIT}|cm(?!\p{L}))`
  const shapings = [
    String.raw`${every}\.?[^.,;:\d(]{0,40}?(?<times>${LIST})\s*${X}`,
    String.raw`(?<![\p{L}\d.,–-])(?<times>${LIST})\s*${X}\s*[^.,;:\d(]{0,25}?${every}`,
  ]
  const matches = shapings
    .flatMap((s) => [...text.matchAll(new RegExp(s, 'dgu'))])
    .sort((a, b) => a.index - b.index)
  for (const m of matches) {
    const range = { start: m.index, end: m.index + m[0].length }
    if (!free(range)) continue
    const at = m.indices!.groups!
    const times = numberSpan(text, ...at.times!)
    const interval = numberSpan(text, ...at.every!)
    if (!usable(times) || !usable(interval)) continue
    const unitText = m.groups!.unit!
    const unit: ShapingUnit = unitText === 'cm' ? 'cm' : /^(Runde|Rd)/.test(unitText) ? 'round' : 'row'
    tokens.push({
      ...range,
      values: times.values,
      labels: times.labels,
      kind: 'shaping',
      sure: true,
      total: false,
      countsStitches: false,
      shaping: { times, every: interval, unit, unitText },
    })
    taken.push(range)
  }

  for (const m of text.matchAll(new RegExp(String.raw`(?<![\p{L}\d]|[\p{L}\d][.,–-])${LIST}`, 'gu'))) {
    const span = numberSpan(text, m.index, m.index + m[0].length)
    if (!free(span) || !span.values.length) continue
    if (!usable(span)) {
      const range = span.values.length === 2
      tokens.push({
        ...span,
        labels: [text.slice(span.start, span.end)],
        values: [span.values[0]!],
        kind: 'keep',
        sure: range && Math.max(...span.values) <= 12,
        total: false,
        countsStitches: false,
        note: range ? 'Zahlenbereich' : `${span.values.length} Werte, aber ${sizeCount} Größen`,
      })
      continue
    }
    tokens.push({ ...span, total: false, countsStitches: false, ...classify(text, span, perSize(span)) })
  }

  tokens.sort((a, b) => a.start - b.start)
  return {
    gauge: gauges[0]?.gauge,
    sizes: sizes.length ? sizes : Array.from({ length: sizeCount }, (_, i) => `Größe ${i + 1}`),
    tokens: tokens.map((t) => ({ ...t, id: t.start })),
  }
}
