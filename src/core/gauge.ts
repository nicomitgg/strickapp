/** Maschenprobe, immer auf 10 cm bezogen. */
export interface Gauge {
  stitches: number
  rows: number
}

export interface Ratio {
  st: number
  row: number
}

export function ratio(from: Gauge, to: Gauge): Ratio {
  const rowsKnown = from.rows > 0 && to.rows > 0
  return { st: to.stitches / from.stitches, row: rowsKnown ? to.rows / from.rows : 1 }
}

export const validGauge = (g: Gauge) => g.stitches > 0 && Number.isFinite(g.stitches) && g.rows >= 0

export interface Repeat {
  multiple: number
  extra: number
}

/** Nächste ganze Zahl der Form k * multiple + extra. */
export function roundToRepeat(value: number, { multiple, extra }: Repeat): number {
  if (multiple <= 1) return Math.max(1, Math.round(value))
  const k = Math.max(extra > 0 ? 0 : 1, Math.round((value - extra) / multiple))
  return k * multiple + extra
}

/** Ab dieser Maschenzahl bleibt gerade/ungerade erhalten; darunter wäre der Fehler zu groß. */
const PARITY_FROM = 20

export function scaleStitches(original: number, st: number, repeat?: Repeat): number {
  const exact = original * st
  if (repeat && repeat.multiple > 1) return roundToRepeat(exact, repeat)
  if (Number.isInteger(original) && original >= PARITY_FROM) {
    return roundToRepeat(exact, { multiple: 2, extra: original % 2 })
  }
  return Math.max(1, Math.round(exact))
}

export const scaleRows = (original: number, row: number) => Math.max(1, Math.round(original * row))

export const widthCm = (stitches: number, g: Gauge) => (stitches / g.stitches) * 10
export const rowsForCm = (cm: number, g: Gauge) => Math.round((cm / 10) * g.rows)

export type ShapingUnit = 'row' | 'round' | 'cm'

export interface ShapingPart {
  times: number
  every: number
}

export interface Shaping {
  times: number
  parts: ShapingPart[]
  /** Strecke in Reihen (bzw. cm), die die Zu-/Abnahmen brauchen sollten und tatsächlich brauchen. */
  wanted: number
  actual: number
}

/**
 * „times x in jeder every. Reihe“ neu verteilen: Die Anzahl folgt den Maschen,
 * die Strecke folgt den Reihen. Bei hin- und hergehenden Reihen bleiben gerade
 * Abstände gerade, damit immer in der Hinreihe gearbeitet wird.
 */
export function distribute(
  times: number,
  every: number,
  unit: ShapingUnit,
  r: Ratio,
  forcedTimes?: number,
): Shaping {
  const n = Math.max(1, forcedTimes ?? Math.round(times * r.st))
  if (unit === 'cm') {
    const wanted = times * every
    const interval = Math.max(0.5, Math.round((wanted / n) * 2) / 2)
    return { times: n, parts: [{ times: n, every: interval }], wanted, actual: n * interval }
  }
  const wanted = times * every * r.row
  const step = unit === 'row' && every % 2 === 0 ? 2 : 1
  // Nie dichter als jede 2. Reihe, wenn das Original das nicht auch tut.
  const base = Math.max(step, Math.min(every, 2), Math.floor(wanted / n / step) * step)
  const longer = Math.min(n, Math.max(0, Math.round((wanted - n * base) / step)))
  const parts = [
    { times: n - longer, every: base },
    { times: longer, every: base + step },
  ].filter((p) => p.times > 0)
  return { times: n, parts, wanted, actual: parts.reduce((s, p) => s + p.times * p.every, 0) }
}

/**
 * Grobe Garnschätzung in Gramm. Bei gleicher Fläche wächst der Garnverbrauch in
 * Metern ungefähr mit der Wurzel aus der Maschendichte.
 */
export function estimateYarn(
  grams: number,
  oldMetersPer50g: number,
  newMetersPer50g: number,
  r: Ratio,
): number {
  const meters = (grams / 50) * oldMetersPer50g * Math.sqrt(r.st * r.row)
  return (meters / newMetersPer50g) * 50
}
