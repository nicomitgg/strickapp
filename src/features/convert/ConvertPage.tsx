import { useEffect, useMemo, useRef, useState } from 'react'
import type { SaveRequest } from '../../App'
import { convert, formatNumber, plainText, type Converted, type Override, type Segment } from '../../core/convert'
import { estimateYarn, ratio, validGauge } from '../../core/gauge'
import { parse, type Kind } from '../../core/parser'
import { extractPattern } from '../../core/webText'
import type { Arrival, Incoming } from '../../lib/incoming'
import { downloadPdf } from '../../lib/pdfExport'
import { readPdf } from '../../lib/pdfImport'
import type { Instruction } from '../../lib/storage'
import { Check, Choice, Dialog, NumberField } from '../../ui'
import { DropsImport } from './DropsImport'
import { EXAMPLE } from './example'
import { QuickForm } from './QuickForm'

export interface ConvertDraft {
  ins: Instruction
  projectId?: string
  withOriginal: boolean
  mode: 'text' | 'drops' | 'form'
}

export const emptyConvert: ConvertDraft = {
  ins: {
    title: '',
    text: '',
    sizes: [],
    size: 0,
    from: { stitches: 0, rows: 0 },
    to: { stitches: 0, rows: 0 },
    repeat: { multiple: 1, extra: 0 },
    showRows: true,
    overrides: {},
  },
  withOriginal: false,
  mode: 'text',
}

interface Props {
  draft: ConvertDraft
  setDraft: (u: (d: ConvertDraft) => ConvertDraft) => void
  onSave: (r: SaveRequest) => void
  say: (s: string) => void
  /** Von außen übergebene Anleitung, die noch übernommen werden muss. */
  arrival?: Arrival
  onArrived?: () => void
}

const firstLine = (text: string) => text.trim().split('\n')[0]!.trim().slice(0, 60)

