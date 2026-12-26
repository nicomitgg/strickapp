import { describe, expect, it } from 'vitest'
import { convert, plainText, type ConvertOptions } from '../src/core/convert'
import { distribute, estimateYarn, roundToRepeat, scaleStitches, widthCm } from '../src/core/gauge'
import { findSizes, parse } from '../src/core/parser'
import { PULLOVER } from './fixtures'

const from = { stitches: 21, rows: 28 }
const to = { stitches: 18, rows: 24 }
const run = (text: string, o: Partial<ConvertOptions> = {}, sizes?: string[]) =>
  convert(text, parse(text, sizes), { from, to, size: 0, ...o })
const out = (text: string, o: Partial<ConvertOptions> = {}, sizes?: string[]) => plainText(run(text, o, sizes))

describe('Rechenkern', () => {
  it('hält die Weite', () => {
    expect(scaleStitches(210, 18 / 21)).toBe(180)
    expect(widthCm(210, from)).toBeCloseTo(100)
    expect(widthCm(180, to)).toBeCloseTo(100)
  })
  it('rundet auf Rapport plus Randmaschen', () => {
    expect(roundToRepeat(180, { multiple: 8, extra: 2 })).toBe(178)
    expect(roundToRepeat(3, { multiple: 8, extra: 0 })).toBe(8)
  })
  it('behält gerade und ungerade bei', () => {
    for (let n = 20; n < 300; n++) expect(scaleStitches(n, 0.83) % 2).toBe(n % 2)
  })
  it('verteilt Abnahmen auf dieselbe Strecke', () => {
    const s = distribute(12, 4, 'row', { st: 18 / 21, row: 24 / 28 })
    expect(s.times).toBe(10)
    expect(s.parts).toEqual([{ times: 9, every: 4 }, { times: 1, every: 6 }])
    for (let n = 1; n < 30; n++)
      for (const e of [4, 6, 8, 10]) {
        const d = distribute(n, e, 'row', { st: 1.1, row: 1.15 })
        expect(d.parts.reduce((x, p) => x + p.times, 0)).toBe(d.times)
        expect(d.parts.every((p) => p.every % 2 === 0)).toBe(true)
        expect(Math.abs(d.actual - d.wanted)).toBeLessThanOrEqual(1)
      }
  })
  it('lässt bei gleicher Maschenprobe alles gleich', () => {
    const p = parse(PULLOVER)
    const c = convert(PULLOVER, p, { from, to: from, size: 1 })
    expect(c.segments.filter((s) => s.changed)).toEqual([])
    expect(estimateYarn(300, 100, 100, { st: 1, row: 1 })).toBe(300)
  })
})

describe('Größen und Maschenprobe', () => {
  it.each([
    ['GRÖSSEN: S - M - L - XL - XXL - XXXL', ['S', 'M', 'L', 'XL', 'XXL', 'XXXL']],
    ['Größe: XS (S) M (L) XL', ['XS', 'S', 'M', 'L', 'XL']],
    ['Größe: S/M - L/XL', ['S/M', 'L/XL']],
    ['Größen: 2 - 3/4 - 5/6 - 7/8 Jahre', ['2', '3/4', '5/6', '7/8']],
    ['Größe: 86/92 - 98/104 - 110/116', ['86/92', '98/104', '110/116']],
    ['20 M anschlagen', []],
  ])('%s', (text, sizes) => expect(findSizes(text).sizes).toEqual(sizes))

  it.each([
    ['MASCHENPROBE: 21 Maschen in der Breite und 28 Reihen in der Höhe glatt rechts = 10 x 10 cm.', 21, 28],
    ['Maschenprobe: 10 x 10 cm = 22 M x 30 R', 22, 30],
    ['17 M und 22 R mit Nadel Nr. 5 = 10 cm x 10 cm', 17, 22],
    ['Maschenprobe: 12 Maschen x 16 Reihen = 5 x 5 cm', 24, 32],
    ['24 Maschen und 32 Reihen = 10 cm', 24, 32],
  ])('%s', (text, stitches, rows) => expect(parse(text).gauge).toEqual({ stitches, rows }))

  it('setzt die neue Maschenprobe in den Text', () => {
    expect(out('Maschenprobe: 21 M x 28 R = 10 x 10 cm')).toBe('Maschenprobe: 18 M x 24 R = 10 x 10 cm')
  })
})

