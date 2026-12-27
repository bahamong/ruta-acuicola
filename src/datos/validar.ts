import { catalogo } from './nacional'
import type { Ambito } from '../motor/catalogo'
import type { Escenario } from '../motor/escenarios'
import type { AjusteRuta, Lugar, Nodo, Parametros, Red, Vehiculo } from '../motor/tipos'

// Todo lo que entra de fuera (archivo, enlace o almacenamiento) pasa por aquí.

type Obj = Record<string, unknown>
const MAX_NODOS = 5000

const esObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v)

function numero(o: Obj, k: string, donde: string, min = 0, max = Infinity): number {
  const v = o[k]
  if (typeof v !== 'number' || !Number.isFinite(v)) throw new Error(`${donde}: falta "${k}" o no es un número.`)
  if (v < min || v > max) {
    throw new Error(`${donde}: "${k}" debe ${max === Infinity ? `ser ${min} o más` : `estar entre ${min} y ${max}`}.`)
  }
  return v
}
function texto(o: Obj, k: string, donde: string, obligatorio = false): string {
  const v = o[k] ?? ''
  if (typeof v !== 'string') throw new Error(`${donde}: "${k}" debe ser texto.`)
  if (obligatorio && !v.trim()) throw new Error(`${donde}: falta "${k}".`)
  return v.trim().slice(0, 80)
}

const COD_MUNICIPIO = /^\d{5}$/

export function validarAmbito(v: unknown): Ambito | null {
  if (!esObj(v)) return null
  if (v.tipo === 'pais') return { tipo: 'pais' }
  if (v.tipo === 'municipio' && catalogo().mun.codigo.includes(v.codigo as string)) return { tipo: 'municipio', codigo: v.codigo as string }
  if (v.tipo === 'departamentos' && Array.isArray(v.codigos)) {
    const codigos = v.codigos.filter((c): c is string => catalogo().departamentos.some((d) => d[0] === c))
    if (codigos.length) return { tipo: 'departamentos', codigos }
  }
  return null
}
const codigos = (v: unknown) => (Array.isArray(v) ? v.filter((c): c is string => typeof c === 'string' && COD_MUNICIPIO.test(c)).slice(0, 20) : [])

export function validarNodo(v: unknown): Nodo {
  if (!esObj(v)) throw new Error('Hay un lugar que no se puede leer.')
  const id = v.id
  if (typeof id !== 'string' || !/^[A-Za-z0-9_-]{1,20}$/.test(id)) {
    throw new Error(`El código "${String(id)}" no es válido: usa letras, números y guiones (máximo 20).`)
  }
  const d = `${id}`
  const lugar = {
    id,
    nombre: texto(v, 'nombre', d, true),
    municipio: texto(v, 'municipio', d),
    departamento: texto(v, 'departamento', d),
    lat: numero(v, 'lat', d, -85, 85),
    lng: numero(v, 'lng', d, -180, 180),
    ...(typeof v.cod === 'string' && COD_MUNICIPIO.test(v.cod) ? { cod: v.cod } : {}),
    ...(v.acceso === 'rio' || v.acceso === 'mar' || v.acceso === 'aire' ? { acceso: v.acceso } : {}),
    ...(v.recargo !== undefined ? { recargo: numero(v, 'recargo', d) } : {}),
    ...(v.dato === 'oficial' || v.dato === 'estimado' ? { dato: v.dato } : {}),
    ...(typeof v.nota === 'string' && v.nota ? { nota: v.nota.slice(0, 300) } : {}),
    ...(v.externo === true ? { externo: true as const } : {}),
  } satisfies Omit<Lugar, 'tipo'>
  switch (v.tipo) {
    case 'estacion':
      return { ...lugar, tipo: 'estacion', oferta: numero(v, 'oferta', d), costo: numero(v, 'costo', d) }
    case 'acopio':
      return {
        ...lugar,
        tipo: 'acopio',
        capacidad: numero(v, 'capacidad', d),
        merma: numero(v, 'merma', d, 0, 0.99),
        calidad: numero(v, 'calidad', d, 0, 1),
        costoFijo: numero(v, 'costoFijo', d),
      }
    case 'mercado':
      return {
        ...lugar,
        tipo: 'mercado',
        demanda: numero(v, 'demanda', d),
        precio: numero(v, 'precio', d),
        calidadMinima: numero(v, 'calidadMinima', d, 0, 1),
      }
    default:
      throw new Error(`${d}: el tipo debe ser estacion, acopio o mercado.`)
  }
}

function validarVehiculo(v: unknown, d: string): Vehiculo {
  if (!esObj(v)) throw new Error(`Faltan los datos del ${d}.`)
  return {
    carga: numero(v, 'carga', d, 0.1),
    costoKm: numero(v, 'costoKm', d),
    costoViaje: numero(v, 'costoViaje', d),
    co2Km: numero(v, 'co2Km', d),
  }
}

