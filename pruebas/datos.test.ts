import { describe, expect, it } from 'vitest'
import { csvANodos, leerCsv, nodosACsv } from '../src/datos/csv'
import ejemplo from '../src/datos/ejemplo.json'
import { codificar, decodificar } from '../src/datos/enlace'
import planEjemplo from '../src/datos/plan-ejemplo.json'
import { validarEscenarios, validarRed } from '../src/datos/validar'
import { escenarioVacio } from '../src/motor/escenarios'
import { evaluar } from '../src/motor/evaluar'
import { acopios, construirRutas } from '../src/motor/red'
import type { Red } from '../src/motor/tipos'

const red = ejemplo as Red

describe('CSV', () => {
  it('exportar e importar conserva todos los lugares', () => {
    expect(csvANodos(nodosACsv(red.nodos))).toEqual({ nodos: red.nodos, errores: [] })
  })
  it('admite el formato de Excel en español', () => {
    const r = csvANodos('id;tipo;nombre;lat;lng;oferta;costo\nE1;estacion;"Finca; El Lago";4,5;-73,2;10,5;9000000\n')
    expect(r.errores).toEqual([])
    expect(r.nodos[0]).toMatchObject({ nombre: 'Finca; El Lago', lat: 4.5, oferta: 10.5 })
  })
  it('dice qué fila falla y por qué', () => {
    const r = csvANodos('id,tipo,nombre,lat,lng,oferta,costo\nE1,estacion,A,4,-73,10,1\nE1,estacion,B,4,-73,10,1\nE3,estacion,C,4,-73,-5,1')
    expect(r.errores).toEqual(['Fila 3. El código E1 está repetido.', 'Fila 4. E3: "oferta" debe ser 0 o más.'])
  })
  it('lee comillas y saltos de línea dentro de una celda', () => {
    expect(leerCsv('a,b\r\n"di ""hola""","x\ny"')).toEqual([['a', 'b'], ['di "hola"', 'x\ny']])
  })
  it('no deja pasar fórmulas a Excel, pero las recupera al importar', () => {
    const nodos = [{ ...red.nodos[0], nombre: '=HIPERVINCULO("x")' }]
    expect(nodosACsv(nodos)).toContain(`'=HIPERVINCULO`)
    expect(csvANodos(nodosACsv(nodos)).nodos).toEqual(nodos)
  })
})

describe('enlaces', () => {
  it('llevan la red y los escenarios completos', async () => {
    const escenarios = [{ ...escenarioVacio(), id: 'e1', nombre: 'Año nuevo', combustible: 20, nodosFuera: ['A1'] }]
    const codigo = await codificar(red, escenarios)
    expect(codigo).toMatch(/^[\w-]+$/)
    expect(codigo.length).toBeLessThan(4000)
    expect(await decodificar(codigo)).toEqual({ red, escenarios })
  })
  it('explican si están dañados', async () => {
    await expect(decodificar('abc!!')).rejects.toThrow('dañado')
  })
  it('rechazan contenido que se infla demasiado', async () => {
    const enorme = await codificar({ ...red, relleno: 'a'.repeat(3_000_000) } as Red, [])
    await expect(decodificar(enorme)).rejects.toThrow()
  })
})

describe('validación', () => {
  it('acepta la red de ejemplo sin cambiarla', () => expect(validarRed(red)).toEqual(red))
  it.each([
    ['código con signos', { ...red, nodos: [{ ...red.nodos[0], id: 'a>b' }] }],
    ['coordenada imposible', { ...red, nodos: [{ ...red.nodos[0], lat: 200 }] }],
    ['ajuste hacia un lugar que no existe', { ...red, ajustes: [{ de: 'E1', a: 'ZZ' }] }],
    ['sin parámetros', { nodos: [], ajustes: [] }],
  ])('rechaza %s', (_, mala) => expect(() => validarRed(mala)).toThrow())
  it('quita de un escenario los lugares que no existen', () => {
    const [e] = validarEscenarios([{ ...escenarioVacio(), nodosFuera: ['A1', 'ZZ'], rutasCerradas: ['E1>ZZ', 'E1>A1'] }], red)
    expect(e).toMatchObject({ nodosFuera: ['A1'], rutasCerradas: ['E1>A1'] })
  })
})

it('el plan de ejemplo guardado corresponde a la red de ejemplo', () => {
  const rutas = construirRutas(red)
  const flujo = rutas.map((r) => planEjemplo.envios.find((e) => e.ruta === r.id)?.sale ?? 0)
  const plan = evaluar(red, { rutas, flujo: [flujo], guarda: [acopios(red).map(() => 0)] })
  expect(plan.viajes).toBe(planEjemplo.viajes)
  expect(plan.cuentas.ganancia / planEjemplo.cuentas.ganancia).toBeCloseTo(1, 5)
})
