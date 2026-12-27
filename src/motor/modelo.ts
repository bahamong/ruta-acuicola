import type { ModelData, VariableType } from 'highs'
import { acopios, estaciones, mercados, ritmoCosecha, ritmoDemanda } from './red'
import type { Red, Ruta } from './tipos'

/** Decisiones que toma el optimizador. Los índices siguen el orden de `rutas` y `acopios`. */
export interface Decision {
  rutas: Ruta[]
  /** t que salen por la ruta r el día t: flujo[t][r]. */
  flujo: ArrayLike<number>[]
  /** t guardadas al cerrar el día t en el acopio a: guarda[t][a]. */
  guarda: ArrayLike<number>[]
}

/** El dinero del modelo va en miles de pesos, para que los números sean manejables. */
export const ESCALA = 1000

export type Fin = 'ganancia' | 'veces'

/**
 * Problema de optimización en forma de matriz.
 *
 *   x_r_t  t que salen por la ruta r el día t
 *   n_r_t  viajes de esa ruta (entero; solo si se pagan viajes completos)
 *   y_a_t  1 si el acopio a abre el día t
 *   s_a_t  t guardadas en el acopio a al cerrar el día t
 *   u_m_t  t que le faltan al mercado m el día t
 *
 * Se minimiza el costo menos la venta. Con `fin: 'veces'` se busca, en cambio,
 * cuántas veces puede crecer la demanda sin que falte producto.
 */
export class Modelo {
  readonly dias: number
  private readonly E
  private readonly A
  private readonly M
  private readonly nE: Map<string, number>
  private readonly nA: Map<string, number>
  private readonly nM: Map<string, number>
  /** Filas por día: cosecha, cupo, balance, (despacho) y demanda. */
  private readonly filasDia: number
  private readonly fijas: number
  readonly rutas: Ruta[] = []

  private costo: number[] = []
  private bajo: number[] = []
  private alto: number[] = []
  private inicio: number[] = [0]
  private filas: number[] = []
  private valores: number[] = []
  private tipo: VariableType[] = []
  private filaBajo: number[] = []
  private filaAlto: number[] = []

  constructor(
    private readonly red: Red,
    private readonly fin: Fin = 'ganancia',
    private readonly enteros = false,
  ) {
    const p = red.parametros
    this.dias = p.dias
    this.E = estaciones(red)
    this.A = acopios(red)
    this.M = mercados(red)
    const numerar = (l: { id: string }[]) => new Map(l.map((n, i) => [n.id, i]))
    this.nE = numerar(this.E)
    this.nA = numerar(this.A)
    this.nM = numerar(this.M)
    const semana = p.dias > 1
    this.filasDia = this.E.length + this.A.length * (semana ? 3 : 2) + this.M.length

    for (let t = 0; t < p.dias; t++) {
      for (const e of this.E) this.fila(-Infinity, e.oferta * ritmoCosecha(p, t))
      for (const _ of this.A) this.fila(-Infinity, 0)
      for (const _ of this.A) this.fila(0, 0)
      if (semana) for (const _ of this.A) this.fila(-Infinity, 0)
      for (const m of this.M) {
        const d = fin === 'veces' ? 0 : m.demanda * ritmoDemanda(p, t)
        this.fila(d, d)
      }
    }
    for (let t = 0; t < p.dias; t++) {
      this.A.forEach((a, i) => {
        const e: [number, number][] = [[this.fCupo(i, t), -a.capacidad]]
        if (semana) e.push([this.fDespacho(i, t), -2 * a.capacidad])
        this.columna(fin === 'veces' ? 0 : a.costoFijo / ESCALA, 0, 1, e, enteros)
      })
      if (semana) {
        this.A.forEach((a, i) => {
          const e: [number, number][] = [[this.fBalance(i, t), -1]]
          if (t < p.dias - 1) e.push([this.fBalance(i, t + 1), 1 - p.mermaNoche])
          // El último día no se guarda nada: lo que sobre no se vendería.
          this.columna(p.costoNoche / ESCALA, 0, t === p.dias - 1 ? 0 : a.capacidad, e)
        })
      }
      if (fin === 'ganancia') this.M.forEach((_, i) => this.columna(p.multa / ESCALA, 0, Infinity, [[this.fDemanda(i, t), 1]]))
    }
    if (fin === 'veces') {
      const e: [number, number][] = []
      for (let t = 0; t < p.dias; t++) this.M.forEach((m, i) => e.push([this.fDemanda(i, t), -m.demanda * ritmoDemanda(p, t)]))
      this.columna(-1, 0, 1000, e)
    }
    this.fijas = this.costo.length
  }

