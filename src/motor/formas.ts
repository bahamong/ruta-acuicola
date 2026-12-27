import type { Lector } from '../datos/binario'

// Por dónde pasa de verdad cada vía. Varias vías comparten carretera: cada trozo se guarda una vez.

/** Puntos de todos los trozos en el mundo (256 unidades de ancho, como Leaflet en su primer nivel). */
export interface Trozos {
  /** Los puntos del trozo t van de ini[t] a ini[t + 1]. */
  ini: Int32Array
  x: Float64Array
  y: Float64Array
  /** x0, y0, x1, y1 de cada trozo. */
  caja: Float64Array
}

export const mundoX = (lng: number) => ((lng + 180) / 360) * 256
export const mundoY = (lat: number) => ((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * 256
export const lngDe = (x: number) => (x / 256) * 360 - 180
export const latDe = (y: number) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / 256))) * 180) / Math.PI

function leerTrozos(l: Lector, escala: number): Trozos {
  const n = l.uno()
  const ini = l.inicios(n)
  const lat = l.acumulada(ini[n])
  const lng = l.acumulada(ini[n])
  const x = new Float64Array(ini[n])
  const y = new Float64Array(ini[n])
  const caja = new Float64Array(n * 4)
  for (let t = 0; t < n; t++) {
    let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity]
    for (let i = ini[t]; i < ini[t + 1]; i++) {
      const px = (x[i] = mundoX(lng[i] / escala))
      const py = (y[i] = mundoY(lat[i] / escala))
      if (px < x0) x0 = px
      if (px > x1) x1 = px
      if (py < y0) y0 = py
      if (py > y1) y1 = py
    }
    caja.set([x0, y0, x1, y1], t * 4)
  }
  return { ini, x, y, caja }
}

let medio: Trozos | undefined
let fino: Trozos | undefined
let iniVia = new Int32Array(1)
let deVia = new Int32Array(0)
let kmTrozo = new Float32Array(0)

/** Trozos de todas las vías con unos 40 m de precisión. */
export function instalarFormas(l: Lector) {
  medio = leerTrozos(l, 1e4)
  const n = l.uno()
  iniVia = l.inicios(n)
  deVia = l.acumulada(iniVia[n])
  const { ini, x, y } = medio
  kmTrozo = Float32Array.from({ length: ini.length - 1 }, (_, t) => {
    let km = 0
    for (let i = ini[t] + 1; i < ini[t + 1]; i++) km += Math.hypot(x[i] - x[i - 1], y[i] - y[i - 1])
    return km * kmPorUnidad(y[ini[t]])
  })
}
/** Los mismos trozos con unos 5 m de precisión. */
export function instalarFormasFinas(l: Lector) {
  fino = leerTrozos(l, 1e5)
}
export const hayFormas = () => medio !== undefined
export const trozos = (deCerca = false) => (deCerca && fino) || medio!

/** km que mide una unidad del mundo a la altura de y. */
export const kmPorUnidad = (y: number) => (40_075 / 256) * Math.cos((latDe(y) * Math.PI) / 180)

/** Trozos de un camino en orden, con signo según el sentido. Recibe vías con signo, como `camino`. */
export function trozosDeVias(vias: number[]): number[] {
  const r: number[] = []
  for (const s of vias) {
    const e = Math.abs(s) - 1
    if (s > 0) for (let k = iniVia[e]; k < iniVia[e + 1]; k++) r.push(deVia[k])
    else for (let k = iniVia[e + 1] - 1; k >= iniVia[e]; k--) r.push(-deVia[k])
  }
  // Ir hasta un pueblo y devolverse por la misma carretera no es parte del viaje.
  const limpio: number[] = []
  for (const t of r) {
    if (limpio.at(-1) === -t) limpio.pop()
    else limpio.push(t)
  }
  return limpio
}
export const kmDeTrozos = (lista: number[]) => lista.reduce((s, t) => s + kmTrozo[Math.abs(t) - 1], 0)
/** Punto del mundo donde empieza un trozo con signo. */
export function empieza(t: number): { x: number; y: number } {
  const { ini, x, y } = trozos()
  const i = t > 0 ? ini[t - 1] : ini[-t] - 1
  return { x: x[i], y: y[i] }
}
