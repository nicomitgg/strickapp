import { findGauges, findSizes } from './parser'

export interface Extracted {
  text: string
  /** Anzahl weggelassener Zeilen; 0, wenn der Text vollständig ist. */
  removed: number
}

/** Überschriften, mit denen auf Anleitungsseiten der Teil nach der Anleitung beginnt. */
const AFTER_PATTERN =
  /^(?:Kommentare?\b|Fragen\b|Haben Sie |Hast du |Hinterlassen|Schreiben Sie|Ihr Kommentar|Bewertung|Ähnliche|Das könnte|Weitere (?:Anleitungen|Modelle)|Verwandte|Newsletter|Impressum|Datenschutz|Copyright\b|©|Folgen Sie|Garn bestellen|Zubehör für|Alle Rechte|Hat Ihnen diese)/i
const SIZE_LINE = /^\W*(?:Größen?|Grössen?|GRÖSSEN?|GRÖẞEN?)\s*(?:[:\-–].*|\d.*|[XSML(].*)?$/iu

/**
 * Schneidet den Text einer ganzen Webseite auf die Anleitung zu. Ohne sichere
 * Anhaltspunkte bleibt der Text vollständig, damit nichts unbemerkt fehlt.
 */
export function extractPattern(input: string): Extracted {
  const all = input.replace(/\r\n?/g, '\n').replace(/\u00a0/g, ' ')
  const lines = all.split('\n').map((l) => l.trimEnd())
  const whole = { text: tidy(lines), removed: 0 }
  const joined = lines.join('\n')
  const gauge = findGauges(joined)[0]
  if (!gauge) return whole
  const lineOf = (offset: number) => joined.slice(0, offset).split('\n').length - 1
  const first = lineOf(gauge.start)
  const last = lineOf(gauge.end)

  let start = first
  // Die Überschrift „MASCHENPROBE:“ steht oft in einer eigenen Zeile darüber.
  if (start > 0 && /maschenprobe\W*$/i.test(lines[start - 1]!)) start--
  for (let i = first; i >= Math.max(0, first - 60); i--) {
    if (!SIZE_LINE.test(lines[i]!.trim())) continue
    if (findSizes(lines.slice(i, i + 3).join('\n')).sizes.length > 1 || /:\s*$/.test(lines[i]!)) {
      start = i
      break
    }
  }
  for (let i = start - 1; i >= Math.max(0, start - 15); i--) {
    if (/^\s*DROPS Design\s*:/i.test(lines[i]!)) {
      start = i
      break
    }
  }

  let end = lines.length
  let instructions = false
  for (let i = last + 1; i < lines.length; i++) {
    const l = lines[i]!.trim()
    if (instructions && l.length < 120 && AFTER_PATTERN.test(l)) {
      end = i
      break
    }
    if (/\d.*(?:Maschen?|M)(?!\p{L})/u.test(l)) instructions = true
  }
  if (!instructions) return whole
  const kept = lines.slice(start, end)
  const count = (ls: string[]) => ls.filter((l) => l.trim()).length
  return { text: tidy(kept), removed: count(lines) - count(kept) }
}

const tidy = (lines: string[]) => lines.join('\n').replace(/\n{3,}/g, '\n\n').trim()

/** „Waldweg / DROPS 1-2 - Kostenlose Strickanleitungen von …“ → „Waldweg / DROPS 1-2“ */
export const cleanTitle = (title: string) =>
  title
    .replace(/\s+[-–|]\s+(?:Kostenlos|Gratis|Free|Strickanleitung).*$/i, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80)
