import AxeBuilder from '@axe-core/playwright'
import { expect, test as prueba, type Page } from '@playwright/test'

// Sin red externa, y cualquier error de la página hace fallar la prueba.
const test = prueba.extend<{ vigilar: void }>({
  vigilar: [
    async ({ page }, usar) => {
      const errores: string[] = []
      page.on('pageerror', (e) => errores.push(e.message))
      page.on('console', (m) => m.type() === 'error' && errores.push(m.text()))
      await usar()
      expect(errores).toEqual([])
    },
    { auto: true },
  ],
})

const ganancia = (page: Page) => page.locator('.letrero-cifra')
const lienzo = (page: Page) => page.locator('.mapa-lienzo')

test('muestra el plan de ejemplo sin cargar el optimizador @movil', async ({ page }) => {
  const pedidos: string[] = []
  page.on('request', (r) => pedidos.push(r.url()))
  await page.goto('/')
  await expect(ganancia(page)).toContainText('$1.218 M')
  await expect(lienzo(page)).toBeVisible()
  expect(pedidos.filter((u) => u.endsWith('.wasm'))).toEqual([])
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
})

test('editar un dato recalcula, se guarda y se puede deshacer', async ({ page }) => {
  await page.goto('/#/datos')
  await page.getByRole('button', { name: /Supermercados/ }).click()
  const pedido = page.getByLabel('Pedido de Súper Norte Bogotá')
  await pedido.fill('-4')
  await pedido.press('Enter')
  await expect(page.getByText('Debe ser 0 o más.')).toBeVisible()
  await pedido.fill('38,5')
  await pedido.press('Enter')
  await page.getByRole('link', { name: 'Plan', exact: true }).click()
  await expect(ganancia(page)).not.toContainText('$1.218 M', { timeout: 15_000 })
  const nueva = await ganancia(page).innerText()
  await expect(page.locator('.letrero')).toHaveAttribute('aria-busy', 'false')
  await page.reload()
  await expect(ganancia(page)).toHaveText(nueva.replace(/\s+/g, ' '), { useInnerText: true })
  await page.goto('/#/datos')
  await page.getByRole('button', { name: /Supermercados/ }).click()
  await expect(pedido).toHaveValue('38,5')
  await pedido.fill('20')
  await pedido.press('Enter')
  await page.getByRole('button', { name: 'Deshacer' }).first().click()
  await expect(pedido).toHaveValue('38,5')
})

test('se agrega un lugar tocando el mapa y se elimina', async ({ page }) => {
  await page.goto('/#/datos')
  await page.getByRole('button', { name: /Acopios/ }).click()
  await page.getByRole('button', { name: 'Agregar acopio' }).click()
  await expect(page.getByText('Toca el mapa donde está el acopio.')).toBeVisible()
  await lienzo(page).click({ position: { x: 420, y: 420 } })
  await expect(page.getByRole('heading', { name: 'Acopio nuevo 11' })).toBeVisible()
  await page.locator('.inspector').getByRole('button', { name: 'Eliminar' }).click()
  await page.getByRole('button', { name: 'Sí, eliminar' }).click()
  await expect(page.getByText('Acopio nuevo 11 se eliminó.')).toBeVisible()
})

test('cerrar una ruta en uso cambia el plan', async ({ page }) => {
  await page.goto('/')
  await page.locator('.ocupacion button').first().click()
  await page.locator('.envios button').first().click()
  await page.getByLabel('Vía cerrada').check()
  await expect(page.getByText('Esta ruta no se usa en el plan.')).toBeVisible({ timeout: 15_000 })
  await page.getByRole('button', { name: 'Volver a los valores automáticos' }).click()
  await expect(page.getByLabel('Vía cerrada')).not.toBeChecked()
})

test('un escenario nuevo se compara con el plan actual @movil', async ({ page }) => {
  await page.goto('/#/escenarios')
  await expect(page.getByText('Calculando…')).toHaveCount(0, { timeout: 25_000 })
  await expect(page.locator('.tarjetas li').first()).toContainText('−$')
  await page.getByRole('button', { name: 'Crear escenario' }).click()
  const precio = page.getByLabel('Precio de venta')
  await precio.focus()
  for (let i = 0; i < 5; i++) await precio.press('ArrowLeft')
  await expect(page.locator('.impacto')).toContainText('La ganancia baja', { timeout: 15_000 })
})

