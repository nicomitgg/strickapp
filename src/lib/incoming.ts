import { cleanTitle } from '../core/webText'

/** Eine von außen übergebene Anleitung (Lesezeichen, Teilen-Menü). */
export interface Incoming {
  text: string
  title: string
  source?: string
}

export const MAX_TEXT = 200_000
const SHARED_CACHE = 'strickapp-geteilt'

/** Nur echte Webadressen werden später als Link angezeigt. */
export function safeSource(url: unknown): string | undefined {
  if (typeof url !== 'string' || url.length > 2000) return undefined
  try {
    const u = new URL(url)
    return u.protocol === 'https:' ? u.href : undefined
  } catch {
    return undefined
  }
}

export function parseHash(hash: string): Incoming | undefined {
  if (!hash.startsWith('#import=')) return undefined
  try {
    const d = JSON.parse(decodeURIComponent(hash.slice(8))) as { t?: unknown; u?: unknown; n?: unknown }
    if (typeof d?.t !== 'string') return undefined
    return {
      text: d.t.slice(0, MAX_TEXT),
      title: typeof d.n === 'string' ? cleanTitle(d.n) : '',
      source: safeSource(d.u),
    }
  } catch {
    return undefined
  }
}

/** Android liefert den Link je nach App als eigenes Feld oder am Ende des Textes. */
export function fromShare(title: string, text: string, url: string): Incoming {
  const link = /\s*(https:\/\/\S+)\s*$/.exec(text)
  const body = link ? text.slice(0, link.index) : text
  return {
    text: body.replace(/^"([\s\S]*)"$/, '$1').slice(0, MAX_TEXT),
    title: cleanTitle(title),
    source: safeSource(url) ?? safeSource(link?.[1]),
  }
}

/**
 * Skript für die Lesezeichenleiste. Liest nach dem Klick den sichtbaren Text
 * (oder die Markierung) der offenen Seite. Der Teil hinter # geht an keinen Server.
 */
export const bookmarklet = (app: string) =>
  'javascript:' +
  encodeURIComponent(
    `(function(){var s=String(getSelection()),t=s.length>200?s:document.body.innerText,` +
      `c=function(x,n){return x.slice(0,n).replace(/[\\ud800-\\udfff]/g,'')},` +
      `h=${JSON.stringify(app)}+'#import='+encodeURIComponent(JSON.stringify({t:c(t,${MAX_TEXT}),u:location.href,n:c(document.title,300)}));` +
      `if(!window.open(h,'_blank'))location.href=h})()`,
  )

export type Arrival = { kind: 'text'; data: Incoming } | { kind: 'file'; file: File } | { kind: 'broken' }

/** Holt eine wartende Übergabe genau einmal ab und räumt die Adresse auf. */
export async function takeIncoming(): Promise<Arrival | undefined> {
  const { hash, pathname, search } = location
  if (hash.startsWith('#import=')) {
    history.replaceState(null, '', pathname)
    const data = parseHash(hash)
    return data ? { kind: 'text', data } : { kind: 'broken' }
  }
  if (!new URLSearchParams(search).has('geteilt')) return undefined
  history.replaceState(null, '', pathname)
  try {
    const cache = await caches.open(SHARED_CACHE)
    const [meta, file] = [await cache.match('daten'), await cache.match('datei')]
    await caches.delete(SHARED_CACHE)
    if (file) return { kind: 'file', file: new File([await file.blob()], 'geteilt.pdf', { type: 'application/pdf' }) }
    if (!meta) return { kind: 'broken' }
    const d = (await meta.json()) as Record<'title' | 'text' | 'url', string>
    return { kind: 'text', data: fromShare(d.title, d.text, d.url) }
  } catch {
    return { kind: 'broken' }
  }
}
