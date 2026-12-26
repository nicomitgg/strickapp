import { useMemo, useRef, useState } from 'react'
import type { SaveRequest } from '../../App'
import { castOn, chartHints, resize, writeIntro, writeRows, type Chart } from '../../core/chart'
import { colorName, nameYarns, quantize, sampleImage } from '../../core/image'
import { addMargin, drawMotif, heightFor, MOTIFS, motifById, type Grid, type MotifId } from '../../core/motifs'
import { downloadPdf } from '../../lib/pdfExport'
import { Check, Choice, NumberField } from '../../ui'
import { ChartView } from './ChartView'

export interface PatternDraft {
  title: string
  source: 'motif' | 'image' | 'free'
  motif: MotifId
  /** Gewünschte Motivbreite in Maschen, ohne freie Maschen drumherum. */
  size: number
  margin: number
  colors: number
  chart: Chart
  projectId?: string
}

const GAUGE = { stitches: 21, rows: 28 }
export const defaultPattern: PatternDraft = {
  title: 'Herz',
  source: 'motif',
  motif: 'heart',
  size: 21,
  margin: 2,
  colors: 2,
  chart: {
    ...addMargin(drawMotif('heart', 21, GAUGE), 2),
    style: 'color',
    yarns: nameYarns(['#efe6d2', '#c8202f']),
    layout: 'single',
    repeats: 4,
    extra: 0,
    edge: 1,
    inRound: false,
    gauge: GAUGE,
  },
}

const MAX_W = 200
const MAX_H = 300
const EXTRA_COLORS = ['#1d2f57', '#2f8047', '#f3cc3c', '#85898c']

interface Picture {
  data: Uint8ClampedArray
  w: number
  h: number
}

interface Props {
  draft: PatternDraft
  setDraft: (u: (d: PatternDraft) => PatternDraft) => void
  onSave: (r: SaveRequest) => void
  say: (s: string) => void
}

