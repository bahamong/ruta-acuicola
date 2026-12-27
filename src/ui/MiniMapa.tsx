import { useEffect, useRef } from 'preact/hooks'
import { usar, type Calculado } from '../estado/almacen'
import type { Nodo } from '../motor/tipos'
import { trazarTiras } from '../calles/recorrido'
import { detallar, dibujarFlujos, dibujarFondo, encuadre, leerColores, mundo, nivelDe, sumarTramos, tirasDe, trazosDe } from './trazado'

/** Los flujos de un plan en pequeño, para comparar varios de un vistazo. */
export function MiniMapa({ c, zona, titulo }: { c: Calculado; zona: Nodo[]; titulo: string }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const tema = usar((e) => e.tema)
  const dia = usar((e) => e.dia)
  useEffect(() => {
    const lienzo = ref.current!
    let vivo = true
    const pintar = () => {
      const [w, h] = [lienzo.clientWidth, lienzo.clientHeight]
      if (!w) return
      const dpr = Math.min(2, devicePixelRatio || 1)
      lienzo.width = w * dpr
      lienzo.height = h * dpr
      const g = lienzo.getContext('2d')!
      g.scale(dpr, dpr)
      const p = encuadre(zona).map(([lat, lng]) => mundo(lat, lng))
      const [x0, x1] = [Math.min(...p.map((q) => q.x)), Math.max(...p.map((q) => q.x))]
      const [y0, y1] = [Math.min(...p.map((q) => q.y)), Math.max(...p.map((q) => q.y))]
      const k = Math.min((w - 16) / (x1 - x0 || 1e-3), (h - 16) / (y1 - y0 || 1e-3))
      const v = { k, ox: w / 2 - ((x0 + x1) / 2) * k, oy: h / 2 - ((y0 + y1) / 2) * k, w, h }
      const col = leerColores()
      const trazos = trazosDe(c.red, c.plan, dia)
      dibujarFondo(g, v, col, true)
      const nivel = nivelDe(Math.log2(k))
      if (nivel) {
        const d = detallar(trazos, nivel)
        dibujarFlujos(g, v, col, d.caudales, d.saltos, { mayor: d.mayor, grueso: 4 })
        // Por dentro de un municipio, las rutas aparecen cuando se conocen sus calles.
        if (c.red.ambito?.tipo === 'municipio') trazarTiras(trazos.flatMap(tirasDe)).then((nuevas) => nuevas && vivo && pintar())
        return
      }
      const caudales = [...sumarTramos(trazos).values()]
      const mayor = caudales.reduce((m, t) => Math.max(m, t.recogida, t.entrega), 0.001)
      dibujarFlujos(g, v, col, caudales, [], { mayor, grueso: 4 })
    }
    const mide = new ResizeObserver(pintar)
    mide.observe(lienzo)
    return () => {
      vivo = false
      mide.disconnect()
    }
  }, [c, zona, tema, dia])
  return <canvas ref={ref} class="mini-mapa" role="img" aria-label={`Mapa de flujos: ${titulo}`} />
}
