// Cada hoja se llama nivel_columna_fila. En el nivel 0 mide un grado de lado; en cada nivel siguiente, la mitad.
const urls = import.meta.glob<string>('../datos/nacional/calles/*.bin', { query: '?url', import: 'default', eager: true })

export interface Cuadro {
  url: string
  sur: number
  oeste: number
  lado: number
}
export const cuadros: Cuadro[] = Object.keys(urls).sort().map((k) => {
  const [nivel, c, f] = k.slice(k.lastIndexOf('/') + 1, -4).split('_').map(Number)
  const lado = 2 ** -nivel
  return { url: urls[k], oeste: c * lado - 82, sur: f * lado - 5, lado }
})

/** Hojas que tocan una caja de lat y lng. */
export function hojasDe(sur: number, oeste: number, norte: number, este: number): number[] {
  return cuadros.flatMap((c, i) => (c.oeste < este && c.oeste + c.lado > oeste && c.sur < norte && c.sur + c.lado > sur ? [i] : []))
}
