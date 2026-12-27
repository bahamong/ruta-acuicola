import { azar } from './genetico'
import { acopios, estaciones, idRuta } from './red'
import type { Nodo, Plan, Red } from './tipos'

/** Una versión de la red para estimar su ganancia. */
export interface Variante {
  id: string
  nombre: string
  red: Red
}

const conNodos = (red: Red, f: (n: Nodo) => Nodo): Red => ({ ...red, nodos: red.nodos.map(f) })

/** Todo lo que el plan usa, quitado de uno en uno. */
export function sinCadaPieza(red: Red, plan: Plan, nombre: (id: string) => string): Variante[] {
  const rutas = [...new Set(plan.envios.map((e) => e.ruta))]
  const usados = new Set(rutas.flatMap((r) => r.split('>')))
  const lugares = [...estaciones(red), ...acopios(red)]
    .filter((n) => usados.has(n.id))
    .map((n) => ({ id: n.id, nombre: n.nombre, red: { ...red, nodos: red.nodos.filter((x) => x !== n) } }))
  const vias = rutas.map((r) => {
    const [de, a] = r.split('>')
    const ajustes = [...red.ajustes.filter((x) => idRuta(x.de, x.a) !== r), { de, a, cerrada: true }]
    return { id: r, nombre: `${nombre(de)} a ${nombre(a)}`, red: { ...red, ajustes } }
  })
  return [...lugares, ...vias]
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
