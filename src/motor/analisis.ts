import { azar } from './genetico'
import { PRECISION } from './precision'
import { acopios, idRuta, nodoDe } from './red'
import type { Nodo, Plan, Red } from './tipos'

/** Una versión de la red para estimar su ganancia. */
export interface Variante {
  id: string
  nombre: string
  red: Red
}

const conNodos = (red: Red, f: (n: Nodo) => Nodo): Red => ({ ...red, nodos: red.nodos.map(f) })

/** Las piezas que más producto mueven, quitadas de una en una. */
export function sinCadaPieza(red: Red, plan: Plan, nombre: (id: string) => string, maximo = 30): Variante[] {
  const mueve = new Map<string, number>()
  for (const e of plan.envios) {
    for (const id of [e.ruta, ...e.ruta.split('>')]) mueve.set(id, (mueve.get(id) ?? 0) + e.sale)
  }
  const mayores = (ids: string[], n: number) => ids.sort((a, b) => mueve.get(b)! - mueve.get(a)!).slice(0, n)
  const ids = [...mueve.keys()]
  const lugares = mayores(ids.filter((id) => nodoDe(red, id) && nodoDe(red, id)!.tipo !== 'mercado'), Math.ceil(maximo * 0.7))
  const vias = mayores(ids.filter((id) => id.includes('>')), maximo - lugares.length)
  return [
    ...lugares.map((id) => ({ id, nombre: nodoDe(red, id)!.nombre, red: { ...red, nodos: red.nodos.filter((x) => x.id !== id) } })),
    ...vias.map((r) => {
      const [de, a] = r.split('>')
      const ajustes = [...red.ajustes.filter((x) => idRuta(x.de, x.a) !== r), { de, a, cerrada: true }]
      return { id: r, nombre: `${nombre(de)} a ${nombre(a)}`, red: { ...red, ajustes } }
    }),
  ]
}

/** Cada dato clave un 10 % más bajo y un 10 % más alto. */
export function palancas(red: Red): { id: string; nombre: string; baja: Red; sube: Red }[] {
  const p = red.parametros
  const par = (id: string, nombre: string, f: (k: number) => Red) => ({ id, nombre, baja: f(0.9), sube: f(1.1) })
  const vehiculos = (k: number) => {
    const v = (x: typeof p.camion) => ({ ...x, costoKm: x.costoKm * (1 + (k - 1) * p.parteCombustible) })
    return { ...red, parametros: { ...p, camion: v(p.camion), furgon: v(p.furgon) } }
  }
  return [
    par('precio', 'Precio de venta', (k) => conNodos(red, (n) => (n.tipo === 'mercado' ? { ...n, precio: n.precio * k } : n))),
    par('compra', 'Precio de compra', (k) => conNodos(red, (n) => (n.tipo === 'estacion' ? { ...n, costo: n.costo * k } : n))),
    par('demanda', 'Pedidos', (k) => conNodos(red, (n) => (n.tipo === 'mercado' ? { ...n, demanda: n.demanda * k } : n))),
    par('merma', 'Merma en acopios', (k) => conNodos(red, (n) => (n.tipo === 'acopio' ? { ...n, merma: Math.min(0.99, n.merma * k) } : n))),
    par('combustible', 'Combustible', vehiculos),
    par('capacidad', 'Capacidad de acopios', (k) => conNodos(red, (n) => (n.tipo === 'acopio' ? { ...n, capacidad: n.capacidad * k } : n))),
    par('cosecha', 'Cosecha disponible', (k) => conNodos(red, (n) => (n.tipo === 'estacion' ? { ...n, oferta: n.oferta * k } : n))),
  ]
}

/** Días posibles: pedidos, cosecha, precio y vías cambian al azar alrededor de lo previsto. */
export function diasAlAzar(red: Red, cuantos: number, semilla = 11): Red[] {
  const rnd = azar(semilla)
  const normal = () => Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(2 * Math.PI * rnd())
  const vaiven = (s: number) => Math.max(0, 1 + s * normal())
  return Array.from({ length: cuantos }, () => {
    const mercado = vaiven(0.04)
    const cerradas = red.nodos
      .filter((n) => n.tipo === 'estacion')
      .flatMap((e) => acopios(red).filter(() => rnd() < 0.05).map((a) => ({ de: e.id, a: a.id, cerrada: true })))
    const ids = new Set(cerradas.map((r) => idRuta(r.de, r.a)))
    return {
      ...conNodos(red, (n) =>
        n.tipo === 'mercado' ? { ...n, demanda: n.demanda * vaiven(0.15), precio: n.precio * mercado }
        : n.tipo === 'estacion' ? { ...n, oferta: n.oferta * vaiven(0.12) }
        : n),
      ajustes: [...red.ajustes.filter((r) => !ids.has(idRuta(r.de, r.a))), ...cerradas],
    }
  })
}

export function percentil(ordenados: number[], p: number) {
  const i = (ordenados.length - 1) * p
  const [a, b] = [ordenados[Math.floor(i)], ordenados[Math.ceil(i)]]
  return a + (b - a) * (i - Math.floor(i))
}

/** Diferencia de ganancia entre dos planes. `igual` avisa de que es menor que la precisión del cálculo. */
export function compararPlanes(a: Plan, b: Plan) {
  const d = b.cuentas.ganancia - a.cuentas.ganancia
  return { d, igual: Math.abs(d) < Math.max(PRECISION * Math.abs(a.cuentas.ganancia), a.margen, b.margen) }
}
