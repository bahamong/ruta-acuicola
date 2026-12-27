import iniciarHighs, { type Highs } from 'highs'
import { beforeAll, describe, expect, it } from 'vitest'
import ejemplo from './red-pequena.json'
import { cadenasHacia } from '../src/motor/cadenas'
import { aplicarEscenario, escenarioVacio } from '../src/motor/escenarios'
import { genetico } from '../src/motor/genetico'
import { PRECISION } from '../src/motor/precision'
import { construirRutas, kmEnLineaRecta, ritmoCosecha, ritmoDemanda } from '../src/motor/red'
import { capacidadMaxima, gananciaEstimada, mejorPlan } from '../src/motor/resolver'
import type { Plan, Red } from '../src/motor/tipos'

const red = ejemplo as Red
let highs: Highs
let base: Plan
beforeAll(async () => {
  highs = await iniciarHighs()
  base = mejorPlan(highs, red)
})

const conParametros = (p: Partial<Red['parametros']>, r = red): Red => ({ ...r, parametros: { ...r.parametros, ...p } })

/** Red mínima cuyo óptimo se puede calcular a mano. */
const pequena: Red = {
  nodos: [
    { id: 'E1', tipo: 'estacion', nombre: 'E', municipio: '', departamento: 'X', lat: 4, lng: -74, oferta: 50, costo: 1000 },
    { id: 'A1', tipo: 'acopio', nombre: 'A', municipio: '', departamento: 'X', lat: 4, lng: -74, capacidad: 50, merma: 0.5, calidad: 0.9, costoFijo: 7000 },
    { id: 'M1', tipo: 'mercado', nombre: 'M', municipio: '', departamento: 'X', lat: 4, lng: -74, demanda: 10, precio: 9000, calidadMinima: 0.8 },
  ],
  ajustes: [
    { de: 'E1', a: 'A1', km: 10 },
    { de: 'A1', a: 'M1', km: 10 },
  ],
  parametros: {
    ...red.parametros,
    camion: { carga: 8, costoKm: 10, costoViaje: 100, co2Km: 1 },
    furgon: { carga: 4, costoKm: 10, costoViaje: 100, co2Km: 1 },
    mermaViaje: 0,
    multa: 0,
  },
}

/** Comprueba que un plan se pueda ejecutar de verdad. */
function verificar(r: Red, plan: Plan) {
  const p = r.parametros
  const rutas = new Map(construirRutas(r).map((x) => [x.id, x]))
  for (let t = 0; t < p.dias; t++) {
    const hoy = plan.envios.filter((e) => e.dia === t)
    for (const e of hoy) {
      const ruta = rutas.get(e.ruta)
      expect(ruta, `${e.ruta} debe estar abierta`).toBeDefined()
      expect(e.sale).toBeLessThanOrEqual(e.viajes * ruta!.carga + 1e-3)
      if (p.flete === 'viajes') expect(Number.isInteger(e.viajes)).toBe(true)
    }
    for (const n of r.nodos) {
      const sale = hoy.filter((e) => e.ruta.startsWith(`${n.id}>`)).reduce((s, e) => s + e.sale, 0)
      const llega = hoy.filter((e) => e.ruta.endsWith(`>${n.id}`)).reduce((s, e) => s + e.llega, 0)
      if (n.tipo === 'estacion') expect(sale).toBeLessThanOrEqual(n.oferta * ritmoCosecha(p, t) + 1e-3)
      if (n.tipo === 'mercado') expect(llega).toBeLessThanOrEqual(n.demanda * ritmoDemanda(p, t) + 1e-3)
      if (n.tipo === 'acopio') {
        const uso = plan.acopios.find((u) => u.acopio === n.id && u.dia === t)
        const ayer = plan.acopios.find((u) => u.acopio === n.id && u.dia === t - 1)?.guarda ?? 0
        expect(llega).toBeLessThanOrEqual(n.capacidad + 1e-3)
        // Lo que entra, menos la merma, sale o queda guardado.
        expect(llega * (1 - n.merma) + ayer * (1 - p.mermaNoche)).toBeCloseTo(sale + (uso?.guarda ?? 0), 2)
      }
    }
  }
}

describe('distancias', () => {
  it('Bogotá a Villavicencio son unos 80 km en línea recta', () => {
    expect(kmEnLineaRecta({ lat: 4.711, lng: -74.0721 }, { lat: 4.142, lng: -73.6266 })).toBeCloseTo(80.2, 0)
  })
})

