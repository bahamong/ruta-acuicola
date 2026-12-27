import type { Lector } from '../datos/binario'

// Busca rutas por las calles reales: Dijkstra por tiempo, respetando el sentido de cada calle.

/** Calles de un cuadro del mapa. Las coordenadas van en cienmilésimas de grado. */
export interface Hoja {
  lat: Int32Array
  lng: Int32Array
  a: Int32Array
  b: Int32Array
  /** Tres veces la clase, más el sentido: 0 doble vía, 1 solo de a hacia b, 2 solo de b hacia a. */
  tipo: Int32Array
  m: Int32Array
  /** Puntos intermedios de cada tramo: de ini[e] a ini[e + 1]. */
  ini: Int32Array
  py: Int32Array
  px: Int32Array
}
export function leerHoja(l: Lector): Hoja {
  const [nodos, tramos] = [l.uno(), l.uno()]
  const lat = l.acumulada(nodos)
  const lng = l.acumulada(nodos)
  const a = l.acumulada(tramos)
  const b = l.lista(tramos).map((d, e) => a[e] + d)
  const tipo = l.lista(tramos)
  const m = l.lista(tramos)
  const ini = l.inicios(tramos)
  const py = l.lista(ini[tramos])
  const px = l.lista(ini[tramos])
  for (let e = 0; e < tramos; e++) {
    let [y, x] = [lat[a[e]], lng[a[e]]]
    for (let i = ini[e]; i < ini[e + 1]; i++) {
      py[i] = y += py[i]
      px[i] = x += px[i]
    }
  }
  return { lat, lng, a, b, tipo, m, ini, py, px }
}

/** km/h por clase de vía, de autopista a camino. */
const VEL = [80, 60, 50, 40, 30, 20, 15, 10, 10, 12]
/** Ir en contravía solo sirve para salir de un error en los datos. */
const CONTRA = 8
/** Un lugar a más de esta distancia de una calle no se une a ella. */
const MAX_M = 2500

export type Coord = [lat: number, lng: number]
/** Punto de una calle: el tramo, después de qué vértice y a cuántos metros de su comienzo. */
interface Pie {
  e: number
  k: number
  y: number
  x: number
  /** Parte del tramo ya recorrida, de 0 a 1. */
  f: number
}
export interface Ruta {
  km: number
  /** Tramos completos en el orden del viaje, con signo según el sentido. */
  calles: number[]
  /** Comienzo y final: del lugar a la calle y el trozo de su tramo. lat, lng, lat, lng… */
  puntas: Float64Array[]
}

export class Malla {
  private yn: number[] = []
  private xn: number[] = []
  private a: Int32Array
  private b: Int32Array
  private hojas: Hoja[]
  /** Primer tramo de cada hoja. */
  private base: number[] = [0]
  private inicio: Int32Array
  private salen: Int32Array
  private grupo: Int32Array
  private mayor = 0

  constructor(lista: Hoja[], private claves: number[]) {
    this.hojas = lista
    for (const h of lista) this.base.push(this.base.at(-1)! + h.a.length)
    const T = this.base.at(-1)!
    this.a = new Int32Array(T)
    this.b = new Int32Array(T)
    // Un cruce en el borde está en dos hojas: es el mismo si tiene las mismas coordenadas.
    const visto = new Map<number, number>()
    lista.forEach((h, k) => {
      const id = new Int32Array(h.lat.length)
      for (let i = 0; i < id.length; i++) {
        const c = (h.lat[i] + 1e6) * 2e7 + h.lng[i] + 1e7
        let n = visto.get(c)
        if (n === undefined) {
          visto.set(c, (n = this.yn.length))
          this.yn.push(h.lat[i])
          this.xn.push(h.lng[i])
        }
        id[i] = n
      }
      for (let e = 0; e < h.a.length; e++) {
        this.a[this.base[k] + e] = id[h.a[e]]
        this.b[this.base[k] + e] = id[h.b[e]]
      }
    })
    const N = this.yn.length
    this.inicio = new Int32Array(N + 1)
    for (let e = 0; e < T; e++) {
      this.inicio[this.a[e] + 1]++
      this.inicio[this.b[e] + 1]++
    }
    for (let i = 0; i < N; i++) this.inicio[i + 1] += this.inicio[i]
    const libre = this.inicio.slice()
    this.salen = new Int32Array(T * 2)
    for (let e = 0; e < T; e++) {
      this.salen[libre[this.a[e]]++] = e
      this.salen[libre[this.b[e]]++] = e
    }
    this.grupo = this.agrupar()
  }

