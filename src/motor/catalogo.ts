import type { Acopio, Estacion, Lugar, Mercado, Nodo, Parametros, Red } from './tipos'
import { kmPorVias } from './vias'

/** Datos reales de los 1.122 municipios. Se generan con `datos/catalogo.py`. */
export interface Catalogo {
  fecha: string
  /** kg de pescado de cultivo, en peso vivo, que consume una persona al año. */
  kgPorPersona: number
  /** COP por kg al por mayor. */
  preciosNacional: number
  departamentos: [codigo: string, nombre: string][]
  mun: {
    codigo: string[]
    nombre: string[]
    depto: number[]
    lat: number[]
    lng: number[]
    poblacion: number[]
    /** kg de pescado vivo al día para el mercado nacional. */
    oferta: number[]
    /** 0 sin producción, 1 censo municipal, 2 reparto por granjas, 3 reparto por despachos y población rural. */
    calidad: number[]
    granjas: number[]
    /** Decenas de COP por kg en la central mayorista más cercana. */
    precio: number[]
    /** 0 carretera, 1 río, 2 mar, 3 avión. */
    acceso: number[]
    /** COP por kg que se suman al flete donde no hay carretera. */
    recargo: number[]
    tiendas: number[]
  }
  acopios: {
    nombre: string
    mun: number
    lat: number
    lng: number
    clase: 'central' | 'planta' | 'plaza'
    /** t de pescado que llegan al día según el SIPSA. */
    observado: number
    pico: number
    capacidad: number
  }[]
}
/** [nombre, Δlat, Δlng, clase] por municipio; las tiendas en diezmilésimas de grado y los pueblos en milésimas. */
export type Tiendas = [nombre: string, dlat: number, dlng: number, clase: 1 | 2 | 3][][]
export type Pueblos = [nombre: string, dlat: number, dlng: number][][]

/** Zona que se planea: todo el país, uno o varios departamentos, o un municipio por dentro. */
export type Ambito = { tipo: 'pais' } | { tipo: 'departamentos'; codigos: string[] } | { tipo: 'municipio'; codigo: string }

/** Las coordenadas viajan como diferencias en diezmilésimas de grado. */
export function abrirCatalogo(c: Catalogo): Catalogo {
  const sumar = (v: number[]) => {
    let s = 0
    return v.map((d) => (s += d) / 1e4)
  }
  return { ...c, mun: { ...c.mun, lat: sumar(c.mun.lat), lng: sumar(c.mun.lng) } }
}

/** Parte del peso que se pierde al eviscerar y limpiar. */
export const MERMA_PROCESO = 0.12
/** Lo que recibe el productor respecto al precio mayorista (Fedeacua 2022 y Coopiscicultores 2025). */
const PARTE_PRODUCTOR = 0.67
/** Un municipio pequeño puede traer producto de fuera hasta cubrir esta parte de sus pedidos. */
const RESPALDO = 1.6

export const PARAMETROS: Parametros = {
  flete: 'compartido',
  precioCo2: 0,
  // Mediana de despachos de pescado del RNDC, a pesos de noviembre de 2026.
  camion: { carga: 8.2, costoKm: 1660, costoViaje: 456_000, co2Km: 0.72 },
  furgon: { carga: 2.5, costoKm: 1250, costoViaje: 246_000, co2Km: 0.42 },
  parteCombustible: 0.4,
  factorVial: 1.35,
  mermaViaje: 0.004,
  mermaNoche: 0.03,
  costoNoche: 120_000,
  multa: 3_000_000,
  dias: 1,
  ritmoDemanda: [0.85, 0.85, 0.95, 1, 1.2, 1.15, 1],
  ritmoCosecha: [1.1, 1.1, 1.1, 1.1, 1.1, 1, 0.5],
}

const ACCESO = [undefined, 'rio', 'mar', 'aire'] as const
const CLASE = { central: 'Central mayorista con datos del SIPSA', planta: 'Planta de pescado con certificado HACCP vigente (INVIMA)', plaza: 'Plaza principal de la ciudad' }
const CALIDAD = { central: 0.9, planta: 0.95, plaza: 0.85 }
const cifra = (v: number) => v.toLocaleString('es-CO', { maximumFractionDigits: 1 })

export const indiceDe = (c: Catalogo, codigo: string) => c.mun.codigo.indexOf(codigo)
export const nombreDepto = (c: Catalogo, i: number) => c.departamentos[c.mun.depto[i]][1]
/** kg de pescado de cultivo que pide un municipio al día, ya limpio. */
export const pedidoDiario = (c: Catalogo, i: number) => (c.mun.poblacion[i] * c.kgPorPersona * (1 - MERMA_PROCESO)) / 365

