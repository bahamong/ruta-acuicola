// Calcula el plan de la red nacional y lo guarda para que la primera visita no
// tenga que esperar al optimizador. Repetir si cambian el modelo o los datos:
//   npm run plan
import { readFileSync, writeFileSync } from 'node:fs'
import iniciarHighs from 'highs'
import { createServer } from 'vite'

const vite = await createServer({ configFile: false, server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' })
const cargar = (m) => vite.ssrLoadModule(`/src/motor/${m}.ts`)
const [{ mejorPlan }, { abrirCatalogo, construirRed }, { instalarVias }] = await Promise.all(['resolver', 'catalogo', 'vias'].map(cargar))
const leer = (f) => JSON.parse(readFileSync(`src/datos/nacional/${f}.json`, 'utf8'))
const pais = abrirCatalogo(leer('catalogo'))
instalarVias(pais.mun, leer('vias'))
const red = construirRed(pais, { tipo: 'pais' })
const plan = mejorPlan(await iniciarHighs(), red)
const lugar = new Map(red.nodos.map((n, i) => [n.id, i]))
const envios = plan.envios.map((e) => [...e.ruta.split('>').map((id) => lugar.get(id)), +e.sale.toFixed(5)])
writeFileSync('src/datos/nacional/plan.json', JSON.stringify({ envios, cota: Math.round(plan.cota), margen: Math.round(plan.margen), segundos: +plan.segundos.toFixed(1) }))
await vite.close()
console.log(`Ganancia: ${Math.round(plan.cuentas.ganancia)} COP al día con ${envios.length} envíos, en ${plan.segundos.toFixed(1)} s`)
