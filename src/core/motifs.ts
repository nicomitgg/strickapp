import type { Gauge } from './gauge'

export type MotifId = 'heart' | 'star' | 'norwegian' | 'snowflake' | 'tree' | 'diamond'

interface Motif {
  id: MotifId
  name: string
  /** Breite geteilt durch Höhe des fertigen Motivs. */
  aspect: number
  min: number
  /** x, y in -1…1 (y nach oben), cw/ch = halbe Maschenbreite/-höhe. */
  inside: (x: number, y: number, cw: number, ch: number) => boolean
  /** Feine Linien: nur die Maschenmitte zählt. */
  thin?: boolean
}

type Point = [number, number]

function inPolygon(x: number, y: number, pts: Point[]): boolean {
  let hit = false
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i]!
    const [xj, yj] = pts[j]!
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit
  }
  return hit
}

function segmentDistance(x: number, y: number, [ax, ay]: Point, [bx, by]: Point): number {
  const dx = bx - ax
  const dy = by - ay
  const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)))
  return Math.hypot(x - ax - t * dx, y - ay - t * dy)
}

const STAR: Point[] = Array.from({ length: 10 }, (_, i) => {
  const r = i % 2 ? 0.45 : 1
  const a = Math.PI / 2 + (i * Math.PI) / 5
  return [(Math.cos(a) * r) / 0.951, (Math.sin(a) * r - 0.0955) / 0.9045]
})

const FLAKE: [Point, Point][] = Array.from({ length: 6 }, (_, i) => {
  const a = Math.PI / 2 + (i * Math.PI) / 3
  const at = (r: number, t: number): Point => [Math.cos(t) * r, Math.sin(t) * r]
  const branch = (side: number): [Point, Point] => {
    const from = at(0.55, a)
    const dir = at(0.36, a + (side * Math.PI) / 3.4)
    return [from, [from[0] + dir[0], from[1] + dir[1]]]
  }
  return [[at(0, 0), at(0.95, a)] as [Point, Point], branch(1), branch(-1)]
}).flat()

export const MOTIFS: Motif[] = [
  {
    id: 'heart',
    name: 'Herz',
    aspect: 1.08,
    min: 7,
    inside: (x, y) => {
      const u = x * 1.14
      const v = y * 1.12 + 0.12
      const k = u * u + v * v - 1
      return k * k * k - u * u * v * v * v <= 0
    },
  },
  { id: 'star', name: 'Stern', aspect: 1.05, min: 11, inside: (x, y) => inPolygon(x, y, STAR) },
  {
    id: 'norwegian',
    name: 'Norwegerstern',
    aspect: 1,
    min: 13,
    thin: true,
    inside: (x, y, cw, ch) => {
      const a = Math.abs(x)
      const b = Math.abs(y)
      if (a < cw || b < ch || Math.abs(a - b) < Math.max(cw, ch)) return false
      const [long, short] = a > b ? [a, b] : [b, a]
      return short <= 0.5 && long >= short && long <= short + 0.52
    },
  },
  {
    id: 'snowflake',
    name: 'Schneeflocke',
    aspect: 0.9,
    min: 15,
    thin: true,
    inside: (x, y, cw, ch) => {
      const t = Math.max(0.06, 0.95 * Math.max(cw, ch))
      return FLAKE.some(([a, b]) => segmentDistance(x * 0.9, y, a, b) <= t)
    },
  },
  {
    id: 'tree',
    name: 'Tanne',
    aspect: 0.78,
    min: 9,
    inside: (x, y) => {
      const a = Math.abs(x)
      if (y < -0.72) return a <= 0.16
      const tiers: [number, number, number][] = [
        [1, 0.32, 0.55],
        [0.6, -0.2, 0.78],
        [0.1, -0.72, 1],
      ]
      return tiers.some(([top, bottom, w]) => y <= top && y >= bottom && a <= (w * (top - y)) / (top - bottom))
    },
  },
  { id: 'diamond', name: 'Karo', aspect: 0.8, min: 5, inside: (x, y) => Math.abs(x) + Math.abs(y) <= 1.02 },
]

export const motifById = (id: MotifId) => MOTIFS.find((m) => m.id === id)!

const rowsPerStitch = (g: Gauge) => (g.rows > 0 ? g.rows / g.stitches : 1.35)

/** Reihenzahl, mit der ein Bild dieser Breite unverzerrt gestrickt wird. */
export const heightFor = (width: number, aspect: number, g: Gauge) =>
  Math.max(1, Math.round((width / aspect) * rowsPerStitch(g)))

export interface Grid {
  width: number
  height: number
  cells: number[]
}

/** Vorlagen haben immer eine ungerade Breite, damit Spitzen genau in der Mitte sitzen. */
export function drawMotif(id: MotifId, wantedWidth: number, gauge: Gauge): Grid {
  const m = motifById(id)
  const rounded = Math.max(m.min, Math.round(wantedWidth))
  const width = rounded % 2 ? rounded : rounded + 1
  let height = heightFor(width, m.aspect, gauge)
  // Gespiegelte Motive brauchen auch oben/unten eine Mitte.
  if (['norwegian', 'snowflake', 'diamond'].includes(id) && height % 2 === 0) height++
  const cells = Array<number>(width * height).fill(0)
  const cw = 1 / width
  const ch = 1 / height
  const samples = m.thin ? [0] : [-0.75, -0.25, 0.25, 0.75]
  for (let y = 0; y < height; y++) {
    for (let x = 0; x <= width >> 1; x++) {
      const cx = (2 * x + 1) * cw - 1
      const cy = 1 - (2 * y + 1) * ch
      let hits = 0
      for (const sx of samples) for (const sy of samples) if (m.inside(cx + sx * cw, cy + sy * ch, cw, ch)) hits++
      const value = hits * 2 >= samples.length ** 2 ? 1 : 0
      cells[y * width + x] = value
      cells[y * width + (width - 1 - x)] = value
    }
  }
  return trim({ width, height, cells })
}

/** Leere Reihen oben und unten entfernen. */
function trim(g: Grid): Grid {
  const empty = (y: number) => g.cells.slice(y * g.width, (y + 1) * g.width).every((v) => !v)
  let top = 0
  let bottom = g.height
  while (top < bottom - 1 && empty(top)) top++
  while (bottom > top + 1 && empty(bottom - 1)) bottom--
  return { width: g.width, height: bottom - top, cells: g.cells.slice(top * g.width, bottom * g.width) }
}

export function addMargin(g: Grid, side: number, topBottom = side): Grid {
  const width = g.width + 2 * side
  const height = g.height + 2 * topBottom
  const cells = Array<number>(width * height).fill(0)
  g.cells.forEach((v, i) => {
    cells[(Math.floor(i / g.width) + topBottom) * width + (i % g.width) + side] = v
  })
  return { width, height, cells }
}
