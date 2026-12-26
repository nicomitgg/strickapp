import type { jsPDF } from 'jspdf'
import { cellAt, chartHints, castOn, isRightSide, writeIntro, writeRows, type Chart } from '../core/chart'
import { convert, formatNumber } from '../core/convert'
import { parse } from '../core/parser'
import type { Instruction } from './storage'

const PAGE = { w: 210, h: 297, margin: 16 }
const WIDTH = PAGE.w - 2 * PAGE.margin
const BOTTOM = PAGE.h - PAGE.margin - 6
const INK: RGB = [29, 43, 58]
const ACCENT: RGB = [168, 34, 78]
const SOFT: RGB = [105, 118, 130]
type RGB = [number, number, number]

const REPLACE: Record<string, string> = {
  '≈': 'ca.', '−': '-', '→': '->', '←': '<-', '≤': '<=', '≥': '>=', '⅓': '1/3', '⅔': '2/3', '⅛': '1/8',
  '\t': '  ', '\u00a0': ' ', '\u202f': ' ', '\u2009': ' ', '‐': '-', '‑': '-', '●': '•', '■': '•', '▪': '•', 'ẞ': 'SS',
}
/** Die eingebauten PDF-Schriften kennen nur westeuropäische Zeichen. */
export const pdfSafe = (s: string) =>
  [...s.normalize('NFC')]
    .map((c) => REPLACE[c] ?? (/[\n\x20-\x7e\u00a1-\u00ff€‚ƒ„…†‡‰Š‹ŒŽ‘’“”•–—™š›œžŸ]/.test(c) ? c : /\p{Cf}|\p{M}|\p{Cc}/u.test(c) ? '' : '?'))
    .join('')

interface Piece {
  text: string
  bold?: boolean
  color?: RGB
}

class Writer {
  y = PAGE.margin
  constructor(readonly doc: jsPDF) {}

  page() {
    this.doc.addPage()
    this.y = PAGE.margin
  }
  need(height: number) {
    if (this.y + height > BOTTOM) this.page()
  }
  space(mm: number) {
    this.y += mm
  }

  /** jsPDF kennt die Breite der Brüche nicht; sie sind so breit wie ein M. */
  private width(s: string) {
    return this.doc.getTextWidth(s.replace(/[½¼¾]/g, 'M'))
  }

  /** Fließtext mit Hervorhebungen, umbrochen auf die Seitenbreite. */
  flow(pieces: Piece[], size = 10.5, indent = 0) {
    const { doc } = this
    const lineHeight = size * 0.3528 * 1.42
    let x = 0
    const max = WIDTH - indent
    this.need(lineHeight)
    const newline = () => {
      x = 0
      this.y += lineHeight
      this.need(lineHeight)
    }
    doc.setFontSize(size)
    for (const p of pieces) {
      doc.setFont('helvetica', p.bold ? 'bold' : 'normal')
      doc.setTextColor(...(p.color ?? INK))
      for (let word of pdfSafe(p.text).split(/(\n| +)/)) {
        if (word === '\n') {
          newline()
          continue
        }
        if (!word || (x === 0 && !word.trim())) continue
        let w = this.width(word)
        if (x + w > max && x > 0) {
          newline()
          if (!word.trim()) continue
        }
        while (w > max && word.length > 1) {
          let n = word.length
          while (n > 1 && this.width(word.slice(0, n)) > max) n--
          doc.text(word.slice(0, n), PAGE.margin + indent, this.y + size * 0.3528)
          newline()
          word = word.slice(n)
          w = this.width(word)
        }
        if (word.trim()) doc.text(word, PAGE.margin + indent + x, this.y + size * 0.3528)
        x += w
      }
    }
    this.y += lineHeight
  }

