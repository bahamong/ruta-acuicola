import { catalogo } from '../datos/nacional'
import { indiceDe } from '../motor/catalogo'
import { describirEscenario, type Escenario } from '../motor/escenarios'
import { nodoDe } from '../motor/red'
import type { Red, TipoNodo } from '../motor/tipos'

const nf = (min: number, max: number) =>
  new Intl.NumberFormat('es-CO', { minimumFractionDigits: min, maximumFractionDigits: max })
const f0 = nf(0, 0)
const f1 = nf(0, 1)
const f2 = nf(0, 2)

const limpio = (s: string) => s.replace(/^-(?=0(,0+)?$)/, '').replace('-', '−')

export const entero = (v: number) => limpio(f0.format(v))
export const decimal = (v: number) => limpio(f1.format(v))
/** Un pueblo pide kilos al día y una ciudad, toneladas: cada cifra va en la unidad que se entiende. */
export function toneladas(v: number) {
  const kg = Math.abs(v) * 1000
  if (kg < 0.5) return '0 kg'
  if (kg < 999.5) return `${limpio(f0.format(v * 1000))} kg`
  return `${limpio((Math.abs(v) >= 100 ? f0 : f1).format(v))} t`
}
export const porciento = (v: number, decimales = 0) => `${limpio((decimales ? f1 : f0).format(v * 100))} %`

/** Dinero en millones de pesos, salvo los montos pequeños de un pueblo, que van completos. */
export function dinero(v: number) {
  const m = v / 1e6
  if (Math.abs(m) < 0.995) {
    const pesos = Math.round(Math.abs(v) / 100) * 100
    return limpio(`${v < 0 && pesos ? '-' : ''}$${f0.format(pesos)}`)
  }
  const f = Math.abs(m) >= 100 ? f0 : Math.abs(m) >= 10 ? f1 : f2
  return limpio(`${m < 0 ? '-' : ''}$${f.format(Math.abs(m))} M`)
}
export const cambioDinero = (v: number) => (Math.abs(v) < 1000 ? 'Sin cambio' : `${v > 0 ? '+' : ''}${dinero(v)}`)

export const DIAS = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo']
export const TIPO: Record<TipoNodo, string> = { estacion: 'Granja', acopio: 'Acopio', mercado: 'Mercado' }
export const nombreDe = (red: Red, id: string) => nodoDe(red, id)?.nombre ?? id
/** Nombre sin la palabra que repite el tipo: "Granjas de Hobo" → "Hobo". */
export const corto = (n: string) => n.replace(/^(Estación|Granjas de|Acopio|Súper) (?=\S)/, '')
export function municipioDe(cod: string) {
  const c = catalogo()
  return c.mun.nombre[indiceDe(c, cod)] ?? cod
}
export const describir = (red: Red, e: Escenario) => describirEscenario(red, e, municipioDe)
/** Con flete compartido una carga puede llenar solo parte de un camión. */
export const viajes = (n: number) => (n < 0.95 ? `${porciento(n)} de un viaje` : `${n < 10 && n % 1 ? decimal(n) : entero(n)} ${n === 1 ? 'viaje' : 'viajes'}`)
export const plano = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
export const plural = (n: number, uno: string, varios: string) => `${entero(n)} ${n === 1 ? uno : varios}`

export function descargar(nombre: string, contenido: string, tipo: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([contenido], { type: tipo }))
  a.download = nombre
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 2000)
}