  private fCosecha = (i: number, t: number) => t * this.filasDia + i
  private fCupo = (i: number, t: number) => t * this.filasDia + this.E.length + i
  private fBalance = (i: number, t: number) => this.fCupo(i, t) + this.A.length
  private fDespacho = (i: number, t: number) => this.fCupo(i, t) + 2 * this.A.length
  private fDemanda = (i: number, t: number) => (t + 1) * this.filasDia - this.M.length + i

  private fila(bajo: number, alto: number) {
    this.filaBajo.push(bajo)
    this.filaAlto.push(alto)
    return this.filaBajo.length - 1
  }
  private columna(costo: number, bajo: number, alto: number, entradas: [number, number][], entera = false) {
    this.costo.push(costo)
    this.bajo.push(bajo)
    this.alto.push(alto)
    this.tipo.push((entera ? 1 : 0) as VariableType)
    for (const [f, v] of entradas) {
      if (v === 0) continue
      this.filas.push(f)
      this.valores.push(v)
    }
    this.inicio.push(this.filas.length)
  }

  /** Costo, menos venta, de mover una tonelada, sin contar el viaje. */
  private costoCarga(r: Ruta) {
    if (r.tramo === 'recogida') return this.E[this.nE.get(r.de)!].costo + r.recargo
    return r.recargo - this.M[this.nM.get(r.a)!].precio * r.rendimiento
  }
  private costoViaje = (r: Ruta) => r.costoViaje + r.co2Viaje * this.red.parametros.precioCo2

  private entradas(r: Ruta, t: number): [number, number][] {
    if (r.tramo === 'recogida') {
      const a = this.nA.get(r.a)!
      return [
        [this.fCosecha(this.nE.get(r.de)!, t), 1],
        [this.fCupo(a, t), r.rendimiento],
        [this.fBalance(a, t), r.rendimiento * (1 - this.A[a].merma)],
      ]
    }
    const a = this.nA.get(r.de)!
    const e: [number, number][] = [[this.fBalance(a, t), -1], [this.fDemanda(this.nM.get(r.a)!, t), r.rendimiento]]
    if (this.dias > 1) e.push([this.fDespacho(a, t), 1])
    return e
  }

  /** Agrega rutas al modelo con el flete repartido entre las toneladas que mueven. */
  agregar(rutas: Ruta[]) {
    for (const r of rutas) {
      this.rutas.push(r)
      const c = this.fin === 'veces' ? 0 : (this.costoCarga(r) + this.costoViaje(r) / r.carga) / ESCALA
      for (let t = 0; t < this.dias; t++) this.columna(c, 0, r.capacidad ?? Infinity, this.entradas(r, t))
    }
  }

  /**
   * Un acopio cerrado no despacha a nadie: x ≤ pedido · y, ruta por ruta. No cambia los
   * planes posibles, pero acerca mucho la versión con fracciones a la entera.
   */
  ligarAperturas() {
    this.rutas.forEach((r, i) => {
      if (r.tramo !== 'entrega') return
      const a = this.nA.get(r.de)!
      const m = this.M[this.nM.get(r.a)!]
      for (let t = 0; t < this.dias; t++) {
        const tope = (m.demanda * ritmoDemanda(this.red.parametros, t)) / r.rendimiento
        if (tope <= 0) continue
        const f = this.fila(-Infinity, 0)
        this.extra.push([this.fijas + i * this.dias + t, f, 1], [this.colAbre(a, t), f, -tope])
      }
    })
  }

