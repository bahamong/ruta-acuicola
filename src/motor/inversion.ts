import type { Highs } from 'highs'
import { acopioDe, municipioCercano, type Catalogo } from './catalogo'
import { acopios, estaciones, mercados, nodoDe, rutaEntre } from './red'
import { valoresPorLugar } from './resolver'
import type { Acopio, Red } from './tipos'

/** Un cambio que se podría pagar para ganar más. */
export interface Inversion {
  tipo: 'ampliar' | 'abrir' | 'producir'
  /** Lugar que crece, o el acopio nuevo. */
  lugar: string
  nuevo?: Acopio
  toneladas: number
}

const POR_TIPO = 6

export function aplicarInversion(red: Red, i: Inversion): Red {
  if (i.nuevo) return { ...red, nodos: [...red.nodos, i.nuevo] }
  return {
    ...red,
    nodos: red.nodos.map((n) => {
      if (n.id !== i.lugar) return n
      if (n.tipo === 'acopio') return { ...n, capacidad: n.capacidad + i.toneladas }
      return n.tipo === 'estacion' ? { ...n, oferta: n.oferta + i.toneladas } : n
    }),
  }
}

/** Acopio de prueba en un municipio, con los costos típicos de los que ya existen. */
function acopioNuevo(c: Catalogo, i: number, toneladas: number): Acopio {
  const modelo = acopioDe(c, 0)
  const { mun } = c
  return {
    id: `AN${mun.codigo[i]}`,
    tipo: 'acopio',
    nombre: `Acopio nuevo en ${mun.nombre[i]}`,
    municipio: mun.nombre[i],
    departamento: c.departamentos[mun.depto[i]][1],
    lat: mun.lat[i],
    lng: mun.lng[i],
    cod: mun.codigo[i],
    ...(mun.acceso[i] ? { acceso: (['rio', 'mar', 'aire'] as const)[mun.acceso[i] - 1], recargo: mun.recargo[i] * 1000 } : {}),
    capacidad: toneladas,
    merma: modelo.merma,
    calidad: 0.9,
    costoFijo: toneladas * 50_000,
  }
}

/**
 * Inversiones con más posibilidades. Los precios sombra dicen cuánto vale la primera
 * tonelada en cada lugar; el beneficio completo se confirma después, resolviendo la
 * red con cada cambio hecho.
 */
export function candidatas(highs: Highs, c: Catalogo, red: Red, toneladas: number): Inversion[] {
  const { marginal, entrega } = valoresPorLugar(highs, red)
  const mejores = (ids: string[]) =>
    ids.filter((id) => (marginal.get(id) ?? 0) > 1).sort((a, b) => marginal.get(b)! - marginal.get(a)!).slice(0, POR_TIPO)
  const E = estaciones(red)
  const M = mercados(red).filter((m) => m.demanda > 0)
  const ampliar = mejores(acopios(red).map((a) => a.id)).map((lugar): Inversion => ({ tipo: 'ampliar', lugar, toneladas }))
  const producir = mejores(E.filter((e) => e.oferta > 0).map((e) => e.id)).map((lugar): Inversion => ({ tipo: 'producir', lugar, toneladas }))

  // Un acopio nuevo solo ayuda cerca de donde se produce o se pide: se prueban esos municipios.
  const ocupados = new Set(acopios(red).map((a) => a.cod))
  const sitios = new Set<number>()
  const grandes = (l: { lat: number; lng: number; cod?: string }[]) => {
    for (const n of l.slice(0, 60)) {
      const i = n.cod ? c.mun.codigo.indexOf(n.cod) : municipioCercano(c, n.lat, n.lng)
      if (i >= 0 && !ocupados.has(c.mun.codigo[i])) sitios.add(i)
    }
  }
  grandes([...E].sort((a, b) => b.oferta - a.oferta))
  grandes([...M].sort((a, b) => b.demanda - a.demanda))
  const abrir = [...sitios]
    .map((i) => {
      const nuevo = acopioNuevo(c, i, toneladas)
      const prueba: Red = { ...red, nodos: [...red.nodos, nuevo] }
      let mejorVenta = -Infinity
      for (const m of M) {
        const r = rutaEntre(prueba, nuevo.id, m.id)!
        if (Number.isFinite(r.km)) mejorVenta = Math.max(mejorVenta, r.rendimiento * entrega.get(m.id)! - r.costoViaje / r.carga - r.recargo)
      }
      let valor = -Infinity
      for (const e of E) {
        const r = rutaEntre(prueba, e.id, nuevo.id)!
        if (!Number.isFinite(r.km)) continue
        const cuesta = e.costo + (marginal.get(e.id) ?? 0) + r.costoViaje / r.carga + r.recargo
        valor = Math.max(valor, r.rendimiento * (1 - nuevo.merma) * mejorVenta - cuesta)
      }
      return { nuevo, valor: valor - nuevo.costoFijo / toneladas }
    })
    .filter((x) => x.valor > 0)
    .sort((a, b) => b.valor - a.valor)
    .slice(0, POR_TIPO)
    .map(({ nuevo }): Inversion => ({ tipo: 'abrir', lugar: nuevo.id, nuevo, toneladas }))
  return [...ampliar, ...abrir, ...producir].filter((i) => i.nuevo || nodoDe(red, i.lugar))
}