  /** Separa las calles que no se comunican, para no unir un lugar a una isla. */
  private agrupar() {
    const g = new Int32Array(this.yn.length).fill(-1)
    const cuantos: number[] = []
    for (let i = 0; i < g.length; i++) {
      if (g[i] >= 0) continue
      const pila = [i]
      g[i] = cuantos.length
      let n = 0
      while (pila.length) {
        const u = pila.pop()!
        n++
        for (let k = this.inicio[u]; k < this.inicio[u + 1]; k++) {
          const e = this.salen[k]
          const v = this.a[e] === u ? this.b[e] : this.a[e]
          if (g[v] < 0) {
            g[v] = g[i]
            pila.push(v)
          }
        }
      }
      cuantos.push(n)
    }
    this.mayor = cuantos.indexOf(Math.max(0, ...cuantos))
    return g
  }

  private hojaDe(e: number): [Hoja, number] {
    let k = 0
    while (this.base[k + 1] <= e) k++
    return [this.hojas[k], e - this.base[k]]
  }
  /** Vértices de un tramo, de a hacia b, en cienmilésimas de grado: lat, lng, lat, lng… */
  private vertices(e: number): number[] {
    const [h, i] = this.hojaDe(e)
    const r = [h.lat[h.a[i]], h.lng[h.a[i]]]
    for (let j = h.ini[i]; j < h.ini[i + 1]; j++) r.push(h.py[j], h.px[j])
    r.push(h.lat[h.b[i]], h.lng[h.b[i]])
    return r
  }

  /** Identificador de un tramo que no cambia al cargar otras hojas. */
  private idDe(e: number) {
    let k = 0
    while (this.base[k + 1] <= e) k++
    return this.claves[k] * 100_000 + e - this.base[k] + 1
  }
  forma(id: number): Float64Array {
    const k = this.claves.indexOf(Math.floor((id - 1) / 100_000))
    return Float64Array.from(this.vertices(this.base[k] + ((id - 1) % 100_000)), (v) => v / 1e5)
  }

  /** La calle más cercana a cada lugar. Se recorren las calles una vez, no una por lugar. */
  private pies(lugares: Coord[], grupo?: number): (Pie | null)[] {
    const r: (Pie | null)[] = lugares.map(() => null)
    const d = lugares.map(() => Infinity)
    const kx = Math.cos((lugares[0][0] * Math.PI) / 180)
    const buscar = (faltan: number[], lado: number) => {
      const casillas = new Map<number, number[]>()
      const clave = (y: number, x: number) => Math.floor(y / lado) * 1e5 + Math.floor(x / lado)
      for (const i of faltan) {
        const [y, x] = [lugares[i][0] * 1e5, lugares[i][1] * 1e5]
        for (let p = -1; p < 2; p++) {
          for (let q = -1; q < 2; q++) {
            const c = clave(y + p * lado, x + q * lado)
            const l = casillas.get(c)
            if (l) l.push(i)
            else casillas.set(c, [i])
          }
        }
      }
      this.hojas.forEach((h, hk) => {
        for (let e = 0; e < h.a.length; e++) {
          if (grupo !== undefined && this.grupo[this.a[this.base[hk] + e]] !== grupo) continue
          let [ay, ax] = [h.lat[h.a[e]], h.lng[h.a[e]]]
          const [i0, i1] = [h.ini[e], h.ini[e + 1]]
          for (let j = i0; j <= i1; j++) {
            const by = j < i1 ? h.py[j] : h.lat[h.b[e]]
            const bx = j < i1 ? h.px[j] : h.lng[h.b[e]]
            const pasos = Math.max(1, Math.ceil(Math.max(Math.abs(by - ay), Math.abs(bx - ax)) / lado))
            for (let s = 0; s < pasos; s++) {
              const l = casillas.get(clave(ay + ((by - ay) * (s + 0.5)) / pasos, ax + ((bx - ax) * (s + 0.5)) / pasos))
              if (!l) continue
              for (const i of l) {
                const [py, px] = [lugares[i][0] * 1e5, lugares[i][1] * 1e5]
                const [vy, vx] = [by - ay, (bx - ax) * kx]
                const u = Math.max(0, Math.min(1, ((py - ay) * vy + (px - ax) * kx * vx) / (vy * vy + vx * vx || 1)))
                const [y, x] = [ay + (by - ay) * u, ax + (bx - ax) * u]
                const m = Math.hypot(y - py, (x - px) * kx) * 1.112
                if (m < d[i]) {
                  d[i] = m
                  r[i] = { e: this.base[hk] + e, k: j - i0, y, x, f: 0 }
                }
              }
            }
            ;[ay, ax] = [by, bx]
          }
        }
      })
    }
    const faltan = () => r.flatMap((p, i) => (p ? [] : [i]))
    buscar(faltan(), 600)
    if (faltan().length) buscar(faltan(), MAX_M)
    r.forEach((p, i) => {
      if (!p) return
      if (d[i] > MAX_M) return void (r[i] = null)
      const v = this.vertices(p.e)
      let [antes, total] = [0, 0]
      for (let j = 0; j + 3 < v.length; j += 2) {
        const l = Math.hypot(v[j + 2] - v[j], (v[j + 3] - v[j + 1]) * kx)
        if (j / 2 < p.k) antes += l
        else if (j / 2 === p.k) antes += Math.hypot(p.y - v[j], (p.x - v[j + 1]) * kx)
        total += l
      }
      p.f = total ? Math.min(1, antes / total) : 0
    })
    return r
  }

