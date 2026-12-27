import type { Lugar } from './tipos'

/** Red vial entre las cabeceras municipales. Las listas van codificadas por diferencias. */
export interface DatosVias {
  de: number[]
  a: number[]
  km: number[]
  min: number[]
  /** Puntos intermedios de cada vía, en doscientosavos de grado respecto al anterior. */
  forma: number[][]
}
export interface Cabeceras {
  codigo: string[]
  lat: number[]
  lng: number[]
}
/** km y minutos por carretera desde un municipio, y la vía por la que se llega a cada uno. */
interface Arbol {
  km: Float32Array
  via: Int32Array
}

let cab: Cabeceras | undefined
let vias: DatosVias | undefined
let indice = new Map<string, number>()
let inicio = new Int32Array(0)
let vecinas = new Int32Array(0)
/** Árboles ya calculados, por conjunto de pasos cerrados. */
const cache = new Map<string, Map<number, Arbol>>()
const MAX_CIERRES = 6
/** Una vía que pasa a menos de esta distancia de una cabecera también se corta allí. */
const KM_PASO = 2.5

export function instalarVias(cabeceras: Cabeceras, datos: DatosVias) {
  const n = cabeceras.codigo.length
  let previo = 0
  const de = datos.de.map((d) => (previo += d))
  const a = datos.a.map((d, i) => de[i] + d)
  cab = cabeceras
  vias = { ...datos, de, a }
  indice = new Map(cabeceras.codigo.map((c, i) => [c, i]))
  cache.clear()
  cortadas.clear()
  inicio = new Int32Array(n + 1)
  for (const u of [...de, ...a]) inicio[u + 1]++
  for (let i = 0; i < n; i++) inicio[i + 1] += inicio[i]
  const libre = inicio.slice()
  vecinas = new Int32Array(de.length * 2)
  de.forEach((u, i) => {
    vecinas[libre[u]++] = i
    vecinas[libre[a[i]]++] = i
  })
}
export const hayVias = () => vias !== undefined

function arbolesSin(cierres: string[] = []) {
  const clave = cierres.toSorted().join()
  let m = cache.get(clave)
  if (!m) {
    if (cache.size > MAX_CIERRES) cache.delete([...cache.keys()].find((k) => k)!)
    cache.set(clave, (m = new Map()))
  }
  return m
}

/** Vías que se cortan al cerrar el paso por unos municipios sin llegar a ellos. */
const cortadas = new Map<number, Set<number>>()
function viasPorPaso(i: number) {
  let r = cortadas.get(i)
  if (!r) {
    r = new Set()
    const aqui = { lat: cab!.lat[i], lng: cab!.lng[i] }
    for (let e = 0; e < vias!.de.length; e++) {
      if (vias!.de[e] === i || vias!.a[e] === i) continue
      const f = formaDeVia(e)
      for (let k = 0; k + 1 < f.length; k++) {
        const [y1, x1] = f[k]
        const [y2, x2] = f[k + 1]
        const l = (y2 - y1) ** 2 + (x2 - x1) ** 2
        const t = l ? Math.max(0, Math.min(1, ((aqui.lat - y1) * (y2 - y1) + (aqui.lng - x1) * (x2 - x1)) / l)) : 0
        if (kmEnLineaRecta(aqui, { lat: y1 + t * (y2 - y1), lng: x1 + t * (x2 - x1) }) < KM_PASO) {
          r.add(e)
          break
        }
      }
    }
    cortadas.set(i, r)
  }
  return r
}

/** Dijkstra por tiempo de viaje, con montículo binario. */
function arbolDesde(origen: number, cierres?: string[]): Arbol {
  const arboles = arbolesSin(cierres)
  const listo = arboles.get(origen)
  if (listo) return listo
  const pasos = new Set((cierres ?? []).map((c) => indice.get(c)!))
  const fuera = new Set([...pasos].flatMap((i) => [...viasPorPaso(i)]))
  const n = inicio.length - 1
  const min = new Float64Array(n).fill(Infinity)
  const km = new Float32Array(n).fill(Infinity)
  const via = new Int32Array(n).fill(-1)
  const cola: [number, number][] = [[0, origen]]
  min[origen] = 0
  km[origen] = 0
  while (cola.length) {
    const [t, u] = cola[0]
    const ultimo = cola.pop()!
    if (cola.length) {
      let i = 0
      for (;;) {
        let h = 2 * i + 1
        if (h >= cola.length) break
        if (h + 1 < cola.length && cola[h + 1][0] < cola[h][0]) h++
        if (cola[h][0] >= ultimo[0]) break
        cola[i] = cola[h]
        i = h
      }
      cola[i] = ultimo
    }
    if (t > min[u]) continue
    // Al municipio cerrado se puede llegar, pero no cruzarlo.
    if (u !== origen && pasos.has(u)) continue
    for (let k = inicio[u]; k < inicio[u + 1]; k++) {
      const e = vecinas[k]
      if (fuera.has(e)) continue
      const v = vias!.de[e] === u ? vias!.a[e] : vias!.de[e]
      const nt = t + vias!.min[e]
      if (nt >= min[v]) continue
      min[v] = nt
      km[v] = km[u] + vias!.km[e]
      via[v] = e
      let i = cola.length
      cola.push([nt, v])
      while (i) {
        const p = (i - 1) >> 1
        if (cola[p][0] <= nt) break
        cola[i] = cola[p]
        i = p
      }
      cola[i] = [nt, v]
    }
  }
  const arbol = { km, via }
  arboles.set(origen, arbol)
  return arbol
}