export function ConvertPage({ draft, setDraft, onSave, say, arrival, onArrived }: Props) {
  const { ins } = draft
  const set = (p: Partial<Instruction>) => setDraft((d) => ({ ...d, ins: { ...d.ins, ...p } }))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()
  const [editing, setEditing] = useState<number>()
  const [editText, setEditText] = useState(false)
  const [waiting, setWaiting] = useState<Incoming>()
  /** Letzte Übernahme von einer Webseite, um auf den ganzen Text zurückgehen zu können. */
  const [web, setWeb] = useState<Incoming & { removed: number }>()
  const [askReset, setAskReset] = useState(false)
  /** Zählt hoch, damit das Zahlenformular beim Zurücksetzen neu beginnt. */
  const [resets, setResets] = useState(0)
  const [formDirty, setFormDirty] = useState(false)
  const file = useRef<HTMLInputElement>(null)

  const parsed = useMemo(() => parse(ins.text, ins.sizes), [ins.text, ins.sizes])
  const size = Math.min(ins.size, parsed.sizes.length - 1)
  const ready = !!ins.text.trim() && validGauge(ins.from) && validGauge(ins.to)
  const result = useMemo(() => (ready ? convert(ins.text, parsed, { ...ins, size }) : undefined), [ready, ins, parsed, size])

  const setText = (text: string, title?: string) => {
    const p = parse(text)
    setDraft((d) => ({
      ...d,
      ins: {
        ...d.ins,
        text,
        title: title ?? (d.ins.title && d.ins.title !== firstLine(d.ins.text) ? d.ins.title : firstLine(text)),
        from: p.gauge ?? d.ins.from,
        overrides: {},
        size: Math.min(d.ins.size, p.sizes.length - 1),
      },
    }))
  }
  /** Neue Anleitung: nur die eigene Maschenprobe bleibt stehen. */
  const loadNew = (text: string, title = '', source?: string) => {
    setDraft((d) => ({ ...emptyConvert, withOriginal: d.withOriginal, ins: { ...emptyConvert.ins, to: d.ins.to, source } }))
    setText(text, title || firstLine(text))
    setEditText(false)
    setWeb(undefined)
    setError(undefined)
  }
  const { from, to } = ins
  const dirty = !!ins.text || formDirty || !!(from.stitches || from.rows || to.stitches || to.rows)
  const resetAll = () => {
    setDraft((d) => ({ ...emptyConvert, mode: d.mode }))
    setResets((n) => n + 1)
    setEditText(false)
    setWeb(undefined)
    setError(undefined)
    setAskReset(false)
    say('Alle Eingaben sind gelöscht.')
  }
  const loadWeb = (i: Incoming) => {
    setWaiting(undefined)
    const { text, removed } = extractPattern(i.text)
    loadNew(text, i.title, i.source)
    if (removed) setWeb({ ...i, removed })
  }
  const receive = (i: Incoming) => {
    if (i.text.trim().length < 40) {
      setDraft((d) => ({ ...d, mode: 'drops' }))
      say('Es kam nur der Link an, nicht der Text. Markiere auf der Seite zuerst die Anleitung und teile dann die Markierung.')
    } else if (ins.text.trim()) setWaiting(i)
    else loadWeb(i)
  }
  useEffect(() => {
    if (!arrival) return
    onArrived?.()
    if (arrival.kind === 'text') receive(arrival.data)
    if (arrival.kind === 'file') void openPdf(arrival.file, true)
  }, [arrival])

  const openPdf = async (f: File | undefined, ask = false) => {
    if (!f) return
    setBusy(true)
    setError(undefined)
    setDraft((d) => ({ ...d, mode: 'text' }))
    try {
      const text = await readPdf(await f.arrayBuffer())
      if (text.replace(/\s/g, '').length < 40)
        setError('In dieser PDF steckt kein lesbarer Text, vermutlich ist sie eingescannt. Tippe die Zahlen unter „Einzelne Zahlen“ ein.')
      else if (ask && ins.text.trim()) setWaiting({ text, title: firstLine(text) })
      else loadNew(text)
    } catch {
      setError('Diese PDF ließ sich nicht öffnen. Kopiere stattdessen den Text der Anleitung und füge ihn hier ein.')
    }
    setBusy(false)
  }

  return (
    <>
      <h1>Anleitung umrechnen</h1>
      <p className="lead">Füge eine Anleitung ein und gib deine Maschenprobe an. Die Maschen- und Reihenzahlen werden für dich neu berechnet.</p>
      <button className="reset" disabled={!dirty || busy} onClick={() => setAskReset(true)}>Alles zurücksetzen</button>

      <section>
        <h2>Anleitung</h2>
        <Choice
          label="Art der Eingabe"
          value={draft.mode}
          onChange={(mode) => setDraft((d) => ({ ...d, mode }))}
          options={[{ value: 'text', label: 'Text oder PDF' }, { value: 'drops', label: 'Von Drops' }, { value: 'form', label: 'Einzelne Zahlen' }]}
        />
        {draft.mode === 'drops' && <DropsImport onText={receive} say={say} />}
        {draft.mode === 'text' && (
          <>
            {ins.text && !editText ? (
              <div className="loaded">
                <p>
                  <strong>{ins.title || 'Anleitung'}</strong>
                  <small>{parsed.tokens.length} Zahlen erkannt</small>
                </p>
                {ins.source && <p className="hint">Quelle: <a href={ins.source} target="_blank" rel="noreferrer">Originalseite öffnen</a></p>}
                {web && (
                  <div className="notice review plain">
                    <p>{web.removed} {web.removed === 1 ? 'Zeile' : 'Zeilen'} der Webseite, die nicht zur Anleitung gehören, sind weggelassen. Fehlt etwas?</p>
                    <button onClick={() => loadNew(web.text.trim(), web.title, web.source)}>Ganzen Text verwenden</button>
                  </div>
                )}
                <div className="row">
                  <button onClick={() => setEditText(true)}>Text bearbeiten</button>
                  <button onClick={() => file.current!.click()} disabled={busy}>Andere PDF</button>
                  <button
                    onClick={() => {
                      const old = draft
                      setDraft((d) => ({ ...emptyConvert, ins: { ...emptyConvert.ins, to: d.ins.to } }))
                      if (!old.projectId && Object.keys(old.ins.overrides).length) say('Eingaben geleert.')
                    }}
                  >
                    Neue Anleitung
                  </button>
                </div>
              </div>
            ) : (
              <>
                <label className="field">
                  <span className="field-label">Text der Anleitung</span>
                  <textarea
                    rows={9}
                    value={ins.text}
                    placeholder="Anleitung kopieren und hier einfügen"
                    onChange={(e) => {
                      setEditText(true)
                      setText(e.target.value)
                    }}
                    onPaste={(e) => {
                      if (!ins.text.trim()) {
                        e.preventDefault()
                        loadNew(e.clipboardData.getData('text'))
                      }
                    }}
                  />
                </label>
                <div className="row">
                  {ins.text ? (
                    <button className="primary" onClick={() => setEditText(false)}>Text übernehmen</button>
                  ) : (
                    <>
                      <button onClick={() => file.current!.click()} disabled={busy}>{busy ? 'PDF wird gelesen …' : 'PDF hochladen'}</button>
                      <button onClick={() => loadNew(EXAMPLE)}>Beispiel ansehen</button>
                    </>
                  )}
                </div>
              </>
            )}
            <input
              ref={file}
              type="file"
              accept="application/pdf,.pdf"
              hidden
              onChange={(e) => {
                void openPdf(e.target.files?.[0])
                e.target.value = ''
              }}
            />
            {error && <p className="notice warn" role="alert">{error}</p>}
          </>
        )}
      </section>

      <section>
        <h2>Maschenproben auf 10 x 10 cm</h2>
        <div className="gauges">
          <fieldset>
            <legend>In der Anleitung</legend>
            <NumberField label="Maschen" value={ins.from.stitches} min={1} max={80} onChange={(n) => set({ from: { ...ins.from, stitches: n ?? 0 } })} />
            <NumberField label="Reihen" value={ins.from.rows || undefined} max={120} onChange={(n) => set({ from: { ...ins.from, rows: n ?? 0 } })} />
          </fieldset>
          <fieldset className="mine">
            <legend>Deine</legend>
            <NumberField label="Maschen" value={ins.to.stitches} min={1} max={80} onChange={(n) => set({ to: { ...ins.to, stitches: n ?? 0 } })} />
            <NumberField label="Reihen" value={ins.to.rows || undefined} max={120} onChange={(n) => set({ to: { ...ins.to, rows: n ?? 0 } })} />
          </fieldset>
        </div>
        {draft.mode === 'text' && ins.text && (
          <>
            {parsed.sizes.length > 1 && (
              <label className="field">
                <span className="field-label">Deine Größe</span>
                <select value={size} onChange={(e) => set({ size: Number(e.target.value) })}>
                  {parsed.sizes.map((s, i) => <option key={i} value={i}>{s}</option>)}
                </select>
              </label>
            )}
            <details>
              <summary>Rapport und weitere Einstellungen</summary>
              <p className="hint">Mit Rapport wird jede gesamte Maschenzahl (Anschlag, „= 156 Maschen“) so gerundet, dass das Muster aufgeht.</p>
              <div className="pair">
                <NumberField label="Vielfaches von" unit="M" integer min={1} max={200} value={ins.repeat.multiple} onChange={(n) => set({ repeat: { ...ins.repeat, multiple: n ?? 1 } })} />
                <NumberField label="plus Randmaschen" unit="M" integer max={50} value={ins.repeat.extra} onChange={(n) => set({ repeat: { ...ins.repeat, extra: n ?? 0 } })} />
              </div>
              <SizesField sizes={ins.sizes.length ? ins.sizes : parsed.sizes} onChange={(sizes) => set({ sizes, size: 0, overrides: {} })} />
              <Check label="Hinter Längen in cm auch die Reihenzahl zeigen" checked={ins.showRows} onChange={(showRows) => set({ showRows })} />
            </details>
          </>
        )}
      </section>

      {draft.mode === 'form' && (
        <QuickForm
          key={resets}
          onDirty={setFormDirty}
          from={ins.from}
          to={ins.to}
          onUse={(text) => {
            const { from } = ins
            loadNew(text)
            setDraft((d) => ({ ...d, mode: 'text', ins: { ...d.ins, from, title: 'Meine Zahlen' } }))
          }}
        />
      )}

      {draft.mode === 'text' && ins.text && !ready && (
        <p className="notice">Trage beide Maschenproben ein, dann erscheint hier die umgerechnete Anleitung.</p>
      )}
      {draft.mode === 'text' && result && (
        <Result draft={draft} setDraft={setDraft} result={result} onEdit={setEditing} onSave={onSave} say={say} size={size} />
      )}
      {(ins.from.stitches > 0 && ins.to.stitches > 0) && <YarnEstimate ins={ins} />}

      {askReset && (
        <Dialog title="Alle Eingaben löschen?" onClose={() => setAskReset(false)}>
          <p>
            Anleitung, Maschenproben, Einstellungen und eingetippte Zahlen werden geleert.
            {ins.text && !draft.projectId && ' Diese Anleitung ist noch in keinem Projekt gespeichert.'} Gespeicherte Projekte und Zähler bleiben erhalten.
          </p>
          <div className="row">
            <button className="danger" onClick={resetAll}>Alles zurücksetzen</button>
            <button onClick={() => setAskReset(false)}>Abbrechen</button>
          </div>
        </Dialog>
      )}
      {waiting && (
        <Dialog title="Neue Anleitung übernehmen?" onClose={() => setWaiting(undefined)}>
          <p>
            „{waiting.title || firstLine(extractPattern(waiting.text).text)}“ ersetzt die Anleitung „{ins.title || firstLine(ins.text)}“, die gerade geöffnet ist.
            {draft.projectId ? ' Im Projekt gespeicherte Stände bleiben erhalten.' : ' Sie ist noch in keinem Projekt gespeichert.'}
          </p>
          <div className="row">
            <button className="primary" onClick={() => loadWeb(waiting)}>Neue Anleitung übernehmen</button>
            <button onClick={() => setWaiting(undefined)}>Bisherige behalten</button>
          </div>
        </Dialog>
      )}
      {editing !== undefined && result && (
        <TokenDialog
          segment={result.segments.find((s) => s.token?.id === editing)!}
          text={ins.text}
          sizes={parsed.sizes}
          override={ins.overrides[editing]}
          onClose={() => setEditing(undefined)}
          onChange={(o) => {
            const overrides = { ...ins.overrides }
            if (o) overrides[editing] = o
            else delete overrides[editing]
            set({ overrides })
          }}
        />
      )}
    </>
  )
}

