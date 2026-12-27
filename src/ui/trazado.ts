import geografia from '../datos/geografia.json'
import { acopios, nodoDe } from '../motor/red'
import type { Nodo, Plan, Red } from '../motor/tipos'
import { camino, cuantasVias, formaDeVia, prepararDesde } from '../motor/vias'

// Lo que dibujan el mapa grande y los mapas pequeños del comparador.

export type Punto = { x: number; y: number }
/** Pasa del mundo (256 unidades de ancho, como Leaflet en su primer nivel) a píxeles. */
export interface Vista {
  k: number
  ox: number
  oy: number
  w: number
  h: number
}
export type Colores = Record<string, string>

export const mundo = (lat: number, lng: number): Punto => ({
  x: ((lng + 180) / 360) * 256,
  y: ((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * 256,
})

interface Linea {
  /** x, y, x, y… en el mundo. */
  p: Float64Array
  x0: number
  y0: number
  x1: number
  y1: number
}
function linea(puntos: Iterable<[number, number]>): Linea {
  const r: number[] = []
  const l = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity }
  for (const [lat, lng] of puntos) {
    const { x, y } = mundo(lat, lng)
    r.push(x, y)
    l.x0 = Math.min(l.x0, x)
    l.x1 = Math.max(l.x1, x)
    l.y0 = Math.min(l.y0, y)
    l.y1 = Math.max(l.y1, y)
  }
  return { p: Float64Array.from(r), ...l }
}
function* deDiferencias(d: number[]): Generator<[number, number]> {
  let [y, x] = [0, 0]
  for (let i = 0; i < d.length; i += 2) yield [(y += d[i]) / 1000, (x += d[i + 1]) / 1000]
}
const abrir = (grupo: number[][]) => grupo.map((d) => linea(deDiferencias(d)))
let fondo: { rios: Linea[]; limites: Linea[]; borde: Linea[] } | undefined

const lineasDeVia = new Map<number, Linea>()
export function lineaDeVia(e: number) {
  let l = lineasDeVia.get(e)
  if (!l) lineasDeVia.set(e, (l = linea(formaDeVia(e))))
  return l
}

const fuera = (l: Linea, v: Vista) => l.x1 * v.k + v.ox < 0 || l.x0 * v.k + v.ox > v.w || l.y1 * v.k + v.oy < 0 || l.y0 * v.k + v.oy > v.h
function seguir(g: CanvasRenderingContext2D, { p }: Linea, v: Vista) {
  g.moveTo(p[0] * v.k + v.ox, p[1] * v.k + v.oy)
  for (let i = 2; i < p.length; i += 2) g.lineTo(p[i] * v.k + v.ox, p[i + 1] * v.k + v.oy)
}

/** Sin los enlaces por río, mar o avión, que son una recta larga y no un camino. */
let conCurvas: Linea[] | undefined
const carreteras = () => (conCurvas ??= Array.from({ length: cuantasVias() }, (_, e) => lineaDeVia(e)).filter((l) => !esRecta(l)))
function esRecta({ p }: Linea) {
  let largo = 0
  for (let i = 2; i < p.length; i += 2) largo += Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1])
  // Una carretera dibujada con curvas nunca tiene tramos rectos de más de 20 km.
  return largo / (p.length / 2 - 1) > 0.13
}

/** Costa, límites, ríos y carreteras. */
export function dibujarFondo(g: CanvasRenderingContext2D, v: Vista, col: Colores, mini = false) {
  fondo ??= { rios: abrir(geografia.rios), limites: abrir(geografia.limites), borde: abrir(geografia.borde) }
  const trazar = (grupo: Iterable<Linea>, color: string, ancho: number, raya: number[] = []) => {
    g.strokeStyle = color
    g.lineWidth = ancho
    g.setLineDash(raya)
    g.beginPath()
    for (const l of grupo) if (!fuera(l, v)) seguir(g, l, v)
    g.stroke()
    g.setLineDash([])
  }
  if (mini) {
    g.fillStyle = col.hundido
    g.beginPath()
    for (const l of fondo.borde) seguir(g, l, v)
    g.fill()
    return trazar(fondo.borde, col.limite, 1)
  }
  trazar(fondo.rios, col.agua, v.k > 400 ? 2.2 : 1.4)
  trazar(carreteras(), col.via, v.k > 400 ? 1.6 : v.k > 130 ? 1.1 : 0.7)
  trazar(fondo.limites, col.limite, 1.1, [5, 4])
  trazar(fondo.borde, col.limite, 1.6)
}

/** Un envío del plan con las carreteras por las que va. */
export interface Trazo {
  id: string
  de: Nodo
  a: Nodo
  t: number
  viajes: number
  costo: number
  recogida: boolean
  /** Vías en orden, con signo según el sentido. Vacío si no usa carreteras entre municipios. */
  vias: number[]
}
const trazosPorPlan = new WeakMap<Plan, Map<number, Trazo[]>>()
export function trazosDe(red: Red, plan: Plan, dia: number): Trazo[] {
  let dias = trazosPorPlan.get(plan)
  if (!dias) trazosPorPlan.set(plan, (dias = new Map()))
  const ya = dias.get(dia)
  if (ya) return ya
  prepararDesde(acopios(red), red.pasosCerrados)
  const r: Trazo[] = []
  for (const e of plan.envios) {
    if (e.dia !== dia) continue
    const [de, a] = e.ruta.split('>').map((id) => nodoDe(red, id))
    if (!de || !a) continue
    const recogida = de.tipo === 'estacion'
    r.push({ id: e.ruta, de, a, t: e.sale, viajes: e.viajes, costo: e.costo, recogida, vias: camino(de, a, red.pasosCerrados) })
  }
  dias.set(dia, r)
  return r
}

