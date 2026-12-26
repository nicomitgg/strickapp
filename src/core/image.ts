import type { Yarn } from './chart'
import type { Grid } from './motifs'

type RGB = [number, number, number]

/** Mittlere Farbe je Masche. Durchsichtige Stellen zählen als weiß. */
export function sampleImage(rgba: Uint8ClampedArray, w: number, h: number, width: number, height: number): RGB[] {
  const out: RGB[] = []
  for (let y = 0; y < height; y++) {
    const y0 = Math.floor((y * h) / height)
    const y1 = Math.max(y0 + 1, Math.floor(((y + 1) * h) / height))
    for (let x = 0; x < width; x++) {
      const x0 = Math.floor((x * w) / width)
      const x1 = Math.max(x0 + 1, Math.floor(((x + 1) * w) / width))
      const sum: RGB = [0, 0, 0]
      for (let py = y0; py < y1; py++)
        for (let px = x0; px < x1; px++) {
          const i = (py * w + px) * 4
          const a = rgba[i + 3]! / 255
          for (let k = 0; k < 3; k++) sum[k]! += rgba[i + k]! * a + 255 * (1 - a)
        }
      const n = (y1 - y0) * (x1 - x0)
      out.push([sum[0] / n, sum[1] / n, sum[2] / n])
    }
  }
  return out
}

const dist = (a: RGB, b: RGB) => 0.3 * (a[0] - b[0]) ** 2 + 0.59 * (a[1] - b[1]) ** 2 + 0.11 * (a[2] - b[2]) ** 2

/** Farben auf `count` Garnfarben verringern. Farbe 0 ist der Hintergrund (häufigste Randfarbe). */
export function quantize(pixels: RGB[], width: number, height: number, count: number): Grid & { yarns: Yarn[] } {
  const centers: RGB[] = [pixels[0]!]
  while (centers.length < count) {
    let far = pixels[0]!
    let best = 0
    for (const p of pixels) {
      const d = Math.min(...centers.map((c) => dist(c, p)))
      if (d > best) [best, far] = [d, p]
    }
    if (best < 20) break
    centers.push(far)
  }
  const nearest = (p: RGB) => centers.reduce((b, c, i) => (dist(c, p) < dist(centers[b]!, p) ? i : b), 0)
  for (let round = 0; round < 12; round++) {
    const sums = centers.map(() => [0, 0, 0, 0])
    for (const p of pixels) {
      const s = sums[nearest(p)]!
      for (let k = 0; k < 3; k++) s[k]! += p[k]!
      s[3]!++
    }
    sums.forEach((s, i) => {
      if (s[3]) centers[i] = [s[0]! / s[3], s[1]! / s[3], s[2]! / s[3]]
    })
  }
  const raw = pixels.map(nearest)
  const border = centers.map(() => 0)
  const total = centers.map(() => 0)
  raw.forEach((v, i) => {
    total[v]!++
    const x = i % width
    const y = Math.floor(i / width)
    if (!x || !y || x === width - 1 || y === height - 1) border[v]!++
  })
  const background = border.indexOf(Math.max(...border))
  const order = centers
    .map((_, i) => i)
    .filter((i) => total[i])
    .sort((a, b) => (a === background ? -1 : b === background ? 1 : total[b]! - total[a]!))
  return {
    width,
    height,
    cells: raw.map((v) => order.indexOf(v)),
    yarns: nameYarns(order.map((i) => toHex(centers[i]!))),
  }
}

const toHex = (c: RGB) => '#' + c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')
const fromHex = (h: string): RGB => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)) as RGB

const NAMES: [string, string][] = [
  ['Weiß', '#ffffff'], ['Natur', '#efe6d2'], ['Hellgrau', '#c4c8cb'], ['Grau', '#85898c'], ['Schwarz', '#17181a'],
  ['Rot', '#c8202f'], ['Weinrot', '#741b2f'], ['Rosa', '#f0a9bd'], ['Pink', '#d93a7c'], ['Orange', '#ea7a24'],
  ['Gelb', '#f3cc3c'], ['Senf', '#b98a1f'], ['Beige', '#cfb48f'], ['Braun', '#6f4a2e'], ['Hellgrün', '#9cc97a'],
  ['Grün', '#2f8047'], ['Dunkelgrün', '#1c4735'], ['Petrol', '#14626b'], ['Türkis', '#3bb5b0'], ['Hellblau', '#9cc6e6'],
  ['Blau', '#2a62b0'], ['Dunkelblau', '#1d2f57'], ['Flieder', '#b9a2d8'], ['Lila', '#6b3d92'],
]

export function colorName(hex: string): string {
  const c = fromHex(hex)
  return NAMES.reduce((b, n) => (dist(fromHex(n[1]), c) < dist(fromHex(b[1]), c) ? n : b))[0]
}

/** Doppelte Namen durchnummerieren, damit die Anleitung eindeutig bleibt. */
export function nameYarns(hexes: string[]): Yarn[] {
  const names = hexes.map(colorName)
  const seen = new Map<string, number>()
  return hexes.map((hex, i) => {
    const name = names[i]!
    if (names.filter((n) => n === name).length === 1) return { name, hex }
    const n = (seen.get(name) ?? 0) + 1
    seen.set(name, n)
    return { name: `${name} ${n}`, hex }
  })
}
