import { describe, expect, it } from 'vitest'
import { cleanTitle, extractPattern } from '../src/core/webText'
import { bookmarklet, fromShare, MAX_TEXT, parseHash, safeSource } from '../src/lib/incoming'
import { exportBackup, newProject, readBackup } from '../src/lib/storage'
import { ins, PULLOVER } from './fixtures'

const body = PULLOVER.split('\n').slice(1).join('\n').trim()
const PAGE = `Startseite
Garne
Größen
Anleitungen suchen
Waldweg
Pullover mit Rippenbündchen
DROPS Design: Modell Nr. zz-000
Garngruppe B
-------------------
${body}
Diagramm
= rechte Masche
Kommentare (2)
Anna schrieb: Wie viele Maschen? 50 Maschen anschlagen?
Impressum
© Beispiel`

const hash = (o: unknown) => '#import=' + encodeURIComponent(JSON.stringify(o))

describe('Webseite zuschneiden', () => {
  it('behält genau die Anleitung', () => {
    const { text, removed } = extractPattern(PAGE)
    expect(text.startsWith('DROPS Design: Modell')).toBe(true)
    expect(text).toContain(body)
    expect(text.endsWith('= rechte Masche')).toBe(true)
    expect(text).not.toMatch(/Startseite|Anna|Impressum/)
    expect(removed).toBe(10)
  })
  it.each(['Schal\n50 Maschen anschlagen\nKommentare\nnett', 'Nur Text', ''])('lässt Text ohne Maschenprobe ganz: %s', (t) =>
    expect(extractPattern(t)).toEqual({ text: t, removed: 0 }))
  it('lässt die reine Anleitung unverändert', () => expect(extractPattern(body)).toEqual({ text: body, removed: 0 }))
  it('kürzt den Titel', () =>
    expect(cleanTitle('Waldweg / DROPS 1-2 - Kostenlose Strickanleitungen von DROPS Design')).toBe('Waldweg / DROPS 1-2'))
})

describe('Übergabe', () => {
  it('liest Umlaute und Quelle', () => {
    expect(parseHash(hash({ t: 'Größe „M“ 100 %', u: 'https://example.com/a?b=1', n: 'Ärmel' }))).toEqual({
      text: 'Größe „M“ 100 %', title: 'Ärmel', source: 'https://example.com/a?b=1' })
  })
  it('begrenzt und verwirft Unbrauchbares', () => {
    expect(parseHash(hash({ t: 'x'.repeat(MAX_TEXT + 5) }))!.text).toHaveLength(MAX_TEXT)
    for (const h of ['', '#x', '#import=%', '#import=5', '#import=null', hash({ t: 5 })]) expect(parseHash(h)).toBeUndefined()
    for (const u of ['javascript:alert(1)', 'http://a.de', 'data:text/html,x', 'quatsch', 5]) expect(safeSource(u)).toBeUndefined()
  })
  it('trennt beim Teilen den Link vom Text', () => {
    expect(fromShare('T', '"Anschlag 20 M"\n https://example.com/x#:~:text=A', '')).toMatchObject({ text: 'Anschlag 20 M', source: 'https://example.com/x#:~:text=A' })
    expect(fromShare('T', 'https://example.com/x', '').text).toBe('')
  })
  it('das Lesezeichen ist gültiges JavaScript', () => {
    const code = decodeURIComponent(bookmarklet('https://example.com/app/').slice('javascript:'.length))
    expect(() => new Function(code)).not.toThrow()
  })
  it('liest alte Sicherungen und entfernt unsichere Quellen', () => {
    const old = newProject('Alt', { instruction: ins })
    expect(readBackup(exportBackup([old]))).toEqual([old])
    const bad = newProject('X', { instruction: { ...ins, source: 'javascript:alert(1)' } })
    expect(readBackup(exportBackup([bad]))[0]!.instruction!.source).toBeUndefined()
  })
})
