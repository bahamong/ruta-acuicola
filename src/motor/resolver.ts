import type { Highs } from 'highs'
import { evaluar } from './evaluar'
import { ESCALA, Modelo, type Decision, type Fin } from './modelo'
import { PRECISION } from './precision'
import { construirRutas, costoTonelada } from './red'
import type { Plan, Red, Ruta } from './tipos'

/**
 * El esfuerzo se limita por pasos del optimizador, no por segundos: así el
 * resultado es el mismo en un equipo rápido, lento u ocupado.
 */
const NODOS_DIA = 100
const NODOS_SEMANA = 1
/** Solo protege de un caso extremo; en la práctica no se alcanza. */
const SEGUNDOS_TOPE = 60
/** Rutas que se conservan hacia cada lugar, además de las que usa la solución aproximada. */
const RUTAS_POR_DESTINO = 4
const RUTAS_INICIALES = 3
const MAX_RONDAS = 60
/** Con más rutas elegidas que estas, buscar el plan entero tardaría minutos. */
const MAX_COLUMNAS = 12_000

interface Lineal {
  modelo: Modelo
  /** Todas las rutas posibles, estén o no en el modelo. */
  todas: Ruta[]
  valor: Float64Array
  dual: Float64Array
  /** Valor del objetivo, en miles. */
  objetivo: number
}

/** Rutas útiles del último cálculo de este hilo: buen punto de partida para una red parecida. */
let conocidas = new Set<string>()

const OPTIMO = 7

/** Las `k` mejores rutas de cada grupo según `valor` (menor es mejor). */
function mejores(rutas: Ruta[], valor: ArrayLike<number>, k: number, grupo: (r: Ruta) => string, sirve = (_: number) => true) {
  const m = new Map<string, number[]>()
  for (let i = 0; i < rutas.length; i++) {
    if (!sirve(i)) continue
    const g = grupo(rutas[i])
    const l = m.get(g)
    if (!l) m.set(g, [i])
    else if (l.length < k || valor[i] < valor[l[l.length - 1]]) {
      let j = l.length
      while (j && valor[l[j - 1]] > valor[i]) j--
      l.splice(j, 0, i)
      if (l.length > k) l.pop()
    }
  }
  return m
}

/**
 * Resuelve la versión con fracciones de viaje y de acopio abierto.
 *
 * Una red nacional tiene más de 80.000 rutas posibles. Se empieza con las más
 * cercanas y se agregan las que mejoran la solución, hasta que ninguna de las
 * que quedan fuera ayuda: el resultado es el mismo que con todas.
 */
function resolverLineal(highs: Highs, red: Red, fin: Fin = 'ganancia'): Lineal {
  const todas = construirRutas(red)
  // Un día se resuelve en un instante y enseña qué rutas servirán en la semana.
  if (red.parametros.dias > 1 && todas.length > 5000) resolverLineal(highs, { ...red, parametros: { ...red.parametros, dias: 1 } }, fin)
  const modelo = new Modelo(red, fin)
  const dentro = new Uint8Array(todas.length)
  const costos = Float64Array.from(todas, costoTonelada)
  const iniciales = new Set<number>()
  if (todas.length <= 400) todas.forEach((_, i) => iniciales.add(i))
  else {
    for (const g of [(r: Ruta) => r.a, (r: Ruta) => r.de]) {
      for (const l of mejores(todas, costos, red.parametros.dias > 1 && conocidas.size ? 1 : RUTAS_INICIALES, g).values()) l.forEach((i) => iniciales.add(i))
    }
    todas.forEach((r, i) => conocidas.has(r.id) && iniciales.add(i))
  }
  iniciales.forEach((i) => (dentro[i] = 1))
  modelo.agregar([...iniciales].sort((a, b) => a - b).map((i) => todas[i]))

  const h = highs.createModel(modelo.datos())
  try {
    h.options.set({ output_flag: false })
    for (let ronda = 0; ; ronda++) {
      h.run()
      // Con cifras muy pequeñas el optimizador a veces duda de su propia respuesta: se repite por otro camino.
      for (const solver of ['simplex', 'ipm']) {
        if (h.getModelStatus() === OPTIMO) break
        h.clearSolver()
        h.options.set({ presolve: 'off', solver })
        h.run()
      }
      if (h.getModelStatus() !== OPTIMO) throw new Error(`El optimizador terminó sin solución (estado ${h.getModelStatus()}).`)
      const { colValue, rowDual } = h.getSolution()
      const rc = new Float64Array(todas.length)
      let faltan = 0
      for (let i = 0; i < todas.length; i++) {
        if (dentro[i]) continue
        rc[i] = modelo.costoReducido(todas[i], rowDual)
        if (rc[i] < -1e-6) faltan++
      }
      if (!faltan || ronda === MAX_RONDAS) {
        if (todas.length > 400) {
          conocidas = new Set(modelo.rutas.filter((_, i) => {
            for (let t = 0; t < modelo.dias; t++) if (colValue[colValue.length - (modelo.rutas.length - i) * modelo.dias + t] > 1e-7) return true
            return false
          }).map((r) => r.id))
        }
        return { modelo, todas, valor: colValue, dual: rowDual, objetivo: h.getObjectiveValue() }
      }
      const nuevas = new Set<number>()
      for (const g of [(r: Ruta) => r.a, (r: Ruta) => r.de]) {
        for (const l of mejores(todas, rc, 4, g, (i) => !dentro[i] && rc[i] < -1e-6).values()) l.forEach((i) => nuevas.add(i))
      }
      const desde = modelo.columnas
      modelo.agregar([...nuevas].map((i) => todas[i]))
      nuevas.forEach((i) => (dentro[i] = 1))
      h.addCols(modelo.columnasDesde(desde))
    }
  } finally {
    h.dispose()
  }
}

