import { describe, expect, it } from 'vitest'
import { csvANodos, leerCsv, nodosACsv } from '../src/datos/csv'
import ejemplo from './red-pequena.json'
import { codificar, decodificar } from '../src/datos/enlace'
import { validarEscenarios, validarRed } from '../src/datos/validar'
import { escenarioVacio } from '../src/motor/escenarios'
import type { Red } from '../src/motor/tipos'
import { zona as armar } from './colombia'

const zona = async (a: Parameters<typeof armar>[0]) => armar(a)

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
    const codigo = await codificar(red, escenarios, zona, 'Mi red')
    expect(codigo).toMatch(/^[\w-]+$/)
    expect(codigo.length).toBeLessThan(4000)
    expect(await decodificar(codigo, zona)).toEqual({ red, escenarios, nombre: 'Mi red' })
  })
  it('de una zona real solo llevan lo que cambió', async () => {
    const real = await zona({ tipo: 'pais' })
    const [primera, ...otros] = real.nodos
    const cambiada = { ...real, nodos: [{ ...primera, oferta: 12.5, dato: undefined, nota: undefined } as typeof primera, ...otros.slice(1)] }
    const codigo = await codificar(cambiada, [], zona)
    expect(codigo.length).toBeLessThan(1200)
    const { red: vuelta } = await decodificar(codigo, zona)
    expect(vuelta.nodos).toHaveLength(real.nodos.length - 1)
    expect(vuelta.nodos.find((n) => n.id === primera.id)).toMatchObject({ oferta: 12.5 })
    expect(vuelta.nodos.some((n) => n.id === otros[0].id)).toBe(false)
  })
  it('explican si están dañados', async () => {
    await expect(decodificar('abc!!', zona)).rejects.toThrow('dañado')
  })
  it('rechazan contenido que se infla demasiado', async () => {
    const enorme = await codificar({ ...red, relleno: 'a'.repeat(9_000_000) } as Red, [], zona)
    await expect(decodificar(enorme, zona)).rejects.toThrow()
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
