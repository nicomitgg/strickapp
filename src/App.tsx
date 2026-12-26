import { useCallback, useEffect, useRef, useState } from 'react'
import { ConvertPage, emptyConvert, type ConvertDraft } from './features/convert/ConvertPage'
import { ProjectsPage } from './features/counter/ProjectsPage'
import { defaultPattern, PatternPage, type PatternDraft } from './features/pattern/PatternPage'
import { takeIncoming, type Arrival } from './lib/incoming'
import { deleteProject, loadProjects, newProject, saveProject, type Project } from './lib/storage'
import { Dialog, useDraft } from './ui'

type Tab = 'convert' | 'pattern' | 'projects'
const TABS: { id: Tab; label: string }[] = [
  { id: 'convert', label: 'Umrechnen' },
  { id: 'pattern', label: 'Muster' },
  { id: 'projects', label: 'Zähler' },
]

export interface SaveRequest {
  name: string
  data: Pick<Project, 'instruction'> | Pick<Project, 'chart'>
  projectId?: string
  onSaved: (id: string) => void
}

export function App() {
  const [tab, setTab] = useState<Tab>(() => (localStorage.getItem('tab') as Tab | null) ?? 'convert')
  const [projects, setProjects] = useState<Project[]>()
  const [openId, setOpenId] = useState<string | undefined>(() => localStorage.getItem('project') ?? undefined)
  const [convert, setConvert, convertReady] = useDraft<ConvertDraft>('convert', emptyConvert)
  const [pattern, setPattern, patternReady] = useDraft<PatternDraft>('pattern', defaultPattern)
  const [save, setSave] = useState<SaveRequest>()
  const [arrival, setArrival] = useState<Arrival>()
  const [message, setMessage] = useState<string>()
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)

  const say = useCallback((text: string) => {
    setMessage(text)
    clearTimeout(timer.current)
    timer.current = setTimeout(() => setMessage(undefined), 5000)
  }, [])

  useEffect(() => {
    loadProjects()
      .then(setProjects)
      .catch(() => {
        setProjects([])
        say('Dieser Browser erlaubt kein Speichern, zum Beispiel im privaten Modus. Projekte gehen beim Schließen verloren.')
      })
  }, [say])
  useEffect(() => {
    const check = () =>
      void takeIncoming().then((a) => {
        if (!a) return
        setTab('convert')
        if (a.kind === 'broken') say('Die Übergabe hat nicht geklappt. Kopiere den Text der Anleitung und füge ihn hier ein.')
        else setArrival(a)
      })
    check()
    window.addEventListener('hashchange', check)
    return () => window.removeEventListener('hashchange', check)
  }, [say])
  useEffect(() => localStorage.setItem('tab', tab), [tab])
  useEffect(() => {
    if (openId) localStorage.setItem('project', openId)
    else localStorage.removeItem('project')
  }, [openId])

  const put = useCallback(
    (p: Project, keepDate = false) => {
      const next = keepDate ? p : { ...p, updatedAt: Date.now() }
      setProjects((all = []) => (all.some((x) => x.id === p.id) ? all.map((x) => (x.id === p.id ? next : x)) : [next, ...all]))
      saveProject(next).catch(() => say('Speichern hat nicht geklappt. Lade zur Sicherheit unter „Zähler“ eine Sicherung herunter.'))
    },
    [say],
  )
  const remove = (id: string) => {
    setProjects((all = []) => all.filter((p) => p.id !== id))
    setOpenId(undefined)
    deleteProject(id).catch(() => say('Löschen hat nicht geklappt.'))
  }
  const go = (t: Tab) => {
    setTab(t)
    window.scrollTo(0, 0)
  }

  const requestSave = (r: SaveRequest) => {
    const existing = projects?.find((p) => p.id === r.projectId)
    if (!existing) return setSave(r)
    put({ ...existing, ...r.data })
    say(`Im Projekt „${existing.name}“ gespeichert.`)
  }
  const saveInto = (p: Project) => {
    put(p)
    save!.onSaved(p.id)
    setSave(undefined)
    say(`Im Projekt „${p.name}“ gespeichert.`)
  }

  return (
    <div className="app">
      <header>
        <div className="header-inner">
          <p className="brand">Strickapp</p>
          <nav aria-label="Bereiche">
            {TABS.map((t) => (
              <button key={t.id} aria-current={tab === t.id ? 'page' : undefined} onClick={() => go(t.id)}>
                {t.label}
              </button>
            ))}
          </nav>
        </div>
        <div className="border-pattern" aria-hidden="true" />
      </header>
      <main>
        {tab === 'convert' && convertReady && <ConvertPage draft={convert} setDraft={setConvert} onSave={requestSave} say={say} arrival={arrival} onArrived={() => setArrival(undefined)} />}
        {tab === 'pattern' && patternReady && <PatternPage draft={pattern} setDraft={setPattern} onSave={requestSave} say={say} />}
        {tab === 'projects' && projects && (
          <ProjectsPage
            projects={projects}
            openId={openId}
            setOpenId={setOpenId}
            put={put}
            remove={remove}
            say={say}
            editInstruction={(p) => {
              setConvert({ ...emptyConvert, ins: p.instruction!, projectId: p.id })
              go('convert')
            }}
            editChart={(p) => {
              setPattern({ ...defaultPattern, title: p.name, chart: p.chart!, source: 'free', projectId: p.id })
              go('pattern')
            }}
          />
        )}
      </main>
      <div className="toast" role="status">{message && <p>{message}</p>}</div>
      {save && projects && <SaveDialog request={save} projects={projects} onClose={() => setSave(undefined)} onPick={saveInto} />}
    </div>
  )
}

function SaveDialog(props: { request: SaveRequest; projects: Project[]; onClose: () => void; onPick: (p: Project) => void }) {
  const { request, projects } = props
  const [name, setName] = useState(request.name)
  const kind = 'chart' in request.data ? 'chart' : 'instruction'
  return (
    <Dialog title="In Projekt speichern" onClose={props.onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          props.onPick(newProject(name.trim() || 'Neues Projekt', request.data))
        }}
      >
        <label className="field">
          <span className="field-label">Neues Projekt</span>
          <input value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <button className="primary wide">Neues Projekt anlegen</button>
      </form>
      {projects.length > 0 && (
        <>
          <p className="field-label">Oder zu einem vorhandenen Projekt hinzufügen</p>
          <ul className="pick-list">
            {projects.map((p) => (
              <li key={p.id}>
                <button onClick={() => props.onPick({ ...p, ...request.data })}>
                  {p.name}
                  {p[kind] && <small>ersetzt {kind === 'chart' ? 'das Muster' : 'die Anleitung'} darin</small>}
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
      <button className="wide" onClick={props.onClose}>Abbrechen</button>
    </Dialog>
  )
}