describe('Text umrechnen', () => {
  const S4 = ['S', 'M', 'L', 'XL']
  it.each([
    ['Anschlag: 210 Maschen', 'Anschlag: 180 Maschen'],
    ['210 M anschlagen', '180 M anschlagen'],
    ['8-10-12-14 Reihen glatt rechts', '7 Reihen glatt rechts'],
    ['28 Reihen glatt rechts', '24 Reihen glatt rechts'],
    ['in jeder 4. Reihe 12 x abnehmen', 'insgesamt 10 x (9 x in jeder 4. Reihe, dann 1 x in jeder 6. Reihe) abnehmen'],
    ['12 x in jeder 4. Reihe abnehmen', 'insgesamt 10 x (9 x in jeder 4. Reihe, dann 1 x in jeder 6. Reihe) abnehmen'],
    ['alle 3 cm insgesamt 12 x zunehmen', 'alle 3,5 cm insgesamt 10 x zunehmen'],
    ['Noch 42 (46, 50, 54) Maschen stricken', 'Noch 36 Maschen stricken'],
    ['Die Arbeit misst 30-32-34-36 cm.', 'Die Arbeit misst 30 cm.'],
    ['Alle 210-230-\n250-276 Maschen stricken', 'Alle 180 Maschen stricken'],
  ])('%s', (text, want) => expect(out(text, {}, S4)).toBe(want))

  it.each([
    '2 Maschen rechts zusammenstricken',
    '1 Randmasche kraus rechts',
    '* 2 Maschen rechts, 2 Maschen links *, von * bis * wiederholen',
    'Rippenmuster: 2 re, 2 li',
    'Rundnadel Nr. 4, Länge 80 cm',
    'Nadelspiel Nr. 3,5',
    'in jeder 2. Reihe',
    '3. Reihe: links stricken',
    '10 x 10 cm',
    'DROPS Design: Modell Nr. ab-123',
    '50 g = 100 m',
    'Bei 5 cm wechseln',
  ])('unverändert: %s', (text) => expect(out(text, {}, S4)).toBe(text))

  it('markiert Zweifelsfälle', () => {
    const t = parse('5 Maschen kraus rechts für die Blende').tokens[0]!
    expect(t.sure).toBe(false)
    expect(parse('12-14-16 Knoten', S4).tokens[0]!.sure).toBe(false)
  })
  it('übernimmt Korrekturen von Hand', () => {
    const o = { overrides: { 10: { value: 184 } } }
    expect(out('Anschlag: 210 Maschen', o)).toBe('Anschlag: 184 Maschen')
    expect(out('Anschlag: 210 Maschen', { overrides: { 10: { kind: 'keep' } } })).toBe('Anschlag: 210 Maschen')
  })
  it('zeigt Längen als Reihen, aber nicht bei Nadeln', () => {
    expect(out('Bei einer Länge von 10 cm', { showRows: true })).toBe('Bei einer Länge von 10 cm (≈ 24 R)')
    expect(out('Rundnadel 80 cm', { showRows: true })).toBe('Rundnadel 80 cm')
    const needles = 'Rundnadel Nr. 4 und Nr. 3, Länge 80 cm'
    expect(out(needles, { showRows: true })).toBe(needles)
    expect(out('mit Rundnadel Nr. 3. 5 cm stricken', { showRows: true })).toBe('mit Rundnadel Nr. 3. 5 cm (≈ 12 R) stricken')
  })
  it('hält „ca. 88“ nicht für ein Diagramm', () => {
    expect(run('ca. 88 Maschen auffassen').hints).toEqual([])
    expect(run('A.1 stricken').hints).toHaveLength(1)
  })
})

describe('Schwierige Formulierungen', () => {
  const S6 = ['S', 'M', 'L', 'XL', 'XXL', 'XXXL']
  it.each([
    ['dann in jeder 4.-4.-4.-6.-6.-6. Reihe insgesamt 10-11-12-8-9-10 x zunehmen', 'dann insgesamt 10 x (9 x in jeder 4. Reihe, dann 1 x in jeder 6. Reihe) zunehmen'],
    ['Abketten: 1 x 3 Maschen, dann 1-2-3-4-5-6 x 2 Maschen und 0-0-0-2-3-4 x 1 Masche.', 'Abketten: 1 x 3 Maschen, dann 3 x 2 Maschen und 0 x 1 Masche.'],
    ['A.1 insgesamt 11-12-13-14-15-17 x stricken (= 16 Maschen).', 'A.1 insgesamt 13 x stricken (= 16 Maschen).'],
    ['Muster über 12 Maschen und 16 Reihen wiederholen.', 'Muster über 12 Maschen und 16 Reihen wiederholen.'],
    ['alle 8-8-8-8-8½-8½ cm weitere 5 Knopflöcher', 'alle 8 cm weitere 5 Knopflöcher'],
    ['1 M re, 2 M re zus. 20 Rd glatt re.', '1 M re, 2 M re zus. 17 Rd glatt re.'],
    ['104-(108)-112-(116)-120-(124) Maschen', '96 Maschen'],
  ])('%s', (text, want) => expect(out(text, { size: 2 }, S6)).toBe(want))
  it('strickt Raglanzunahmen nicht in jeder Runde', () => {
    const t = out('In jeder 2. Runde insgesamt 24 x zunehmen')
    expect(t).toBe('In jeder 2. Runde insgesamt 21 x zunehmen')
  })
  it('warnt, wenn eine Folgezahl nicht zum Rapport passt', () => {
    const text = 'Anschlag: 214 Maschen. In jeder 8. Runde 5 x abnehmen = 204 Maschen.'
    const c = run(text, { repeat: { multiple: 7, extra: 0 } })
    expect(c.checks.some((x) => /kein Vielfaches von 7/.test(x.text))).toBe(true)
  })
})

describe('Ganze Anleitung', () => {
  it('erkennt Größen und Maschenprobe', () => {
    const p = parse(PULLOVER)
    expect(p.sizes).toEqual(['S', 'M', 'L', 'XL'])
    expect(p.gauge).toEqual(from)
  })
  it('rechnet jede Größe so um, dass die Folgezahlen aufgehen', () => {
    for (const target of [to, { stitches: 24, rows: 30 }, { stitches: 17, rows: 25 }, { stitches: 26.5, rows: 36 }])
      for (let size = 0; size < 4; size++) {
        const c = run(PULLOVER, { size, to: target })
        const sums = c.checks.filter((x) => /geht auf/.test(x.text))
        expect(sums).toHaveLength(3)
        for (const w of c.widths) expect(Math.abs(w.cmAfter - w.cmBefore)).toBeLessThan(2.5)
      }
  })
  it('liefert den erwarteten Text', () => expect(out(PULLOVER)).toMatchSnapshot())
  it('gibt den Tipp mit der anderen Größe', () => {
    const tip = run('Anschlag: 180-210-240-270 Maschen', { size: 1 }, ['S', 'M', 'L', 'XL']).sizeTip
    expect(tip).toContain('Größe S')
  })
})