export function validarParametros(v: unknown): Parametros {
  if (!esObj(v)) throw new Error('Faltan los parámetros.')
  const d = 'Parámetros'
  const ritmo = (k: string) => {
    const r = v[k]
    if (!Array.isArray(r) || r.length !== 7) throw new Error(`${d}: "${k}" debe tener 7 días.`)
    return r.map((x) => numero({ x }, 'x', `${d}, ${k}`, 0, 10))
  }
  const dias = numero(v, 'dias', d, 1, 7)
  return {
    // Las redes de la primera versión pagaban viajes completos.
    flete: v.flete === 'compartido' ? 'compartido' : 'viajes',
    precioCo2: v.precioCo2 === undefined ? 0 : numero(v, 'precioCo2', d, 0, 1e6),
    camion: validarVehiculo(v.camion, 'camión'),
    furgon: validarVehiculo(v.furgon, 'furgón'),
    parteCombustible: numero(v, 'parteCombustible', d, 0, 1),
    factorVial: numero(v, 'factorVial', d, 1, 5),
    mermaViaje: numero(v, 'mermaViaje', d, 0, 1),
    mermaNoche: numero(v, 'mermaNoche', d, 0, 1),
    costoNoche: numero(v, 'costoNoche', d),
    multa: numero(v, 'multa', d),
    dias: Math.round(dias),
    ritmoDemanda: ritmo('ritmoDemanda'),
    ritmoCosecha: ritmo('ritmoCosecha'),
  }
}

export function validarNodos(lista: unknown): Nodo[] {
  if (!Array.isArray(lista)) throw new Error('El archivo no tiene una lista de lugares.')
  if (lista.length > MAX_NODOS) throw new Error(`Hay ${lista.length} lugares; el máximo es ${MAX_NODOS}.`)
  const nodos = lista.map(validarNodo)
  const vistos = new Set<string>()
  for (const n of nodos) {
    if (vistos.has(n.id)) throw new Error(`El código ${n.id} está repetido.`)
    vistos.add(n.id)
  }
  return nodos
}

export function validarRed(v: unknown): Red {
  if (!esObj(v)) throw new Error('El archivo no contiene una red.')
  const nodos = validarNodos(v.nodos)
  const ids = new Set(nodos.map((n) => n.id))
  if (!Array.isArray(v.ajustes)) throw new Error('Falta la lista de ajustes de rutas.')
  const pares = new Set<string>()
  const ajustes = v.ajustes.map((r: unknown): AjusteRuta => {
    if (!esObj(r) || !ids.has(r.de as string) || !ids.has(r.a as string)) {
      throw new Error('Hay un ajuste de ruta que usa un lugar que no existe.')
    }
    const d = `Ruta ${r.de} a ${r.a}`
    if (pares.has(d)) throw new Error(`${d}: está repetida.`)
    pares.add(d)
    const salida: AjusteRuta = { de: r.de as string, a: r.a as string }
    if (r.cerrada === true) salida.cerrada = true
    if (r.km !== undefined) salida.km = numero(r, 'km', d)
    if (r.recargo !== undefined) salida.recargo = numero(r, 'recargo', d, 0, 100)
    if (r.capacidad !== undefined) salida.capacidad = numero(r, 'capacidad', d)
    return salida
  })
  const red: Red = { nodos, ajustes, parametros: validarParametros(v.parametros) }
  const ambito = validarAmbito(v.ambito)
  if (ambito) red.ambito = ambito
  const pasos = codigos(v.pasosCerrados)
  if (pasos.length) red.pasosCerrados = pasos
  for (const c of ['kmCarretera', 'kmCalles'] as const) {
    const km = v[c]
    if (!esObj(km)) continue
    const buenos = Object.entries(km).filter(
      (e): e is [string, number] => e[0].split('>').every((id) => ids.has(id)) && Number.isFinite(e[1]) && (c === 'kmCalles' || (e[1] as number) >= 0),
    )
    red[c] = Object.fromEntries(buenos)
  }
  return red
}

export function validarEscenarios(v: unknown, red: Red): Escenario[] {
  if (!Array.isArray(v)) return []
  const ids = new Set(red.nodos.map((n) => n.id))
  return v.slice(0, 12).filter(esObj).map((e, i) => {
    const d = `Escenario ${i + 1}`
    const lista = (k: string, ok: (s: string) => boolean) =>
      (Array.isArray(e[k]) ? (e[k] as unknown[]) : []).filter((s): s is string => typeof s === 'string' && ok(s))
    const calidad: Record<string, number> = {}
    if (esObj(e.calidad)) {
      for (const [k, c] of Object.entries(e.calidad)) {
        if (ids.has(k) && typeof c === 'number' && c >= 0 && c <= 1) calidad[k] = c
      }
    }
    return {
      id: `e${i + 1}`,
      nombre: texto(e, 'nombre', d) || d,
      combustible: numero(e, 'combustible', d, -90, 500),
      demanda: numero(e, 'demanda', d, -90, 500),
      precio: numero(e, 'precio', d, -90, 500),
      sinPasoEntreDepartamentos: e.sinPasoEntreDepartamentos === true,
      pasosCerrados: codigos(e.pasosCerrados),
      rutasCerradas: lista('rutasCerradas', (s) => s.split('>').length === 2 && s.split('>').every((x) => ids.has(x))),
      nodosFuera: lista('nodosFuera', (s) => ids.has(s)),
      calidad,
    }
  })
}