const RADIO_TIERRA_KM = 6371
const rad = (g: number) => (g * Math.PI) / 180
export function kmEnLineaRecta(a: Pick<Lugar, 'lat' | 'lng'>, b: Pick<Lugar, 'lat' | 'lng'>) {
  const h =
    Math.sin(rad(b.lat - a.lat) / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2
  return 2 * RADIO_TIERRA_KM * Math.asin(Math.sqrt(h))
}

/** Dónde queda la cabecera de un municipio. */
export function cabeceraDe(cod?: string) {
  const i = cod === undefined ? undefined : indice.get(cod)
  return i === undefined ? undefined : { lat: cab!.lat[i], lng: cab!.lng[i] }
}

/** Tramo entre un lugar y la cabecera de su municipio. */
function kmLocal(x: Lugar, i: number, factor: number) {
  const km = kmEnLineaRecta(x, { lat: cab!.lat[i], lng: cab!.lng[i] })
  return km < 0.3 ? 0 : km * factor
}

function desdeUnExtremo(o: number, d: number, cierres?: string[]) {
  const arboles = arbolesSin(cierres)
  return arboles.has(o) || !arboles.has(d) ? arbolDesde(o, cierres).km[d] : arbolDesde(d, cierres).km[o]
}

/**
 * km por la red vial real (infinito si no hay paso), o `undefined` si algún lugar no tiene municipio conocido.
 * `calles` es lo medido por las calles reales de los dos municipios; si falta, se estima en línea recta por `factor`.
 */
export function kmPorVias(a: Lugar, b: Lugar, factor: number, cierres?: string[], calles?: number): number | undefined {
  const i = a.cod === undefined ? undefined : indice.get(a.cod)
  const j = b.cod === undefined ? undefined : indice.get(b.cod)
  if (i === undefined || j === undefined) return undefined
  if (i === j) return calles ?? kmEnLineaRecta(a, b) * factor
  // La distancia es igual de ida que de vuelta: sirve el árbol de cualquiera de los dos.
  const [o, d] = i < j ? [i, j] : [j, i]
  const km = desdeUnExtremo(o, d, cierres)
  return km + (calles ?? kmLocal(a, i, factor) + kmLocal(b, j, factor))
}

/** Vías que recorre un viaje, en orden y con su sentido (negativo: de `a` hacia `de`). */
export function camino(a: Lugar, b: Lugar, cierres?: string[]): number[] {
  const i = a.cod === undefined ? undefined : indice.get(a.cod)
  const j = b.cod === undefined ? undefined : indice.get(b.cod)
  if (i === undefined || j === undefined || i === j || !vias) return []
  const arboles = arbolesSin(cierres)
  const alDerecho = !arboles.has(i) && arboles.has(j)
  // El árbol lleva de cualquier municipio a su raíz: se recorre desde la otra punta.
  const [raiz, punta] = alDerecho ? [j, i] : [i, j]
  const { via } = arbolDesde(raiz, cierres)
  const r: number[] = []
  for (let u = punta; u !== raiz; ) {
    const e = via[u]
    if (e < 0) return []
    const desdeU = vias.de[e] === u
    r.push(desdeU === alDerecho ? e + 1 : -e - 1)
    u = desdeU ? vias.a[e] : vias.de[e]
  }
  return alDerecho ? r : r.reverse()
}

/** Calcula de una vez los caminos desde unos pocos lugares: los demás se leen de ahí. */
export function prepararDesde(lugares: Lugar[], cierres?: string[]) {
  for (const l of lugares) {
    const i = l.cod === undefined ? undefined : indice.get(l.cod)
    if (i !== undefined) arbolDesde(i, cierres)
  }
}
/** Municipios que une una vía. */
export const extremosDeVia = (e: number): [string, string] => [cab!.codigo[vias!.de[e]], cab!.codigo[vias!.a[e]]]

/** Puntos [lat, lng] de una vía. */
export function formaDeVia(e: number): [number, number][] {
  const { de, a, forma } = vias!
  let y = Math.round(cab!.lat[de[e]] * 200)
  let x = Math.round(cab!.lng[de[e]] * 200)
  const r: [number, number][] = [[cab!.lat[de[e]], cab!.lng[de[e]]]]
  for (let k = 0; k < forma[e].length; k += 2) r.push([(y += forma[e][k]) / 200, (x += forma[e][k + 1]) / 200])
  r.push([cab!.lat[a[e]], cab!.lng[a[e]]])
  return r
}
export const cuantasVias = () => vias?.de.length ?? 0
