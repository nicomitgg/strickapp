import type { Gauge } from './gauge'

export interface Yarn {
  name: string
  hex: string
}

/**
 * Strickschrift. `cells` liegt zeilenweise vor, Zeile 0 ist oben im Bild.
 * color: Index der Farbe. relief: 0 = auf der Vorderseite rechts, 1 = links.
 */
export interface Chart {
  width: number
  height: number
  cells: number[]
  style: 'color' | 'relief'
  yarns: Yarn[]
  /** single: Motiv mittig im Strickstück, repeat: Motiv läuft nebeneinander weiter. */
  layout: 'single' | 'repeat'
  /** Rapporte nebeneinander (repeat). */
  repeats: number
  /** Maschen in Grundfarbe rechts und links vom Motiv zusammen (single). */
  extra: number
  /** Randmaschen je Seite, nur in Reihen. */
  edge: number
  inRound: boolean
  gauge: Gauge
}

export const cellAt = (c: Chart, x: number, y: number) => c.cells[y * c.width + x] ?? 0

export function resize(c: Chart, width: number, height: number): Chart {
  const dx = Math.floor((width - c.width) / 2)
  const dy = Math.floor((height - c.height) / 2)
  const cells = Array.from({ length: width * height }, (_, i) => {
    const x = (i % width) - dx
    const y = Math.floor(i / width) - dy
    return x >= 0 && y >= 0 && x < c.width && y < c.height ? cellAt(c, x, y) : 0
  })
  return { ...c, width, height, cells }
}

/** Grundmaschen links und rechts des Motivs, auf der Vorderseite gesehen. */
export const margins = (c: Chart) =>
  c.layout === 'single' ? { left: Math.floor(c.extra / 2), right: Math.ceil(c.extra / 2) } : { left: 0, right: 0 }

export const edgeStitches = (c: Chart) => (c.inRound ? 0 : c.edge)

export function castOn(c: Chart): number {
  const inner = c.layout === 'repeat' ? c.width * c.repeats : c.width + c.extra
  return inner + 2 * edgeStitches(c)
}

/** Reihe 1 ist unten. Hinreihen (und alle Runden) werden von rechts nach links gelesen. */
export const isRightSide = (c: Chart, row: number) => c.inRound || row % 2 === 1

export interface Run {
  value: number
  count: number
}

function runs(values: number[]): Run[] {
  const out: Run[] = []
  for (const value of values) {
    const last = out[out.length - 1]
    if (last?.value === value) last.count++
    else out.push({ value, count: 1 })
  }
  return out
}

/** Abfolge der Maschen in Strickrichtung, ohne Randmaschen und Wiederholungen. */
export function rowRuns(c: Chart, row: number): Run[] {
  const y = c.height - row
  const m = margins(c)
  const values = [
    ...Array<number>(m.left).fill(0),
    ...Array.from({ length: c.width }, (_, x) => cellAt(c, x, y)),
    ...Array<number>(m.right).fill(0),
  ]
  const right = isRightSide(c, row)
  if (right) values.reverse()
  // In Rückreihen sieht man die Rückseite: rechts und links tauschen.
  return runs(c.style === 'relief' && !right ? values.map((v) => (v ? 0 : 1)) : values)
}

export interface WrittenRow {
  row: number
  label: string
  text: string
}

export function writeRow(c: Chart, row: number): WrittenRow {
  const right = isRightSide(c, row)
  const stitch = (v: number) => (c.style === 'relief' ? (v ? 'li' : 're') : (c.yarns[v]?.name ?? `Farbe ${v + 1}`))
  let text = rowRuns(c, row)
    .map((r) => `${r.count} ${stitch(r.value)}`)
    .join(', ')
  if (c.layout === 'repeat') text = c.repeats > 1 ? `* ${text} *, von * bis * insgesamt ${c.repeats} x` : text
  const edge = edgeStitches(c)
  if (edge) text = `${edge} Randm, ${text}, ${edge} Randm`
  return { row, label: c.inRound ? `${row}. Rd` : `${row}. R (${right ? 'Hin' : 'Rück'})`, text }
}

export const writeRows = (c: Chart) => Array.from({ length: c.height }, (_, i) => writeRow(c, i + 1))