export function trazoSuelto(red: Red, id: string): Trazo | null {
  const [de, a] = id.split('>').map((x) => nodoDe(red, x))
  if (!de || !a) return null
  prepararDesde(acopios(red), red.pasosCerrados)
  return { id, de, a, t: 0, viajes: 0, costo: 0, recogida: de.tipo === 'estacion', vias: camino(de, a, red.pasosCerrados) }
}

export interface Tramo {
  via: number
  /** t que van de las granjas a los acopios y de los acopios a los mercados. */
  recogida: number
  entrega: number
}
export function sumarTramos(trazos: Trazo[]): Map<number, Tramo> {
  const m = new Map<number, Tramo>()
  for (const r of trazos) {
    for (const s of r.vias) {
      const via = Math.abs(s) - 1
      let t = m.get(via)
      if (!t) m.set(via, (t = { via, recogida: 0, entrega: 0 }))
      t[r.recogida ? 'recogida' : 'entrega'] += r.t
    }
  }
  return m
}

/** Arco suave entre dos puntos, siempre hacia el mismo lado del sentido de viaje. */
export function control(a: Punto, b: Punto): Punto {
  const k = 0.16
  return { x: (a.x + b.x) / 2 + (b.y - a.y) * k, y: (a.y + b.y) / 2 - (b.x - a.x) * k }
}

/** Traza la vía corrida unos píxeles hacia un lado, para poner dos flujos en paralelo. */
function seguirCorrida(g: CanvasRenderingContext2D, { p }: Linea, v: Vista, lado: number) {
  const n = p.length
  // Todas las vías se miran de oeste a este: así cada flujo queda siempre del mismo lado.
  const s = p[n - 2] >= p[0] ? lado : -lado
  for (let i = 0; i < n; i += 2) {
    const [i0, i1] = [Math.max(0, i - 2), Math.min(n - 2, i + 2)]
    const [dx, dy] = [p[i1] - p[i0], p[i1 + 1] - p[i0 + 1]]
    const l = Math.hypot(dx, dy) || 1
    const x = p[i] * v.k + v.ox - (dy / l) * s
    const y = p[i + 1] * v.k + v.oy + (dx / l) * s
    if (i) g.lineTo(x, y)
    else g.moveTo(x, y)
  }
}

/** Los envíos como caudal: el grosor de cada carretera son las toneladas que pasan por ella. */
export function dibujarFlujos(g: CanvasRenderingContext2D, v: Vista, col: Colores, tramos: Iterable<Tramo>, sueltos: Trazo[], o: { mayor: number; grueso: number; apagado?: boolean }) {
  const ancho = (t: number) => (t > 0 ? 0.9 + o.grueso * Math.sqrt(t / o.mayor) : 0)
  const lista = [...tramos].filter((t) => !fuera(lineaDeVia(t.via), v)).sort((p, q) => p.recogida + p.entrega - q.recogida - q.entrega)
  const arcos = sueltos.map((r) => {
    const [a, b] = [r.de, r.a].map((n) => mundo(n.lat, n.lng)).map((p) => ({ x: p.x * v.k + v.ox, y: p.y * v.k + v.oy }))
    return { r, a, b, c: control(a, b) }
  }).filter(({ a, b }) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y) > 2)
  g.lineJoin = g.lineCap = 'round'
  for (const halo of o.apagado ? [false] : [true, false]) {
    g.globalAlpha = o.apagado ? 0.16 : halo ? 0.7 : 1
    const extra = halo ? 1.8 : 0
    for (const t of lista) {
      const [r, e] = [ancho(t.recogida), ancho(t.entrega)]
      for (const [w, otro, color, lado] of [[r, e, col.estacion, -1], [e, r, col.mercado, 1]] as const) {
        if (!w) continue
        g.strokeStyle = halo ? col.superficie : color
        g.lineWidth = w + extra
        g.beginPath()
        if (otro) seguirCorrida(g, lineaDeVia(t.via), v, (lado * otro) / 2)
        else seguir(g, lineaDeVia(t.via), v)
        g.stroke()
      }
    }
    for (const { r, a, b, c } of arcos) {
      g.strokeStyle = halo ? col.superficie : r.recogida ? col.estacion : col.mercado
      g.lineWidth = ancho(r.t) + 0.6 + extra
      g.beginPath()
      g.moveTo(a.x, a.y)
      g.quadraticCurveTo(c.x, c.y, b.x, b.y)
      g.stroke()
    }
  }
  g.globalAlpha = 1
}

export function leerColores(): Colores {
  const e = getComputedStyle(document.documentElement)
  const c: Colores = {}
  for (const k of ['estacion', 'acopio', 'mercado', 'tinta', 'superficie', 'hundido', 'agua', 'limite', 'via']) c[k] = e.getPropertyValue(`--${k}`).trim()
  return c
}

/** Encuadra unos lugares en una caja. San Andrés queda fuera: está a 700 km de la costa. */
export function encuadre(nodos: Nodo[]): [number, number][] {
  const p = nodos.filter((n) => n.lng > -79.5 || nodos.length < 50).map((n): [number, number] => [n.lat, n.lng])
  return p.length ? p : [[4.6, -74.1]]
}
