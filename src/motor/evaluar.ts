import type { Decision } from './modelo'
import { acopios, estaciones, mercados, ritmoDemanda, rutaEntre } from './red'
import { prepararDesde } from './vias'
import type { Envio, Plan, Red, UsoAcopio } from './tipos'

const MINIMO = 1e-4

/**
 * Convierte una decisión en un plan con sus cuentas. Es la única función que
 * calcula dinero: el método exacto y el genético se miden con la misma vara.
 */
export function evaluar(red: Red, d: Decision): Omit<Plan, 'cota' | 'margen' | 'segundos'> {
  const p = red.parametros
  const costoDe = new Map(estaciones(red).map((e) => [e.id, e.costo]))
  const A = acopios(red)
  const M = mercados(red)

  const envios: Envio[] = []
  const usos: UsoAcopio[] = []
  const recibido = new Map<string, number>()
  const cuentas = { ventas: 0, compra: 0, transporte: 0, operacion: 0, almacen: 0, multas: 0, ganancia: 0 }
  let comprado = 0
  let entregado = 0
  let pedido = 0
  let km = 0
  let viajes = 0
  let co2 = 0

  for (let t = 0; t < p.dias; t++) {
    const entra = new Map<string, number>()
    const sale = new Map<string, number>()
    const llegaHoy = new Map<string, number>()
    d.rutas.forEach((r, i) => {
      const x = d.flujo[t][i]
      if (x < MINIMO) return
      const n = p.flete === 'viajes' ? Math.ceil(x / r.carga - 1e-6) : x / r.carga
      const llega = x * r.rendimiento
      const costo = n * r.costoViaje + x * r.recargo
      envios.push({ ruta: r.id, dia: t, sale: x, llega, viajes: n, costo })
      cuentas.transporte += costo
      viajes += n
      km += n * 2 * r.km
      co2 += n * r.co2Viaje
      if (r.tramo === 'recogida') {
        comprado += x
        cuentas.compra += x * costoDe.get(r.de)!
        entra.set(r.a, (entra.get(r.a) ?? 0) + llega)
      } else {
        sale.set(r.de, (sale.get(r.de) ?? 0) + x)
        llegaHoy.set(r.a, (llegaHoy.get(r.a) ?? 0) + llega)
      }
    })
    A.forEach((a, i) => {
      const recibe = entra.get(a.id) ?? 0
      const despacha = sale.get(a.id) ?? 0
      const guarda = d.guarda[t]?.[i] ?? 0
      cuentas.almacen += guarda * p.costoNoche
      if (recibe < MINIMO && despacha < MINIMO) return
      cuentas.operacion += a.costoFijo
      usos.push({ acopio: a.id, dia: t, recibe, merma: recibe * a.merma, despacha, guarda })
    })
    for (const m of M) {
      const quiere = m.demanda * ritmoDemanda(p, t)
      const llega = Math.min(llegaHoy.get(m.id) ?? 0, quiere)
      pedido += quiere
      entregado += llega
      recibido.set(m.id, (recibido.get(m.id) ?? 0) + llega)
      cuentas.ventas += llega * m.precio
      cuentas.multas += (quiere - llega) * p.multa
    }
  }

  const faltante: Record<string, number> = {}
  const semana = Array.from({ length: p.dias }, (_, t) => ritmoDemanda(p, t)).reduce((s, v) => s + v, 0)
  for (const m of M) {
    const falta = m.demanda * semana - (recibido.get(m.id) ?? 0)
    // Menos del 2 % es redondeo de viajes: nadie manda un furgón por 60 kg.
    if (falta > 0.02 * m.demanda * semana + 1e-6) faltante[m.id] = falta
  }
  cuentas.ganancia =
    cuentas.ventas - cuentas.compra - cuentas.transporte - cuentas.operacion - cuentas.almacen - cuentas.multas

  return { envios, acopios: usos, faltante, cuentas, comprado, entregado, pedido, km, viajes, co2 }
}

/** Vuelve a armar un plan de un día guardado como lista de envíos. */
export function rehacerPlan(red: Red, c: { envios: [number, number, number][]; cota: number; margen: number; segundos: number }): Plan {
  prepararDesde(acopios(red))
  const rutas = c.envios.map(([d, a]) => rutaEntre(red, red.nodos[d].id, red.nodos[a].id)!)
  const guarda = [acopios(red).map(() => 0)]
  return { ...evaluar(red, { rutas, flujo: [c.envios.map((e) => e[2])], guarda }), cota: c.cota, margen: c.margen, segundos: c.segundos }
}
