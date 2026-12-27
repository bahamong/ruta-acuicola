import type { Highs } from 'highs'
import { evaluar } from './evaluar'
import { ESCALA, escribirModelo, type Decision } from './modelo'
import { PRECISION } from './precision'
import { acopios } from './red'
import type { Plan, Red } from './tipos'

const SEGUNDOS_DIA = 1.5
const SEGUNDOS_SEMANA = 6
/** Rutas que se conservan hacia cada lugar, además de las que usa la solución aproximada. */
const RUTAS_POR_DESTINO = 4

type Resultado = {
  Status: string
  ObjectiveValue: number
  Columns: Record<string, { Primal?: number; Dual?: number }>
}

function correr(highs: Highs, lp: string, opciones: Record<string, unknown> = {}): Resultado {
  return highs.solve(lp, opciones as never) as unknown as Resultado
}

function leerDecision(red: Red, rutas: Decision['rutas'], r: Resultado): Decision {
  const valor = (n: string) => Math.max(0, r.Columns[n]?.Primal ?? 0)
  const dias = Array.from({ length: red.parametros.dias }, (_, t) => t)
  return {
    rutas,
    flujo: dias.map((t) => rutas.map((_, i) => valor(`x_${i}_${t}`))),
    guarda: dias.map((t) => acopios(red).map((_, i) => valor(`s_${i}_${t}`))),
  }
}

/** Ganancia máxima si se permitieran fracciones de viaje. Muy rápida (~40 ms). */
export function gananciaEstimada(highs: Highs, red: Red): { ganancia: number; faltante: number } {
  const m = escribirModelo(red, { enteros: false })
  const r = correr(highs, m.lp)
  if (r.Status !== 'Optimal') throw new Error(`El optimizador terminó en estado "${r.Status}".`)
  let faltante = 0
  for (const k in r.Columns) if (k[0] === 'u') faltante += r.Columns[k].Primal ?? 0
  return { ganancia: r.ObjectiveValue * ESCALA, faltante }
}

/** Rutas que la solución aproximada muestra como muy caras para cada destino. */
function pocoPrometedoras(red: Red, rutas: Decision['rutas'], r: Resultado): Set<string> {
  const fuera = new Set<string>()
  const porDestino = Map.groupBy(rutas.keys(), (i) => rutas[i].a)
  for (let t = 0; t < red.parametros.dias; t++) {
    for (const grupo of porDestino.values()) {
      const empeora = (i: number) =>
        Math.abs(r.Columns[`x_${i}_${t}`].Dual ?? 0) * rutas[i].carga + Math.abs(r.Columns[`n_${i}_${t}`].Dual ?? 0)
      ;[...grupo]
        .sort((i, j) => empeora(i) - empeora(j))
        .slice(RUTAS_POR_DESTINO)
        .filter((i) => (r.Columns[`x_${i}_${t}`].Primal ?? 0) < 1e-6)
        .forEach((i) => fuera.add(`${i}_${t}`))
    }
  }
  return fuera
}

/**
 * Busca el mejor plan con viajes completos y acopios abiertos o cerrados.
 *
 * 1. Resuelve la versión con fracciones: da la cota y señala rutas poco útiles.
 * 2. Resuelve la versión entera sin esas rutas y con tiempo limitado.
 *
 * El plan siempre se puede ejecutar; `cota` dice cuánto podría mejorar como máximo.
 */
export function mejorPlan(highs: Highs, red: Red, segundos?: number): Plan {
  const inicio = performance.now()
  const aprox = escribirModelo(red, { enteros: false, cortes: true })
  const lineal = correr(highs, aprox.lp)
  if (lineal.Status !== 'Optimal') throw new Error(`El optimizador terminó en estado "${lineal.Status}".`)

  const m = escribirModelo(red, { enteros: true, descartadas: pocoPrometedoras(red, aprox.rutas, lineal) })
  const r = correr(highs, m.lp, {
    mip_rel_gap: PRECISION / 2,
    time_limit: segundos ?? (red.parametros.dias > 1 ? SEGUNDOS_SEMANA : SEGUNDOS_DIA),
  })
  const hayPlan = Number.isFinite(r.ObjectiveValue) && Object.keys(r.Columns).length > 0
  // Si no dio tiempo a encontrar un plan entero, se redondean hacia arriba los viajes del aproximado.
  const plan = evaluar(red, leerDecision(red, m.rutas, hayPlan ? r : lineal))
  return {
    ...plan,
    cota: Math.max(plan.cuentas.ganancia, lineal.ObjectiveValue * ESCALA),
    segundos: (performance.now() - inicio) / 1000,
  }
}

/**
 * Cuántas veces puede crecer la demanda antes de que falte producto, y qué
 * parte de la red pone el límite.
 */
export function capacidadMaxima(highs: Highs, red: Red): { veces: number; limite: 'cosecha' | 'acopios' | 'rutas' } {
  const unDia: Red = { ...red, parametros: { ...red.parametros, dias: 1 } }
  const probar = (r: Red) => {
    // Con multa enorme y transporte sin costo, solo importa entregar.
    let bajo = 0
    let alto = 64
    for (let i = 0; i < 14; i++) {
      const medio = (bajo + alto) / 2
      const f = gananciaEstimada(highs, {
        ...r,
        nodos: r.nodos.map((n) => (n.tipo === 'mercado' ? { ...n, demanda: n.demanda * medio } : n)),
        parametros: { ...r.parametros, multa: 1e9 },
      }).faltante
      if (f < 0.01) bajo = medio
      else alto = medio
    }
    return bajo
  }
  const veces = probar(unDia)
  const con = (f: (n: Red['nodos'][number]) => Red['nodos'][number]) => probar({ ...unDia, nodos: unDia.nodos.map(f) })
  const masCosecha = con((n) => (n.tipo === 'estacion' ? { ...n, oferta: n.oferta * 1.5 } : n))
  const masAcopio = con((n) => (n.tipo === 'acopio' ? { ...n, capacidad: n.capacidad * 1.5 } : n))
  const limite =
    masCosecha > veces * 1.01 && masCosecha >= masAcopio ? 'cosecha' : masAcopio > veces * 1.01 ? 'acopios' : 'rutas'
  return { veces, limite }
}
