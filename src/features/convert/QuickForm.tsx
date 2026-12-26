import { useEffect, useState } from 'react'
import { formatNumber } from '../../core/convert'
import { distribute, ratio, rowsForCm, scaleRows, scaleStitches, validGauge, widthCm, type Gauge } from '../../core/gauge'
import { NumberField } from '../../ui'

type EntryKind = 'stitches' | 'rows' | 'cm' | 'shaping'
interface Entry {
  id: number
  kind: EntryKind
  name: string
  a?: number
  b?: number
}

const LABEL: Record<EntryKind, string> = {
  stitches: 'Maschen',
  rows: 'Reihen',
  cm: 'Länge in cm',
  shaping: 'Zu- oder Abnahmen',
}

const start: Entry[] = [
  { id: 1, kind: 'stitches', name: 'Anschlag' },
  { id: 2, kind: 'shaping', name: 'Abnahmen' },
  { id: 3, kind: 'cm', name: 'Länge' },
]

function answer(e: Entry, from: Gauge, to: Gauge): { main: string; more?: string } | undefined {
  if (!e.a) return undefined
  const r = ratio(from, to)
  if (e.kind === 'stitches') {
    const n = scaleStitches(e.a, r.st)
    return { main: `${n} Maschen`, more: `${formatNumber(widthCm(e.a, from))} cm vorher, ${formatNumber(widthCm(n, to))} cm neu` }
  }
  if (e.kind === 'cm') return to.rows ? { main: `${rowsForCm(e.a, to)} Reihen` } : { main: 'Deine Reihen fehlen' }
  if (e.kind === 'rows') return from.rows && to.rows ? { main: `${scaleRows(e.a, r.row)} Reihen` } : { main: 'Reihen der Maschenproben fehlen' }
  if (!e.b) return undefined
  const s = distribute(e.a, e.b, 'row', r)
  return {
    main: s.parts.map((p) => `${p.times} x in jeder ${p.every}. Reihe`).join(', dann '),
    more: `insgesamt ${s.times} x`,
  }
}

const asText = (e: Entry) => {
  if (!e.a) return ''
  const n = (v: number) => formatNumber(v)
  if (e.kind === 'shaping') return e.b ? `${e.name}: in jeder ${n(e.b)}. Reihe insgesamt ${n(e.a)} x` : ''
  return `${e.name}: ${n(e.a)} ${{ stitches: 'Maschen', rows: 'Reihen', cm: 'cm' }[e.kind]}`
}

export function QuickForm({ from, to, onUse, onDirty }: {
  from: Gauge
  to: Gauge
  onUse: (text: string) => void
  /** Meldet, ob etwas eingetragen oder geändert wurde. */
  onDirty: (dirty: boolean) => void
}) {
  const [entries, setEntries] = useState(start)
  const dirty = entries !== start
  useEffect(() => {
    onDirty(dirty)
    return () => onDirty(false)
  }, [dirty, onDirty])
  const set = (id: number, p: Partial<Entry>) => setEntries((all) => all.map((e) => (e.id === id ? { ...e, ...p } : e)))
  const ok = validGauge(from) && validGauge(to)
  const text = entries.map(asText).filter(Boolean).join('\n')
  return (
    <section>
      <h2>Einzelne Zahlen</h2>
      {!ok && <p className="notice">Trage zuerst beide Maschenproben ein.</p>}
      <ul className="entries">
        {entries.map((e) => {
          const res = ok ? answer(e, from, to) : undefined
          return (
            <li key={e.id}>
              <div className="entry-head">
                <input aria-label="Bezeichnung" value={e.name} onChange={(x) => set(e.id, { name: x.target.value })} />
                <select aria-label="Art" value={e.kind} onChange={(x) => set(e.id, { kind: x.target.value as EntryKind })}>
                  {Object.entries(LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                </select>
                <button className="quiet" aria-label={`${e.name} entfernen`} onClick={() => setEntries((all) => all.filter((x) => x.id !== e.id))}>✕</button>
              </div>
              <div className="pair">
                <NumberField
                  label={e.kind === 'shaping' ? 'Wie oft' : LABEL[e.kind]}
                  unit={e.kind === 'shaping' ? 'x' : undefined}
                  integer={e.kind !== 'cm'}
                  min={e.kind === 'cm' ? 0 : 1}
                  max={5000}
                  value={e.a}
                  onChange={(a) => set(e.id, { a })}
                />
                {e.kind === 'shaping' && <NumberField label="In jeder" unit=". Reihe" integer min={1} max={200} value={e.b} onChange={(b) => set(e.id, { b })} />}
              </div>
              {res && <p className="answer"><strong>{res.main}</strong>{res.more && <small>{res.more}</small>}</p>}
            </li>
          )
        })}
      </ul>
      <div className="row">
        <button onClick={() => setEntries((all) => [...all, { id: Date.now(), kind: 'stitches', name: 'Weitere Angabe' }])}>Angabe hinzufügen</button>
        <button className="primary" disabled={!ok || !text} onClick={() => onUse(text)}>Als Anleitung übernehmen</button>
      </div>
      <p className="hint">Übernommene Zahlen kannst du danach als PDF herunterladen oder in einem Projekt speichern.</p>
    </section>
  )
}
