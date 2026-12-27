import type { Nodo, Red } from '../motor/tipos'
import { empieza, hayFormas, kmDeTrozos, latDe, lngDe, trozosDeVias } from '../motor/formas'
import { mercados, acopios, estaciones, idRuta } from '../motor/red'
import { cabeceraDe, camino, kmEnLineaRecta } from '../motor/vias'
import { rutasPorCalles } from './cliente'
import type { Coord } from './malla'

// Un viaje entre municipios va por las vías del país hasta las afueras y desde ahí por las calles, sin pasar por el centro.

/** Un lugar a menos de esta distancia de la cabecera no necesita calles. */
const KM_CENTRO = 0.3
/** Las calles nunca se buscan más allá de esta distancia del municipio. */
const KM_MAXIMO = 40

export interface Tira {
  de: Coord
  a: Coord
}
/** Cómo se arma un viaje: calles, trozos de vía y calles otra vez. */
export interface Partes {
  trozos: number[]
  antes?: Tira
  despues?: Tira
}

const coord = (n: Pick<Nodo, 'lat' | 'lng'>): Coord => [n.lat, n.lng]
function kmAlCentro(n: Nodo) {
  const c = cabeceraDe(n.cod)
  return c ? kmEnLineaRecta(n, c) : 0
}

/** Separa un viaje en vías y calles. `vias` son las de `camino`. */
export function partes(de: Nodo, a: Nodo, vias: number[]): Partes {
  if (!vias.length) return { trozos: [], antes: { de: coord(de), a: coord(a) } }
  const t = trozosDeVias(vias)
  const [kmDe, kmA] = [kmAlCentro(de), kmAlCentro(a)]
  if (kmDe < KM_CENTRO && kmA < KM_CENTRO) return { trozos: t }
  /** Primer empalme, desde esa punta, que ya queda afuera del municipio. */
  const salida = (n: Nodo, km: number, alReves: boolean) => {
    if (km < KM_CENTRO) return 0
    const lejos = Math.max(4, km * 1.4)
    const c = cabeceraDe(n.cod)!
    let mejor = 0
    for (let k = 1; k <= t.length; k++) {
      const p = alReves ? (k === t.length ? empieza(t[0]) : empieza(t[t.length - k])) : k === t.length ? empieza(-t[k - 1]) : empieza(t[k])
      const d = kmEnLineaRecta(c, { lat: latDe(p.y), lng: lngDe(p.x) })
      if (d > KM_MAXIMO) break
      mejor = k
      if (d >= lejos) break
    }
    return mejor
  }
  const i = salida(de, kmDe, false)
  const j = t.length - salida(a, kmA, true)
  // Entre municipios pegados todo el viaje va por calles.
  if (i >= j) return { trozos: [], antes: { de: coord(de), a: coord(a) } }
  const punto = (s: number): Coord => {
    const p = empieza(s)
    return [latDe(p.y), lngDe(p.x)]
  }
  return {
    trozos: t.slice(i, j),
    ...(i || kmDe >= KM_CENTRO ? { antes: { de: coord(de), a: punto(t[i]) } } : {}),
    ...(j < t.length || kmA >= KM_CENTRO ? { despues: { de: punto(-t[j - 1]), a: coord(a) } } : {}),
  }
}

export interface Callejeada {
  km: number
  calles: number[]
  puntas: Float64Array[]
}
const hechas = new Map<string, Callejeada | null>()
/** Las que no se pudieron buscar, casi siempre por falta de conexión. Se vuelven a intentar. */
const fallidas = new Set<string>()
const claveDe = (t: Tira) => `${t.de}>${t.a}`
/** Ruta por calles ya calculada: `null` si no hay cómo llegar, `undefined` si falta buscarla. */
export function porCalles(t: Tira) {
  const r = hechas.get(claveDe(t))
  return r === undefined && fallidas.has(claveDe(t)) ? null : r
}

