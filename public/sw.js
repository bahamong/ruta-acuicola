// Permite abrir la aplicación sin conexión y más rápido la segunda vez.
// Los archivos de assets/ llevan un código único en el nombre: nunca cambian.
const CAJA = 'ruta-acuicola-v3'
// Caben la aplicación y las calles de unas cuantas ciudades.
const MAXIMO = 160

self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((ks) => Promise.all(ks.filter((k) => k.startsWith('ruta-acuicola-') && k !== CAJA).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  )
})

async function guardar(req, res) {
  if (!res.ok) return
  const caja = await caches.open(CAJA)
  await caja.put(req, res)
  const llaves = await caja.keys()
  for (const vieja of llaves.slice(0, Math.max(0, llaves.length - MAXIMO))) await caja.delete(vieja)
}

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url)
  if (e.request.method !== 'GET' || url.origin !== location.origin) return
  const fijo = url.pathname.includes('/assets/')
  e.respondWith((async () => {
    if (fijo) {
      const ya = await caches.match(e.request, { ignoreVary: true })
      if (ya) return ya
    }
    try {
      const res = await fetch(e.request)
      e.waitUntil(guardar(e.request, res.clone()))
      return res
    } catch (error) {
      const ya = await caches.match(e.request, { ignoreSearch: true, ignoreVary: true })
      if (ya) return ya
      throw error
    }
  })())
})