  title(text: string) {
    this.flow([{ text, bold: true }], 20)
    this.space(1)
  }
  heading(text: string) {
    this.space(3)
    this.need(18)
    this.flow([{ text, bold: true, color: ACCENT }], 13)
    this.space(1)
  }
  bullets(items: string[]) {
    for (const text of items) {
      this.need(6)
      this.doc.setFont('helvetica', 'normal').setFontSize(10).setTextColor(...INK)
      this.doc.text('•', PAGE.margin, this.y + 3.5)
      this.flow([{ text }], 10, 4)
      this.space(0.8)
    }
  }
}

const gaugeText = (g: { stitches: number; rows: number }) =>
  `${formatNumber(g.stitches)} M${g.rows ? ` x ${formatNumber(g.rows)} R` : ''} = 10 x 10 cm`

function writeInstruction(w: Writer, ins: Instruction, withOriginal: boolean) {
  const parsed = parse(ins.text, ins.sizes)
  const c = convert(ins.text, parsed, ins)
  w.title(ins.title || 'Strickanleitung')
  const facts: Piece[] = []
  if (parsed.sizes.length > 1) facts.push({ text: 'Größe: ' }, { text: `${parsed.sizes[ins.size]}\n`, bold: true })
  facts.push(
    { text: 'Deine Maschenprobe: ' },
    { text: `${gaugeText(ins.to)}\n`, bold: true },
    { text: `Maschenprobe im Original: ${gaugeText(ins.from)}`, color: SOFT },
  )
  w.flow(facts)
  w.space(1)
  w.flow([{ text: `Umgerechnete Zahlen sind fett gedruckt.${withOriginal ? ' In eckigen Klammern steht die Zahl aus dem Original.' : ''}`, color: SOFT }], 9)
  if (ins.source) w.flow([{ text: `Quelle: ${ins.source}`, color: SOFT }], 9)
  w.heading('Anleitung')
  w.flow(
    c.segments.flatMap((s): Piece[] => [
      { text: s.text, bold: s.changed, color: s.changed ? ACCENT : undefined },
      ...(withOriginal && s.changed ? [{ text: ` [${s.original}]`, color: SOFT }] : []),
    ]),
  )
  const notes = [...c.checks.filter((x) => x.level === 'warn').map((x) => x.text), ...c.hints]
  if (notes.length) {
    w.heading('Bitte nachprüfen')
    w.bullets(notes)
  }
}

export const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as RGB
  return (0.3 * r + 0.59 * g + 0.11 * b) / 255
}

function drawCell(doc: jsPDF, c: Chart, v: number, x: number, y: number, w: number, h: number) {
  const s = Math.min(w, h)
  const cx = x + w / 2
  const cy = y + h / 2
  if (c.style === 'relief') {
    if (v) {
      doc.setFillColor(222, 228, 230).rect(x, y, w, h, 'F')
      doc.setDrawColor(...INK).setLineWidth(s * 0.1).line(cx - s * 0.28, cy, cx + s * 0.28, cy)
    }
    return
  }
  const hex = c.yarns[v]?.hex ?? '#ffffff'
  doc.setFillColor(hex).rect(x, y, w, h, 'F')
  const mark = luminance(hex) > 0.5 ? 20 : 255
  doc.setDrawColor(mark, mark, mark).setFillColor(mark, mark, mark).setLineWidth(s * 0.08)
  const r = s * 0.2
  if (v === 1) doc.circle(cx, cy, r * 0.8, 'F')
  if (v === 2) doc.line(cx - r, cy - r, cx + r, cy + r).line(cx - r, cy + r, cx + r, cy - r)
  if (v === 3) doc.triangle(cx, cy - r, cx - r, cy + r, cx + r, cy + r, 'S')
  if (v === 4) doc.rect(cx - r, cy - r, 2 * r, 2 * r, 'S')
  if (v === 5) doc.line(cx - r, cy, cx + r, cy).line(cx, cy - r, cx, cy + r)
}

export interface Tile {
  /** Erste und letzte Masche (von rechts) und Reihe (von unten), beide ab 1. */
  st: [number, number]
  row: [number, number]
}

