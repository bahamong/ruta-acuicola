import { idRuta, nodoDe } from './red'
import type { AjusteRuta, Red } from './tipos'

/** Cambios sobre la red de base. Los porcentajes van en puntos: 15 = +15 %. */
export interface Escenario {
  id: string
  nombre: string
  combustible: number
  demanda: number
  precio: number
  /** Cierra todas las rutas que pasan de un departamento a otro. */
  sinPasoEntreDepartamentos: boolean
  /** Municipios por los que no se puede pasar (código DANE). */
  pasosCerrados: string[]
  /** Rutas cerradas, como "E1>A2". */
  rutasCerradas: string[]
  /** Nodos que no operan. */
  nodosFuera: string[]
  /** Calidad con la que despacha un acopio (0 a 1). */
  calidad: Record<string, number>
}

export const escenarioVacio = (): Escenario => ({
  id: '',
  nombre: 'Escenario nuevo',
  combustible: 0,
  demanda: 0,
  precio: 0,
  sinPasoEntreDepartamentos: false,
  pasosCerrados: [],
  rutasCerradas: [],
  nodosFuera: [],
  calidad: {},
})

export function aplicarEscenario(red: Red, e: Escenario): Red {
  const p = red.parametros
  const factorKm = 1 + (p.parteCombustible * e.combustible) / 100
  const fuera = new Set(e.nodosFuera)

  const nodos = red.nodos
    .filter((n) => !fuera.has(n.id) || n.tipo === 'mercado')
    .map((n) => {
      if (n.tipo === 'mercado') {
        const demanda = fuera.has(n.id) ? 0 : n.demanda * (1 + e.demanda / 100)
        return { ...n, demanda, precio: n.precio * (1 + e.precio / 100) }
      }
      if (n.tipo === 'acopio' && e.calidad[n.id] !== undefined) return { ...n, calidad: e.calidad[n.id] }
      return n
    })

  const cerradas = new Set(e.rutasCerradas)
  if (e.sinPasoEntreDepartamentos) {
    for (const a of red.nodos) {
      if (a.tipo !== 'acopio') continue
      for (const n of red.nodos) {
        if (n.departamento === a.departamento) continue
        if (n.tipo === 'estacion') cerradas.add(idRuta(n.id, a.id))
        if (n.tipo === 'mercado') cerradas.add(idRuta(a.id, n.id))
      }
    }
  }
  const ajustes: AjusteRuta[] = red.ajustes.filter((r) => !cerradas.has(idRuta(r.de, r.a)))
  for (const id of cerradas) {
    const [de, a] = id.split('>')
    ajustes.push({ de, a, cerrada: true })
  }

  const conKm = (v: typeof p.camion) => ({ ...v, costoKm: v.costoKm * factorKm })
  return {
    ...red,
    nodos,
    ajustes,
    ...(e.pasosCerrados.length ? { pasosCerrados: [...(red.pasosCerrados ?? []), ...e.pasosCerrados] } : {}),
    parametros: { ...p, camion: conKm(p.camion), furgon: conKm(p.furgon) },
  }
}

/** Resume en palabras lo que cambia, para títulos e informes. */
export function describirEscenario(red: Red, e: Escenario, municipio: (cod: string) => string = (c) => c): string[] {
  const nombre = (id: string) => nodoDe(red, id)?.nombre ?? id
  const signo = (v: number) => `${v > 0 ? '+' : '−'}${Math.abs(v)} %`
  const partes: string[] = []
  if (e.combustible) partes.push(`Combustible ${signo(e.combustible)}`)
  if (e.demanda) partes.push(`Pedidos ${signo(e.demanda)}`)
  if (e.precio) partes.push(`Precio de venta ${signo(e.precio)}`)
  if (e.sinPasoEntreDepartamentos) partes.push('Sin paso entre departamentos')
  for (const c of e.pasosCerrados) partes.push(`Sin paso por ${municipio(c)}`)
  for (const id of e.nodosFuera) partes.push(`${nombre(id)} no opera`)
  for (const id of e.rutasCerradas) partes.push(`Cerrada ${id.split('>').map(nombre).join(' a ')}`)
  for (const [id, v] of Object.entries(e.calidad)) partes.push(`${nombre(id)} con calidad ${Math.round(v * 100)} %`)
  return partes
}
