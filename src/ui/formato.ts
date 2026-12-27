import type { Red, TipoNodo } from '../motor/tipos'

const nf = (min: number, max: number) =>
  new Intl.NumberFormat('es-CO', { minimumFractionDigits: min, maximumFractionDigits: max })
const f0 = nf(0, 0)
const f1 = nf(0, 1)
const f2 = nf(0, 2)

const limpio = (s: string) => s.replace(/^-(?=0(,0+)?$)/, '').replace('-', '−')

export const entero = (v: number) => limpio(f0.format(v))
export const decimal = (v: number) => limpio(f1.format(v))
export const toneladas = (v: number) => `${limpio((Math.abs(v) >= 100 ? f0 : f1).format(v))} t`
export const porciento = (v: number, decimales = 0) => `${limpio((decimales ? f1 : f0).format(v * 100))} %`

/** Dinero en millones de pesos: es la escala en la que se decide aquí. */
export function dinero(v: number) {
  const m = v / 1e6
  const f = Math.abs(m) >= 100 ? f0 : Math.abs(m) >= 10 ? f1 : f2
  return limpio(`${m < 0 ? '-' : ''}$${f.format(Math.abs(m))} M`).replace('−$0 M', '$0 M')
}
export const cambioDinero = (v: number) => (Math.abs(v) < 5000 ? 'Sin cambio' : `${v > 0 ? '+' : ''}${dinero(v)}`)

export const DIAS = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo']
export const TIPO: Record<TipoNodo, string> = { estacion: 'Estación', acopio: 'Acopio', mercado: 'Supermercado' }
export const nombreDe = (red: Red, id: string) => red.nodos.find((n) => n.id === id)?.nombre ?? id
/** Nombre sin la palabra que repite el tipo: "Acopio Soacha" → "Soacha". */
export const corto = (n: string) => n.replace(/^(Estación|Acopio|Súper) (?=\S)/, '')
export const plural = (n: number, uno: string, varios: string) => `${entero(n)} ${n === 1 ? uno : varios}`

export function descargar(nombre: string, contenido: string, tipo: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([contenido], { type: tipo }))
  a.download = nombre
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 2000)
}