/** Teilt n in Stücke zu höchstens `size`, die sich um eins überlappen. */
export function split(n: number, size: number): [number, number][] {
  if (n <= size) return [[1, n]]
  const out: [number, number][] = []
  for (let from = 1; ; from += size - 1) {
    const to = Math.min(n, from + size - 1)
    out.push([from, to])
    if (to === n) return out
  }
}

const GUTTER = 9
const MIN_CELL = 2.9
const TILE_CELL = 4.6

export function planChart(c: Chart, freeHeight: number) {
  const ratio = c.gauge.rows ? c.gauge.stitches / c.gauge.rows : 0.75
  const availW = WIDTH - 2 * GUTTER
  const pageH = BOTTOM - PAGE.margin - 16
  const fit = (h: number) => Math.min(7, availW / c.width, h / c.height / ratio)
  // Lieber eine eigene Seite als ein winziges Raster unter dem Text.
  const here = fit(freeHeight)
  const own = fit(pageH)
  const newPage = here < Math.min(own, 4.5) || own * Math.min(1, ratio) < MIN_CELL
  let w = newPage ? own : here
  if (w * Math.min(1, ratio) < MIN_CELL) w = Math.max(TILE_CELL, MIN_CELL / ratio)
  const h = w * ratio
  const cols = split(c.width, Math.floor(availW / w + 1e-6))
  const rows = split(c.height, Math.floor(pageH / h + 1e-6))
  const tiles: Tile[] = rows.flatMap((row) => cols.map((st) => ({ st, row })))
  return { w, h, tiles, newPage: newPage || tiles.length > 1 }
}

function writeChart(w: Writer, c: Chart, title: string, written: boolean) {
  const { doc } = w
  w.title(title)
  for (const line of writeIntro(c)) w.flow([{ text: line }])
  if (c.layout === 'repeat') w.flow([{ text: `Die Strickschrift zeigt einen Rapport von ${c.width} Maschen und ${c.height} ${c.inRound ? 'Runden' : 'Reihen'}.` }])
  else if (c.extra) w.flow([{ text: 'Die Strickschrift zeigt nur das Motiv, ohne die Maschen rechts und links davon.' }])
  w.space(2)
  legend(w, c)
  w.space(4)

  const plan = planChart(c, BOTTOM - w.y - 12)
  plan.tiles.forEach((t, i) => {
    if (i || plan.newPage) w.page()
    if (plan.tiles.length > 1) {
      w.flow([
        { text: `Strickschrift, Teil ${i + 1} von ${plan.tiles.length}: `, bold: true },
        { text: `Reihen ${t.row[0]}–${t.row[1]}, Maschen ${t.st[0]}–${t.st[1]} (von rechts). Randreihe und Randmasche wiederholen sich auf dem Nachbarblatt.` },
      ], 9)
      w.space(3)
    }
    drawTile(doc, c, t, plan.w, plan.h, w.y)
    w.y += (t.row[1] - t.row[0] + 1) * plan.h + 8
  })

  if (written) {
    w.heading('Reihe für Reihe')
    w.flow([{ text: `${castOn(c)} Maschen anschlagen.` }])
    for (const r of writeRows(c)) w.flow([{ text: `${r.label}: `, bold: true }, { text: r.text }], 10)
  }
  w.heading('Hinweise')
  w.bullets(chartHints(c))
}

function legend(w: Writer, c: Chart) {
  const { doc } = w
  const items =
    c.style === 'relief'
      ? ['Hinreihe rechts, Rückreihe links', 'Hinreihe links, Rückreihe rechts'].map((t, i) =>
          c.inRound ? ['rechte Masche', 'linke Masche'][i]! : t,
        )
      : c.yarns.map((y) => y.name)
  doc.setFontSize(10).setFont('helvetica', 'normal')
  let x = PAGE.margin
  for (const [v, name] of items.entries()) {
    const text = pdfSafe(name)
    const width = 9 + doc.getTextWidth(text) + 7
    if (x + width > PAGE.w - PAGE.margin && x > PAGE.margin) {
      x = PAGE.margin
      w.y += 7
    }
    drawCell(doc, c, v, x, w.y, 6, 5)
    doc.setDrawColor(90).setLineWidth(0.2).rect(x, w.y, 6, 5, 'S')
    doc.setTextColor(...INK).text(text, x + 8, w.y + 3.8)
    x += width
  }
  w.y += 6
}

