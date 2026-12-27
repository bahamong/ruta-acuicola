import { readFileSync } from 'node:fs'
import { cargarDetalle, cargarPais, cargarPlanPais } from '../src/datos/nacional'
import { construirRed, type Ambito } from '../src/motor/catalogo'
import { acopios, mercados } from '../src/motor/red'
import { mejorPlan } from '../src/motor/resolver'
import type { Highs } from 'highs'

// Los mismos datos y el mismo cargador que usa la aplicación, leyendo del disco.
globalThis.fetch = (async (url: string) => new Response(readFileSync(`.${url}`))) as unknown as typeof fetch
export const colombia = await cargarPais()
export const detalle = await cargarDetalle()
export const planGuardado = await cargarPlanPais()

export const zona = (a: Ambito) => construirRed(colombia, a, detalle)
export const codigo = (nombre: string) => colombia.mun.codigo[colombia.mun.nombre.indexOf(nombre)]

/** Los municipios de una tercera parte del país que no logran abastecerse. Se reparte para correr en paralelo. */
export function sinAbastecer(highs: Highs, parte: number) {
  const mal: string[] = []
  colombia.mun.codigo.forEach((c, i) => {
    if (i % 3 !== parte) return
    const red = zona({ tipo: 'municipio', codigo: c })
    const plan = acopios(red).length && mercados(red).length ? mejorPlan(highs, red, undefined, 1) : null
    if (!plan || !(plan.entregado > plan.pedido * 0.95)) mal.push(`${colombia.mun.nombre[i]} (${c}): ${plan ? (plan.entregado / plan.pedido).toFixed(2) : 'sin red'}`)
  })
  return mal
}