export function PatternPage({ draft, setDraft, onSave, say }: Props) {
  const { chart } = draft
  const [view, setView] = useState<'grid' | 'knit'>('grid')
  const [brush, setBrush] = useState<number>()
  const [undo, setUndo] = useState<PatternDraft[]>([])
  const [picture, setPicture] = useState<Picture>()
  const [error, setError] = useState<string>()
  const [written, setWritten] = useState(true)
  const [busy, setBusy] = useState(false)
  const file = useRef<HTMLInputElement>(null)

  const remember = () => setUndo((u) => [...u.slice(-29), draft])
  const setChart = (p: Partial<Chart>) => setDraft((d) => ({ ...d, chart: { ...d.chart, ...p } }))
  const setTitle = (title: string) => setDraft((d) => ({ ...d, title }))

  /** Zeichnet Vorlage oder Bild nach geänderten Einstellungen neu. */
  const regenerate = (change: Partial<PatternDraft>, chartChange: Partial<Chart> = {}, pic = picture) => {
    remember()
    setDraft((d) => {
      const next = { ...d, ...change, chart: { ...d.chart, ...chartChange } }
      const c = next.chart
      let grid: Grid | undefined
      if (next.source === 'motif') {
        grid = addMargin(drawMotif(next.motif, Math.min(next.size, MAX_W - 2 * next.margin), c.gauge), next.margin)
        // Eine Vorlage hat nur zwei Farben; weitere bleiben zum Ausmalen erhalten.
      } else if (next.source === 'image' && pic) {
        let width = Math.min(next.size, MAX_W)
        let height = heightFor(width, pic.w / pic.h, c.gauge)
        if (height > MAX_H) {
          width = Math.max(1, Math.round((width * MAX_H) / height))
          height = MAX_H
        }
        const q = quantize(sampleImage(pic.data, pic.w, pic.h, width, height), width, height, c.style === 'relief' ? 2 : next.colors)
        const yarns = q.yarns.length > 1 ? q.yarns : nameYarns([q.yarns[0]!.hex, '#c8202f'])
        grid = { width: q.width, height: q.height, cells: q.cells }
        return { ...next, chart: { ...c, ...grid, yarns } }
      } else if (next.source === 'free' && change.size && change.size !== c.width) {
        return { ...next, chart: resize(c, change.size, c.height) }
      }
      return grid ? { ...next, chart: { ...c, ...grid } } : next
    })
  }

  const openImage = async (f: File | undefined) => {
    if (!f) return
    setError(undefined)
    try {
      const url = URL.createObjectURL(f)
      const img = new Image()
      img.src = url
      await img.decode()
      URL.revokeObjectURL(url)
      const scale = Math.min(1, 800 / Math.max(img.naturalWidth, img.naturalHeight))
      const w = Math.max(1, Math.round(img.naturalWidth * scale))
      const h = Math.max(1, Math.round(img.naturalHeight * scale))
      const cv = document.createElement('canvas')
      cv.width = w
      cv.height = h
      const g = cv.getContext('2d')!
      g.drawImage(img, 0, 0, w, h)
      const pic = { data: g.getImageData(0, 0, w, h).data, w, h }
      setPicture(pic)
      regenerate({ source: 'image', size: Math.max(20, Math.min(draft.size, 80)), title: f.name.replace(/\.[^.]+$/, '') }, {}, pic)
    } catch {
      setError('Dieses Bild ließ sich nicht öffnen. Am besten klappen JPG- und PNG-Dateien.')
    }
  }

  const chooseSource = (source: PatternDraft['source']) => {
    if (source === 'free' && draft.source !== 'free') {
      setDraft((d) => ({ ...d, source, size: d.chart.width }))
      setBrush(1)
    } else if (source === 'motif') regenerate({ source, size: Math.min(draft.size, 61), title: motifById(draft.motif).name }, draft.source === 'image' ? { yarns: defaultPattern.chart.yarns } : {})
    else setDraft((d) => ({ ...d, source }))
  }

  const paint = (x: number, y: number) =>
    setDraft((d) => {
      const i = y * d.chart.width + x
      if (d.chart.cells[i] === brush) return d
      const cells = d.chart.cells.slice()
      cells[i] = brush!
      return { ...d, chart: { ...d.chart, cells } }
    })
  const edit = (f: (c: Chart) => Partial<Chart>) => {
    remember()
    setDraft((d) => ({ ...d, chart: { ...d.chart, ...f(d.chart) } }))
  }

  const relief = chart.style === 'relief'
  const swatches = relief
    ? [{ name: 'rechts', hex: '#ffffff' }, { name: 'links', hex: '#dbe3e5' }]
    : chart.yarns
  const rows = useMemo(() => writeRows(chart), [chart])
  const intro = useMemo(() => writeIntro(chart), [chart])
  const hints = useMemo(() => chartHints(chart), [chart])
  const cmWidth = (n: number) => ((n / chart.gauge.stitches) * 10).toLocaleString('de-DE', { maximumFractionDigits: 1 })
  const maxSize = draft.source === 'motif' ? MAX_W - 2 * draft.margin - 1 : MAX_W

  return (
    <>
      <h1>Muster entwerfen</h1>
      <p className="lead">Wähle ein Motiv, lade ein Bild hoch oder zeichne selbst. Du bekommst Strickschrift und Anleitung passend zu deiner Maschenprobe.</p>

      <div className="split">
        <div>
          <section>
            <h2>Motiv</h2>
            <Choice
              label="Herkunft des Motivs"
              value={draft.source}
              onChange={chooseSource}
              options={[{ value: 'motif', label: 'Vorlage' }, { value: 'image', label: 'Eigenes Bild' }, { value: 'free', label: 'Selbst zeichnen' }]}
            />
            {draft.source === 'motif' && (
              <div className="motifs">
                {MOTIFS.map((m) => (
                  <button key={m.id} aria-pressed={draft.motif === m.id} onClick={() => regenerate({ motif: m.id, title: m.name })}>
                    <MotifIcon id={m.id} />
                    {m.name}
                  </button>
                ))}
              </div>
            )}
            {draft.source === 'image' && (
              <>
                <button onClick={() => file.current!.click()}>{picture ? 'Anderes Bild wählen' : 'Bild wählen'}</button>
                <p className="hint">Klare Formen mit wenigen Farben funktionieren am besten. Das Bild bleibt auf deinem Gerät.</p>
                {picture && !relief && (
                  <NumberField label="Anzahl Farben" integer min={2} max={6} value={draft.colors} onChange={(n) => n && regenerate({ colors: n })} />
                )}
              </>
            )}
            <input ref={file} type="file" accept="image/*" hidden onChange={(e) => { void openImage(e.target.files?.[0]); e.target.value = '' }} />
            {error && <p className="notice warn" role="alert">{error}</p>}
            <Choice
              label="Art des Musters"
              value={chart.style}
              onChange={(style) => {
                if (draft.source === 'image' && picture) regenerate({}, { style })
                else edit((c) => ({ style, cells: style === 'relief' ? c.cells.map((v) => (v ? 1 : 0)) : c.cells }))
                if (brush && brush > 1) setBrush(1)
              }}
              options={[{ value: 'color', label: 'Mehrfarbig' }, { value: 'relief', label: 'Rechts-links' }]}
            />
          </section>

          <section>
            <h2>Größe</h2>
            <div className="pair">
              <NumberField
                label="Maschenprobe: Maschen" min={4} max={80} value={chart.gauge.stitches}
                onChange={(n) => n && regenerate({}, { gauge: { ...chart.gauge, stitches: n } })}
              />
              <NumberField
                label="Reihen auf 10 cm" min={4} max={120} value={chart.gauge.rows}
                onChange={(n) => n && regenerate({}, { gauge: { ...chart.gauge, rows: n } })}
              />
              <NumberField label={draft.source === 'free' ? 'Breite' : 'Motivbreite'} unit="M" integer min={3} max={maxSize} value={draft.size} onChange={(n) => n && regenerate({ size: n })} />
              <NumberField
                label="oder in cm" unit="cm" min={1} max={200}
                value={Math.round((draft.size / chart.gauge.stitches) * 100) / 10}
                onChange={(n) => n && regenerate({ size: Math.max(3, Math.min(maxSize, Math.round((n / 10) * chart.gauge.stitches))) })}
              />
              {draft.source === 'motif' && (
                <NumberField label="Freie Maschen rundum" unit="M" integer max={20} value={draft.margin} onChange={(n) => regenerate({ margin: n ?? 0 })} />
              )}
              {draft.source === 'free' && (
                <NumberField label="Höhe" unit="R" integer min={1} max={MAX_H} value={chart.height} onChange={(n) => n && edit((c) => resize(c, c.width, n))} />
              )}
            </div>
            <p className="hint">Strickschrift: {chart.width} Maschen x {chart.height} Reihen. Vorlagen haben immer eine ungerade Breite, damit die Mitte stimmt.</p>
          </section>

          <section>
            <h2>Strickstück</h2>
            <Choice label="Strickart" value={chart.inRound ? 'round' : 'flat'} onChange={(v) => setChart({ inRound: v === 'round' })} options={[{ value: 'flat', label: 'In Reihen' }, { value: 'round', label: 'In Runden' }]} />
            <Choice label="Anordnung" value={chart.layout} onChange={(layout) => setChart({ layout })} options={[{ value: 'single', label: 'Einzelnes Motiv' }, { value: 'repeat', label: 'Fortlaufend' }]} />
            <div className="pair">
              {chart.layout === 'repeat' ? (
                <NumberField label="Motive nebeneinander" integer min={1} max={100} value={chart.repeats} onChange={(n) => n && setChart({ repeats: n })} />
              ) : (
                <NumberField label="Maschen links und rechts vom Motiv zusammen" integer max={600} value={chart.extra} onChange={(n) => setChart({ extra: n ?? 0 })} />
              )}
              {!chart.inRound && <NumberField label="Randmaschen je Seite" integer max={10} value={chart.edge} onChange={(n) => setChart({ edge: n ?? 0 })} />}
            </div>
            <p className="answer"><strong>{castOn(chart)} Maschen anschlagen</strong><small>{cmWidth(castOn(chart))} cm</small></p>
          </section>
        </div>

        <div>
          <section className="chart-section">
            <h2>Strickschrift</h2>
            <Choice label="Ansicht" value={view} onChange={setView} options={[{ value: 'grid', label: 'Raster' }, { value: 'knit', label: 'Gestrickt' }]} />
            <ChartView chart={chart} view={view} onPaint={brush === undefined ? undefined : paint} onPaintStart={remember} />
            <div className="swatches">
              <button aria-pressed={brush === undefined} onClick={() => setBrush(undefined)}>Ansehen</button>
              {swatches.map((y, i) => (
                <button key={i} aria-pressed={brush === i} onClick={() => setBrush(i)} aria-label={`Mit ${y.name} malen`}>
                  <span className="dot" style={{ background: y.hex }} />{y.name}
                </button>
              ))}
              <button
                disabled={!undo.length}
                onClick={() => {
                  setDraft(() => undo[undo.length - 1]!)
                  setUndo((u) => u.slice(0, -1))
                }}
              >
                Rückgängig
              </button>
            </div>
            {brush !== undefined && (
              <div className="row small">
                <button onClick={() => edit((c) => ({ cells: c.cells.map((_, i) => c.cells[i - (i % c.width) + (c.width - 1 - (i % c.width))]!) }))}>Spiegeln</button>
                <button onClick={() => edit((c) => ({ cells: c.cells.map(() => 0) }))}>Alles leeren</button>
              </div>
            )}
            {!relief && (
              <details>
                <summary>Farben ändern</summary>
                <ul className="yarns">
                  {chart.yarns.map((y, i) => (
                    <li key={i}>
                      <input
                        type="color" aria-label={`Farbton ${y.name}`} value={y.hex}
                        onChange={(e) => {
                          const hex = e.target.value
                          setDraft((d) => {
                            const yarns = d.chart.yarns.slice()
                            let name = colorName(hex)
                            for (let n = 2; yarns.some((o, j) => j !== i && o.name === name); n++) name = `${colorName(hex)} ${n}`
                            yarns[i] = { hex, name }
                            return { ...d, chart: { ...d.chart, yarns } }
                          })
                        }}
                      />
                      <input
                        aria-label={`Name von Farbe ${i + 1}`} value={y.name}
                        onChange={(e) => setChart({ yarns: chart.yarns.map((o, j) => (j === i ? { ...o, name: e.target.value } : o)) })}
                      />
                      {chart.yarns.length > 2 && i > 0 && (
                        <button
                          className="quiet" aria-label={`${y.name} entfernen`}
                          onClick={() => {
                            edit((c) => ({
                              yarns: c.yarns.filter((_, j) => j !== i),
                              cells: c.cells.map((v) => (v === i ? 0 : v > i ? v - 1 : v)),
                            }))
                            setBrush(undefined)
                          }}
                        >
                          ✕
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
                {chart.yarns.length < 6 && (
                  <button
                    onClick={() => {
                      const hex = EXTRA_COLORS.find((h) => !chart.yarns.some((y) => y.name === colorName(h))) ?? '#85898c'
                      let name = colorName(hex)
                      for (let n = 2; chart.yarns.some((o) => o.name === name); n++) name = `${colorName(hex)} ${n}`
                      edit((c) => ({ yarns: [...c.yarns, { hex, name }] }))
                    }}
                  >
                    Farbe hinzufügen
                  </button>
                )}
              </details>
            )}
          </section>
        </div>
      </div>

      <section>
        <h2>Anleitung</h2>
        <label className="field">
          <span className="field-label">Name</span>
          <input value={draft.title} onChange={(e) => setTitle(e.target.value)} />
        </label>
        <div className="row actions">
          <button
            className="primary" disabled={busy}
            onClick={async () => {
              setBusy(true)
              await downloadPdf({ title: draft.title || 'Strickmuster', chart, written }).catch(() => say('Das PDF konnte nicht erstellt werden.'))
              setBusy(false)
            }}
          >
            {busy ? 'PDF wird erstellt …' : 'Als PDF herunterladen'}
          </button>
          <button
            onClick={() =>
              onSave({ name: draft.title || 'Strickmuster', data: { chart }, projectId: draft.projectId, onSaved: (projectId) => setDraft((d) => ({ ...d, projectId })) })
            }
          >
            In Projekt speichern
          </button>
        </div>
        <Check label="Ausgeschriebene Reihen ins PDF übernehmen" checked={written} onChange={setWritten} />
        {intro.map((l) => <p key={l}>{l}</p>)}
        <ol className="written">
          {rows.map((r) => <li key={r.row}><strong>{r.label}:</strong> {r.text}</li>)}
        </ol>
        <ul className="checks">{hints.map((h) => <li key={h} className="warn">{h}</li>)}</ul>
      </section>
    </>
  )
}

function MotifIcon({ id }: { id: MotifId }) {
  const path = useMemo(() => {
    const g = drawMotif(id, 17, { stitches: 1, rows: 1 })
    const d = g.cells.map((v, i) => (v ? `M${i % g.width} ${Math.floor(i / g.width)}h1v1h-1z` : '')).join('')
    return { d, box: `0 0 ${g.width} ${g.height}` }
  }, [id])
  return <svg viewBox={path.box} aria-hidden="true"><path d={path.d} fill="currentColor" stroke="currentColor" strokeWidth=".06" /></svg>
}