  /** Agrega rutas que se pagan por viajes completos. Se llama una sola vez. */
  agregarPorViajes(rutas: Ruta[]) {
    const p = this.red.parametros
    const hacia = Map.groupBy(rutas, (r) => r.a)
    const minimos = new Map<string, number>()
    for (let t = 0; t < this.dias; t++) {
      this.M.forEach((m, i) => {
        const entran = hacia.get(m.id)
        const pide = m.demanda * ritmoDemanda(p, t)
        if (!entran || pide <= 0) return
        // Llevar D t exige al menos ⌈D / carga⌉ viajes, salvo que falte producto (corte MIR).
        const minimo = pide / Math.max(...entran.map((r) => r.rendimiento * r.carga))
        const resto = minimo - Math.floor(minimo)
        if (resto <= 0.01) return
        const f = this.fila(Math.ceil(minimo), Infinity)
        minimos.set(`${m.id} ${t}`, f)
        // u entra también en el corte: se añade a su columna ya escrita.
        this.extra.push([this.colFalta(i, t), f, minimo / (pide * resto)])
      })
    }
    for (const r of rutas) {
      this.rutas.push(r)
      for (let t = 0; t < this.dias; t++) {
        const liga = this.fila(-Infinity, 0)
        const corte = minimos.get(`${r.a} ${t}`)
        this.columna(this.costoCarga(r) / ESCALA, 0, r.capacidad ?? Infinity, [...this.entradas(r, t), [liga, 1]])
        this.columna(this.costoViaje(r) / ESCALA, 0, Infinity, [[liga, -r.carga], ...(corte === undefined ? [] : [[corte, 1] as [number, number]])], true)
      }
    }
  }
  private extra: [number, number, number][] = []
  private porDia = () => this.A.length * (this.dias > 1 ? 2 : 1) + (this.fin === 'ganancia' ? this.M.length : 0)
  private colFalta = (m: number, t: number) => t * this.porDia() + this.A.length * (this.dias > 1 ? 2 : 1) + m
  /** Columna de `y` y de `s` para el acopio a el día t. */
  colAbre = (a: number, t: number) => t * this.porDia() + a
  private colGuarda = (a: number, t: number) => t * this.porDia() + this.A.length + a

  datos(): ModelData {
    let { inicio, filas, valores } = this
    if (this.extra.length) {
      const mas = Map.groupBy(this.extra, (e) => e[0])
      const [i2, f2, v2]: number[][] = [[0], [], []]
      for (let c = 0; c < this.costo.length; c++) {
        for (let k = inicio[c]; k < inicio[c + 1]; k++) {
          f2.push(filas[k])
          v2.push(valores[k])
        }
        for (const [, f, v] of mas.get(c) ?? []) {
          f2.push(f)
          v2.push(v)
        }
        i2.push(f2.length)
      }
      ;[inicio, filas, valores] = [i2, f2, v2]
    }
    return {
      numCols: this.costo.length,
      numRows: this.filaBajo.length,
      colCost: this.costo,
      colLower: this.bajo,
      colUpper: this.alto,
      rowLower: this.filaBajo,
      rowUpper: this.filaAlto,
      matrix: { format: 'csc', numRows: this.filaBajo.length, numCols: this.costo.length, starts: inicio, indices: filas, values: valores },
      ...(this.enteros ? { integrality: this.tipo } : {}),
    }
  }
  /** Columnas añadidas desde `desde`, para sumarlas a un modelo ya cargado. */
  columnasDesde(desde: number) {
    const k = this.inicio[desde]
    return {
      cost: Float64Array.from(this.costo.slice(desde)),
      lower: Float64Array.from(this.bajo.slice(desde)),
      upper: Float64Array.from(this.alto.slice(desde)),
      matrix: {
        format: 'csc' as const,
        numRows: this.filaBajo.length,
        numCols: this.costo.length - desde,
        starts: Int32Array.from(this.inicio.slice(desde), (x) => x - k),
        indices: Int32Array.from(this.filas.slice(k)),
        values: Float64Array.from(this.valores.slice(k)),
      },
    }
  }
  get columnas() {
    return this.costo.length
  }
  get restricciones() {
    return this.filaBajo.length
  }

