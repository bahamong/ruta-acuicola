import type { Coord } from './malla'
import type { Hecho, Pedido } from './worker'

// Pide rutas por calles. El obrero se cierra cuando deja de usarse: las calles de una ciudad ocupan memoria.
const REPOSO_MS = 30_000

let obrero: Worker | undefined
let reposo: ReturnType<typeof setTimeout> | undefined
let n = 0
const espera = new Map<number, { listo: (h: Hecho) => void; falla: (e: Error) => void }>()
/** Puntos de cada calle: lat, lng, lat, lng… */
export const formasDeCalle = new Map<number, Float64Array>()

function cerrar(e?: Error) {
  obrero?.terminate()
  obrero = undefined
  for (const p of espera.values()) p.falla(e ?? new Error('Cancelado'))
  espera.clear()
}

function abrir() {
  const w = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
  w.onmessage = ({ data }: MessageEvent<Hecho>) => {
    for (const [id, p] of data.formas) formasDeCalle.set(id, p)
    const p = espera.get(data.n)
    espera.delete(data.n)
    if (data.error) p?.falla(new Error(data.error))
    else p?.listo(data)
    clearTimeout(reposo)
    if (!espera.size) reposo = setTimeout(cerrar, REPOSO_MS)
  }
  w.onerror = (e) => {
    e.preventDefault()
    cerrar(new Error('No se pudieron abrir las calles.'))
  }
  return w
}

export function rutasPorCalles(uno: Coord, muchos: Coord[], o: { inverso?: boolean; soloKm?: boolean } = {}): Promise<Hecho['rutas']> {
  clearTimeout(reposo)
  obrero ??= abrir()
  const pedido: Pedido = { n: ++n, uno, muchos, inverso: !!o.inverso, soloKm: !!o.soloKm }
  return new Promise((listo, falla) => {
    espera.set(pedido.n, { listo: (h) => listo(h.rutas), falla })
    obrero!.postMessage(pedido)
  })
}
