import type { Nodo, Plan, Red } from '../motor/tipos'
import { validarNodo } from './validar'

const COLUMNAS = [
  'id', 'tipo', 'nombre', 'municipio', 'departamento', 'lat', 'lng', 'oferta', 'costo', 'capacidad',
  'merma', 'calidad', 'costoFijo', 'demanda', 'precio', 'calidadMinima', 'cod', 'recargo', 'dato', 'nota',
] as const
const TEXTO = new Set(['id', 'tipo', 'nombre', 'municipio', 'departamento', 'cod', 'dato', 'nota'])

const celda = (v: unknown) => {
  let s = v === undefined || v === null ? '' : String(v)
  // Un texto que empieza así se ejecutaría como fórmula al abrirlo en Excel.
  if (typeof v === 'string' && /^[=+\-@\t]/.test(s)) s = `'${s}`
  return /[",;\n\r]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s
}
const armar = (filas: unknown[][]) => '\uFEFF' + filas.map((f) => f.map(celda).join(',')).join('\r\n') + '\r\n'

export const nodosACsv = (nodos: Nodo[]) =>
  armar([[...COLUMNAS], ...nodos.map((n) => COLUMNAS.map((c) => (n as unknown as Record<string, unknown>)[c]))])

export function planACsv(red: Red, plan: Plan) {
  const nombre = new Map(red.nodos.map((n) => [n.id, n.nombre]))
  return armar([
    ['dia', 'desde', 'hacia', 'viajes', 'toneladas_salen', 'toneladas_llegan', 'costo_cop'],
    ...plan.envios.map((e) => {
      const [de, a] = e.ruta.split('>')
      return [e.dia + 1, nombre.get(de), nombre.get(a), +e.viajes.toFixed(2), +e.sale.toFixed(3), +e.llega.toFixed(3), Math.round(e.costo)]
    }),
  ])
}

/** Separa un CSV en celdas, con comillas y saltos de línea dentro de ellas. */
export function leerCsv(texto: string): string[][] {
  const t = texto.replace(/^\uFEFF/, '')
  const primera = t.slice(0, t.search(/[\r\n]|$/))
  const sep = primera.split(';').length > primera.split(',').length ? ';' : ','
  const filas: string[][] = []
  let fila: string[] = []
  let c = ''
  let comillas = false
  for (let i = 0; i < t.length; i++) {
    const ch = t[i]
    if (comillas) {
      if (ch === '"' && t[i + 1] === '"') c += t[++i]
      else if (ch === '"') comillas = false
      else c += ch
    } else if (ch === '"') comillas = true
    else if (ch === sep) {
      fila.push(c)
      c = ''
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && t[i + 1] === '\n') i++
      filas.push([...fila, c])
      fila = []
      c = ''
    } else c += ch
  }
  if (c || fila.length) filas.push([...fila, c])
  return filas.filter((f) => f.some((x) => x.trim()))
}

/** Lee lugares de un CSV. Devuelve todos los errores, con su número de fila. */
export function csvANodos(texto: string): { nodos: Nodo[]; errores: string[] } {
  const [cabecera, ...filas] = leerCsv(texto)
  if (!cabecera) return { nodos: [], errores: ['El archivo está vacío.'] }
  const columnas = cabecera.map((c) => c.trim())
  const faltan = ['id', 'tipo', 'nombre', 'lat', 'lng'].filter((c) => !columnas.includes(c))
  if (faltan.length) return { nodos: [], errores: [`Faltan columnas: ${faltan.join(', ')}.`] }

  const nodos: Nodo[] = []
  const errores: string[] = []
  const vistos = new Set<string>()
  filas.forEach((f, i) => {
    const o: Record<string, unknown> = {}
    columnas.forEach((c, j) => {
      const v = (f[j] ?? '').trim()
      if (TEXTO.has(c)) o[c] = v.replace(/^'(?=[=+\-@])/, '')
      else if (v !== '') o[c] = Number(/^-?\d+,\d+$/.test(v) ? v.replace(',', '.') : v)
    })
    try {
      const n = validarNodo(o)
      if (vistos.has(n.id)) throw new Error(`El código ${n.id} está repetido.`)
      vistos.add(n.id)
      nodos.push(n)
    } catch (e) {
      errores.push(`Fila ${i + 2}. ${(e as Error).message}`)
    }
  })
  if (!filas.length) errores.push('El archivo no tiene lugares.')
  return { nodos, errores }
}
