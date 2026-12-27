import type { AjusteRuta, Acopio, Estacion, Lugar, Mercado, Nodo, Parametros, Red, Ruta, Vehiculo } from './tipos'

const RADIO_TIERRA_KM = 6371
const rad = (g: number) => (g * Math.PI) / 180

export function kmEnLineaRecta(a: Pick<Lugar, 'lat' | 'lng'>, b: Pick<Lugar, 'lat' | 'lng'>) {
  const h =
    Math.sin(rad(b.lat - a.lat) / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2
  return 2 * RADIO_TIERRA_KM * Math.asin(Math.sqrt(h))
}

export const idRuta = (de: string, a: string) => `${de}>${a}`

export const estaciones = (red: Red) => red.nodos.filter((n): n is Estacion => n.tipo === 'estacion')
export const acopios = (red: Red) => red.nodos.filter((n): n is Acopio => n.tipo === 'acopio')
export const mercados = (red: Red) => red.nodos.filter((n): n is Mercado => n.tipo === 'mercado')

/** Demanda y cosecha del día t respecto a un día normal. Un plan de un día es un día normal. */
export const ritmoDemanda = (p: Parametros, t: number) => (p.dias === 1 ? 1 : p.ritmoDemanda[t])
export const ritmoCosecha = (p: Parametros, t: number) => (p.dias === 1 ? 1 : p.ritmoCosecha[t])

export function vehiculoDe(red: Red, tramo: Ruta['tramo']): Vehiculo {
  return tramo === 'recogida' ? red.parametros.camion : red.parametros.furgon
}

export function kmAutomatico(red: Red, de: Lugar, a: Lugar) {
  const medido = red.kmCarretera?.[idRuta(de.id, a.id)]
  if (medido !== undefined) return medido
  // Mínimo 1 km: dos lugares del mismo municipio pueden casi coincidir.
  return Math.max(1, Math.round(kmEnLineaRecta(de, a) * red.parametros.factorVial * 10) / 10)
}

function crearRuta(red: Red, de: Nodo, a: Nodo, tramo: Ruta['tramo'], ajuste?: AjusteRuta): Ruta {
  const v = vehiculoDe(red, tramo)
  const km = ajuste?.km ?? kmAutomatico(red, de, a)
  return {
    id: idRuta(de.id, a.id),
    de: de.id,
    a: a.id,
    tramo,
    km,
    costoViaje: (v.costoViaje + 2 * km * v.costoKm) * (ajuste?.recargo ?? 1),
    carga: v.carga,
    co2Viaje: 2 * km * v.co2Km,
    rendimiento: Math.max(0, 1 - (red.parametros.mermaViaje * km) / 100),
    capacidad: ajuste?.capacidad,
  }
}

/** Todas las rutas que se pueden usar: sin las cerradas ni las de calidad insuficiente. */
export function construirRutas(red: Red): Ruta[] {
  const ajustes = new Map(red.ajustes.map((r) => [idRuta(r.de, r.a), r]))
  const rutas: Ruta[] = []
  const agregar = (de: Nodo, a: Nodo, tramo: Ruta['tramo']) => {
    const ajuste = ajustes.get(idRuta(de.id, a.id))
    if (!ajuste?.cerrada) rutas.push(crearRuta(red, de, a, tramo, ajuste))
  }
  for (const c of acopios(red)) {
    for (const e of estaciones(red)) agregar(e, c, 'recogida')
    for (const m of mercados(red)) if (c.calidad >= m.calidadMinima) agregar(c, m, 'entrega')
  }
  return rutas
}

/** Una ruta posible entre dos nodos, aunque esté cerrada. */
export function rutaEntre(red: Red, de: string, a: string): Ruta | undefined {
  const n1 = red.nodos.find((n) => n.id === de)
  const n2 = red.nodos.find((n) => n.id === a)
  if (!n1 || !n2) return undefined
  const tramo =
    n1.tipo === 'estacion' && n2.tipo === 'acopio' ? 'recogida'
    : n1.tipo === 'acopio' && n2.tipo === 'mercado' ? 'entrega'
    : undefined
  return tramo && crearRuta(red, n1, n2, tramo, red.ajustes.find((r) => r.de === de && r.a === a))
}
