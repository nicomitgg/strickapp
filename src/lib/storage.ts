import { openDB, type IDBPDatabase } from 'idb'
import type { Chart } from '../core/chart'
import type { Override } from '../core/convert'
import type { Gauge, Repeat } from '../core/gauge'
import { safeSource } from './incoming'

export interface Instruction {
  title: string
  text: string
  /** Webseite, von der die Anleitung stammt. */
  source?: string
  /** Leer: aus dem Text übernehmen. */
  sizes: string[]
  size: number
  from: Gauge
  to: Gauge
  repeat: Repeat
  showRows: boolean
  overrides: Record<number, Override>
}

export interface Counter {
  id: string
  name: string
  value: number
  target?: number
  /** Beim Ziel wieder bei 1 beginnen und Durchgänge zählen. */
  loop?: boolean
  rounds?: number
}

export interface Project {
  id: string
  name: string
  updatedAt: number
  notes: string
  counters: Counter[]
  /** Frühere Zählerstände für „Rückgängig“. */
  history: Counter[][]
  instruction?: Instruction
  chart?: Chart
}

let db: Promise<IDBPDatabase> | undefined
const open = () =>
  (db ??= openDB('strickapp', 1, {
    upgrade(d) {
      d.createObjectStore('projects', { keyPath: 'id' })
      d.createObjectStore('drafts')
    },
  }))

export const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8)

export const newProject = (name: string, data: Partial<Project> = {}): Project => ({
  id: newId(),
  name,
  updatedAt: Date.now(),
  notes: '',
  counters: [{ id: newId(), name: 'Reihen', value: 0 }],
  history: [],
  ...data,
})

export async function loadProjects(): Promise<Project[]> {
  const all = (await (await open()).getAll('projects')) as Project[]
  return all.sort((a, b) => b.updatedAt - a.updatedAt)
}
export const saveProject = async (p: Project) => void (await (await open()).put('projects', p))
export const deleteProject = async (id: string) => (await open()).delete('projects', id)

export const loadDraft = async <T>(key: string) => (await (await open()).get('drafts', key)) as T | undefined
export const saveDraft = async (key: string, value: unknown) => void (await (await open()).put('drafts', value, key))

export const exportBackup = (projects: Project[]) =>
  JSON.stringify({ app: 'strickapp', version: 1, projects }, null, 1)

const isGauge = (g: unknown) => {
  const x = g as Gauge | undefined
  return typeof x?.stitches === 'number' && typeof x.rows === 'number'
}

/** Liest eine Sicherung. Fremde oder beschädigte Dateien werden mit Meldung abgelehnt. */
export function readBackup(json: string): Project[] {
  let data: { app?: string; projects?: unknown }
  try {
    data = JSON.parse(json)
  } catch {
    throw new Error('Die Datei ist keine Strickapp-Sicherung.')
  }
  if (data?.app !== 'strickapp' || !Array.isArray(data.projects)) {
    throw new Error('Die Datei ist keine Strickapp-Sicherung.')
  }
  for (const p of data.projects as Partial<Project>[]) {
    const c = p?.chart
    const i = p?.instruction
    const ok =
      typeof p?.id === 'string' &&
      typeof p.name === 'string' &&
      typeof p.notes === 'string' &&
      Array.isArray(p.counters) &&
      p.counters.every((k) => typeof k?.value === 'number' && typeof k.name === 'string') &&
      Array.isArray(p.history) &&
      (!c || (Array.isArray(c.cells) && c.cells.length === c.width * c.height && Array.isArray(c.yarns) && isGauge(c.gauge))) &&
      (!i || (typeof i.text === 'string' && Array.isArray(i.sizes) && isGauge(i.from) && isGauge(i.to)))
    if (!ok) throw new Error('Die Sicherung ist beschädigt. Es wurde nichts übernommen.')
  }
  return (data.projects as Project[]).map((p) =>
    p.instruction?.source ? { ...p, instruction: { ...p.instruction, source: safeSource(p.instruction.source) } } : p,
  )
}
