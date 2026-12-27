// Calcula el plan de la red de ejemplo y lo guarda para que la primera visita
// no tenga que esperar al optimizador. Repetir si cambian el modelo o el ejemplo:
//   node scripts/plan-ejemplo.mjs
import { writeFileSync } from 'node:fs'
import iniciarHighs from 'highs'
import { createServer } from 'vite'

const vite = await createServer({ configFile: false, server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' })
const { mejorPlan } = await vite.ssrLoadModule('/src/motor/resolver.ts')
const { default: red } = await vite.ssrLoadModule('/src/datos/ejemplo.json')
const plan = mejorPlan(await iniciarHighs(), red, 25)
const redondear = (_, v) => (typeof v === 'number' ? +v.toFixed(4) : v)
writeFileSync('src/datos/plan-ejemplo.json', JSON.stringify(plan, redondear) + '\n')
await vite.close()
console.log(`Ganancia: ${Math.round(plan.cuentas.ganancia)} COP en ${plan.segundos.toFixed(2)} s`)
