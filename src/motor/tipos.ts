/** Unidades: toneladas (t), kilómetros (km), pesos colombianos (COP). */

export interface Lugar {
  id: string
  nombre: string
  municipio: string
  departamento: string
  lat: number
  lng: number
}

export interface Estacion extends Lugar {
  tipo: 'estacion'
  /** t que puede cosechar en un día normal. */
  oferta: number
  /** COP que cuesta comprar una tonelada en la estación. */
  costo: number
}

export interface Acopio extends Lugar {
  tipo: 'acopio'
  /** t que puede recibir al día. También es lo máximo que puede guardar. */
  capacidad: number
  /** Parte del producto que se pierde al procesarlo (0 a 1). */
  merma: number
  /** Calidad con la que sale el producto (0 a 1). */
  calidad: number
  /** COP por cada día que abre. */
  costoFijo: number
}

export interface Mercado extends Lugar {
  tipo: 'mercado'
  /** t que pide en un día normal. */
  demanda: number
  /** COP que paga por tonelada recibida. */
  precio: number
  /** No acepta producto por debajo de esta calidad (0 a 1). */
  calidadMinima: number
}

export type Nodo = Estacion | Acopio | Mercado
export type TipoNodo = Nodo['tipo']

/** Ajuste hecho a mano sobre una ruta. Lo que no se define se calcula solo. */
export interface AjusteRuta {
  de: string
  a: string
  cerrada?: boolean
  km?: number
  /** Multiplica el costo de transporte: 1,3 = 30 % más caro. */
  recargo?: number
  /** t máximas por día. */
  capacidad?: number
}

export interface Vehiculo {
  /** t que caben. */
  carga: number
  /** COP por km recorrido. */
  costoKm: number
  /** COP por viaje: cargue, descargue y peajes. */
  costoViaje: number
  /** kg de CO₂ por km recorrido. */
  co2Km: number
}

export interface Parametros {
  /** Estación → acopio. */
  camion: Vehiculo
  /** Acopio → supermercado. */
  furgon: Vehiculo
  /** Parte del costo por km que es combustible (0 a 1). */
  parteCombustible: number
  /** Convierte línea recta en kilómetros de carretera. */
  factorVial: number
  /** Parte del producto que se pierde cada 100 km (0 a 1). */
  mermaViaje: number
  /** Parte del inventario que se pierde cada noche (0 a 1). */
  mermaNoche: number
  /** COP por guardar una tonelada una noche. */
  costoNoche: number
  /** COP de multa por cada tonelada pedida y no entregada. */
  multa: number
  /** Días que se planean juntos (1 a 7). El día 1 es lunes. */
  dias: number
  /** Demanda de lunes a domingo respecto a un día normal. */
  ritmoDemanda: number[]
  /** Cosecha de lunes a domingo respecto a un día normal. */
  ritmoCosecha: number[]
}

export interface Red {
  nodos: Nodo[]
  ajustes: AjusteRuta[]
  parametros: Parametros
  /** km medidos por carretera, por id de ruta. Tienen prioridad sobre la línea recta. */
  kmCarretera?: Record<string, number>
}

export interface Ruta {
  id: string
  de: string
  a: string
  tramo: 'recogida' | 'entrega'
  km: number
  /** COP por viaje, ida y vuelta. */
  costoViaje: number
  carga: number
  co2Viaje: number
  /** Parte del producto que llega (0 a 1). */
  rendimiento: number
  capacidad?: number
}

export interface Envio {
  ruta: string
  dia: number
  /** t que salen. */
  sale: number
  /** t que llegan. */
  llega: number
  viajes: number
  costo: number
}

export interface UsoAcopio {
  acopio: string
  dia: number
  recibe: number
  merma: number
  despacha: number
  /** t que quedan guardadas al cerrar el día. */
  guarda: number
}

export interface Cuentas {
  ventas: number
  compra: number
  transporte: number
  operacion: number
  almacen: number
  multas: number
  ganancia: number
}

export interface Plan {
  envios: Envio[]
  acopios: UsoAcopio[]
  /** t no entregadas por supermercado, sumando los días. */
  faltante: Record<string, number>
  cuentas: Cuentas
  comprado: number
  entregado: number
  pedido: number
  km: number
  viajes: number
  co2: number
  /** Ganancia máxima teórica: ningún plan puede superarla. */
  cota: number
  segundos: number
}
