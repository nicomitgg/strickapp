import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

const empty = fileURLToPath(new URL('./src/lib/empty.ts', import.meta.url))

export default defineConfig({
  // Relativ, damit die App auch in einem Unterordner (GitHub Pages) läuft.
  base: './',
  resolve: { alias: { html2canvas: empty, canvg: empty, dompurify: empty } },
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['apple-touch-icon.png', 'icon.svg'],
      workbox: {
        globPatterns: ['**/*.{js,mjs,css,html,woff2,png,svg}'],
        maximumFileSizeToCacheInBytes: 5_000_000,
      },
      manifest: {
        name: 'Strickapp',
        short_name: 'Strickapp',
        description: 'Maschenproben umrechnen, Muster erzeugen, Reihen zählen',
        lang: 'de',
        display: 'standalone',
        background_color: '#eef2f2',
        theme_color: '#12474f',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
    }),
  ],
})