function lugar(c: Catalogo, i: number): Omit<Lugar, 'id' | 'nombre'> {
  const { mun } = c
  const acceso = ACCESO[mun.acceso[i]]
  return {
    municipio: mun.nombre[i],
    departamento: nombreDepto(c, i),
    lat: mun.lat[i],
    lng: mun.lng[i],
    cod: mun.codigo[i],
    ...(acceso ? { acceso, recargo: mun.recargo[i] * 1000 } : {}),
  }
}

const COMO = [
  '',
  'Producción de 2021 medida en el municipio (AUNAP), llevada al total departamental de 2023.',
  'Producción departamental de 2023 repartida según las granjas del municipio (AUNAP).',
  'Producción departamental de 2023 repartida según despachos a centrales y población rural.',
]
export function estacionDe(c: Catalogo, i: number): Estacion {
  const { mun } = c
  const g = mun.granjas[i]
  return {
    ...lugar(c, i),
    id: `E${mun.codigo[i]}`,
    tipo: 'estacion',
    nombre: `Granjas de ${mun.nombre[i]}`,
    oferta: mun.oferta[i] / 1000,
    costo: Math.round(mun.precio[i] * PARTE_PRODUCTOR) * 10_000,
    dato: mun.calidad[i] === 1 ? 'oficial' : 'estimado',
    nota: `${COMO[mun.calidad[i]]}${g ? ` ${cifra(g)} ${g === 1 ? 'granja registrada' : 'granjas registradas'}.` : ''}`,
  }
}
export function acopioDe(c: Catalogo, k: number): Acopio {
  const a = c.acopios[k]
  return {
    ...lugar(c, a.mun),
    id: `A${k + 1}`,
    tipo: 'acopio',
    nombre: a.nombre,
    lat: a.lat,
    lng: a.lng,
    capacidad: a.capacidad,
    merma: MERMA_PROCESO,
    calidad: CALIDAD[a.clase],
    costoFijo: Math.round(a.capacidad * 50) * 1000,
    dato: a.pico >= a.capacidad ? 'oficial' : 'estimado',
    nota:
      a.pico >= a.capacidad ? `${CLASE.central}: llegan ${cifra(a.observado)} t de pescado al día y hasta ${cifra(a.pico)} t en días fuertes.`
      : `${CLASE[a.clase]}.${a.observado ? ` Llegan ${cifra(a.observado)} t al día.` : ''} El cupo se estimó con ${a.clase === 'planta' ? 'la cosecha' : 'el consumo'} de su zona.`,
  }
}
export function mercadoDe(c: Catalogo, i: number): Mercado {
  const { mun } = c
  return {
    ...lugar(c, i),
    id: `M${mun.codigo[i]}`,
    tipo: 'mercado',
    nombre: mun.nombre[i],
    demanda: pedidoDiario(c, i) / 1000,
    precio: mun.precio[i] * 10_000,
    calidadMinima: 0.8,
    dato: 'estimado',
    nota: `${cifra(mun.poblacion[i])} habitantes en 2026 (DANE) por el consumo medio del país. Precio de la central mayorista más cercana (SIPSA).`,
  }
}

const PESO_TIENDA = { 1: 4, 2: 1, 3: 3 }
const QUE_TIENDA = { 1: 'Supermercado de cadena', 2: 'Supermercado de barrio', 3: 'Pescadería' }

/** Tiendas reales y centros poblados de un municipio, con sus pedidos repartidos entre ellos. */
function dentroDe(c: Catalogo, i: number, tiendas: Tiendas, pueblos: Pueblos, rural: number): Mercado[] {
  const base = mercadoDe(c, i)
  const r: Mercado[] = []
  const T = tiendas[i]
  const P = pueblos[i]
  const campo = P.length ? rural : 0
  const urbano = base.demanda * (1 - campo)
  if (T.length < 2) r.push({ ...base, nombre: `${base.municipio}, cabecera`, demanda: urbano })
  else {
    const total = T.reduce((s, t) => s + PESO_TIENDA[t[3]], 0)
    T.forEach(([nombre, y, x, clase], k) =>
      r.push({
        ...base, id: `${base.id}T${k + 1}`, nombre, lat: +(base.lat + y / 1e4).toFixed(4), lng: +(base.lng + x / 1e4).toFixed(4),
        demanda: (urbano * PESO_TIENDA[clase]) / total,
        nota: `${QUE_TIENDA[clase]} (Overture Maps). Los pedidos del municipio se repartieron entre las tiendas conocidas; su venta real no es pública.`,
      }),
    )
  }
  P.forEach(([nombre, y, x], k) =>
    r.push({
      ...base, id: `${base.id}P${k + 1}`, nombre, lat: +(base.lat + y / 1e3).toFixed(3), lng: +(base.lng + x / 1e3).toFixed(3),
      demanda: (base.demanda * campo) / P.length,
      nota: 'Centro poblado (DANE). Los pedidos rurales del municipio se repartieron por igual entre sus centros poblados.',
    }),
  )
  return r
}