function SizesField(props: { sizes: string[]; onChange: (s: string[]) => void }) {
  const [text, setText] = useState(props.sizes.join(', '))
  return (
    <label className="field">
      <span className="field-label">Größen der Anleitung, mit Komma getrennt</span>
      <input
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={() => {
          const sizes = text.split(',').map((s) => s.trim()).filter(Boolean)
          if (sizes.join() !== props.sizes.join()) props.onChange(sizes)
        }}
      />
    </label>
  )
}

function Result(props: Omit<Props, 'setDraft'> & {
  setDraft: Props['setDraft']
  result: Converted
  size: number
  onEdit: (id: number) => void
}) {
  const { draft, result, setDraft, onEdit, say } = props
  const { ins, withOriginal } = draft
  const [pdfBusy, setPdfBusy] = useState(false)
  const open = result.segments.filter((s) => s.token && !s.token.sure && !ins.overrides[s.token.id])
  const instruction = { ...ins, size: props.size }
  const warnings = result.checks.filter((c) => c.level === 'warn')
  const fine = result.checks.filter((c) => c.level === 'ok')

  return (
    <>
      <section>
        <h2>Deine Anleitung</h2>
        {open.length > 0 ? (
          <div className="notice review">
            <p>
              <strong>{open.length === 1 ? '1 Stelle ist' : `${open.length} Stellen sind`} unsicher.</strong> Sie sind gestrichelt umrandet.
              Tippe eine Zahl an, um sie zu prüfen oder zu ändern.
            </p>
            <button onClick={() => onEdit(open[0]!.token!.id)}>Nächste prüfen</button>
          </div>
        ) : (
          <p className="hint">Farbige Zahlen wurden umgerechnet. Tippe eine Zahl an, um sie zu ändern.</p>
        )}
        <Check label="Originalzahlen daneben zeigen" checked={withOriginal} onChange={(v) => setDraft((d) => ({ ...d, withOriginal: v }))} />
        <div className="instruction">
          {result.segments.map((s, i) =>
            s.token ? (
              <NumberButton key={i} s={s} open={open.includes(s)} withOriginal={withOriginal} onClick={() => onEdit(s.token!.id)} />
            ) : (
              <span key={i}>{s.text}</span>
            ),
          )}
        </div>
        <div className="row actions">
          <button
            className="primary"
            disabled={pdfBusy}
            onClick={async () => {
              setPdfBusy(true)
              await downloadPdf({ title: ins.title || 'Strickanleitung', instruction, withOriginal }).catch(() => say('Das PDF konnte nicht erstellt werden.'))
              setPdfBusy(false)
            }}
          >
            {pdfBusy ? 'PDF wird erstellt …' : 'Als PDF herunterladen'}
          </button>
          <button
            onClick={() =>
              props.onSave({
                name: ins.title || 'Strickanleitung',
                data: { instruction },
                projectId: draft.projectId,
                onSaved: (projectId) => setDraft((d) => ({ ...d, projectId })),
              })
            }
          >
            In Projekt speichern
          </button>
          <button
            onClick={() =>
              navigator.clipboard
                .writeText(plainText(result, withOriginal))
                .then(() => say('Text kopiert.'))
                .catch(() => say('Kopieren ist in diesem Browser gesperrt.'))
            }
          >
            Text kopieren
          </button>
        </div>
      </section>

      <section>
        <h2>Kontrolle</h2>
        {result.sizeTip && <p className="notice"><strong>Tipp:</strong> {result.sizeTip}</p>}
        {result.widths.length > 0 && (
          <div className="table-wrap">
            <table>
              <thead>
                <tr><th>Stelle</th><th>Original</th><th>Neu</th></tr>
              </thead>
              <tbody>
                {result.widths.map((w, i) => (
                  <tr key={i}>
                    <td>{w.context}</td>
                    <td>{w.before} M <small>{formatNumber(w.cmBefore)} cm</small></td>
                    <td><strong>{w.after} M</strong> <small>{formatNumber(w.cmAfter)} cm</small></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <ul className="checks">
          {warnings.map((c, i) => <li key={i} className="warn">{c.text}</li>)}
          {result.hints.map((h) => <li key={h} className="warn">{h}</li>)}
          {fine.map((c, i) => <li key={`ok${i}`} className="ok">{c.text}</li>)}
        </ul>
        <p className="hint">
          Die App erkennt nicht jede Formulierung. Lies die Anleitung vor dem Anschlagen einmal durch. Zahlen in Worten („zwei Maschen“) und Diagramme bleiben unverändert.
        </p>
      </section>
    </>
  )
}

function NumberButton({ s, open, withOriginal, onClick }: { s: Segment; open: boolean; withOriginal: boolean; onClick: () => void }) {
  const cls = ['num', s.changed && 'changed', open && 'open', s.manual && 'manual'].filter(Boolean).join(' ')
  return (
    <>
      <button className={cls} onClick={onClick} title={s.changed ? `Im Original: ${s.original}` : undefined}>
        {s.text}
        {open && <span className="sr"> (unsicher)</span>}
      </button>
      {withOriginal && s.changed && <span className="orig"> [{s.original}]</span>}
    </>
  )
}

const KINDS: { value: Kind; label: string }[] = [
  { value: 'stitches', label: 'Maschen, umrechnen' },
  { value: 'rows', label: 'Reihen, umrechnen' },
  { value: 'times', label: 'Anzahl Zu-/Abnahmen, umrechnen' },
  { value: 'keep', label: 'Nicht umrechnen' },
]

function TokenDialog(props: {
  segment: Segment
  text: string
  sizes: string[]
  override?: Override
  onChange: (o: Override | undefined) => void
  onClose: () => void
}) {
  const { segment, text, override } = props
  const t = segment.token!
  const kind = segment.kind!
  const before = text.slice(Math.max(0, t.start - 70), t.start)
  const after = text.slice(t.end, t.end + 60)
  const special = t.kind === 'shaping' || t.kind === 'gaugeSt' || t.kind === 'gaugeRow' || t.kind === 'cm'
  const options = special
    ? [{ value: t.kind, label: t.kind === 'shaping' ? 'Zu-/Abnahmen, neu verteilen' : t.kind === 'cm' ? 'Länge in cm, bleibt gleich' : 'Maschenprobe, ersetzen' }, { value: 'keep' as Kind, label: 'Nicht umrechnen' }]
    : KINDS
  const shown = kind === 'shaping' ? undefined : Number(segment.text.replace(',', '.'))
  return (
    <Dialog title="Zahl prüfen" onClose={props.onClose}>
      <blockquote>…{before}<mark>{text.slice(t.start, t.end)}</mark>{after}…</blockquote>
      {t.note && <p className="hint">{t.note}</p>}
      <p className="from-to">
        <span>{segment.original}</span>
        <span aria-label="wird zu">→</span>
        <strong>{segment.text}</strong>
      </p>
      <label className="field">
        <span className="field-label">Was ist das für eine Zahl?</span>
        <select value={kind} onChange={(e) => props.onChange({ total: override?.total, kind: e.target.value as Kind })}>
          {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      </label>
      {(kind !== 'shaping' || t.shaping) && (
        <NumberField
          label={kind === 'shaping' ? 'Anzahl selbst festlegen' : 'Ergebnis selbst festlegen'}
          value={override?.value ?? (Number.isFinite(shown) ? shown : undefined)}
          min={kind === 'shaping' ? 1 : 0}
          max={5000}
          integer={kind !== 'cm' && kind !== 'keep' && kind !== 'gaugeSt' && kind !== 'gaugeRow'}
          onChange={(value) => props.onChange({ ...override, value })}
        />
      )}
      {kind === 'stitches' && (
        <Check
          label="Gesamte Maschenzahl auf der Nadel (Rapport beachten)"
          checked={override?.total ?? t.total}
          onChange={(total) => props.onChange({ ...override, total })}
        />
      )}
      <div className="row">
        <button
          className="primary"
          onClick={() => {
            // Auch ohne Änderung gilt die Stelle danach als geprüft.
            if (!override) props.onChange({ kind })
            props.onClose()
          }}
        >
          Stimmt so
        </button>
        {override && (
          <button onClick={() => { props.onChange(undefined); props.onClose() }}>Zurücksetzen</button>
        )}
      </div>
    </Dialog>
  )
}

function YarnEstimate({ ins }: { ins: Instruction }) {
  const [grams, setGrams] = useState<number>()
  const [oldM, setOldM] = useState<number>()
  const [newM, setNewM] = useState<number>()
  const total = grams && oldM && newM ? estimateYarn(grams, oldM, newM, ratio(ins.from, ins.to)) : undefined
  return (
    <section>
      <details>
        <summary>Garnmenge schätzen</summary>
        <div className="triple">
          <NumberField label="Menge im Original" unit="g" min={1} value={grams} onChange={setGrams} />
          <NumberField label="Lauflänge Originalgarn" unit="m / 50 g" min={1} value={oldM} onChange={setOldM} />
          <NumberField label="Lauflänge deines Garns" unit="m / 50 g" min={1} value={newM} onChange={setNewM} />
        </div>
        {total && (
          <p className="notice">
            Ungefähr <strong>{Math.ceil(total / 50) * 50} g</strong> ({Math.ceil(total / 50)} Knäuel zu 50 g). Das ist eine grobe Schätzung, plane ein Knäuel Reserve ein.
          </p>
        )}
      </details>
    </section>
  )
}
