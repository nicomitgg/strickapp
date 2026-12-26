import { describe, expect, it } from 'vitest'
import { castOn, cellAt, isRightSide, longestFloat, margins, resize, writeRow, writeRows, type Chart } from '../src/core/chart'
import { quantize, sampleImage } from '../src/core/image'
import { addMargin, drawMotif, MOTIFS } from '../src/core/motifs'

const gauge = { stitches: 21, rows: 28 }
const chart = (o: Partial<Chart> = {}): Chart => ({
  ...drawMotif('heart', 15, gauge),
  style: 'color',
  yarns: [{ name: 'Weiß', hex: '#ffffff' }, { name: 'Rot', hex: '#c8202f' }],
  layout: 'single', repeats: 1, extra: 0, edge: 1, inRound: false, gauge,
  ...o,
})

/** Strickt die geschriebene Anleitung nach und liefert die Vorderseite, Zeile 0 oben. */
function knit(c: Chart): number[][] {
  const front: number[][] = []
  for (const { row, text } of writeRows(c)) {
    let t = text.replace(/\d+ Randm(, )?/g, '')
    const rep = /^\* (.*) \*, von \* bis \* insgesamt (\d+) x/.exec(t)
    if (rep) t = Array(Number(rep[2])).fill(rep[1]).join(', ')
    const worked = t.split(', ').filter(Boolean).flatMap((part) => {
      const [n, ...what] = part.split(' ')
      const w = what.join(' ')
      const v = c.style === 'relief' ? (w === 'li' ? 1 : 0) : c.yarns.findIndex((y) => y.name === w)
      return Array<number>(Number(n)).fill(v)
    })
    const rs = isRightSide(c, row)
    const seen = rs ? worked.reverse() : c.style === 'relief' ? worked.map((v) => 1 - v) : worked
    front.unshift(seen)
  }
  return front
}

describe('Motive', () => {
  it.each(MOTIFS.map((m) => m.id))('%s ist symmetrisch und unverzerrt', (id) => {
    for (const w of [15, 21, 35]) {
      const g = drawMotif(id, w, gauge)
      const filled = g.cells.filter(Boolean).length / g.cells.length
      expect(filled).toBeGreaterThan(0.15)
      expect(filled).toBeLessThan(0.85)
      const cm = [g.width / 2.1, g.height / 2.8] as const
      const aspect = MOTIFS.find((m) => m.id === id)!.aspect
      expect(Math.abs(cm[0] / cm[1] / aspect - 1)).toBeLessThan(0.18)
    }
  })
  it('zeichnet erkennbare Formen', () => {
    const art = MOTIFS.map((m) => {
      const g = drawMotif(m.id, 21, gauge)
      const lines = Array.from({ length: g.height }, (_, y) =>
        g.cells.slice(y * g.width, (y + 1) * g.width).map((v) => (v ? '#' : '.')).join(''))
      return m.name + '\n' + lines.join('\n')
    }).join('\n\n')
    expect(art).toMatchSnapshot()
  })
})

describe('Geschriebene Anleitung', () => {
  // Unsymmetrisch, damit vertauschte Leserichtungen auffallen.
  const lop = [1, 0, 0, 0, 1, 1, 0, 0, 1, 0, 1, 0]
  const variants: Partial<Chart>[] = []
  for (const style of ['color', 'relief'] as const)
    for (const inRound of [true, false]) {
      variants.push({ style, inRound }, { style, inRound, extra: 7 }, { style, inRound, layout: 'repeat', repeats: 3 })
      variants.push({ style, inRound, extra: 5, width: 4, height: 3, cells: lop })
      variants.push({ style, inRound, layout: 'repeat', repeats: 2, width: 4, height: 3, cells: lop })
    }
  it.each(variants)('ergibt nachgestrickt wieder das Bild (%o)', (v) => {
    const c = chart(v)
    const m = margins(c)
    const want = Array.from({ length: c.height }, (_, y) => {
      const row = Array.from({ length: c.width }, (_, x) => cellAt(c, x, y))
      return c.layout === 'repeat'
        ? Array(c.repeats).fill(row).flat()
        : [...Array(m.left).fill(0), ...row, ...Array(m.right).fill(0)]
    })
    const front = knit(c)
    expect(front).toEqual(want)
    const edge = c.inRound ? 0 : 2 * c.edge
    for (const row of front) expect(row.length + edge).toBe(castOn(c))
  })
  it('liest Hin- und Rückreihe verschieden', () => {
    const c = chart({ width: 4, height: 2, cells: [1, 0, 0, 0, 1, 0, 0, 0], edge: 0 })
    expect(writeRow(c, 1).text).toBe('3 Weiß, 1 Rot')
    expect(writeRow(c, 2).text).toBe('1 Rot, 3 Weiß')
  })
})

describe('Spannfäden, Größe, Bild', () => {
  it('misst Spannfäden, im Rapport über den Rand hinweg', () => {
    const c = chart({ width: 8, height: 1, cells: [1, 0, 0, 0, 0, 0, 0, 1] })
    expect(longestFloat(c).length).toBe(6)
    const one = { width: 8, height: 1, cells: [0, 0, 1, 0, 0, 0, 0, 0] }
    expect(longestFloat(chart(one)).length).toBe(1)
    expect(longestFloat(chart({ ...one, layout: 'repeat', repeats: 2 })).length).toBe(7)
  })
  it('vergrößert mittig und wieder zurück', () => {
    const c = chart()
    expect(resize(resize(c, c.width + 4, c.height + 6), c.width, c.height).cells).toEqual(c.cells)
    expect(addMargin(c, 2).cells.filter(Boolean).length).toBe(c.cells.filter(Boolean).length)
  })
  it('macht aus einem Bild ein Raster', () => {
    const w = 40
    const rgba = new Uint8ClampedArray(w * w * 4)
    for (let i = 0; i < w * w; i++) {
      const inside = i % w >= 10 && i % w < 30 && i >= 10 * w && i < 30 * w
      rgba.set(inside ? [200, 30, 45, 255] : [0, 0, 0, 0], i * 4)
    }
    const g = quantize(sampleImage(rgba, w, w, 8, 8), 8, 8, 2)
    expect(g.yarns.map((y) => y.name)).toEqual(['Weiß', 'Rot'])
    expect(g.cells.filter(Boolean)).toHaveLength(16)
    expect(g.cells[0]).toBe(0)
    expect(quantize([[9, 9, 9], [9, 9, 9]], 2, 1, 4).yarns).toHaveLength(1)
  })
})
