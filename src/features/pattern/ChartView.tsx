import { useEffect, useRef, useState } from 'react'
import { cellAt, isRightSide, type Chart } from '../../core/chart'

interface Props {
  chart: Chart
  view: 'grid' | 'knit'
  /** Aktuelle Reihe hervorheben, ab 1 von unten. */
  activeRow?: number
  onPaint?: (x: number, y: number) => void
  onPaintStart?: () => void
}

const GUTTER = 26

export function ChartView({ chart: c, view, activeRow, onPaint, onPaintStart }: Props) {
  const wrap = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const [room, setRoom] = useState(320)
  const painting = useRef(false)

  useEffect(() => {
    const o = new ResizeObserver(([e]) => setRoom(e!.contentRect.width))
    o.observe(wrap.current!)
    return () => o.disconnect()
  }, [])

  const ratio = c.gauge.rows ? c.gauge.stitches / c.gauge.rows : 0.75
  const w = Math.max(onPaint ? 14 : 7, Math.min(24, Math.floor(((room - 2 * GUTTER) / c.width) * 2) / 2))
  const h = Math.max(5, Math.round(w * ratio * 2) / 2)
  const width = c.width * w + 2 * GUTTER
  const height = c.height * h + 24

  useEffect(() => {
    const el = canvas.current!
    const dpr = Math.min(3, window.devicePixelRatio || 1)
    el.width = width * dpr
    el.height = height * dpr
    const g = el.getContext('2d')!
    g.scale(dpr, dpr)
    draw(g, c, view, w, h, activeRow)
  }, [c, view, w, h, width, height, activeRow])

  useEffect(() => {
    if (!activeRow) return
    const box = wrap.current!
    box.scrollTop = (c.height - activeRow + 0.5) * h - box.clientHeight / 2
  }, [activeRow, c.height, h])

  const paint = (e: React.PointerEvent) => {
    const r = canvas.current!.getBoundingClientRect()
    const x = Math.floor((e.clientX - r.left - GUTTER) / w)
    const y = Math.floor((e.clientY - r.top - 4) / h)
    if (x >= 0 && y >= 0 && x < c.width && y < c.height) onPaint!(x, y)
  }
  return (
    <div className="chart-wrap" ref={wrap} tabIndex={0} role="group" aria-label="Strickschrift">
      <canvas
        ref={canvas}
        role="img"
        aria-label={`Strickschrift, ${c.width} Maschen breit und ${c.height} Reihen hoch`}
        style={{ width, height, touchAction: onPaint ? 'none' : 'auto', cursor: onPaint ? 'crosshair' : undefined }}
        onPointerDown={(e) => {
          if (!onPaint) return
          painting.current = true
          e.currentTarget.setPointerCapture(e.pointerId)
          onPaintStart?.()
          paint(e)
        }}
        onPointerMove={(e) => painting.current && onPaint && paint(e)}
        onPointerUp={() => (painting.current = false)}
        onPointerCancel={() => (painting.current = false)}
      />
    </div>
  )
}

const RELIEF = '#d9cfc0'

function draw(g: CanvasRenderingContext2D, c: Chart, view: 'grid' | 'knit', w: number, h: number, active?: number) {
  const W = c.width * w
  const H = c.height * h
  g.clearRect(0, 0, W + 2 * GUTTER, H + 24)
  g.save()
  g.translate(GUTTER, 4)
  for (let y = 0; y < c.height; y++)
    for (let x = 0; x < c.width; x++) {
      const v = cellAt(c, x, y)
      const px = x * w
      const py = y * h
      if (view === 'knit') stitch(g, px, py, w, h, c.style === 'relief' ? RELIEF : (c.yarns[v]?.hex ?? '#fff'), c.style === 'relief' && v === 1)
      else {
        g.fillStyle = c.style === 'relief' ? (v ? '#dbe3e5' : '#fff') : (c.yarns[v]?.hex ?? '#fff')
        g.fillRect(px, py, w, h)
        if (c.style === 'relief' && v) {
          g.fillStyle = '#1d2b3a'
          g.fillRect(px + w * 0.25, py + h / 2 - 0.75, w * 0.5, 1.5)
        }
      }
    }
  if (view === 'grid') {
    for (let x = 0; x <= c.width; x++) line(g, x * w, 0, x * w, H, (c.width - x) % 10 === 0 || !x)
    for (let y = 0; y <= c.height; y++) line(g, 0, y * h, W, y * h, (c.height - y) % 10 === 0 || !y)
  }
  if (active) {
    const y = (c.height - active) * h
    g.fillStyle = 'rgba(255,255,255,.62)'
    g.fillRect(0, 0, W, y)
    g.strokeStyle = '#a8224e'
    g.lineWidth = 2.5
    g.strokeRect(0, y, W, h)
  }
  g.fillStyle = '#47555f'
  g.font = '10px "Figtree Variable", sans-serif'
  g.textBaseline = 'middle'
  const step = h < 11 ? 5 : 1
  for (let row = 1; row <= c.height; row++) {
    if (step > 1 && row % step && row !== 1 && row !== active) continue
    const right = isRightSide(c, row)
    g.textAlign = right ? 'left' : 'right'
    g.fillText(String(row), right ? W + 5 : -5, (c.height - row + 0.5) * h)
  }
  g.textAlign = 'center'
  for (let st = 1; st <= c.width; st++)
    if (st === 1 || st % 5 === 0) g.fillText(String(st), (c.width - st + 0.5) * w, H + 11)
  g.restore()
}

function line(g: CanvasRenderingContext2D, x1: number, y1: number, x2: number, y2: number, bold: boolean) {
  g.strokeStyle = bold ? 'rgba(29,43,58,.65)' : 'rgba(110,125,135,.4)'
  g.lineWidth = bold ? 1.2 : 0.6
  g.beginPath()
  g.moveTo(x1, y1)
  g.lineTo(x2, y2)
  g.stroke()
}

/** Eine gestrickte Masche: zwei schräge Schenkel, linke Maschen als Querknötchen. */
function stitch(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, color: string, purl: boolean) {
  g.fillStyle = color
  g.fillRect(x, y, w, h)
  g.fillStyle = 'rgba(0,0,0,.16)'
  g.fillRect(x, y, w, h)
  g.fillStyle = color
  g.strokeStyle = 'rgba(0,0,0,.18)'
  g.lineWidth = 0.6
  const cx = x + w / 2
  if (purl) {
    g.beginPath()
    g.ellipse(cx, y + h * 0.5, w * 0.5, h * 0.3, 0, 0, Math.PI * 2)
    g.fill()
    g.stroke()
    return
  }
  for (const s of [-1, 1]) {
    g.beginPath()
    g.moveTo(cx, y + h * 1.12)
    g.quadraticCurveTo(cx + s * w * 0.06, y + h * 0.55, cx + s * w * 0.3, y - h * 0.12)
    g.quadraticCurveTo(cx + s * w * 0.56, y + h * 0.05, cx + s * w * 0.47, y + h * 0.45)
    g.quadraticCurveTo(cx + s * w * 0.3, y + h * 0.95, cx, y + h * 1.12)
    g.fill()
    g.stroke()
  }
}
