import { beforeAll, describe, expect, it } from 'vitest'
import { cuadros, hojasDe } from '../src/calles/hojas'
import { leerHoja, Malla, type Coord, type Hoja, type Ruta } from '../src/calles/malla'
import { partes } from '../src/calles/recorrido'
import { abrirBinario } from '../src/datos/binario'
import { cargarFormas, cargarFormasFinas } from '../src/datos/nacional'
import { kmDeTrozos, latDe, lngDe, trozos, trozosDeVias } from '../src/motor/formas'
import { kmAutomatico } from '../src/motor/red'
import type { Nodo } from '../src/motor/tipos'
import { cabeceraDe, camino, cuantasVias, extremosDeVia, kmEnLineaRecta, kmPorVias } from '../src/motor/vias'
import { codigo, colombia, zona } from './colombia'

const donde = (n: Nodo): Coord => [n.lat, n.lng]
const abrir = async (P: Coord[]) => {
  const [y, x] = [P.map((p) => p[0]), P.map((p) => p[1])]
  const ids = hojasDe(Math.min(...y) - 0.05, Math.min(...x) - 0.05, Math.max(...y) + 0.05, Math.max(...x) + 0.05)
  return new Malla(await Promise.all(ids.map(async (i) => leerHoja(await abrirBinario(cuadros[i].url)))), ids)
}
/** Todos los puntos de una ruta, uno tras otro. */
function dibujo(m: Malla, r: Ruta): Coord[] {
  const p: Coord[] = []
  const poner = (v: ArrayLike<number>, alReves = false) => {
    const l = Array.from({ length: v.length / 2 }, (_, i): Coord => [v[2 * i], v[2 * i + 1]])
    p.push(...(alReves ? l.reverse() : l))
  }
  poner(r.puntas[0])
  for (const c of r.calles) poner(m.forma(Math.abs(c)), c < 0)
  if (r.puntas[1]) poner(r.puntas[1])
  return p
}
const km = (a: Coord, b: Coord) => kmEnLineaRecta({ lat: a[0], lng: a[1] }, { lat: b[0], lng: b[1] })

describe('forma real de las vías', () => {
  beforeAll(() => cargarFormasFinas())

  it('cada vía sale de una cabecera y llega a la otra sin saltos', () => {
    for (const fina of [false, true]) {
      const T = trozos(fina)
      const punta = (t: number, fin: boolean): Coord => {
        const i = t > 0 !== fin ? T.ini[Math.abs(t) - 1] : T.ini[Math.abs(t)] - 1
        return [latDe(T.y[i]), lngDe(T.x[i])]
      }
      const mal: string[] = []
      for (let e = 0; e < cuantasVias(); e++) {
        const t = trozosDeVias([e + 1])
        const [a, b] = extremosDeVia(e).map((c) => cabeceraDe(c)!)
        const cortes = t.slice(1).map((s, i) => km(punta(t[i], true), punta(s, false)))
        const ida = km(punta(t[0], false), [a.lat, a.lng])
        const llegada = km(punta(t.at(-1)!, true), [b.lat, b.lng])
        if (Math.max(ida, llegada, 0, ...cortes) > 0.05) mal.push(extremosDeVia(e).join())
      }
      expect(mal).toEqual([])
    }
  })

  it('el dibujo mide lo mismo que la distancia del modelo', () => {
    const lugar = (n: string) => ({ id: n, cod: codigo(n), ...cabeceraDe(codigo(n))! }) as Nodo
    for (const [a, b] of [['Bogotá', 'Medellín'], ['Bogotá', 'Cali'], ['Neiva', 'Bogotá'], ['Barranquilla', 'Bucaramanga']]) {
      const dibujado = kmDeTrozos(trozosDeVias(camino(lugar(a), lugar(b))))
      expect(dibujado / kmPorVias(lugar(a), lugar(b), 1)!, `${a} a ${b}`).toBeCloseTo(1, 1)
    }
  })
})