test('planea una semana y guarda producto para el domingo', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Una semana' }).click()
  await expect(page.getByText('Plan de 7 días')).toBeVisible({ timeout: 25_000 })
  await expect(page.getByText('Sábado en la noche')).toBeVisible()
  await page.getByRole('button', { name: 'Domingo' }).click()
  await expect(page.getByRole('button', { name: 'Domingo' })).toHaveAttribute('aria-pressed', 'true')
})

test('el análisis termina completo', async ({ page }) => {
  await page.goto('/#/analisis')
  await expect(page.locator('.bloque')).toHaveCount(6)
  await expect(page.locator('.espera')).toHaveCount(0, { timeout: 40_000 })
  await expect(page.locator('.bloque .error')).toHaveCount(0)
})

test('un enlace compartido pregunta antes de reemplazar', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.goto('/#/datos')
  const cosecha = page.getByLabel('Cosecha de Estación Girardot')
  await cosecha.fill('77')
  await cosecha.press('Enter')
  await page.getByRole('button', { name: 'Copiar enlace para compartir' }).click()
  await expect(page.getByText('Enlace copiado')).toBeVisible()
  const url = await page.evaluate(() => navigator.clipboard.readText())
  await page.evaluate(() => { localStorage.clear() })
  const otra = await context.newPage()
  await otra.goto(url)
  await otra.getByRole('button', { name: 'Abrir la red' }).click()
  await otra.goto('/#/datos')
  await expect(otra.getByLabel('Cosecha de Estación Girardot')).toHaveValue('77')
})

test('un archivo con errores no cambia nada', async ({ page }) => {
  await page.goto('/#/datos')
  await page.locator('input[type=file]').setInputFiles({
    name: 'malo.csv', mimeType: 'text/csv', buffer: Buffer.from('id,tipo,nombre,lat,lng\nE1,barco,X,4,-73'),
  })
  await expect(page.getByText('No se importó nada.')).toBeVisible()
  await expect(page.getByText('Fila 2. E1: el tipo debe ser')).toBeVisible()
})

test('mide distancias por carretera', async ({ page }) => {
  await page.route('https://router.project-osrm.org/**', (r) => {
    const q = new URL(r.request().url()).searchParams
    const [n, m] = ['sources', 'destinations'].map((k) => q.get(k)!.split(';').length)
    return r.fulfill({ json: { code: 'Ok', distances: Array.from({ length: n }, () => Array(m).fill(50_000)) } })
  })
  await page.goto('/#/datos')
  await page.getByRole('button', { name: 'Rutas' }).click()
  await page.getByRole('button', { name: 'Medir por carretera' }).click()
  await expect(page.getByText('310 distancias medidas por carretera.')).toBeVisible()
  await page.getByRole('button', { name: 'Volver a estimar' }).click()
  await expect(page.getByText('Se estiman como la línea recta')).toBeVisible()
})

for (const tema of ['light', 'dark'] as const) {
  test(`accesibilidad en tema ${tema}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: tema, reducedMotion: 'reduce' })
    for (const v of ['plan', 'escenarios', 'analisis', 'datos', 'modelo', 'informe']) {
      await page.goto(`/#/${v}`)
      await expect(page.locator('main h1, main h2').first()).toBeVisible({ timeout: 15_000 })
      await expect(page.getByText('Calculando…')).toHaveCount(0, { timeout: 40_000 })
      const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze()
      expect(r.violations.map((x) => `${v}: ${x.id} ${x.nodes.slice(0, 3).map((n) => n.target + ' ' + (n.any[0]?.message ?? '')).join(' | ')}`)).toEqual([])
    }
  })
}

prueba.describe('sin conexión', () => {
  prueba.use({ serviceWorkers: 'allow' })
  prueba('abre todas las vistas tras una sola visita', async ({ page, context }) => {
    await page.goto('/')
    await expect.poll(() => page.evaluate(async () => {
      const urls = (await (await caches.open('ruta-acuicola-v1')).keys()).map((r) => r.url)
      return ['index-', 'Mapa-', 'Informe-', 'Datos-'].every((n) => urls.some((u) => u.includes(n))) && urls.includes(location.origin + '/')
    }), { timeout: 15_000 }).toBe(true)
    await page.waitForLoadState('networkidle')
    await context.setOffline(true)
    await page.reload()
    await expect(ganancia(page)).toContainText('$1.218 M')
    await page.getByRole('link', { name: 'Datos', exact: true }).first().click()
    await expect(page.getByRole('heading', { name: 'Datos de la red' })).toBeVisible()
  })
})
