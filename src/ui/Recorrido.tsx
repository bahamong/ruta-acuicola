import { useEffect, useState } from 'preact/hooks'
import { cambiar, terminarRecorrido, usar } from '../estado/almacen'

const PASOS: { de: string; titulo: string; texto: string }[] = [
  { de: '.lamina', titulo: 'El pescado de cultivo de Colombia, en la carretera', texto: 'Cada línea es una vía real y su grosor, las toneladas que pasan en un día. En azul va de las granjas a los acopios; en coral, de los acopios a los mercados.' },
  { de: '.zona-boton', titulo: 'Elige tu zona', texto: 'Empieza por todo el país o abre tu departamento, tu ciudad o tu pueblo. Aquí también quedan las redes que guardes.' },
  { de: '.letrero', titulo: 'El mejor plan ya está calculado', texto: 'Muestra cuánto se gana y qué recibe cada municipio. Toca un lugar o una vía del mapa para ver su detalle y cambiar sus datos.' },
  { de: '.cabecera nav a[href="#/escenarios"]', titulo: 'Prueba qué pasaría si…', texto: 'Cierra una vía, sube el combustible o llega la Semana Santa: el plan se reorganiza y te dice cuánto cuesta.' },
]

/** Cuatro pasos que señalan lo importante sin bloquear la página. */
export function Recorrido() {
  const i = usar((e) => e.recorrido)
  const vista = usar((e) => e.vista)
  const [r, setR] = useState<DOMRect | null>(null)
  const paso = i === null || vista !== 'plan' ? null : PASOS[i]
  useEffect(() => {
    if (!paso) return
    const medir = () => {
      const e = document.querySelector(paso.de)
      if (e && innerWidth <= 860) e.scrollIntoView({ block: 'nearest' })
      setR(e?.getBoundingClientRect() ?? null)
    }
    medir()
    const t = setTimeout(medir, 350)
    addEventListener('resize', medir)
    return () => {
      clearTimeout(t)
      removeEventListener('resize', medir)
    }
  }, [paso])
  if (!paso || i === null) return null
  const ultimo = i === PASOS.length - 1
  return (
    <>
      {r && <div class="recorrido-marco" style={{ left: r.left + 3, top: r.top + 3, width: r.width - 6, height: r.height - 6 }} />}
      <aside class="recorrido" aria-label="Recorrido de bienvenida" aria-live="polite">
        <h2>{paso.titulo}</h2>
        <p>{paso.texto}</p>
        <div class="acciones">
          <button class="boton principal" onClick={() => (ultimo ? terminarRecorrido() : cambiar({ recorrido: i + 1 }))}>{ultimo ? 'Empezar' : 'Siguiente'}</button>
          {!ultimo && <button class="boton" onClick={terminarRecorrido}>Saltar</button>}
          <small>{i + 1} de {PASOS.length}</small>
        </div>
      </aside>
    </>
  )
}
