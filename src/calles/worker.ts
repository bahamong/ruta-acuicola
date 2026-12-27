/// <reference lib="webworker" />
// Las calles se abren y se recorren aquí, para que el mapa no se trabe.
import { abrirBinario } from '../datos/binario'
import { cuadros, hojasDe } from './hojas'
import { leerHoja, Malla, type Coord, type Hoja } from './malla'

export interface Pedido {
  n: number
  uno: Coord
  muchos: Coord[]
  /** Las rutas van de los muchos al uno. */
  inverso: boolean
  /** Solo interesan los km. */
  soloKm: boolean
}
export interface Hecho {
  n: number
  rutas: ({ km: number; calles: number[]; puntas: Float64Array[] } | null)[]
  /** Puntos de las calles que todavía no se habían enviado. */
  formas: [id: number, puntos: Float64Array][]
  error?: string
}

/** Más allá de esto no se carga: son viajes largos que ya van por las vías del país. */
const MAX_HOJAS = 30
const GUARDADAS = 34
const MARGEN = 0.05

const hojas = new Map<number, Promise<Hoja>>()
const enviadas = new Set<number>()
let malla: { de: string; m: Malla } | undefined

async function mallaDe(p: Pedido): Promise<Malla | null> {
  const [lat, lng] = [0, 1].map((k) => [p.uno, ...p.muchos].map((c) => c[k]))
  const ids = hojasDe(Math.min(...lat) - MARGEN, Math.min(...lng) - MARGEN, Math.max(...lat) + MARGEN, Math.max(...lng) + MARGEN)
  if (!ids.length || ids.length > MAX_HOJAS) return null
  if (malla && ids.every((i) => malla!.de.includes(`,${i},`))) return malla.m
  for (const i of ids) {
    let h = hojas.get(i)
    if (!h) {
      h = abrirBinario(cuadros[i].url).then(leerHoja)
      h.catch(() => hojas.delete(i))
    }
    // La última usada queda al final: se olvidan las más viejas.
    hojas.delete(i)
    hojas.set(i, h)
  }
  const listas = await Promise.all(ids.map((i) => hojas.get(i)!))
  for (const i of [...hojas.keys()].slice(0, Math.max(0, hojas.size - GUARDADAS))) hojas.delete(i)
  malla = { de: `,${ids.join()},`, m: new Malla(listas, ids) }
  return malla.m
}

let cola = Promise.resolve()
self.onmessage = ({ data }: MessageEvent<Pedido>) => {
  cola = cola.then(async () => {
    const r: Hecho = { n: data.n, rutas: data.muchos.map(() => null), formas: [] }
    try {
      const m = await mallaDe(data)
      if (m) {
        r.rutas = m.rutas(data.uno, data.muchos, data.inverso)
        if (data.soloKm) for (const x of r.rutas) x && ((x.calles = []), (x.puntas = []))
        for (const x of r.rutas) {
          for (const c of x?.calles ?? []) {
            const id = Math.abs(c)
            if (enviadas.has(id)) continue
            enviadas.add(id)
            r.formas.push([id, m.forma(id)])
          }
        }
      }
    } catch (e) {
      r.error = e instanceof Error ? e.message : String(e)
    }
    self.postMessage(r)
  })
}
