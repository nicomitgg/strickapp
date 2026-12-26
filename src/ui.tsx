import { useEffect, useRef, useState, type ReactNode } from 'react'
import { loadDraft, saveDraft } from './lib/storage'

export const parseInput = (s: string) => {
  const t = s.trim().replace(',', '.')
  return /^\d+(\.\d*)?$/.test(t) ? Number(t) : NaN
}

/** Zahlenfeld mit deutschem Komma. Meldet nur gültige Werte; leer wird zu `empty`. */
export function NumberField(props: {
  label: string
  value: number | undefined
  onChange: (n: number | undefined) => void
  unit?: string
  min?: number
  max?: number
  integer?: boolean
  hideLabel?: boolean
  placeholder?: string
}) {
  const { value, min = 0, max = 100000, integer } = props
  const show = (v: number | undefined) => (v === undefined || !v && min > 0 ? '' : String(v).replace('.', ','))
  const [text, setText] = useState(show(value))
  const [focused, setFocused] = useState(false)
  useEffect(() => {
    if (!focused) setText(show(value))
  }, [value, focused])
  const n = parseInput(text)
  const bad = text.trim() !== '' && (Number.isNaN(n) || n < min || n > max || (integer && n % 1 !== 0))
  return (
    <label className="field">
      <span className={props.hideLabel ? 'sr' : 'field-label'}>{props.label}</span>
      <span className={`input-unit${bad ? ' bad' : ''}`}>
        <input
          inputMode={integer ? 'numeric' : 'decimal'}
          value={text}
          placeholder={props.placeholder}
          aria-invalid={bad}
          onFocus={(e) => {
            setFocused(true)
            e.target.select()
          }}
          onBlur={() => setFocused(false)}
          onChange={(e) => {
            setText(e.target.value)
            const v = parseInput(e.target.value)
            if (!e.target.value.trim()) props.onChange(undefined)
            else if (!Number.isNaN(v) && v >= min && v <= max && !(integer && v % 1)) props.onChange(v)
          }}
        />
        {props.unit && <span className="unit">{props.unit}</span>}
      </span>
      {bad && <span className="field-error">{integer ? 'Ganze Zahl' : 'Zahl'} von {min} bis {max}</span>}
    </label>
  )
}

export function Choice<T extends string>(props: {
  label: string
  value: T
  options: { value: T; label: string }[]
  onChange: (v: T) => void
}) {
  return (
    <div className="choice" role="group" aria-label={props.label}>
      {props.options.map((o) => (
        <button key={o.value} type="button" aria-pressed={o.value === props.value} onClick={() => props.onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  )
}

export function Check(props: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="check">
      <input type="checkbox" checked={props.checked} onChange={(e) => props.onChange(e.target.checked)} />
      <span>{props.label}</span>
    </label>
  )
}

export function Dialog(props: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = ref.current!
    if (!d.open) d.showModal()
    return () => d.close()
  }, [])
  return (
    <dialog
      ref={ref}
      aria-label={props.title}
      onCancel={(e) => {
        e.preventDefault()
        props.onClose()
      }}
      onClick={(e) => e.target === ref.current && props.onClose()}
    >
      <div className="dialog-body">
        <h2>{props.title}</h2>
        {props.children}
      </div>
    </dialog>
  )
}

/** Wie useState, bleibt aber über das Schließen der App hinaus erhalten. */
export function useDraft<T>(key: string, initial: T): [T, (update: T | ((old: T) => T)) => void, boolean] {
  const [value, setValue] = useState(initial)
  const [ready, setReady] = useState(false)
  useEffect(() => {
    loadDraft<T>(key)
      .then((v) => v && setValue(v))
      .catch(() => undefined)
      .finally(() => setReady(true))
  }, [key])
  useEffect(() => {
    if (!ready) return
    const t = setTimeout(() => void saveDraft(key, value).catch(() => undefined), 250)
    return () => clearTimeout(t)
  }, [key, value, ready])
  return [value, setValue, ready]
}