const co2De = (d: Decision) =>
  d.flujo.reduce((s, dia) => s + d.rutas.reduce((q, r, i) => q + (dia[i] / r.carga) * r.co2Viaje, 0), 0)

export interface Estimacion {
  ganancia: number
  co2: number
}
/** Ganancia máxima si se permitieran fracciones de viaje y de acopio abierto. */
export function gananciaEstimada(highs: Highs, red: Red): Estimacion {
  const l = resolverLineal(highs, red)
  const co2 = co2De(l.modelo.leer(l.valor))
  return { ganancia: -l.objetivo * ESCALA + co2 * red.parametros.precioCo2, co2 }
}

/** Precios sombra de la red: lo que vale cada día una tonelada más en cada lugar. */
export function valoresPorLugar(highs: Highs, red: Red) {
  const l = resolverLineal(highs, red)
  return { marginal: l.modelo.valorMarginal(l.dual), entrega: l.modelo.valorEntrega(l.dual) }
}

/**
 * Busca el mejor plan con acopios abiertos o cerrados y, si se paga por viaje,
 * con viajes completos.
 *
 * 1. Resuelve la versión con fracciones: da la cota y señala rutas poco útiles.
 * 2. Resuelve la versión entera sin esas rutas.
 *
 * `guia` es el plan de una red parecida: sirve de punto de partida, para que al
 * comparar dos planes la diferencia venga de la red y no de la búsqueda.
 */
export function mejorPlan(highs: Highs, red: Red, guia?: Plan, nodos?: number): Plan {
  const inicio = performance.now()
  const p = red.parametros
  const lineal = resolverLineal(highs, red)
  const { todas, dual } = lineal
  const rc = Float64Array.from(todas, (r) => lineal.modelo.costoReducido(r, dual))
  const porViajes = p.flete === 'viajes'
  const enGuia = new Set(guia?.envios.map((e) => e.ruta))
  const elegidas = new Set<number>()
  for (const l of mejores(todas, rc, RUTAS_POR_DESTINO, (r) => r.a).values()) l.forEach((i) => elegidas.add(i))
  const usadas = new Set(lineal.modelo.rutas.filter((_, i) => lineal.modelo.leer(lineal.valor).flujo.some((d) => d[i] > 1e-7)).map((r) => r.id))
  todas.forEach((r, i) => (usadas.has(r.id) || enGuia.has(r.id)) && elegidas.add(i))

  const m = new Modelo(red, 'ganancia', true)
  const rutas = [...elegidas].sort((a, b) => a - b).map((i) => todas[i])
  // En una semana de una red muy grande basta la versión con fracciones: solo cambia
  // el costo de abrir, que `evaluar` cobra entero.
  const grande = !porViajes && rutas.length * p.dias > MAX_COLUMNAS
  if (porViajes) m.agregarPorViajes(rutas)
  else if (!grande) {
    m.agregar(rutas)
    m.ligarAperturas()
  }

  let decision = lineal.modelo.leer(lineal.valor)
  let margen = 0
  if (!grande) {
    const h = highs.createModel(m.datos())
    try {
      h.options.set({
        output_flag: false,
        mip_rel_gap: PRECISION / 2,
        mip_max_nodes: nodos ?? (p.dias > 1 ? NODOS_SEMANA : NODOS_DIA),
        time_limit: SEGUNDOS_TOPE,
      })
      if (guia && porViajes) {
        h.setSolution(m.guia(
          new Map(guia.envios.map((e) => [`${e.ruta} ${e.dia}`, Math.ceil(e.viajes - 1e-6)])),
          new Set(guia.acopios.map((a) => `${a.acopio} ${a.dia}`)),
        ))
      }
      h.run()
      // Si no apareció un plan entero, se usa el aproximado y sus viajes se redondean hacia arriba.
      if (Number.isFinite(h.getObjectiveValue()) && Math.abs(h.getObjectiveValue()) < 1e20) decision = m.leer(h.getSolution().colValue, porViajes)
      const techo = -Number(h.info.get('mip_dual_bound'))
      margen = Number.isFinite(techo) ? Math.abs(techo + h.getObjectiveValue()) * ESCALA : 0
    } finally {
      h.dispose()
    }
  }
  const plan = evaluar(red, decision)
  if (grande) margen = Math.max(0, -lineal.objetivo * ESCALA - plan.cuentas.ganancia)
  return {
    ...plan,
    cota: Math.max(plan.cuentas.ganancia, -lineal.objetivo * ESCALA + plan.co2 * p.precioCo2),
    margen,
    segundos: (performance.now() - inicio) / 1000,
  }
}

/** Cuántas veces puede crecer la demanda antes de que falte producto, y qué lo impide. */
export function capacidadMaxima(highs: Highs, red: Red): { veces: number; limite: 'cosecha' | 'acopios' | 'rutas' } {
  const unDia: Red = { ...red, parametros: { ...red.parametros, dias: 1 } }
  const l = resolverLineal(highs, unDia, 'veces')
  const v = l.modelo.valorMarginal(l.dual)
  let cosecha = 0
  let cupo = 0
  for (const n of unDia.nodos) {
    if (n.tipo === 'estacion') cosecha += (v.get(n.id) ?? 0) * n.oferta
    if (n.tipo === 'acopio') cupo += (v.get(n.id) ?? 0) * n.capacidad
  }
  const veces = -l.objetivo
  // Por dualidad, lo que aportan cosecha, cupo y topes de ruta suma el resultado.
  const resto = veces * ESCALA - cosecha - cupo
  const limite = resto > cosecha && resto > cupo ? 'rutas' : cosecha > cupo ? 'cosecha' : 'acopios'
  return { veces, limite }
}
