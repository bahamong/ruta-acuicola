/** Lee las listas de enteros que escribe `datos/binario.py`: comprimidas, de 1 a 5 bytes por número. */
export class Lector {
  private i = 0
  constructor(private b: Uint8Array) {}
  uno() {
    let v = 0
    let peso = 1
    for (;;) {
      const x = this.b[this.i++]
      v += (x & 127) * peso
      if (x < 128) break
      peso *= 128
    }
    return v % 2 ? -(v + 1) / 2 : v / 2
  }
  lista(n: number) {
    const r = new Int32Array(n)
    for (let k = 0; k < n; k++) r[k] = this.uno()
    return r
  }
  /** Cada número es la diferencia con el anterior. */
  acumulada(n: number) {
    const r = new Int32Array(n)
    let s = 0
    for (let k = 0; k < n; k++) r[k] = s += this.uno()
    return r
  }
  /** Tamaños de grupos seguidos, convertidos en el lugar donde empieza cada uno. */
  inicios(n: number, extra = 0) {
    const r = new Int32Array(n + 1)
    for (let k = 0; k < n; k++) r[k + 1] = r[k] + this.uno() + extra
    return r
  }
}

export async function abrirBinario(url: string): Promise<Lector> {
  const r = await fetch(url)
  if (!r.ok || !r.body) throw new Error('No se pudieron cargar las calles. Revisa tu conexión.')
  return new Lector(new Uint8Array(await new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()))
}
