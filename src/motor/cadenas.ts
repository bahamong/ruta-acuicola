import { acopios, construirRutas, estaciones } from './red'
import type { Red, Ruta } from './tipos'

export interface Cadena {
  estacion: string
  acopio: string
  recogida: Ruta
  entrega: Ruta
  km: number
  /** COP por tonelada puesta en el supermercado, con viajes llenos y mermas incluidas. */
  costo: number
}

/** Formas de abastecer un supermercado, de la más barata a la más cara. */
export function cadenasHacia(red: Red, mercado: string): Cadena[] {
  const rutas = new Map(construirRutas(red).map((r) => [r.id, r]))
  const salida: Cadena[] = []
  for (const a of acopios(red)) {
    const entrega = rutas.get(`${a.id}>${mercado}`)
    if (!entrega) continue
    for (const e of estaciones(red)) {
      const recogida = rutas.get(`${e.id}>${a.id}`)
      if (!recogida) continue
      const llegaDeUna = recogida.rendimiento * (1 - a.merma)
      const enAcopio = (e.costo + recogida.costoViaje / recogida.carga) / llegaDeUna
      salida.push({
        estacion: e.id,
        acopio: a.id,
        recogida,
        entrega,
        km: recogida.km + entrega.km,
        costo: (enAcopio + entrega.costoViaje / entrega.carga) / entrega.rendimiento,
      })
    }
  }
  return salida.sort((x, y) => x.costo - y.costo)
}
