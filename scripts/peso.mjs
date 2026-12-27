// Vigila lo que se descarga al abrir la aplicación por primera vez.
import { readdirSync, readFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'

const LIMITES = [
  ['Código y estilos', /^(index|Mapa)-.*\.(js|css)$/, 4, 130],
  // Estos llegan después: al acercarse y al abrir un municipio.
  ['Mapa de calles', /^(base|maplibre-gl-worker)-.*\.m?js$/, 2, 430],
  ['Forma de las carreteras', /^formas-medio-.*\.bin$/, 1, 340],
  ['Datos de Colombia', /^(catalogo|vias|plan)-.*\.json$/, 3, 100],
]
let mal = false
for (const [que, patron, cuantos, limite] of LIMITES) {
  const archivos = readdirSync('dist/assets').filter((a) => patron.test(a))
  const kB = archivos.reduce((s, a) => s + (a.endsWith('.bin') ? readFileSync(`dist/assets/${a}`) : gzipSync(readFileSync(`dist/assets/${a}`))).length, 0) / 1000
  console.log(`${que}: ${kB.toFixed(1)} kB comprimidos (límite ${limite})`)
  mal ||= archivos.length < cuantos || kB > limite
}
if (mal) process.exit(1)
