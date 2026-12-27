// Vigila lo que se descarga al abrir la aplicación por primera vez.
import { readdirSync, readFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'

const LIMITES = [
  ['Código y estilos', /^(index|Mapa)-.*\.(js|css)$/, 4, 130],
  ['Datos de Colombia', /^(catalogo|vias|plan)-.*\.json$/, 3, 100],
]
let mal = false
for (const [que, patron, cuantos, limite] of LIMITES) {
  const archivos = readdirSync('dist/assets').filter((a) => patron.test(a))
  const kB = archivos.reduce((s, a) => s + gzipSync(readFileSync(`dist/assets/${a}`)).length, 0) / 1000
  console.log(`${que}: ${kB.toFixed(1)} kB comprimidos (límite ${limite})`)
  mal ||= archivos.length < cuantos || kB > limite
}
if (mal) process.exit(1)
