// Nimmt Inhalte aus dem Teilen-Menü (Android) an und legt sie für die App bereit.
self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url)
  if (event.request.method !== 'POST' || url.href !== new URL('teilen', self.registration.scope).href) return
  event.respondWith(
    (async () => {
      const form = await event.request.formData()
      const field = (name) => (typeof form.get(name) === 'string' ? form.get(name) : '')
      await caches.delete('strickapp-geteilt')
      const cache = await caches.open('strickapp-geteilt')
      const meta = { title: field('title'), text: field('text'), url: field('url') }
      await cache.put('daten', new Response(JSON.stringify(meta)))
      const file = form.get('datei')
      if (file instanceof File && file.size) await cache.put('datei', new Response(file))
      return Response.redirect(new URL('./?geteilt=1', self.registration.scope).href, 303)
    })(),
  )
})
