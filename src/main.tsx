import '@fontsource-variable/figtree'
import { createRoot } from 'react-dom/client'
import { registerSW } from 'virtual:pwa-register'
import { App } from './App'
import './styles.css'

registerSW({ immediate: true })
// Der Browser soll die gespeicherten Projekte nicht von selbst löschen.
void navigator.storage?.persist?.()
createRoot(document.getElementById('root')!).render(<App />)