  private tipo(e: number) {
    const [h, i] = this.hojaDe(e)
    return { v: VEL[Math.floor(h.tipo[i] / 3)], sentido: h.tipo[i] % 3, m: h.m[i] }
  }

  /**
   * Rutas desde un lugar hasta muchos, con un solo recorrido de las calles.
   * Con `inverso` van desde los muchos hasta el uno.
   */
  rutas(uno: Coord, muchos: Coord[], inverso = false): (Ruta | null)[] {
    if (!this.a.length) return muchos.map(() => null)
    const [o, ...pies] = this.pies([uno, ...muchos], this.mayor)
    if (!o) return muchos.map(() => null)
    const N = this.yn.length
    const t = new Float64Array(N).fill(Infinity)
    const por = new Int32Array(N).fill(-1)
    // Dentro de cada hoja la clase y los metros están a mano: se copian una vez.
    const [ida, vuelta] = this.costos(inverso)
    const meta = new Map<number, number>()
    for (const p of pies) if (p) for (const n of [this.a[p.e], this.b[p.e]]) meta.set(n, 1)
    let faltan = meta.size
    const ct: number[] = []
    const cn: number[] = []
    const meter = (n: number, v: number) => {
      let i = ct.length
      ct.push(v)
      cn.push(n)
      while (i) {
        const p = (i - 1) >> 1
        if (ct[p] <= v) break
        ct[i] = ct[p]
        cn[i] = cn[p]
        i = p
      }
      ct[i] = v
      cn[i] = n
    }
    const sembrar = (n: number, v: number) => {
      if (v < t[n]) {
        t[n] = v
        meter(n, v)
      }
    }
    sembrar(this.b[o.e], ida[o.e] * (1 - o.f))
    sembrar(this.a[o.e], vuelta[o.e] * o.f)
    while (ct.length && faltan) {
      const v0 = ct[0]
      const u = cn[0]
      const ut = ct.pop()!
      const un = cn.pop()!
      const n = ct.length
      if (n) {
        let i = 0
        for (;;) {
          let h = 2 * i + 1
          if (h >= n) break
          if (h + 1 < n && ct[h + 1] < ct[h]) h++
          if (ct[h] >= ut) break
          ct[i] = ct[h]
          cn[i] = cn[h]
          i = h
        }
        ct[i] = ut
        cn[i] = un
      }
      if (v0 > t[u]) continue
      if (meta.get(u) === 1) {
        meta.set(u, 0)
        faltan--
      }
      for (let k = this.inicio[u]; k < this.inicio[u + 1]; k++) {
        const e = this.salen[k]
        const alDerecho = this.a[e] === u
        const v = alDerecho ? this.b[e] : this.a[e]
        const nt = v0 + (alDerecho ? ida[e] : vuelta[e])
        if (nt < t[v]) {
          t[v] = nt
          por[v] = e
          meter(v, nt)
        }
      }
    }
    return pies.map((p, i) => (p ? this.armar(o, p, uno, muchos[i], t, por, ida, vuelta, inverso) : null))
  }

