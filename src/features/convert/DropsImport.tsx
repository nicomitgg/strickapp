import { useCallback, useState } from 'react'
import { bookmarklet, type Incoming } from '../../lib/incoming'
import { Choice } from '../../ui'

type Device = 'pc' | 'android' | 'iphone'

function guessDevice(): Device {
  const ua = navigator.userAgent
  if (/android/i.test(ua)) return 'android'
  if (/iphone|ipad|ipod/i.test(ua) || (/macintosh/i.test(ua) && navigator.maxTouchPoints > 1)) return 'iphone'
  return 'pc'
}

export function DropsImport({ onText, say }: { onText: (i: Incoming) => void; say: (s: string) => void }) {
  const [device, setDevice] = useState(guessDevice)
  const [error, setError] = useState<string>()
  // React entfernt javascript:-Adressen, deshalb direkt am Element setzen.
  const link = useCallback((a: HTMLAnchorElement | null) => {
    a?.setAttribute('href', bookmarklet(location.origin + location.pathname))
  }, [])

  const paste = async () => {
    setError(undefined)
    try {
      const text = await navigator.clipboard.readText()
      if (text.trim().length < 40) setError('In der Zwischenablage ist keine Anleitung. Kopiere zuerst den Text auf der Drops-Seite.')
      else onText({ text, title: '' })
    } catch {
      setError('Der Browser gibt die Zwischenablage nicht frei. Wähle oben „Text oder PDF“ und füge den Text dort ins Feld ein.')
    }
  }

  return (
    <>
      <Choice
        label="Dein Gerät"
        value={device}
        onChange={setDevice}
        options={[{ value: 'pc', label: 'PC' }, { value: 'android', label: 'Android' }, { value: 'iphone', label: 'iPhone, iPad' }]}
      />
      {device === 'pc' && (
        <>
          <ol className="steps">
            <li>
              Ziehe diesen Knopf einmal in deine Lesezeichenleiste:
              <a
                ref={link}
                className="bookmarklet"
                onClick={(e) => {
                  e.preventDefault()
                  say('Bitte ziehen statt klicken: mit gedrückter Maustaste in die Lesezeichenleiste.')
                }}
              >
                An Strickapp senden
              </a>
              <small>Leiste nicht zu sehen? Strg + Umschalt + B blendet sie ein, am Mac Cmd + Umschalt + B.</small>
            </li>
            <li>Öffne auf der Drops-Seite deine Anleitung, auf Deutsch.</li>
            <li>Klicke in der Lesezeichenleiste auf „An Strickapp senden“. Die Anleitung öffnet sich hier.</li>
          </ol>
        </>
      )}
      {device === 'android' && (
        <ol className="steps">
          <li>Installiere die Strickapp einmal: im Chrome-Menü (⋮) „App installieren“ oder „Zum Startbildschirm hinzufügen“.</li>
          <li>Öffne auf der Drops-Seite deine Anleitung, auf Deutsch.</li>
          <li>Halte den Finger auf den Text, tippe auf „Alles auswählen“, dann auf „Teilen“ und wähle „Strickapp“. Eine gespeicherte PDF kannst du genauso teilen.</li>
        </ol>
      )}
      {device === 'iphone' && (
        <ol className="steps">
          <li>Öffne auf der Drops-Seite deine Anleitung, auf Deutsch.</li>
          <li>Halte den Finger auf den Text, tippe auf „Alles auswählen“ und dann auf „Kopieren“.</li>
          <li>Komm hierher zurück und tippe auf „Aus Zwischenablage einfügen“.</li>
        </ol>
      )}
      <div className="row">
        <a className="button" href="https://www.garnstudio.com/" target="_blank" rel="noreferrer">Drops-Seite öffnen</a>
        <button className={device === 'iphone' ? 'primary' : undefined} onClick={() => void paste()}>Aus Zwischenablage einfügen</button>
      </div>
      {error && <p className="notice warn" role="alert">{error}</p>}
      <p className="hint">
        Menüs und Kommentare der Webseite lässt die App weg. Der Text bleibt auf deinem Gerät. Anleitungen sind urheberrechtlich geschützt, nutze sie nur für dich selbst.
      </p>
    </>
  )
}
