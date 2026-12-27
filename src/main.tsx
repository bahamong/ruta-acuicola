import { render } from 'preact'
import '@fontsource-variable/overpass/wght.css'
import './estilos.css'
import { App } from './App'
import { cargarFormas } from './datos/nacional'
import { iniciar } from './estado/almacen'

const raiz = document.getElementById('app')!
iniciar().then(
  () => {
    raiz.textContent = ''
    render(<App />, raiz)
  },
  (e: Error) => {
    raiz.textContent = ''
    render(
      <div class="vacio" role="alert">
        <p>{e.message}</p>
        <button class="boton principal" onClick={() => location.reload()}>Reintentar</button>
      </div>,
      raiz,
    )
  },
)

if (import.meta.env.PROD) {
  // Tras publicar una versión nueva, una pestaña vieja pide archivos que ya no existen.
  addEventListener('vite:preloadError', () => {
    const antes = Number(sessionStorage.getItem('recarga') ?? 0)
    if (!navigator.onLine || Date.now() - antes < 60_000) return
    sessionStorage.setItem('recarga', String(Date.now()))
    location.reload()
  })
  if ('serviceWorker' in navigator) addEventListener('load', () => prepararSinConexion().catch(() => {}))
}

/** Deja guardadas la página y todas las vistas. El optimizador se guarda la primera vez que se usa. */
async function prepararSinConexion() {
  const { serviceWorker } = navigator
  await serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`)
  if (!serviceWorker.controller) {
    await new Promise((listo) => serviceWorker.addEventListener('controllerchange', listo, { once: true }))
  }
  await new Promise((listo) => setTimeout(listo, 1500))
  await Promise.all([
    cargarFormas(), import('./vistas/Escenarios'), import('./vistas/Analisis'), import('./vistas/Datos'),
    import('./vistas/Modelo'), import('./vistas/Informe'),
  ])
  const vistos = performance.getEntriesByType('resource').map((r) => r.name).filter((u) => u.startsWith(location.origin))
  await Promise.all([location.origin + location.pathname, ...new Set(vistos)].map((u) => fetch(u)))
}