function drawTile(doc: jsPDF, c: Chart, t: Tile, w: number, h: number, top: number) {
  const nx = t.st[1] - t.st[0] + 1
  const ny = t.row[1] - t.row[0] + 1
  const left = PAGE.margin + GUTTER + (WIDTH - 2 * GUTTER - nx * w) / 2
  const right = left + nx * w
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) {
      // Masche 1 liegt rechts, Reihe 1 unten.
      const st = t.st[1] - i
      const row = t.row[1] - j
      drawCell(doc, c, cellAt(c, c.width - st, c.height - row), left + i * w, top + j * h, w, h)
    }
  for (let i = 0; i <= nx; i++) {
    const bold = (t.st[1] - i) % 10 === 0 || i === 0 || i === nx
    doc.setDrawColor(bold ? 60 : 150).setLineWidth(bold ? 0.35 : 0.1)
    doc.line(left + i * w, top, left + i * w, top + ny * h)
  }
  for (let j = 0; j <= ny; j++) {
    const bold = (t.row[1] - j) % 10 === 0 || j === 0 || j === ny
    doc.setDrawColor(bold ? 60 : 150).setLineWidth(bold ? 0.35 : 0.1)
    doc.line(left, top + j * h, right, top + j * h)
  }
  doc.setFont('helvetica', 'normal').setFontSize(Math.min(8, h * 2.3)).setTextColor(...INK)
  for (let row = t.row[0]; row <= t.row[1]; row++) {
    const y = top + (t.row[1] - row + 0.5) * h + Math.min(8, h * 2.3) * 0.12
    if (isRightSide(c, row)) doc.text(String(row), right + 1.2, y)
    else doc.text(String(row), left - 1.2, y, { align: 'right' })
  }
  doc.setFontSize(Math.min(8, w * 2.2))
  for (let st = t.st[0]; st <= t.st[1]; st++) {
    if (st !== 1 && st % 5 && st !== t.st[0] && st !== t.st[1]) continue
    doc.text(String(st), left + (t.st[1] - st + 0.5) * w, top + ny * h + 3.2, { align: 'center' })
  }
}

export interface PdfContent {
  title: string
  instruction?: Instruction
  withOriginal?: boolean
  chart?: Chart
  written?: boolean
}

export async function createPdf(p: PdfContent): Promise<jsPDF> {
  const { jsPDF } = await import('jspdf')
  const doc = new jsPDF({ unit: 'mm', format: 'a4', compress: true })
  doc.setProperties({ title: p.title, creator: 'Strickapp' })
  const w = new Writer(doc)
  if (p.instruction) writeInstruction(w, { ...p.instruction, title: p.instruction.title || p.title }, !!p.withOriginal)
  if (p.chart) {
    if (p.instruction) w.page()
    writeChart(w, p.chart, p.instruction ? 'Strickschrift' : p.title, p.written !== false)
  }
  const pages = doc.getNumberOfPages()
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i).setFont('helvetica', 'normal').setFontSize(8).setTextColor(...SOFT)
    doc.text(pdfSafe(p.title).slice(0, 80), PAGE.margin, PAGE.h - 10)
    doc.text(`Seite ${i} von ${pages}`, PAGE.w - PAGE.margin, PAGE.h - 10, { align: 'right' })
  }
  return doc
}

export const fileName = (title: string) =>
  (title.normalize('NFC').replace(/[^\p{L}\p{N} _-]+/gu, '').trim().replace(/\s+/g, '-') || 'strickanleitung') + '.pdf'

export async function downloadPdf(p: PdfContent) {
  const doc = await createPdf(p)
  download(doc.output('blob'), fileName(p.title))
}

export function download(blob: Blob, name: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = name
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(a.href), 60_000)
}
