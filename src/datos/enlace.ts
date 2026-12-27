import type { Escenario } from '../motor/escenarios'
import type { Red } from '../motor/tipos'
import { validarEscenarios, validarRed } from './validar'

const MAX_BYTES = 2_000_000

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

/** Guarda la red y los escenarios dentro de un texto apto para una dirección web. */
export async function codificar(red: Red, escenarios: Escenario[]): Promise<string> {
  const bytes = await pasar(JSON.stringify({ red, escenarios }), new CompressionStream('deflate-raw'))
  let s = ''
  for (const b of bytes) s += String.fromCharCode(b)
  return btoa(s).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')
}

export async function decodificar(codigo: string): Promise<{ red: Red; escenarios: Escenario[] }> {
  let datos: { red?: unknown; escenarios?: unknown }
  try {
    const s = atob(codigo.replaceAll('-', '+').replaceAll('_', '/'))
    const bytes = await pasar(Uint8Array.from(s, (c) => c.charCodeAt(0)), new DecompressionStream('deflate-raw'))
    datos = JSON.parse(new TextDecoder().decode(bytes))
  } catch {
    throw new Error('El enlace está incompleto o dañado. Pide que te lo envíen otra vez.')
  }
  const red = validarRed(datos.red)
  return { red, escenarios: validarEscenarios(datos.escenarios, red) }
}
