import { acopios, construirRutas, estaciones, mercados, ritmoCosecha, ritmoDemanda } from './red'
import type { Red, Ruta } from './tipos'

/** Decisiones que toma el optimizador. Los índices siguen el orden de `rutas` y `acopios`. */
export interface Decision {
  rutas: Ruta[]
  /** t que salen por la ruta r el día t: flujo[t][r]. */
  flujo: number[][]
  /** t guardadas al cerrar el día t en el acopio a: guarda[t][a]. */
  guarda: number[][]
}

export interface Modelo {
  lp: string
  rutas: Ruta[]
  variables: number
  restricciones: number
}

export interface OpcionesModelo {
  /** Añade el mínimo de viajes por entrega: ajusta mucho la cota sin quitar planes válidos. */
  cortes?: boolean
  /** Rutas que no se usarán, como índice y día: "12_0". */
  descartadas?: Set<string>
  /** false: permite fracciones de viaje y de acopio abierto. Da una cota superior. */
  enteros: boolean
}

const num = (v: number) => {
  // El formato LP no admite notación como 1e-7 pegada a un nombre ni signos dobles.
  const s = v.toFixed(6).replace(/\.?0+$/, '')
  return s === '-0' || s === '' ? '0' : s
}
const suma = (terminos: [number, string][]) =>
  terminos
    .filter(([c]) => Math.abs(c) > 1e-9)
    .map(([c, v]) => `${c < 0 ? '-' : '+'} ${num(Math.abs(c))} ${v}`)
    // Líneas cortas: algunos lectores de LP limitan su longitud.
    .reduce((s, t, i) => s + (i && i % 8 === 0 ? '\n  ' : ' ') + t, '')

/** El dinero del modelo va en miles de pesos, para que los números sean manejables. */
export const ESCALA = 1000

/**
 * Escribe el problema en formato LP.
 *
 *   x_r_t  t que salen por la ruta r el día t
 *   n_r_t  viajes de esa ruta (entero)
 *   y_a_t  1 si el acopio a abre el día t
 *   s_a_t  t guardadas en el acopio a al cerrar el día t
 *   u_m_t  t que le faltan al supermercado m el día t
 */
export function escribirModelo(red: Red, { enteros, cortes = enteros, descartadas }: OpcionesModelo): Modelo {
  const p = red.parametros
  const E = estaciones(red)
  const A = acopios(red)
  const M = mercados(red)
  const costoDe = new Map(E.map((e) => [e.id, e.costo]))
  const precioDe = new Map(M.map((m) => [m.id, m.precio]))
  const rutas = construirRutas(red)

  const objetivo: [number, string][] = []
  const filas: string[] = []
  const cotas: string[] = []
  const generales: string[] = []
  const binarias: string[] = []
  let variables = 0

  const porOrigen = new Map<string, number[]>()
  const porDestino = new Map<string, number[]>()
  const anotar = (m: Map<string, number[]>, k: string, r: number) => m.set(k, [...(m.get(k) ?? []), r])
  rutas.forEach((r, i) => {
    anotar(porOrigen, r.de, i)
    anotar(porDestino, r.a, i)
  })

  for (let t = 0; t < p.dias; t++) {
    const cosecha = ritmoCosecha(p, t)
    const ritmo = ritmoDemanda(p, t)

    rutas.forEach((r, i) => {
      const x = `x_${i}_${t}`
      const n = `n_${i}_${t}`
      const compra = r.tramo === 'recogida' ? costoDe.get(r.de)! : 0
      const venta = r.tramo === 'entrega' ? precioDe.get(r.a)! * r.rendimiento : 0
      objetivo.push([(venta - compra) / ESCALA, x], [-r.costoViaje / ESCALA, n])
      filas.push(`${suma([[1, x], [-r.carga, n]])} <= 0`)
      if (descartadas?.has(`${i}_${t}`)) cotas.push(`${n} = 0`)
      if (r.capacidad !== undefined) cotas.push(`0 <= ${x} <= ${num(r.capacidad)}`)
      if (enteros) generales.push(n)
      variables += 2
    })

    for (const e of E) {
      const salen = porOrigen.get(e.id)
      if (salen) filas.push(`${suma(salen.map((r) => [1, `x_${r}_${t}`]))} <= ${num(e.oferta * cosecha)}`)
    }

    A.forEach((a, i) => {
      const y = `y_${i}_${t}`
      const s = `s_${i}_${t}`
      const llegan = (porDestino.get(a.id) ?? []).map((r): [number, string] => [rutas[r].rendimiento, `x_${r}_${t}`])
      const salen = (porOrigen.get(a.id) ?? []).map((r): [number, string] => [-1, `x_${r}_${t}`])
      const ayer: [number, string][] = t > 0 ? [[1 - p.mermaNoche, `s_${i}_${t - 1}`]] : []
      objetivo.push([-a.costoFijo / ESCALA, y])
      variables += 1
      if (p.dias > 1) {
        objetivo.push([-p.costoNoche / ESCALA, s])
        // El último día no se guarda nada: lo que sobre no se vendería.
        cotas.push(`0 <= ${s} <= ${num(t === p.dias - 1 ? 0 : a.capacidad)}`)
        variables += 1
      }
      if (llegan.length) filas.push(`${suma([...llegan, [-a.capacidad, y]])} <= 0`)
      // Con stock de la víspera también hay que abrir para despachar.
      if (salen.length && p.dias > 1) {
        filas.push(`${suma([...salen.map(([, v]): [number, string] => [1, v]), [-2 * a.capacidad, y]])} <= 0`)
      }
      const balance = [
        ...llegan.map(([c, v]): [number, string] => [c * (1 - a.merma), v]),
        ...ayer,
        ...salen,
        ...(p.dias > 1 ? [[-1, s] as [number, string]] : []),
      ]
      if (balance.length) filas.push(`${suma(balance)} = 0`)
      if (enteros) binarias.push(y)
      else cotas.push(`0 <= ${y} <= 1`)
    })

    M.forEach((m, i) => {
      const u = `u_${i}_${t}`
      const llegan = (porDestino.get(m.id) ?? []).map((r): [number, string] => [rutas[r].rendimiento, `x_${r}_${t}`])
      objetivo.push([-p.multa / ESCALA, u])
      if (cortes && llegan.length && m.demanda * ritmo > 0) {
        // Llevar D t exige al menos ⌈D / carga⌉ viajes, salvo que falte producto (corte MIR).
        const entran = porDestino.get(m.id)!
        const minimo = (m.demanda * ritmo) / Math.max(...entran.map((r) => rutas[r].rendimiento * rutas[r].carga))
        const resto = minimo - Math.floor(minimo)
        if (resto > 0.01) {
          const viajes = entran.map((r): [number, string] => [1, `n_${r}_${t}`])
          filas.push(`${suma([...viajes, [minimo / (m.demanda * ritmo * resto), u]])} >= ${Math.ceil(minimo)}`)
        }
      }
      filas.push(`${suma([...llegan, [1, u]])} = ${num(m.demanda * ritmo)}`)
      variables += 1
    })
  }

  const lp = [
    'Maximize',
    ` obj:${suma(objetivo) || ' 0 x_vacia'}`,
    'Subject To',
    ...filas.map((f, i) => ` c${i}:${f}`),
    'Bounds',
    ...cotas.map((c) => ` ${c}`),
    ...(generales.length ? ['General', ...generales.map((v) => ` ${v}`)] : []),
    ...(binarias.length ? ['Binary', ...binarias.map((v) => ` ${v}`)] : []),
    'End',
  ].join('\n')

  return { lp, rutas, variables, restricciones: filas.length }
}
