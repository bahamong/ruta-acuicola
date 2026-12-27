import { evaluar } from './evaluar'
import type { Decision } from './modelo'
import { acopios, construirRutas, costoTonelada, estaciones, mercados } from './red'
import type { Red } from './tipos'

export interface ResultadoGenetico {
  ganancia: number
  /** Mejor ganancia al terminar cada generación. */
  historia: number[]
  segundos: number
}

/** Generador con semilla: el mismo número produce siempre el mismo resultado. */
export function azar(semilla: number) {
  let s = semilla >>> 0
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/**
 * Algoritmo genético para un día. Cada individuo dice qué acopio atiende a cada
 * supermercado; la compra se reparte después entre las estaciones más baratas.
 */
export function genetico(
  red: Red,
  { poblacion = 80, generaciones = 150, semilla = 7 } = {},
): ResultadoGenetico {
  const inicio = performance.now()
  const uno: Red = { ...red, parametros: { ...red.parametros, dias: 1 } }
  const A = acopios(uno)
  const E = estaciones(uno)
  const M = mercados(uno)
  const rutas = construirRutas(uno)
  const indice = new Map(rutas.map((r, i) => [r.id, i]))
  const rnd = azar(semilla)
  const entero = (n: number) => Math.floor(rnd() * n)

  // Opciones de cada supermercado y, para cada acopio, sus estaciones de la más barata a la más cara.
  const opciones = M.map((m) => A.map((a, i) => (indice.has(`${a.id}>${m.id}`) ? i : -1)).filter((i) => i >= 0))
  const proveedores = A.map((a) =>
    E.map((e, i) => ({ e: i, r: indice.get(`${e.id}>${a.id}`) }))
      .filter((p): p is { e: number; r: number } => p.r !== undefined)
      .sort((p, q) => costoPorTonelada(p) - costoPorTonelada(q)),
  )
  function costoPorTonelada({ e, r }: { e: number; r: number }) {
    return (E[e].costo + costoTonelada(rutas[r])) / rutas[r].rendimiento
  }

  const decodificar = (g: Int8Array): Decision => {
    const flujo = new Array<number>(rutas.length).fill(0)
    const pide = A.map(() => 0)
    g.forEach((a, m) => {
      if (a < 0) return
      const i = indice.get(`${A[a].id}>${M[m].id}`)!
      const x = Math.min(
        M[m].demanda / rutas[i].rendimiento,
        rutas[i].capacidad ?? Infinity,
      )
      flujo[i] = x
      pide[a] += x
    })
    const queda = E.map((e) => e.oferta)
    A.map((_, a) => a)
      .sort((a, b) => pide[b] - pide[a])
      .forEach((a) => {
        const necesita = Math.min(pide[a] / (1 - A[a].merma), A[a].capacidad)
        let falta = necesita
        for (const { e, r } of proveedores[a]) {
          if (falta < 1e-9) break
          const x = Math.min(falta / rutas[r].rendimiento, queda[e], rutas[r].capacidad ?? Infinity)
          flujo[r] = x
          queda[e] -= x
          falta -= x * rutas[r].rendimiento
        }
        const parte = pide[a] > 0 ? ((necesita - falta) * (1 - A[a].merma)) / pide[a] : 0
        if (parte < 1 - 1e-9) {
          g.forEach((b, m) => {
            if (b === a) flujo[indice.get(`${A[a].id}>${M[m].id}`)!] *= parte
          })
        }
      })
    return { rutas, flujo: [flujo], guarda: [A.map(() => 0)] }
  }
  const medir = (g: Int8Array) => evaluar(uno, decodificar(g)).cuentas.ganancia
  const nuevo = () => Int8Array.from(opciones, (o) => (o.length ? o[entero(o.length)] : -1))

  let grupo = Array.from({ length: poblacion }, () => {
    const g = nuevo()
    return { g, v: medir(g) }
  }).sort((a, b) => b.v - a.v)
  const historia = [grupo[0].v]
  const torneo = () => grupo[Math.min(entero(poblacion), entero(poblacion), entero(poblacion))].g

  for (let gen = 0; gen < generaciones; gen++) {
    const hijos = grupo.slice(0, 4)
    while (hijos.length < poblacion) {
      const p = torneo()
      const q = torneo()
      const g = p.map((v, i) => (rnd() < 0.5 ? v : q[i]))
      for (let i = 0; i < g.length; i++) {
        if (rnd() < 0.04 && opciones[i].length) g[i] = opciones[i][entero(opciones[i].length)]
      }
      // A veces cierra un acopio entero y pasa su carga a otro.
      if (rnd() < 0.15 && A.length > 1) {
        const de = entero(A.length)
        const a = entero(A.length)
        for (let i = 0; i < g.length; i++) if (g[i] === de && opciones[i].includes(a)) g[i] = a
      }
      hijos.push({ g, v: medir(g) })
    }
    grupo = hijos.sort((a, b) => b.v - a.v)
    historia.push(grupo[0].v)
  }
  return { ganancia: grupo[0].v, historia, segundos: (performance.now() - inicio) / 1000 }
}
