import { mkdirSync, writeFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { writeRows, type Chart } from '../src/core/chart'
import { convert } from '../src/core/convert'
import { nameYarns } from '../src/core/image'
import { drawMotif } from '../src/core/motifs'
import { parse } from '../src/core/parser'
import { createPdf, fileName, pdfSafe, planChart, split } from '../src/lib/pdfExport'
import { itemsToText } from '../src/lib/pdfImport'
import { newProject, readBackup, exportBackup, type Instruction } from '../src/lib/storage'
import { PULLOVER } from './fixtures'

const gauge = { stitches: 18, rows: 24 }
export const ins: Instruction = {
  title: 'Pullover „Waldweg“', text: PULLOVER, sizes: [], size: 1, from: { stitches: 21, rows: 28 }, to: gauge,
  repeat: { multiple: 1, extra: 0 }, showRows: true, overrides: {},
}
const chart = (width: number, o: Partial<Chart> = {}): Chart => ({
  ...drawMotif('heart', width, gauge), style: 'color', yarns: nameYarns(['#ffffff', '#c8202f']),
  layout: 'single', repeats: 1, extra: 0, edge: 1, inRound: false, gauge, ...o,
})

async function readBack(doc: Awaited<ReturnType<typeof createPdf>>, name: string) {
  if (process.env.PDF_OUT) {
    mkdirSync(process.env.PDF_OUT, { recursive: true })
    writeFileSync(`${process.env.PDF_OUT}/${name}.pdf`, Buffer.from(doc.output('arraybuffer')))
  }
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs')
  const d = await pdfjs.getDocument({ data: new Uint8Array(doc.output('arraybuffer')) }).promise
  const pages: string[] = []
  for (let i = 1; i <= d.numPages; i++)
    pages.push(itemsToText((await (await d.getPage(i)).getTextContent()).items as never))
  return pages
}
const flat = (s: string) => s.replace(/\s+/g, '')

describe('PDF', () => {
  it('enthält die ganze umgerechnete Anleitung mit Umlauten', async () => {
    const pages = await readBack(await createPdf({ title: ins.title, instruction: ins }), 'anleitung')
    const text = flat(pages.join(''))
    const want = convert(PULLOVER, parse(PULLOVER), ins).segments.map((s) => s.text).join('')
    for (const line of want.split('\n')) expect(text).toContain(flat(pdfSafe(line)))
  })
  it('kommt mit langen Texten über mehrere Seiten zurecht', async () => {
    const long = { ...ins, text: Array(8).fill(PULLOVER).join('\n') + 'x'.repeat(400) }
    const pages = await readBack(await createPdf({ title: 'Lang', instruction: long, withOriginal: true }), 'lang')
    expect(pages.length).toBeGreaterThan(3)
  })
  it('enthält Strickschrift und jede geschriebene Reihe', async () => {
    const c = chart(15)
    const pages = await readBack(await createPdf({ title: 'Herz', chart: c }), 'herz')
    const text = flat(pages.join(''))
    for (const r of writeRows(c)) expect(text).toContain(flat(`${r.label}: ${r.text}`))
  })
  it('verteilt große Strickschriften lückenlos', async () => {
    const big = chart(121, { yarns: nameYarns(['#1d2f57', '#efe6d2']) })
    const { tiles, w } = planChart(big, 100)
    expect(tiles.length).toBeGreaterThan(3)
    expect(w).toBeGreaterThan(3)
    const seen = new Set<string>()
    for (const t of tiles) for (let s = t.st[0]; s <= t.st[1]; s++) for (let r = t.row[0]; r <= t.row[1]; r++) seen.add(`${s},${r}`)
    expect(seen.size).toBe(big.width * big.height)
    await readBack(await createPdf({ title: 'Großes Herz', chart: big, written: false }), 'gross')
  })
  it('Relief, Rapport und gemeinsames PDF', async () => {
    const relief = { ...chart(13), ...drawMotif('norwegian', 21, gauge), style: 'relief' as const, layout: 'repeat' as const, repeats: 6, inRound: true }
    const pages = await readBack(await createPdf({ title: 'Projekt', instruction: ins, chart: relief }), 'projekt')
    expect(pages.join('')).toContain('Strickschrift')
  })
  it('teilt mit einer Überlappung', () => {
    expect(split(10, 10)).toEqual([[1, 10]])
    expect(split(11, 10)).toEqual([[1, 10], [10, 11]])
    expect(fileName('Pullover „Größe M“ / neu')).toBe('Pullover-Größe-M-neu.pdf')
    expect(pdfSafe('≈ 5 cm – „Größe“ 2½ 🧶')).toBe('ca. 5 cm – „Größe“ 2½ ?')
  })
})

describe('PDF lesen', () => {
  const item = (str: string, x: number, y: number, width: number, hasEOL = false) =>
    ({ str, transform: [10, 0, 0, 10, x, y], width, height: 10, hasEOL })
  it('fügt umbrochene Zeilen und Zahlenreihen zusammen', () => {
    const text = itemsToText([
      item('Anschlag: 180-198-', 0, 100, 480, true),
      item('216 Maschen gleich-', 0, 88, 480, true),
      item('mäßig verteilt.', 0, 76, 90, true),
      item('Neuer', 0, 64, 40), item('Absatz', 45, 64, 40),
    ])
    expect(text).toBe('Anschlag: 180-198-216 Maschen gleichmäßig verteilt.\nNeuer Absatz')
  })
})

describe('Sicherung', () => {
  it('stellt Projekte wieder her und lehnt Fremdes ab', () => {
    const p = newProject('Test', { instruction: ins, chart: chart(9) })
    expect(readBackup(exportBackup([p]))).toEqual([p])
    expect(() => readBackup('{}')).toThrow(/keine/)
    expect(() => readBackup('hallo')).toThrow(/keine/)
    expect(() => readBackup('{"app":"strickapp","projects":[{"id":"1"}]}')).toThrow(/beschädigt/)
  })
})