  /**
   * Cuánto empeoraría el resultado (en miles de COP por tonelada) al usar una ruta
   * en su mejor día. Si es negativo, la ruta mejora la solución.
   */
  costoReducido(r: Ruta, dual: ArrayLike<number>) {
    const c = this.fin === 'veces' ? 0 : (this.costoCarga(r) + this.costoViaje(r) / r.carga) / ESCALA
    let mejor = Infinity
    const p = this.red.parametros
    const rec = r.tramo === 'recogida'
    const a = this.nA.get(rec ? r.a : r.de)!
    const otro = rec ? this.nE.get(r.de)! : this.nM.get(r.a)!
    for (let t = 0; t < p.dias; t++) {
      const v = rec
        ? c - dual[this.fCosecha(otro, t)] - r.rendimiento * (dual[this.fCupo(a, t)] + (1 - this.A[a].merma) * dual[this.fBalance(a, t)])
        : c + dual[this.fBalance(a, t)] - r.rendimiento * dual[this.fDemanda(otro, t)] - (p.dias > 1 ? dual[this.fDespacho(a, t)] : 0)
      if (v < mejor) mejor = v
    }
    return mejor
  }

  leer(valor: ArrayLike<number>, porViajes = false): Decision {
    const paso = porViajes ? 2 : 1
    const dias = Array.from({ length: this.dias }, (_, t) => t)
    return {
      rutas: this.rutas,
      flujo: dias.map((t) => this.rutas.map((_, i) => Math.max(0, valor[this.fijas + (i * this.dias + t) * paso]))),
      guarda: dias.map((t) => this.A.map((_, a) => (this.dias > 1 ? Math.max(0, valor[this.colGuarda(a, t)]) : 0))),
    }
  }

  /** Viajes y aperturas de otro plan, como punto de partida: columna y valor. */
  guia(viajes: Map<string, number>, abiertos: Set<string>) {
    const indices: number[] = []
    const values: number[] = []
    for (let t = 0; t < this.dias; t++) {
      this.A.forEach((a, i) => {
        indices.push(this.colAbre(i, t))
        values.push(abiertos.has(`${a.id} ${t}`) ? 1 : 0)
      })
      this.rutas.forEach((r, i) => {
        indices.push(this.fijas + (i * this.dias + t) * 2 + 1)
        values.push(viajes.get(`${r.id} ${t}`) ?? 0)
      })
    }
    return { indices, values }
  }

  /** Valor por día de una tonelada más de cupo (acopios) o de cosecha (estaciones), en COP. */
  valorMarginal(dual: ArrayLike<number>): Map<string, number> {
    const r = new Map<string, number>()
    for (let t = 0; t < this.dias; t++) {
      this.E.forEach((e, i) => r.set(e.id, (r.get(e.id) ?? 0) - (dual[this.fCosecha(i, t)] * ESCALA) / this.dias))
      this.A.forEach((a, i) => r.set(a.id, (r.get(a.id) ?? 0) - (dual[this.fCupo(i, t)] * ESCALA) / this.dias))
    }
    return r
  }

  /** Lo que vale poner una tonelada en cada mercado, en COP: su precio más la multa que evita o menos lo que ya sobra. */
  valorEntrega(dual: ArrayLike<number>): Map<string, number> {
    return new Map(this.M.map((m, i) => {
      let s = 0
      for (let t = 0; t < this.dias; t++) s += dual[this.fDemanda(i, t)] * ESCALA
      return [m.id, m.precio + s / this.dias]
    }))
  }
}