/** Una central sirve a muchas zonas: aquí solo cuenta, y se paga, la parte que esta zona podría llenar. */
function parteDe(a: Acopio, techo: number): Acopio {
  if (a.capacidad <= techo) return a
  const capacidad = Math.max(0.001, +techo.toFixed(techo < 1 ? 3 : 1))
  return {
    ...a, capacidad, costoFijo: Math.round(capacidad * 50) * 1000, dato: 'estimado',
    nota: `${a.nota} Aquí solo se cuenta la parte que esta zona podría usar, de ${cifra(a.capacidad)} t en total.`,
  }
}

/** Arma la red de una zona con los datos reales. Si la zona no se abastece sola, suma proveedores vecinos. */
export function construirRed(c: Catalogo, ambito: Ambito, detalle?: { tiendas: Tiendas; pueblos: Pueblos }): Red {
  const n = c.mun.codigo.length
  const todos = Array.from({ length: n }, (_, i) => i)
  // De mayor a menor: en las tablas aparece primero lo que más pesa.
  const productoras = () => todos.filter((i) => c.mun.oferta[i] > 0).sort((a, b) => c.mun.oferta[b] - c.mun.oferta[a]).map((i) => estacionDe(c, i))
  const porPedido = (a: Mercado, b: Mercado) => b.demanda - a.demanda
  if (ambito.tipo === 'pais') {
    return {
      ambito,
      nodos: [
        ...productoras(),
        ...c.acopios.map((_, k) => acopioDe(c, k)),
        ...todos.filter((i) => c.mun.poblacion[i] > 0).map((i) => mercadoDe(c, i)).sort(porPedido),
      ],
      ajustes: [],
      parametros: { ...PARAMETROS },
    }
  }
  const dentro = new Set(
    ambito.tipo === 'municipio' ? [indiceDe(c, ambito.codigo)] : todos.filter((i) => ambito.codigos.includes(c.departamentos[c.mun.depto[i]][0])),
  )
  const mercados =
    ambito.tipo === 'municipio' && detalle
      ? dentroDe(c, [...dentro][0], detalle.tiendas, detalle.pueblos, 0.25)
      : [...dentro].filter((i) => c.mun.poblacion[i] > 0).map((i) => mercadoDe(c, i)).sort(porPedido)
  const pide = mercados.reduce((s, m) => s + m.demanda, 0)

  const A = c.acopios.map((_, k) => acopioDe(c, k))
  const km = (a: Lugar, b: Lugar) => kmPorVias(a, b, PARAMETROS.factorVial) ?? Infinity
  const cerca = new Set<number>()
  A.forEach((_, k) => dentro.has(c.acopios[k].mun) && cerca.add(k))
  // De fuera entran los dos acopios más cercanos a cada mercado.
  const sedes = ambito.tipo === 'municipio' ? mercados.slice(0, 1) : mercados
  for (const m of sedes) {
    A.map((a, k) => [km(a, m), k]).sort((p, q) => p[0] - q[0]).slice(0, ambito.tipo === 'municipio' ? 4 : 2).forEach(([, k]) => cerca.add(k))
  }
  const techo = (pide * RESPALDO) / (1 - MERMA_PROCESO)
  const acopios = [...cerca].sort((a, b) => a - b).map((k) => parteDe(dentro.has(c.acopios[k].mun) ? A[k] : { ...A[k], externo: true }, techo))

  const productores = productoras()
  const estaciones: Estacion[] = productores.filter((e) => dentro.has(indiceDe(c, e.cod!)))
  let hay = estaciones.reduce((s, e) => s + e.oferta, 0)
  const fuera = productores
    .filter((e) => !dentro.has(indiceDe(c, e.cod!)))
    .map((e) => ({ e, d: Math.min(...acopios.map((a) => km(e, a))) }))
    .sort((a, b) => a.d - b.d)
  for (const { e } of fuera) {
    if (hay >= techo) break
    if (e.oferta < pide * 0.005) continue
    estaciones.push({ ...e, externo: true })
    hay += e.oferta
  }
  const nodos: Nodo[] = [...estaciones, ...acopios, ...mercados]
  return { ambito, nodos, ajustes: [], parametros: { ...PARAMETROS } }
}

/** Índice del municipio cuya cabecera queda más cerca de un punto. */
export function municipioCercano(c: Catalogo, lat: number, lng: number) {
  let mejor = 0
  let min = Infinity
  for (let i = 0; i < c.mun.lat.length; i++) {
    const d = (c.mun.lat[i] - lat) ** 2 + (c.mun.lng[i] - lng) ** 2
    if (d < min) [min, mejor] = [d, i]
  }
  return mejor
}
