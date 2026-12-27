// Vigila lo que se descarga al abrir la aplicación por primera vez.
import { readdirSync, readFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'

const LIMITE = 110 // kB comprimidos de código y estilos
const archivos = readdirSync('dist/assets').filter((a) => /^(index|Mapa)-.*\.(js|css)$/.test(a))
const total = archivos.reduce((s, a) => s + gzipSync(readFileSync(`dist/assets/${a}`)).length, 0) / 1000
console.log(`Carga inicial: ${total.toFixed(1)} kB comprimidos (límite ${LIMITE})`)
if (archivos.length < 4 || total > LIMITE) process.exit(1)