const cm = (n: number) => n.toLocaleString('de-DE', { maximumFractionDigits: 1 })

export function writeIntro(c: Chart): string[] {
  const total = castOn(c)
  const edge = edgeStitches(c)
  const parts: string[] = []
  if (c.layout === 'repeat') parts.push(`${c.repeats} Rapport${c.repeats === 1 ? '' : 'e'} zu je ${c.width} M`)
  else {
    const m = margins(c)
    parts.push(`Motiv ${c.width} M`)
    if (c.extra) parts.push(`${m.right} M rechts und ${m.left} M links davon`)
  }
  if (edge) parts.push(`2 x ${edge} Randm`)
  const width = (total / c.gauge.stitches) * 10
  const height = (c.height / (c.gauge.rows || c.gauge.stitches * 1.35)) * 10
  const lines = [
    `Anschlag: ${total} Maschen (${parts.join(', ')}).`,
    `Fertige Größe: etwa ${cm(width)} cm ${c.inRound ? 'Umfang' : 'breit'} und ${cm(height)} cm hoch (${c.height} ${c.inRound ? 'Runden' : 'Reihen'}).`,
  ]
  if (c.style === 'color') {
    lines.push(
      c.inRound
        ? 'In Runden glatt rechts stricken: alle Maschen rechts, Farben wie angegeben.'
        : 'Glatt rechts stricken: in Hinreihen rechte, in Rückreihen linke Maschen, Farben wie angegeben.',
    )
  } else {
    lines.push('Einfarbig stricken. re = rechte Masche, li = linke Masche, jeweils so, wie sie in der Reihe gestrickt wird.')
  }
  lines.push(
    c.inRound
      ? 'Die Strickschrift von unten nach oben und jede Runde von rechts nach links lesen.'
      : 'Die Strickschrift von unten nach oben lesen: Hinreihen von rechts nach links, Rückreihen von links nach rechts.',
  )
  if (edge) lines.push('Randm = Randmasche, in jeder Reihe rechts stricken.')
  return lines
}

export const MAX_FLOAT = 5

/** Längster Spannfaden: Maschen zwischen zwei Einsätzen derselben Farbe in einer Reihe. */
export function longestFloat(c: Chart): { length: number; row: number } {
  let best = { length: 0, row: 0 }
  if (c.style !== 'color') return best
  const cyclic = c.layout === 'repeat' && (c.inRound || c.repeats > 1)
  for (let row = 1; row <= c.height; row++) {
    const y = c.height - row
    const line = Array.from({ length: c.width }, (_, x) => cellAt(c, x, y))
    const colors = new Set(line)
    if (colors.size < 2) continue
    for (const color of colors) {
      const at = line.flatMap((v, i) => (v === color ? [i] : []))
      const gaps = at.slice(1).map((p, i) => p - at[i]! - 1)
      if (cyclic) gaps.push(at[0]! + c.width - at[at.length - 1]! - 1)
      const length = Math.max(0, ...gaps)
      if (length > best.length) best = { length, row }
    }
  }
  return best
}

export function chartHints(c: Chart): string[] {
  const out: string[] = []
  if (c.style === 'color') {
    const f = longestFloat(c)
    if (f.length > MAX_FLOAT) {
      out.push(
        `Der längste Spannfaden geht über ${f.length} Maschen (Reihe ${f.row}). Verkreuze die Fäden auf der Rückseite alle 3 bis 5 Maschen${c.inRound ? '.' : ' oder stricke das Motiv in Intarsientechnik mit eigenen Knäueln.'}`,
      )
    }
    const most = Math.max(...Array.from({ length: c.height }, (_, i) => new Set(rowRuns(c, i + 1).map((r) => r.value)).size))
    if (most > 2) out.push(`In manchen Reihen kommen ${most} Farben vor. Einfacher wird es mit höchstens 2 Farben pro Reihe.`)
    if (!c.inRound || c.layout === 'repeat')
      out.push('Mehrfarbig gestrickt wird der Stoff oft fester. Miss deine Maschenprobe am besten im Muster.')
  } else {
    out.push('Rechts-links-Muster wirken am besten mit glattem, hellem Garn und einem Motiv ab etwa 15 Maschen Breite.')
  }
  return out
}
