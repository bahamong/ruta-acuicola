import type { AjusteRuta, Acopio, Estacion, Lugar, Mercado, Nodo, Parametros, Red, Ruta, Vehiculo } from './tipos'
import { kmEnLineaRecta, kmPorVias, prepararDesde } from './vias'

export { kmEnLineaRecta }

export const idRuta = (de: string, a: string) => `${de}>${a}`

export const estaciones = (red: Red) => red.nodos.filter((n): n is Estacion => n.tipo === 'estacion')
export const acopios = (red: Red) => red.nodos.filter((n): n is Acopio => n.tipo === 'acopio')
export const mercados = (red: Red) => red.nodos.filter((n): n is Mercado => n.tipo === 'mercado')

const indices = new WeakMap<Nodo[], Map<string, Nodo>>()
/** Busca un lugar por su código sin recorrer la lista cada vez. */
export function nodoDe(red: Red, id: string): Nodo | undefined {
  let m = indices.get(red.nodos)
  if (!m) indices.set(red.nodos, (m = new Map(red.nodos.map((n) => [n.id, n]))))
  return m.get(id)
}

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
  const km = kmPorVias(de, a, red.parametros.factorVial, red.pasosCerrados, red.kmCalles?.[idRuta(de.id, a.id)]) ?? kmEnLineaRecta(de, a) * red.parametros.factorVial
  return Math.max(1, Math.round(km * 10) / 10)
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
    // Dentro de un mismo municipio no se cruza el río ni se toma el avión.
    recargo: de.cod !== undefined && de.cod === a.cod ? 0 : Math.max(de.recargo ?? 0, a.recargo ?? 0),
    co2Viaje: 2 * km * v.co2Km,
    rendimiento: Math.max(0, 1 - (red.parametros.mermaViaje * km) / 100),
    capacidad: ajuste?.capacidad,
  }
}

/** Todas las rutas que se pueden usar: sin las cerradas ni las de calidad insuficiente. */
export function construirRutas(red: Red): Ruta[] {
  const ajustes = new Map(red.ajustes.map((r) => [idRuta(r.de, r.a), r]))
  const rutas: Ruta[] = []
  prepararDesde(acopios(red), red.pasosCerrados)
  const agregar = (de: Nodo, a: Nodo, tramo: Ruta['tramo']) => {
    const ajuste = ajustes.get(idRuta(de.id, a.id))
    if (ajuste?.cerrada) return
    const r = crearRuta(red, de, a, tramo, ajuste)
    // Sin paso por carretera no hay ruta, salvo que se escriban sus km a mano.
    if (Number.isFinite(r.km)) rutas.push(r)
  }
  for (const c of acopios(red)) {
    for (const e of estaciones(red)) agregar(e, c, 'recogida')
    for (const m of mercados(red)) if (c.calidad >= m.calidadMinima) agregar(c, m, 'entrega')
  }
  return rutas
}

/** Una ruta posible entre dos nodos, aunque esté cerrada. */
export function rutaEntre(red: Red, de: string, a: string): Ruta | undefined {
  const n1 = nodoDe(red, de)
  const n2 = nodoDe(red, a)
  if (!n1 || !n2) return undefined
  const tramo =
    n1.tipo === 'estacion' && n2.tipo === 'acopio' ? 'recogida'
    : n1.tipo === 'acopio' && n2.tipo === 'mercado' ? 'entrega'
    : undefined
  return tramo && crearRuta(red, n1, n2, tramo, red.ajustes.find((r) => r.de === de && r.a === a))
}

/** COP que cuesta mover una tonelada por la ruta con el camión lleno. */
export const costoTonelada = (r: Ruta) => r.costoViaje / r.carga + r.recargo