/** Busca juntas las tiras que comparten una punta. */
async function buscarTiras<T extends Callejeada | null>(tiras: Tira[], soloKm: boolean, poner: (t: Tira, r: T) => void) {
  const grupos = new Map<string, Tira[]>()
  const cuenta = new Map<string, number>()
  const [ks, kl] = [(t: Tira) => `s${t.de}`, (t: Tira) => `l${t.a}`]
  for (const t of tiras) for (const k of [ks(t), kl(t)]) cuenta.set(k, (cuenta.get(k) ?? 0) + 1)
  for (const t of tiras) {
    const k = cuenta.get(ks(t))! >= cuenta.get(kl(t))! ? ks(t) : kl(t)
    const g = grupos.get(k)
    if (g) g.push(t)
    else grupos.set(k, [t])
  }
  await Promise.all([...grupos].map(async ([k, g]) => {
    const sale = k[0] === 's'
    const r = await rutasPorCalles(sale ? g[0].de : g[0].a, g.map((t) => (sale ? t.a : t.de)), { inverso: !sale, soloKm })
    g.forEach((t, i) => poner(t, r[i] as T))
  }))
}

/** Deja listas en `porCalles` las tiras que falten. Dice si hubo algo nuevo. */
export async function trazarTiras(tiras: Tira[]) {
  const faltan = new Map(tiras.map((t) => [claveDe(t), t]).filter(([k]) => !hechas.has(k as string)) as [string, Tira][])
  if (!faltan.size) return false
  try {
    await buscarTiras([...faltan.values()], false, (t, r) => hechas.set(claveDe(t), r))
    for (const k of faltan.keys()) fallidas.delete(k)
    return true
  } catch {
    const nuevas = [...faltan.keys()].filter((k) => !hechas.has(k) && !fallidas.has(k))
    nuevas.forEach((k) => fallidas.add(k))
    return nuevas.length > 0
  }
}

/** Solo un municipio por dentro o una red pequeña: en las demás, las calles son una parte mínima del viaje. */
const MAX_PEQUENA = 60
const kmMedidos = new Map<string, number | null>()

/**
 * Mide por las calles reales lo que hasta ahora se estimaba en línea recta.
 * Devuelve la misma red si no hay nada que medir.
 */
export async function medirCalles(red: Red): Promise<Red> {
  if (!hayFormas() || !(red.ambito?.tipo === 'municipio' || red.nodos.length <= MAX_PEQUENA)) return red
  const tiras: Tira[] = []
  const pares: { id: string; p: Partes; km: number }[] = []
  const agregar = (de: Nodo, a: Nodo) => {
    const id = idRuta(de.id, a.id)
    if (red.kmCalles?.[id] !== undefined || !de.cod || !a.cod) return
    const vias = de.cod === a.cod ? [] : camino(de, a)
    if (de.cod !== a.cod && !vias.length) return
    if (de.cod === a.cod && kmEnLineaRecta(de, a) < 0.05) return
    const p = partes(de, a, vias)
    if (!p.antes && !p.despues) return
    // Se guarda la diferencia con las vías completas, que cambian si se cierra un paso.
    pares.push({ id, p, km: kmDeTrozos(p.trozos) - kmDeTrozos(trozosDeVias(vias)) })
    for (const t of [p.antes, p.despues]) if (t && !kmMedidos.has(claveDe(t))) tiras.push(t)
  }
  for (const c of acopios(red)) {
    for (const e of estaciones(red)) agregar(e, c)
    for (const m of mercados(red)) agregar(c, m)
  }
  if (!pares.length) return red
  await buscarTiras([...new Map(tiras.map((t) => [claveDe(t), t])).values()], true, (t, r) => kmMedidos.set(claveDe(t), r && r.km))
  const kmCalles = { ...red.kmCalles }
  let hay = false
  for (const { id, p, km } of pares) {
    const l = [p.antes, p.despues].map((t) => (t ? kmMedidos.get(claveDe(t)) : 0))
    if (l.some((k) => k == null)) continue
    kmCalles[id] = Math.round((km + l[0]! + l[1]!) * 100) / 100
    hay = true
  }
  return hay ? { ...red, kmCalles } : red
}