describe('rutas por las calles', () => {
  /** Un cuadro de calles con una de un solo sentido: 0→1→2→3 y de vuelta 3→0. */
  const cuadro: Hoja = {
    lat: Int32Array.of(400000, 401000, 401000, 400000), lng: Int32Array.of(-7400000, -7400000, -7399000, -7399000),
    a: Int32Array.of(0, 1, 2, 0), b: Int32Array.of(1, 2, 3, 3), tipo: Int32Array.of(18, 18, 18, 6 * 3 + 2), m: Int32Array.of(1112, 1110, 1112, 1110),
    ini: new Int32Array(5), py: new Int32Array(0), px: new Int32Array(0),
  }
  it('respeta el sentido de las calles', () => {
    const m = new Malla([cuadro], [0])
    const [ida] = m.rutas([4, -73.998], [[4, -73.992]])
    expect(ida!.km).toBeGreaterThan(3)
    const [vuelta] = m.rutas([4, -73.992], [[4, -73.998]])
    expect(vuelta!.km).toBeCloseTo(0.67, 1)
    // Pedida al revés es la misma ruta, en el sentido del viaje.
    const [igual] = m.rutas([4, -73.992], [[4, -73.998]], true)
    expect(igual!.km).toBeCloseTo(ida!.km, 5)
    expect(km(dibujo(m, igual!)[0], [4, -73.998])).toBeLessThan(0.01)
  })

  it.each(['Bogotá', 'Medellín', 'Cali', 'Neiva', 'Pasto', 'Leticia'])('%s: llega a las tiendas por calles reales, sin rectas', async (n) => {
    const red = zona({ tipo: 'municipio', codigo: codigo(n) })
    const tiendas = red.nodos.filter((x) => x.tipo === 'mercado' && /T\d+$/.test(x.id)).slice(0, 60)
    const sale: Coord = [cabeceraDe(codigo(n))!.lat, cabeceraDe(codigo(n))!.lng]
    const m = await abrir([sale, ...tiendas.map(donde)])
    for (const inverso of [false, true]) {
      const rutas = m.rutas(sale, tiendas.map(donde), inverso)
      rutas.forEach((r, i) => {
        const t = tiendas[i]
        expect(r, t.nombre).not.toBeNull()
        const p = dibujo(m, r!)
        const [de, a] = inverso ? [donde(t), sale] : [sale, donde(t)]
        expect(km(p[0], de) + km(p.at(-1)!, a), t.nombre).toBeLessThan(0.01)
        const pasos = p.slice(1).map((q, k) => km(p[k], q))
        // Lo dibujado coincide con los km que se cobran, salvo la entrada desde la calle.
        const entrada = pasos[0] + pasos.at(-1)!
        expect(Math.abs(pasos.reduce((s, x) => s + x, 0) - r!.km), t.nombre).toBeLessThan(0.15 + entrada + r!.km * 0.05)
        // Nunca es más corta que la línea recta.
        expect(r!.km + entrada).toBeGreaterThan(km(sale, donde(t)) * 0.97)
      })
    }
  })
})

describe('de una carretera del país a las calles', () => {
  beforeAll(() => cargarFormas())
  const red = zona({ tipo: 'municipio', codigo: codigo('Bogotá') })

  it('entra al municipio sin pasar por el centro', () => {
    const granja = red.nodos.find((n) => n.tipo === 'estacion' && n.externo)!
    const tienda = red.nodos.find((n) => n.tipo === 'mercado' && /T\d+$/.test(n.id) && km(donde(n), [4.65, -74.1]) > 5)!
    const vias = camino(granja, tienda)
    const p = partes(granja, tienda, vias)
    expect(p.antes).toBeUndefined()
    expect(p.despues!.a).toEqual(donde(tienda))
    expect(p.trozos.length).toBeGreaterThan(0)
    expect(p.trozos.length).toBeLessThan(trozosDeVias(vias).length)
  })
  it('dentro de un municipio todo va por calles', () => {
    const [a, b] = red.nodos.filter((n) => n.tipo === 'mercado')
    expect(partes(a, b, [])).toEqual({ trozos: [], antes: { de: donde(a), a: donde(b) } })
  })
  it('los km medidos reemplazan a la línea recta', () => {
    const [a, b] = red.nodos.filter((n) => n.tipo === 'mercado')
    expect(kmAutomatico({ ...red, kmCalles: { [`${a.id}>${b.id}`]: 12.3 } }, a, b)).toBe(12.3)
    const fuera = red.nodos.find((n) => n.tipo === 'estacion' && n.externo)!
    const base = kmPorVias({ ...fuera }, { ...a, ...cabeceraDe(a.cod)! }, 1)!
    expect(kmAutomatico({ ...red, kmCalles: { [`${fuera.id}>${a.id}`]: -3 } }, fuera, a)).toBeCloseTo(base - 3, 0)
  })
  it('hay calles en todo el país, salvo en seis comunidades de la selva', () => {
    const sin = colombia.mun.codigo.filter((_, i) => !hojasDe(colombia.mun.lat[i] - 0.01, colombia.mun.lng[i] - 0.01, colombia.mun.lat[i] + 0.01, colombia.mun.lng[i] + 0.01).length)
    expect(sin.map((c) => colombia.mun.nombre[colombia.mun.codigo.indexOf(c)])).toEqual(['La Pedrera', 'Mirití - Paraná', 'Puerto Arica', 'La Guadalupe', 'Pana Pana', 'Morichal'])
  })
})
