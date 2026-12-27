import { abrirCatalogo, type Catalogo, type Pueblos, type Tiendas } from '../motor/catalogo'
import { instalarFormas, instalarFormasFinas } from '../motor/formas'
import { instalarVias, type DatosVias } from '../motor/vias'
import { abrirBinario } from './binario'
import urlCatalogo from './nacional/catalogo.json?url'
import urlFino from './nacional/formas-fino.bin?url'
import urlMedio from './nacional/formas-medio.bin?url'
import urlPlan from './nacional/plan.json?url'
import urlPueblos from './nacional/pueblos.json?url'
import urlTiendas from './nacional/tiendas.json?url'
import urlVias from './nacional/vias.json?url'

// Los datos viajan aparte del código: el navegador los lee más rápido y los guarda en su caché.
async function traer<T>(url: string): Promise<T> {
  const r = await fetch(url)
  if (!r.ok) throw new Error('No se pudieron cargar los datos del país. Revisa tu conexión y vuelve a intentarlo.')
  return r.json() as Promise<T>
}
/** Descarga una sola vez, pero si falla deja volver a intentarlo. */
function unaVez<T>(f: () => Promise<T>) {
  let p: Promise<T> | undefined
  return () => (p ??= f().catch((e) => {
    p = undefined
    throw e
  }))
}

let abierto: Catalogo | undefined
/** Municipios y red vial. Hace falta antes de calcular cualquier distancia. */
export const cargarPais = unaVez(async () => {
  const [c, v] = await Promise.all([traer<Catalogo>(urlCatalogo), traer<DatosVias>(urlVias)])
  abierto = abrirCatalogo(c)
  instalarVias(abierto.mun, v)
  return abierto
})
/** Solo se usa después de `cargarPais`. */
export const catalogo = () => abierto!

export const cargarDetalle = unaVez(async () => {
  const [tiendas, pueblos] = await Promise.all([traer<Tiendas>(urlTiendas), traer<Pueblos>(urlPueblos)])
  return { tiendas, pueblos }
})

/** Por dónde pasa cada vía, en dos niveles de detalle: el fino solo hace falta muy de cerca. */
export const cargarFormas = unaVez(async () => instalarFormas(await abrirBinario(urlMedio)))
export const cargarFormasFinas = unaVez(async () => {
  const [l] = await Promise.all([abrirBinario(urlFino), cargarFormas()])
  instalarFormasFinas(l)
})

export interface PlanCompacto {
  /** Lugar de salida, lugar de llegada (posición en la red) y toneladas. */
  envios: [de: number, a: number, t: number][]
  cota: number
  margen: number
  segundos: number
}
export const cargarPlanPais = () => traer<PlanCompacto>(urlPlan)