  private costosDe: [Float64Array, Float64Array] | undefined
  /** Horas de cada tramo de a hacia b y de b hacia a. Al revés del viaje, los sentidos se cambian. */
  private costos(inverso: boolean): [Float64Array, Float64Array] {
    if (!this.costosDe) {
      const ida = new Float64Array(this.a.length)
      const vuelta = new Float64Array(this.a.length)
      this.hojas.forEach((h, k) => {
        for (let i = 0; i < h.a.length; i++) {
          const s = h.tipo[i] % 3
          const c = h.m[i] / 1000 / VEL[(h.tipo[i] - s) / 3]
          ida[this.base[k] + i] = s === 2 ? c * CONTRA : c
          vuelta[this.base[k] + i] = s === 1 ? c * CONTRA : c
        }
      })
      this.costosDe = [ida, vuelta]
    }
    const [i, v] = this.costosDe
    return inverso ? [v, i] : [i, v]
  }

  /** Trozo de un tramo entre dos pies, o entre un pie y una punta (f 0 o 1). */
  private trozo(e: number, desde: Pie | 0 | 1, hasta: Pie | 0 | 1): number[] {
    const v = this.vertices(e)
    const n = v.length / 2
    const f = (p: Pie | 0 | 1) => (typeof p === 'object' ? p.f : p)
    const k = (p: Pie | 0 | 1) => (typeof p === 'object' ? p.k : p ? n - 1 : -1)
    const punto = (p: Pie | 0 | 1) => (typeof p === 'object' ? [p.y, p.x] : p ? v.slice(-2) : v.slice(0, 2))
    const alDerecho = f(hasta) >= f(desde)
    const [p, q] = alDerecho ? [desde, hasta] : [hasta, desde]
    const r = [punto(p)]
    for (let j = k(p) + 1; j <= k(q) && j < n; j++) r.push([v[2 * j], v[2 * j + 1]])
    r.push(punto(q))
    if (!alDerecho) r.reverse()
    return r.flat()
  }

  private armar(
    o: Pie, p: Pie, uno: Coord, otro: Coord, t: Float64Array, por: Int32Array, ida: Float64Array, vuelta: Float64Array, inverso: boolean,
  ): Ruta | null {
    const [a, b] = [this.a[p.e], this.b[p.e]]
    const porA = t[a] + ida[p.e] * p.f
    const porB = t[b] + vuelta[p.e] * (1 - p.f)
    const directo = p.e === o.e ? (p.f >= o.f ? ida : vuelta)[p.e] * Math.abs(p.f - o.f) : Infinity
    const puntas: number[][] = []
    const calles: number[] = []
    let m = 0
    if (directo <= Math.min(porA, porB)) {
      if (directo === Infinity) return null
      puntas.push(this.trozo(p.e, o, p))
      m = this.tipo(p.e).m * Math.abs(p.f - o.f)
    } else {
      let n = porA <= porB ? a : b
      puntas.push(this.trozo(p.e, porA <= porB ? 0 : 1, p))
      m += this.tipo(p.e).m * (porA <= porB ? p.f : 1 - p.f)
      while (por[n] >= 0) {
        const e = por[n]
        const alDerecho = this.b[e] === n && t[this.a[e]] + ida[e] <= t[n] + 1e-12
        calles.push(this.idDe(e) * (alDerecho ? 1 : -1))
        m += this.tipo(e).m
        n = alDerecho ? this.a[e] : this.b[e]
      }
      calles.reverse()
      const porIda = n === this.b[o.e] && t[n] === ida[o.e] * (1 - o.f)
      puntas.unshift(this.trozo(o.e, o, porIda ? 1 : 0))
      m += this.tipo(o.e).m * (porIda ? 1 - o.f : o.f)
    }
    // Del lugar a la calle, cuando no está justo encima.
    puntas[0].unshift(uno[0] * 1e5, uno[1] * 1e5)
    puntas.at(-1)!.push(otro[0] * 1e5, otro[1] * 1e5)
    const listas = puntas.map((l) => Float64Array.from(l, (v) => v / 1e5))
    if (inverso) {
      calles.reverse()
      calles.forEach((c, i) => (calles[i] = -c))
      listas.reverse()
      for (const l of listas) {
        l.reverse()
        for (let i = 0; i < l.length; i += 2) [l[i], l[i + 1]] = [l[i + 1], l[i]]
      }
    }
    return { km: m / 1000, calles, puntas: listas }
  }
}
