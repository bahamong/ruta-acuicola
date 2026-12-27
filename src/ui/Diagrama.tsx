import { useMemo, useState } from 'preact/hooks'
import { seleccionar, usar, type Calculado } from '../estado/almacen'
import { corto, toneladas } from './formato'

interface Caja { id: string; nombre: string; col: 0 | 1 | 2; entra: number; sale: number; y: number; h: number }
interface Cinta { de: string; a: string; t: number; y1: number; y2: number; g1: number; g2: number }

const ANCHO = 940
const ALTO = 640
const X = [185, 470, 755]
const GROSOR = 14

/** Red como caudal: cada cinta mide lo que transporta. Los supermercados van por municipio. */
export function Diagrama({ c }: { c: Calculado }) {
  const dia = usar((e) => e.dia)
  const sel = usar((e) => e.seleccion)
  const [sobre, setSobre] = useState<string | null>(null)

  const { cajas, cintas } = useMemo(() => {
    const nodo = new Map(c.red.nodos.map((n) => [n.id, n]))
    const cajas = new Map<string, Caja>()
    const suma = new Map<string, Cinta>()
    for (const e of c.plan.envios) {
      if (e.dia !== dia) continue
      const [d, a] = e.ruta.split('>').map((id) => nodo.get(id)!)
      const clave = a.tipo === 'mercado' ? `m:${a.municipio}` : a.id
      const poner = (id: string, nombre: string, col: Caja['col']) => {
        if (!cajas.has(id)) cajas.set(id, { id, nombre, col, entra: 0, sale: 0, y: 0, h: 0 })
        return cajas.get(id)!
      }
      poner(d.id, corto(d.nombre), d.tipo === 'estacion' ? 0 : 1).sale += e.sale
      poner(clave, a.tipo === 'mercado' ? a.municipio || 'Sin municipio' : corto(a.nombre), a.tipo === 'mercado' ? 2 : 1).entra += e.llega
      const k = `${d.id}|${clave}`
      const r = suma.get(k) ?? { de: d.id, a: clave, t: 0, y1: 0, y2: 0, g1: 0, g2: 0 }
      r.t += e.sale
      suma.set(k, r)
    }
    const cintas = [...suma.values()]
    const columnas = [0, 1, 2].map((k) => [...cajas.values()].filter((x) => x.col === k))
    const total = (l: Caja[]) => l.reduce((s, x) => s + Math.max(x.entra, x.sale), 0)
    const escala = Math.min(
      ...columnas.filter((l) => l.length).map((l) => (ALTO - 40 - (l.length - 1) * 20) / Math.max(total(l), 1)),
    )
    const acomodar = (l: Caja[]) => {
      let y = (ALTO - total(l) * escala - (l.length - 1) * 20) / 2
      for (const x of l) {
        x.h = Math.max(3, Math.max(x.entra, x.sale) * escala)
        x.y = y
        y += x.h + 20
      }
    }
    // Ordena cada columna según la altura media de sus vecinos, para cruzar menos cintas.
    columnas.forEach((l) => l.sort((p, q) => q.entra + q.sale - p.entra - p.sale))
    columnas.forEach(acomodar)
    const centro = (id: string) => cajas.get(id)!.y + cajas.get(id)!.h / 2
    for (let v = 0; v < 6; v++) {
      for (const k of v % 2 ? [1, 0] : [1, 2]) {
        const peso = (x: Caja) => {
          const r = cintas.filter((s) => (v % 2 ? s.de === x.id : s.a === x.id) || (k === 0 && s.de === x.id))
          const t = r.reduce((s, y) => s + y.t, 0)
          return t ? r.reduce((s, y) => s + y.t * centro(y.de === x.id ? y.a : y.de), 0) / t : centro(x.id)
        }
        const pesos = new Map(columnas[k].map((x) => [x.id, peso(x)]))
        columnas[k].sort((p, q) => pesos.get(p.id)! - pesos.get(q.id)!)
        acomodar(columnas[k])
      }
    }
    for (const x of cajas.values()) {
      let y = x.y
      for (const s of cintas.filter((s) => s.de === x.id).sort((p, q) => centro(p.a) - centro(q.a))) {
        s.g1 = s.t * escala
        s.y1 = y + s.g1 / 2
        y += s.g1
      }
      y = x.y
      for (const s of cintas.filter((s) => s.a === x.id).sort((p, q) => centro(p.de) - centro(q.de))) {
        s.g2 = s.t * escala
        s.y2 = y + s.g2 / 2
        y += s.g2
      }
    }
    return { cajas: [...cajas.values()], cintas }
  }, [c, dia])

  const municipio = sel?.tipo === 'nodo' && c.red.nodos.find((n) => n.id === sel.id && n.tipo === 'mercado')?.municipio
  const activo = sobre ?? (municipio ? `m:${municipio}` : sel?.tipo === 'nodo' ? sel.id : null)
  const enFoco = (s: Cinta) => !activo || s.de === activo || s.a === activo
  const COLOR = ['estacion', 'acopio', 'mercado']

  if (!cajas.length) return <p class="vacio">Este plan no mueve producto ese día.</p>
  return (
    <div class="diagrama">
      <svg viewBox={`0 0 ${ANCHO} ${ALTO}`} role="group" aria-label="Flujo de estaciones a acopios y municipios">
        {cintas.map((s) => {
          const [d, a] = [cajas.find((x) => x.id === s.de)!, cajas.find((x) => x.id === s.a)!]
          const [x1, x2] = [X[d.col] + GROSOR, X[a.col]]
          const m = (x1 + x2) / 2
          return (
            <path
              key={`${s.de}|${s.a}`}
              class={`cinta ${COLOR[d.col === 0 ? 0 : 2]} ${enFoco(s) ? '' : 'apagada'}`}
              d={`M${x1} ${s.y1 - s.g1 / 2}C${m} ${s.y1 - s.g1 / 2} ${m} ${s.y2 - s.g2 / 2} ${x2} ${s.y2 - s.g2 / 2}V${s.y2 + s.g2 / 2}C${m} ${s.y2 + s.g2 / 2} ${m} ${s.y1 + s.g1 / 2} ${x1} ${s.y1 + s.g1 / 2}z`}
            >
              <title>{`${d.nombre} a ${a.nombre}: ${toneladas(s.t)}`}</title>
            </path>
          )
        })}
        {cajas.map((x) => {
          const izq = x.col === 0
          const elegible = x.col < 2
          const elegir = () => elegible && seleccionar(sel?.id === x.id ? null : { tipo: 'nodo', id: x.id })
          return (
            <g
              key={x.id}
              class={`caja ${COLOR[x.col]}`}
              tabIndex={elegible ? 0 : undefined}
              role={elegible ? 'button' : undefined}
              aria-label={`${x.nombre}, ${toneladas(Math.max(x.entra, x.sale))}`}
              onMouseEnter={() => setSobre(x.id)}
              onMouseLeave={() => setSobre(null)}
              onFocus={() => setSobre(x.id)}
              onBlur={() => setSobre(null)}
              onClick={elegir}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault()
                  elegir()
                }
              }}
            >
              <rect class="caja-toque" x={izq ? 0 : X[x.col]} y={x.y - 8} width={izq ? X[0] + GROSOR : 170} height={x.h + 16} />
              <rect x={X[x.col]} y={x.y} width={GROSOR} height={x.h} rx="2" />
              <text x={izq ? X[0] - 10 : X[x.col] + GROSOR + 10} y={x.y + x.h / 2} text-anchor={izq ? 'end' : 'start'}>
                <tspan class="caja-nombre">{x.nombre}</tspan>
                <tspan class="caja-valor" dx="8">{toneladas(x.col === 2 ? x.entra : Math.max(x.entra, x.sale))}</tspan>
              </text>
            </g>
          )
        })}
      </svg>
    </div>
  )
}
