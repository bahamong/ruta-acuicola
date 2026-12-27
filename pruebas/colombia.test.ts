import iniciarHighs, { type Highs } from 'highs'
import { beforeAll, describe, expect, it } from 'vitest'
import { colombia, codigo, detalle, planGuardado, zona } from './colombia'
import { validarRed } from '../src/datos/validar'
import { rehacerPlan } from '../src/motor/evaluar'
import { aplicarInversion, candidatas } from '../src/motor/inversion'
import { acopios, estaciones, mercados } from '../src/motor/red'
import { gananciaEstimada, mejorPlan } from '../src/motor/resolver'
import { camino, kmPorVias } from '../src/motor/vias'

const pais = zona({ tipo: 'pais' })
const { mun, departamentos } = colombia
const cabecera = (nombre: string) => mercados(pais).find((m) => m.cod === codigo(nombre))!
const km = (a: string, b: string, cierres?: string[]) => kmPorVias(cabecera(a), cabecera(b), 1.35, cierres) ?? Infinity
let highs: Highs
beforeAll(async () => { highs = await iniciarHighs() })

describe('datos', () => {
  it('están los 1.122 municipios y los 33 departamentos y distritos del DANE', () => {
    expect(new Set(mun.codigo).size).toBe(1122)
    expect(departamentos).toHaveLength(33)
    expect(mun.codigo.every((c, i) => /^\d{5}$/.test(c) && c.startsWith(departamentos[mun.depto[i]][0]))).toBe(true)
    expect(mun.lat.every((v) => v > -4.3 && v < 13.5) && mun.lng.every((v) => v > -81.8 && v < -66.8)).toBe(true)
  })
  it('la población suma la proyección nacional de 2026', () => {
    expect(mun.poblacion.reduce((s, v) => s + v, 0)).toBe(53_399_171)
  })
  it('la cosecha suma la producción nacional de 2023 menos lo exportado', () => {
    const anual = (mun.oferta.reduce((s, v) => s + v, 0) / 1000) * 365
    expect(anual / (197_835 - 15_464 - 1_771)).toBeCloseTo(1, 2)
  })
  it('toda cifra dice si es oficial o estimada y de dónde sale', () => {
    expect(pais.nodos.filter((n) => !n.dato || !n.nota)).toEqual([])
  })
})

describe('vías', () => {
  // Distancias por carretera conocidas, con 15 % de tolerancia.
  it.each([['Bogotá', 'Medellín', 415], ['Bogotá', 'Cali', 460], ['Bogotá', 'Barranquilla', 1000], ['Bogotá', 'Villavicencio', 120], ['Medellín', 'Montería', 400]])(
    'de %s a %s hay cerca de %d km', (a, b, real) => expect(Math.abs(km(a, b) / real - 1)).toBeLessThan(0.15),
  )
  it('son iguales en los dos sentidos', () => expect(km('Pasto', 'Riohacha')).toBeCloseTo(km('Riohacha', 'Pasto'), 6))
  it('cerrar Guayabetal obliga a rodear entre Bogotá y Villavicencio', () => {
    expect(km('Bogotá', 'Villavicencio', [codigo('Guayabetal')])).toBeGreaterThan(km('Bogotá', 'Villavicencio') * 2)
    expect(camino(cabecera('Bogotá'), cabecera('Villavicencio')).length).toBeGreaterThan(1)
  })
  it('desde Bogotá se llega a todos los municipios', () => {
    const b = cabecera('Bogotá')
    expect(mercados(pais).filter((m) => !Number.isFinite(kmPorVias(b, m, 1.35) ?? NaN)).map((m) => m.nombre)).toEqual([])
  })
})

it('el plan guardado corresponde a los datos nacionales', () => {
  const plan = rehacerPlan(pais, planGuardado)
  expect(plan.cuentas.ganancia).toBeGreaterThan(1.1e9)
  expect(plan.cuentas.ganancia).toBeLessThanOrEqual(plan.cota * 1.0001)
  const sale = new Map<string, number>()
  for (const e of plan.envios) sale.set(e.ruta.split('>')[0], (sale.get(e.ruta.split('>')[0]) ?? 0) + e.sale)
  expect(estaciones(pais).filter((e) => (sale.get(e.id) ?? 0) > e.oferta + 0.01)).toEqual([])
  expect(plan.acopios.filter((u) => u.recibe > acopios(pais).find((a) => a.id === u.acopio)!.capacidad + 0.05)).toEqual([])
})

describe('zonas', () => {
  it('cada departamento tiene un plan que atiende casi todo', () => {
    const mal: string[] = []
    for (const [c, nombre] of departamentos) {
      const red = zona({ tipo: 'departamentos', codigos: [c] })
      const plan = mejorPlan(highs, red, undefined, 5)
      if (!(plan.entregado > plan.pedido * 0.9)) mal.push(`${nombre} ${(plan.entregado / plan.pedido).toFixed(2)}`)
    }
    expect(mal).toEqual([])
  }, 60_000)
  it('un municipio lleva sus tiendas y centros poblados', () => {
    const i = mun.codigo.indexOf(codigo('Zipaquirá'))
    const nombres = mercados(zona({ tipo: 'municipio', codigo: mun.codigo[i] })).map((m) => m.nombre)
    expect(nombres).toEqual(expect.arrayContaining([detalle.tiendas[i][0][0], detalle.pueblos[i][0][0]]))
  })
  it('pasan la validación sin cambios', () => {
    for (const a of [{ tipo: 'departamentos' as const, codigos: ['41', '73'] }, { tipo: 'municipio' as const, codigo: '41001' }]) {
      const red = zona(a)
      expect(validarRed(JSON.parse(JSON.stringify(red)))).toEqual(red)
    }
  })
})

describe('inversión', () => {
  it('propone cambios posibles y ninguno empeora el plan', () => {
    const red = zona({ tipo: 'departamentos', codigos: ['50', '85'] })
    const hoy = gananciaEstimada(highs, red).ganancia
    const lista = candidatas(highs, colombia, red, 5)
    expect(lista.length).toBeGreaterThan(3)
    for (const x of lista) expect(gananciaEstimada(highs, aplicarInversion(red, x)).ganancia).toBeGreaterThan(hoy - 1000)
  })
})