describe('mejor plan', () => {
  it('coincide con el resultado calculado a mano', () => {
    const plan = mejorPlan(highs, pequena)
    // Para entregar 10 t se compran 20 (merma del 50 %): 3 camiones y 3 furgones de 300 COP.
    expect(plan.viajes).toBe(6)
    expect(plan.cuentas).toMatchObject({ ventas: 90000, compra: 20000, transporte: 1800, operacion: 7000 })
    expect(plan.cuentas.ganancia).toBeCloseTo(61200, 0)
  })

  it('no abre un acopio si no compensa', () => {
    const cara = { ...pequena, nodos: pequena.nodos.map((n) => (n.tipo === 'acopio' ? { ...n, costoFijo: 1e6 } : n)) }
    const plan = mejorPlan(highs, cara)
    expect(plan.envios).toHaveLength(0)
    expect(plan.cuentas.ganancia).toBe(0)
  })

  it('en la red de ejemplo es ejecutable y atiende toda la demanda', () => {
    verificar(red, base)
    expect(base.entregado).toBeGreaterThan(base.pedido * 0.995)
    expect(base.faltante).toEqual({})
    expect(base.cota).toBeGreaterThanOrEqual(base.cuentas.ganancia)
    expect(base.cuentas.ganancia).toBeLessThanOrEqual(gananciaEstimada(highs, red).ganancia + 1)
  })

  it('buscar mucho más no cambia el resultado de forma apreciable', () => {
    const lento = mejorPlan(highs, red, undefined, 3000)
    expect(base.cuentas.ganancia).toBeGreaterThan(lento.cuentas.ganancia * (1 - 4 * PRECISION))
    // Garantía: el plan rápido está a menos del 0,5 % del mejor posible.
    expect(base.cuentas.ganancia).toBeGreaterThan(base.cota * 0.995)
  }, 40_000)

  it('en una semana guarda producto para el domingo sin cosecha', () => {
    const semana = conParametros({ dias: 7 })
    const plan = mejorPlan(highs, semana)
    verificar(semana, plan)
    expect(plan.acopios.filter((u) => u.dia === 5).reduce((s, u) => s + u.guarda, 0)).toBeGreaterThan(200)
    expect(plan.acopios.filter((u) => u.dia === 6).reduce((s, u) => s + u.guarda, 0)).toBeCloseTo(0)
  }, 30_000)

  it('respeta la calidad mínima y las rutas cerradas o con tope', () => {
    const [ruta] = base.envios
    const [de, a] = ruta.ruta.split('>')
    const tope = { ...red, ajustes: [{ de, a, capacidad: 1 }] }
    const plan = mejorPlan(highs, tope)
    verificar(tope, plan)
    expect(plan.envios.find((e) => e.ruta === ruta.ruta)?.sale ?? 0).toBeLessThanOrEqual(1.001)
    const mala = aplicarEscenario(red, { ...escenarioVacio(), calidad: { A1: 0.5 } })
    expect(construirRutas(mala).some((r) => r.de === 'A1')).toBe(false)
  })
})

describe('escenarios', () => {
  it('un combustible más caro o un cierre nunca mejoran la ganancia', () => {
    const caros = aplicarEscenario(red, { ...escenarioVacio(), combustible: 30 })
    const cierre = aplicarEscenario(red, { ...escenarioVacio(), sinPasoEntreDepartamentos: true })
    const antes = gananciaEstimada(highs, red).ganancia
    expect(gananciaEstimada(highs, caros).ganancia).toBeLessThan(antes)
    expect(gananciaEstimada(highs, cierre).ganancia).toBeLessThanOrEqual(antes + 1)
  })
  it('da siempre la misma cifra, aunque el equipo esté ocupado', () => {
    const caros = aplicarEscenario(red, { ...escenarioVacio(), combustible: 25 })
    const ahora = performance.now
    const una = mejorPlan(highs, caros, base)
    // Un reloj que corre 10 veces más rápido equivale a un equipo 10 veces más lento.
    performance.now = () => ahora.call(performance) * 10
    const otra = mejorPlan(highs, caros, base)
    performance.now = ahora
    expect(otra.cuentas).toEqual(una.cuentas)
    // La pérdida se parece a lo que sube el transporte, que es lo único que cambia.
    const sube = base.envios.reduce((s, e) => s + e.costo, 0) * 0.25 * red.parametros.parteCombustible
    const pierde = base.cuentas.ganancia - una.cuentas.ganancia
    expect(pierde).toBeGreaterThan(sube * 0.5)
    expect(pierde).toBeLessThanOrEqual(sube * 1.02)
  }, 30_000)
  it('no modifica la red original', () => {
    const copia = structuredClone(red)
    aplicarEscenario(red, { ...escenarioVacio(), combustible: 30, demanda: 10, nodosFuera: ['A1', 'M1'], rutasCerradas: ['E1>A2'] })
    expect(red).toEqual(copia)
  })
})

describe('otros análisis', () => {
  it('el genético nunca supera al método exacto y queda cerca', () => {
    const g = genetico(red)
    expect(g.ganancia).toBeLessThanOrEqual(base.cota + 1)
    expect(g.ganancia).toBeGreaterThan(base.cuentas.ganancia * 0.97)
    expect(genetico(red).ganancia).toBe(g.ganancia)
  })
  it('la capacidad máxima se queda por debajo de la cosecha, porque limitan los acopios', () => {
    const c = capacidadMaxima(highs, red)
    expect(c.veces).toBeGreaterThan(1)
    expect(c.veces).toBeLessThan(595 / 276)
    expect(c.limite).toBe('acopios')
  })
  it('ordena las cadenas de la más barata a la más cara', () => {
    const c = cadenasHacia(red, 'M1')
    expect(c).toHaveLength(60)
    expect(c[0].costo).toBeLessThanOrEqual(c[1].costo)
  })
  it('soporta cientos de cálculos seguidos', () => {
    for (let i = 0; i < 200; i++) gananciaEstimada(highs, red)
  }, 60_000)
})
