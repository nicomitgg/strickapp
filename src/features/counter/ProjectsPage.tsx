import { useEffect, useMemo, useRef, useState } from 'react'
import { writeRow } from '../../core/chart'
import { convert } from '../../core/convert'
import { parse } from '../../core/parser'
import { download, downloadPdf } from '../../lib/pdfExport'
import { exportBackup, newId, newProject, readBackup, type Counter, type Project } from '../../lib/storage'
import { Check, Dialog, NumberField } from '../../ui'
import { ChartView } from '../pattern/ChartView'

interface Props {
  projects: Project[]
  openId?: string
  setOpenId: (id: string | undefined) => void
  put: (p: Project, keepDate?: boolean) => void
  remove: (id: string) => void
  say: (s: string) => void
  editInstruction: (p: Project) => void
  editChart: (p: Project) => void
}

export function ProjectsPage(props: Props) {
  const open = props.projects.find((p) => p.id === props.openId)
  return open ? <ProjectView {...props} project={open} key={open.id} /> : <ProjectList {...props} />
}

function ProjectList({ projects, setOpenId, put, say }: Props) {
  const file = useRef<HTMLInputElement>(null)
  const restore = async (f: File | undefined) => {
    if (!f) return
    try {
      const found = readBackup(await f.text())
      let added = 0
      let kept = 0
      for (const p of found) {
        const mine = projects.find((x) => x.id === p.id)
        // Der neuere Stand gewinnt, damit eine alte Sicherung nichts überschreibt.
        if (mine && mine.updatedAt >= p.updatedAt) {
          kept++
          continue
        }
        put(p, true)
        added++
      }
      say(`${added} ${added === 1 ? 'Projekt' : 'Projekte'} übernommen${kept ? `, ${kept} waren hier schon aktuell` : ''}.`)
    } catch (e) {
      say(e instanceof Error ? e.message : 'Die Datei ließ sich nicht lesen.')
    }
  }
  return (
    <>
      <h1>Projekte & Zähler</h1>
      <section>
        {projects.length === 0 && <p>Noch kein Projekt. Lege eines an, um Reihen zu zählen, oder speichere eine Anleitung oder ein Muster als Projekt.</p>}
        <ul className="projects">
          {projects.map((p) => (
            <li key={p.id}>
              <button onClick={() => setOpenId(p.id)}>
                <span>
                  <strong>{p.name}</strong>
                  <small>{[p.instruction && 'Anleitung', p.chart && 'Muster'].filter(Boolean).join(' und ') || 'Nur Zähler'}</small>
                </span>
                {p.counters[0] && <span className="count">{p.counters[0].value}</span>}
              </button>
            </li>
          ))}
        </ul>
        <button
          className="primary"
          onClick={() => {
            const p = newProject('Neues Projekt')
            put(p)
            setOpenId(p.id)
          }}
        >
          Neues Projekt
        </button>
      </section>
      <section>
        <h2>Sicherung</h2>
        <p className="hint">Deine Projekte liegen nur auf diesem Gerät. Mit einer Sicherungsdatei kannst du sie aufheben oder auf ein anderes Gerät mitnehmen.</p>
        <div className="row">
          <button
            disabled={!projects.length}
            onClick={() => download(new Blob([exportBackup(projects)], { type: 'application/json' }), `strickapp-${new Date().toISOString().slice(0, 10)}.json`)}
          >
            Sicherung herunterladen
          </button>
          <button onClick={() => file.current!.click()}>Sicherung einlesen</button>
        </div>
        <input ref={file} type="file" accept="application/json,.json" hidden onChange={(e) => { void restore(e.target.files?.[0]); e.target.value = '' }} />
      </section>
    </>
  )
}

function useWakeLock(on: boolean) {
  useEffect(() => {
    if (!on || !('wakeLock' in navigator)) return
    let lock: WakeLockSentinel | undefined
    let stopped = false
    const request = () => {
      if (document.visibilityState !== 'visible') return
      navigator.wakeLock.request('screen').then(
        (l) => (stopped ? void l.release() : (lock = l)),
        () => undefined,
      )
    }
    request()
    document.addEventListener('visibilitychange', request)
    return () => {
      stopped = true
      document.removeEventListener('visibilitychange', request)
      void lock?.release()
    }
  }, [on])
}

export function step(c: Counter, by: 1 | -1): Counter {
  if (c.loop && c.target) {
    if (by > 0 && c.value >= c.target) return { ...c, value: 1, rounds: (c.rounds ?? 0) + 1 }
    if (by < 0 && c.value <= 1 && c.rounds) return { ...c, value: c.target, rounds: c.rounds - 1 }
  }
  return { ...c, value: Math.max(0, c.value + by) }
}

