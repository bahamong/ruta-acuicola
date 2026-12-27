import type { Ambito } from '../motor/catalogo'
import type { Escenario } from '../motor/escenarios'
import type { Nodo, Red } from '../motor/tipos'
import { validarAmbito, validarEscenarios, validarRed } from './validar'

const MAX_BYTES = 4_000_000

async function pasar(datos: BlobPart, flujo: CompressionStream | DecompressionStream) {
  const lector = new Blob([datos]).stream().pipeThrough(flujo as ReadableWritablePair<Uint8Array, Uint8Array>).getReader()
  const partes: Uint8Array[] = []
  let total = 0
  for (;;) {
    const { done, value } = await lector.read()
    if (done) break
    total += value.length
    // Un enlace pequeño podría descomprimirse en algo enorme.
    if (total > MAX_BYTES) throw new Error('El enlace contiene demasiados datos.')
    partes.push(value)
  }
  return new Uint8Array(await new Blob(partes as BlobPart[]).arrayBuffer())
}

/** Una zona de datos reales y lo que la persona cambió en ella: así cabe un país en un enlace. */
interface Cambios {
  ambito: Ambito
  /** Lugares nuevos o distintos a los reales. */
  nodos: Nodo[]
  quitados: string[]
  resto: Omit<Red, 'nodos' | 'ambito'>
}
/** Arma una zona con los datos reales. */
type Armar = (a: Ambito) => Promise<Red>

export async function resumir({ kmCalles: _, ...red }: Red, armar: Armar): Promise<Cambios | Red> {
  // Lo medido por las calles no viaja: se vuelve a medir al abrir.
  const { nodos, ambito, ...resto } = red
  if (!ambito) return red
  const reales = new Map((await armar(ambito)).nodos.map((n) => [n.id, JSON.stringify(n)]))
  const quitados = new Set(reales.keys())
  const distintos = nodos.filter((n) => {
    quitados.delete(n.id)
    return reales.get(n.id) !== JSON.stringify(n)
  })
  return { ambito, nodos: distintos, quitados: [...quitados], resto }
}
async function completar(v: unknown, armar: Armar): Promise<Red> {
  const c = v as Partial<Cambios>
  if (!c?.resto) return validarRed(v)
  const ambito = validarAmbito(c.ambito)
  if (!ambito || !Array.isArray(c.nodos) || !Array.isArray(c.quitados)) throw new Error('El enlace no dice qué zona abrir.')
  const cambios = new Map((c.nodos as Nodo[]).map((n) => [n?.id, n]))
  const fuera = new Set(c.quitados)
  const reales = (await armar(ambito)).nodos.filter((n) => !fuera.has(n.id)).map((n) => {
    const otro = cambios.get(n.id)
    cambios.delete(n.id)
    return otro ?? n
  })
  return validarRed({ ...c.resto, ambito, nodos: [...reales, ...cambios.values()] })
}

/** Guarda la red y los escenarios dentro de un texto apto para una dirección web. */
export async function codificar(red: Red, escenarios: Escenario[], armar: Armar, nombre = ''): Promise<string> {
  const bytes = await pasar(JSON.stringify({ red: await resumir(red, armar), escenarios, nombre }), new CompressionStream('deflate-raw'))
  let s = ''
  for (const b of bytes) s += String.fromCharCode(b)
  return btoa(s).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')
}

export async function decodificar(codigo: string, armar: Armar): Promise<{ red: Red; escenarios: Escenario[]; nombre: string }> {
  let datos: { red?: unknown; escenarios?: unknown; nombre?: unknown }
  try {
    const s = atob(codigo.replaceAll('-', '+').replaceAll('_', '/'))
    const bytes = await pasar(Uint8Array.from(s, (c) => c.charCodeAt(0)), new DecompressionStream('deflate-raw'))
    datos = JSON.parse(new TextDecoder().decode(bytes))
  } catch {
    throw new Error('El enlace está incompleto o dañado. Pide que te lo envíen otra vez.')
  }
  const red = await completar(datos.red, armar)
  const nombre = typeof datos.nombre === 'string' ? datos.nombre.trim().slice(0, 80) : ''
  return { red, escenarios: validarEscenarios(datos.escenarios, red), nombre: nombre || 'Red compartida' }
}
