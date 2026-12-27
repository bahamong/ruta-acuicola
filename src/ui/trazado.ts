import geografia from '../datos/geografia.json'
import { formasDeCalle } from '../calles/cliente'
import { partes, porCalles, type Partes, type Tira } from '../calles/recorrido'
import { hayFormas, mundoX, mundoY, trozos, trozosDeVias } from '../motor/formas'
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

export const mundo = (lat: number, lng: number): Punto => ({ x: mundoX(lng), y: mundoY(lat) })

export interface Linea {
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

/** Detalle con que se dibujan las carreteras: 0 esquema, 1 simplificadas, 2 a 40 m, 3 a 5 m. */
export type Nivel = 0 | 1 | 2 | 3
export const nivelDe = (zoom: number): Nivel => (!hayFormas() || zoom < 7 ? 0 : zoom < 9 ? 1 : zoom < 11.5 ? 2 : 3)
/** Medio píxel en el acercamiento 9: lo que se quita no se alcanza a ver. */
const TOLERANCIA_LEJOS = 0.5 / 2 ** 9

const lineasDeTrozo = [new Map<number, Linea>(), new Map<number, Linea>(), new Map<number, Linea>()]
const MAX_FINAS = 3000
/** Un trozo de carretera, con la forma que pide el nivel. */
export function lineaDeTrozo(t: number, nivel: Nivel): Linea {
  const T = trozos(nivel === 3)
  // Sin la forma fina se usa la mediana, pero no se guarda como si fuera fina.
  const m = lineasDeTrozo[nivel === 3 && T === trozos() ? 1 : nivel - 1]
  let l = m.get(t)
  if (l) return l
  const [i0, i1] = [T.ini[t], T.ini[t + 1]]
  const quedan = nivel === 1 ? simplificar(T.x, T.y, i0, i1 - 1) : null
  const p = new Float64Array((quedan ? quedan.length : i1 - i0) * 2)
  for (let j = 0; j < p.length / 2; j++) {
    const i = quedan ? quedan[j] : i0 + j
    p[2 * j] = T.x[i]
    p[2 * j + 1] = T.y[i]
  }
  l = { p, x0: T.caja[4 * t], y0: T.caja[4 * t + 1], x1: T.caja[4 * t + 2], y1: T.caja[4 * t + 3] }
  if (nivel === 3 && m.size > MAX_FINAS) m.clear()
  m.set(t, l)
  return l
}
/** Douglas y Peucker: los puntos que hacen falta para no desviarse más que la tolerancia. */
function simplificar(x: Float64Array, y: Float64Array, a: number, b: number): number[] {
  const r = [a, b]
  const pila: [number, number][] = [[a, b]]
  while (pila.length) {
    const [i, j] = pila.pop()!
    const [dx, dy] = [x[j] - x[i], y[j] - y[i]]
    const l = dx * dx + dy * dy || 1e-30
    let [mejor, d] = [-1, TOLERANCIA_LEJOS ** 2]
    for (let k = i + 1; k < j; k++) {
      const u = Math.max(0, Math.min(1, ((x[k] - x[i]) * dx + (y[k] - y[i]) * dy) / l))
      const q = (x[i] + u * dx - x[k]) ** 2 + (y[i] + u * dy - y[k]) ** 2
      if (q > d) [mejor, d] = [k, q]
    }
    if (mejor < 0) continue
    r.push(mejor)
    pila.push([i, mejor], [mejor, j])
  }
  return r.sort((p, q) => p - q)
}
/** Líneas de calles y de las entradas a cada lugar, que vienen en lat y lng. */
const lineasSueltas = new WeakMap<Float64Array, Linea>()
export function lineaDe(puntos: Float64Array): Linea {
  let l = lineasSueltas.get(puntos)
  if (!l) lineasSueltas.set(puntos, (l = linea(Array.from({ length: puntos.length / 2 }, (_, i): [number, number] => [puntos[2 * i], puntos[2 * i + 1]]))))
  return l
}

export const fuera = (l: Linea, v: Vista) => l.x1 * v.k + v.ox < 0 || l.x0 * v.k + v.ox > v.w || l.y1 * v.k + v.oy < 0 || l.y0 * v.k + v.oy > v.h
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

function* todosLosTrozos(nivel: Nivel) {
  const n = trozos().ini.length - 1
  for (let t = 0; t < n; t++) yield lineaDeTrozo(t, nivel)
}

/** Costa, límites, ríos y carreteras. */
export function dibujarFondo(g: CanvasRenderingContext2D, v: Vista, col: Colores, mini = false, nivel: Nivel = 0) {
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
  trazar(nivel ? todosLosTrozos(nivel) : carreteras(), col.via, v.k > 400 ? 1.6 : v.k > 130 ? 1.1 : 0.7)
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

/** Una línea del mapa con las toneladas que pasan por ella. */
export interface Caudal {
  linea: Linea
  /** t que van de las granjas a los acopios y de los acopios a los mercados. */
  recogida: number
  entrega: number
  /** Vía a la que pertenece. Las calles no tienen. */
  via?: number
  /** 1 si el producto va en el orden de los puntos de la línea, -1 si va al revés. */
  sentido: number
  /** El mayor envío que pasa, y cuántos son. */
  trazo: Trazo
  envios: number
}
export function sumarTramos(trazos: Trazo[]): Map<number, Caudal> {
  const m = new Map<number, Caudal>()
  for (const r of trazos) for (const s of r.vias) sumar(m, Math.abs(s) - 1, r, s, () => lineaDeVia(Math.abs(s) - 1), Math.abs(s) - 1)
  return m
}
function sumar(m: Map<number, Caudal>, clave: number, r: Trazo, sentido: number, linea: () => Linea, via?: number) {
  let c = m.get(clave)
  if (!c) m.set(clave, (c = { linea: linea(), recogida: 0, entrega: 0, via, sentido: Math.sign(sentido), trazo: r, envios: 0 }))
  c[r.recogida ? 'recogida' : 'entrega'] += r.t
  c.envios++
  if (r.t > c.trazo.t) {
    c.trazo = r
    c.via = via
    c.sentido = Math.sign(sentido)
  }
}

const partesPorTrazo = new WeakMap<Trazo, Partes>()
export function partesDe(r: Trazo): Partes {
  let p = partesPorTrazo.get(r)
  if (!p) partesPorTrazo.set(r, (p = partes(r.de, r.a, r.vias)))
  return p
}
export const tirasDe = (r: Trazo): Tira[] => {
  const p = partesDe(r)
  return [p.antes, p.despues].filter((t) => t !== undefined)
}
/** Ya se buscó por dónde entra y sale por las calles. */
const listo = (r: Trazo) => tirasDe(r).every((t) => porCalles(t) !== undefined)

/** Un trecho sin carretera: se dibuja como un arco punteado. */
export interface Salto {
  r: Trazo
  a: Punto
  b: Punto
}
export interface Detalle {
  caudales: Caudal[]
  saltos: Salto[]
  mayor: number
}
/** Los envíos por las carreteras y calles por las que pasan de verdad. */
export function detallar(trazos: Trazo[], nivel: Nivel): Detalle {
  const deVia = new Map<number, Caudal>()
  const deCalle = new Map<number, Caudal>()
  const puntas: Caudal[] = []
  const saltos: Salto[] = []
  for (const r of trazos) {
    const ya = listo(r)
    const usados = ya ? new Set(partesDe(r).trozos.map(Math.abs)) : null
    for (const s of r.vias) {
      for (const t of trozosDeVias([s])) {
        const k = Math.abs(t)
        if (!usados || usados.delete(k)) sumar(deVia, k, r, t, () => lineaDeTrozo(k - 1, nivel), Math.abs(s) - 1)
      }
    }
    if (!ya) continue
    for (const t of tirasDe(r)) {
      const c = porCalles(t)
      if (!c) {
        saltos.push({ r, a: mundo(...t.de), b: mundo(...t.a) })
        continue
      }
      for (const s of c.calles) sumar(deCalle, Math.abs(s), r, s, () => lineaDe(formasDeCalle.get(Math.abs(s))!))
      for (const p of c.puntas) puntas.push({ linea: lineaDe(p), recogida: r.recogida ? r.t : 0, entrega: r.recogida ? 0 : r.t, sentido: 1, trazo: r, envios: 1 })
    }
  }
  const caudales = [...deVia.values(), ...deCalle.values(), ...puntas]
  return { caudales, saltos, mayor: caudales.reduce((m, c) => Math.max(m, c.recogida, c.entrega), 0.001) }
}

/** Todos los puntos de un envío, del lugar de salida al de llegada: x, y, x, y… en el mundo. */
export function puntosDe(r: Trazo, nivel: Nivel): number[] {
  const p: number[] = []
  const poner = ({ p: q }: Linea, alReves: boolean) => {
    for (let i = 0; i < q.length; i += 2) {
      const j = alReves ? q.length - 2 - i : i
      if (p.at(-2) !== q[j] || p.at(-1) !== q[j + 1]) p.push(q[j], q[j + 1])
    }
  }
  const saltar = (a: Punto, b: Punto) => {
    const c = control(a, b)
    for (let i = 0; i <= 16; i++) {
      const [t, u] = [i / 16, 1 - i / 16]
      p.push(u * u * a.x + 2 * u * t * c.x + t * t * b.x, u * u * a.y + 2 * u * t * c.y + t * t * b.y)
    }
  }
  if (!nivel) {
    if (r.vias.length) for (const s of r.vias) poner(lineaDeVia(Math.abs(s) - 1), s < 0)
    else saltar(mundo(r.de.lat, r.de.lng), mundo(r.a.lat, r.a.lng))
    return p
  }
  const ya = listo(r)
  const callejear = (t?: Tira) => {
    if (!t || !ya) return
    const c = porCalles(t)
    if (!c) return saltar(mundo(...t.de), mundo(...t.a))
    poner(lineaDe(c.puntas[0]), false)
    for (const s of c.calles) poner(lineaDe(formasDeCalle.get(Math.abs(s))!), s < 0)
    if (c.puntas[1]) poner(lineaDe(c.puntas[1]), false)
  }
  const q = partesDe(r)
  callejear(q.antes)
  for (const s of ya ? q.trozos : trozosDeVias(r.vias)) poner(lineaDeTrozo(Math.abs(s) - 1, nivel), s < 0)
  callejear(q.despues)
  return p
}

/** Arco suave entre dos puntos, siempre hacia el mismo lado del sentido de viaje. */
export function control(a: Punto, b: Punto): Punto {
  const k = 0.16
  return { x: (a.x + b.x) / 2 + (b.y - a.y) * k, y: (a.y + b.y) / 2 - (b.x - a.x) * k }
}

/** Traza la línea corrida unos píxeles hacia un lado, para poner dos flujos en paralelo. */
function seguirCorrida(g: CanvasRenderingContext2D, { p }: Linea, v: Vista, lado: number) {
  const n = p.length
  for (let i = 0; i < n; i += 2) {
    const [i0, i1] = [Math.max(0, i - 2), Math.min(n - 2, i + 2)]
    const [dx, dy] = [p[i1] - p[i0], p[i1 + 1] - p[i0 + 1]]
    const l = Math.hypot(dx, dy) || 1
    const x = p[i] * v.k + v.ox - (dy / l) * lado
    const y = p[i + 1] * v.k + v.oy + (dx / l) * lado
    if (i) g.lineTo(x, y)
    else g.moveTo(x, y)
  }
}

/** Los envíos como caudal: el grosor de cada carretera son las toneladas que pasan por ella. */
export function dibujarFlujos(
  g: CanvasRenderingContext2D, v: Vista, col: Colores, caudales: Iterable<Caudal>, saltos: Salto[],
  o: { mayor: number; grueso: number; aumento?: number; apagado?: boolean },
) {
  const { aumento = 1 } = o
  const ancho = (t: number) => (t > 0 ? (0.9 + o.grueso * Math.sqrt(t / o.mayor)) * aumento : 0)
  const lista = [...caudales].filter((c) => !fuera(c.linea, v)).sort((p, q) => p.recogida + p.entrega - q.recogida - q.entrega)
  const arcos = saltos.map(({ r, a: p, b: q }) => {
    const [a, b] = [p, q].map((n) => ({ x: n.x * v.k + v.ox, y: n.y * v.k + v.oy }))
    return { r, a, b, c: control(a, b) }
  }).filter(({ a, b }) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y) > 2)
  g.lineJoin = g.lineCap = 'round'
  const linea = (c: Caudal, color: string, w: number, lado = 0) => {
    g.strokeStyle = color
    g.lineWidth = w
    g.beginPath()
    if (lado) seguirCorrida(g, c.linea, v, lado)
    else seguir(g, c.linea, v)
    g.stroke()
  }
  for (const halo of o.apagado ? [false] : [true, false]) {
    g.globalAlpha = o.apagado ? 0.16 : halo ? 0.7 : 1
    const extra = halo ? 1.8 * aumento : 0
    for (const c of lista) {
      const [r, e] = [ancho(c.recogida), ancho(c.entrega)]
      if (halo) linea(c, col.superficie, r + e + extra)
      else {
        // Si van los dos por la misma carretera, cada uno ocupa un carril.
        if (e) linea(c, col.mercado, e, (c.sentido * r) / 2)
        if (r) linea(c, col.estacion, r, (-c.sentido * e) / 2)
      }
    }
    g.setLineDash([2, 7])
    for (const { r, a, b, c } of arcos) {
      if (halo) continue
      g.strokeStyle = r.recogida ? col.estacion : col.mercado
      g.lineWidth = Math.max(2, ancho(r.t))
      g.beginPath()
      g.moveTo(a.x, a.y)
      g.quadraticCurveTo(c.x, c.y, b.x, b.y)
      g.stroke()
    }
    g.setLineDash([])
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