function ProjectView({ project: p, put, remove, setOpenId, say, editInstruction, editChart }: Props & { project: Project }) {
  const [awake, setAwake] = useState(true)
  const [settings, setSettings] = useState<string>()
  const [confirm, setConfirm] = useState(false)
  const [busy, setBusy] = useState(false)
  useWakeLock(awake)

  const change = (counters: Counter[]) => put({ ...p, counters, history: [...p.history.slice(-49), p.counters] })
  const replace = (c: Counter) => change(p.counters.map((x) => (x.id === c.id ? c : x)))
  const rows = p.counters[0]
  const chart = p.chart
  // Der Zähler zeigt fertige Reihen, gestrickt wird gerade die nächste.
  const active = chart && rows ? (rows.value % chart.height) + 1 : undefined
  const current = chart && active ? writeRow(chart, active) : undefined
  const segments = useMemo(
    () => p.instruction && convert(p.instruction.text, parse(p.instruction.text, p.instruction.sizes), p.instruction).segments,
    [p.instruction],
  )
  const edited = p.counters.find((c) => c.id === settings)

  return (
    <>
      <button className="quiet back" onClick={() => setOpenId(undefined)}>← Alle Projekte</button>
      <input className="title-input" aria-label="Name des Projekts" value={p.name} onChange={(e) => put({ ...p, name: e.target.value })} />

      <section className="counters">
        {p.counters.map((c, i) => (
          <div className={`counter${i === 0 ? ' main' : ''}`} key={c.id}>
            <div className="counter-head">
              <h2>{c.name}</h2>
              <button className="quiet" onClick={() => setSettings(c.id)} aria-label={`${c.name} einstellen`}>Einstellen</button>
            </div>
            <p className="value" aria-live="polite">
              {c.value}
              {c.target ? <small> von {c.target}</small> : null}
            </p>
            {c.target && !c.loop && c.value >= c.target ? <p className="done">Ziel erreicht</p> : null}
            {c.loop && c.target ? <p className="hint">{c.rounds ?? 0} {c.rounds === 1 ? 'Durchgang' : 'Durchgänge'} fertig</p> : null}
            <div className="counter-buttons">
              <button onClick={() => replace(step(c, -1))} disabled={!c.value} aria-label={`${c.name}: eins weniger`}>−</button>
              <button className="primary plus" onClick={() => replace(step(c, 1))} aria-label={`${c.name}: eins mehr`}>+</button>
            </div>
          </div>
        ))}
      </section>
      <div className="row">
        <button disabled={!p.history.length} onClick={() => put({ ...p, counters: p.history[p.history.length - 1]!, history: p.history.slice(0, -1) })}>Rückgängig</button>
        <button onClick={() => change([...p.counters, { id: newId(), name: 'Weiterer Zähler', value: 0 }])}>Zähler hinzufügen</button>
      </div>
      {'wakeLock' in navigator && <Check label="Bildschirm anlassen" checked={awake} onChange={setAwake} />}

      {chart && (
        <section>
          <h2>Muster</h2>
          {current && <p className="answer now"><strong>{current.label}</strong><span>{current.text}</span></p>}
          <ChartView chart={chart} view="grid" activeRow={active} />
          <p className="hint">Markiert ist die Reihe, die du als Nächstes strickst, nach dem Zähler „{rows?.name}“.</p>
          <button onClick={() => editChart(p)}>Muster bearbeiten</button>
        </section>
      )}
      {segments && (
        <section>
          <h2>Anleitung</h2>
          <div className="instruction read">
            {segments.map((s, i) => (s.changed ? <strong key={i}>{s.text}</strong> : <span key={i}>{s.text}</span>))}
          </div>
          {p.instruction?.source && <p className="hint">Quelle: <a href={p.instruction.source} target="_blank" rel="noreferrer">Originalseite öffnen</a></p>}
          <button onClick={() => editInstruction(p)}>Anleitung bearbeiten</button>
        </section>
      )}
      <section>
        <label className="field">
          <span className="field-label">Notizen</span>
          <textarea rows={4} value={p.notes} onChange={(e) => put({ ...p, notes: e.target.value })} />
        </label>
        <div className="row">
          {(chart || p.instruction) && (
            <button
              className="primary" disabled={busy}
              onClick={async () => {
                setBusy(true)
                await downloadPdf({ title: p.name || 'Strickprojekt', instruction: p.instruction, chart }).catch(() => say('Das PDF konnte nicht erstellt werden.'))
                setBusy(false)
              }}
            >
              {busy ? 'PDF wird erstellt …' : 'Als PDF herunterladen'}
            </button>
          )}
          <button className="danger" onClick={() => setConfirm(true)}>Projekt löschen</button>
        </div>
      </section>

      {confirm && (
        <Dialog title="Projekt löschen?" onClose={() => setConfirm(false)}>
          <p>„{p.name}“ wird mit Zählern, Anleitung, Muster und Notizen endgültig gelöscht.</p>
          <div className="row">
            <button className="danger" onClick={() => remove(p.id)}>Projekt löschen</button>
            <button onClick={() => setConfirm(false)}>Abbrechen</button>
          </div>
        </Dialog>
      )}
      {edited && (
        <Dialog title="Zähler einstellen" onClose={() => setSettings(undefined)}>
          <label className="field">
            <span className="field-label">Name</span>
            <input value={edited.name} onChange={(e) => replace({ ...edited, name: e.target.value })} />
          </label>
          <div className="pair">
            <NumberField label="Stand" integer max={99999} value={edited.value} onChange={(n) => replace({ ...edited, value: n ?? 0 })} />
            <NumberField label="Ziel (freiwillig)" integer max={99999} value={edited.target} onChange={(n) => replace({ ...edited, target: n || undefined })} />
          </div>
          {edited.target ? (
            <Check label="Nach dem Ziel wieder bei 1 beginnen, zum Beispiel für einen Rapport" checked={!!edited.loop} onChange={(loop) => replace({ ...edited, loop, rounds: 0 })} />
          ) : null}
          <div className="row">
            <button className="primary" onClick={() => setSettings(undefined)}>Fertig</button>
            {p.counters.length > 1 && (
              <button className="danger" onClick={() => { change(p.counters.filter((c) => c.id !== edited.id)); setSettings(undefined) }}>Zähler entfernen</button>
            )}
          </div>
        </Dialog>
      )}
    </>
  )
}
