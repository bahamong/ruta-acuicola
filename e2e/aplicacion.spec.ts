import AxeBuilder from '@axe-core/playwright'
import { expect, test as prueba, type Page } from '@playwright/test'
import { readFileSync } from 'node:fs'

const vieja = JSON.parse(readFileSync('pruebas/red-pequena.json', 'utf8')) as unknown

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
const zona = (page: Page) => page.locator('.zona-boton')

// El recorrido de bienvenida se prueba aparte.
test.beforeEach(async ({ page }, info) => {
  // Un mapa de calles vacío: las pruebas no dependen de un servicio de fuera.
  await page.route('https://tiles.openfreemap.org/**', (r) =>
    r.request().url().endsWith('/planet')
      ? r.fulfill({ json: { tilejson: '3.0.0', tiles: ['https://tiles.openfreemap.org/t/{z}/{x}/{y}.pbf'], minzoom: 0, maxzoom: 14 } })
      : r.fulfill({ body: '', contentType: 'application/x-protobuf' }))
  if (!info.title.includes('recorrido')) await page.addInitScript(() => localStorage.setItem('ruta-acuicola-recorrido', 'visto'))
})
/** Abre un departamento: es más rápido de calcular que el país. */
async function abrirHuila(page: Page, vista = 'plan') {
  await page.goto('/')
  await zona(page).click()
  await page.getByRole('button', { name: 'Huila', exact: true }).click()
  await page.getByRole('button', { name: 'Abrir Huila' }).click()
  await expect(zona(page)).toContainText('Huila')
  await expect(ganancia(page)).toBeVisible({ timeout: 15_000 })
  if (vista !== 'plan') await page.evaluate((v) => { location.hash = `/${v}` }, vista)
}

test('muestra el plan de Colombia sin cargar el optimizador @movil', async ({ page }) => {
  const pedidos: string[] = []
  page.on('request', (r) => pedidos.push(r.url()))
  await page.goto('/')
  await expect(ganancia(page)).toContainText('$1.215 M')
  await expect(page.locator('.letrero')).toContainText('1.122 mercados')
  await expect(lienzo(page)).toBeVisible()
  expect(pedidos.filter((u) => u.endsWith('.wasm'))).toEqual([])
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
})

test('el recorrido se muestra una sola vez @movil', async ({ page }) => {
  await page.goto('/')
  for (let i = 0; i < 3; i++) await page.getByRole('button', { name: 'Siguiente' }).click()
  await page.locator('.recorrido .principal').click()
  await expect(page.locator('.recorrido')).toHaveCount(0)
  await page.reload()
  await expect(ganancia(page)).toBeVisible()
  await expect(page.locator('.recorrido')).toHaveCount(0)
})

test('el buscador encuentra un pueblo y abre su municipio @movil', async ({ page }) => {
  await page.goto('/')
  await expect(ganancia(page)).toBeVisible()
  await page.keyboard.press('Control+k')
  await page.getByRole('combobox').fill('villa de leyva')
  await page.getByRole('option', { name: /El Roble/ }).click()
  await expect(zona(page)).toContainText('Villa de Leyva')
  await expect(page.getByRole('heading', { name: 'El Roble' })).toBeVisible()
})

test('editar un dato recalcula, se guarda y se puede deshacer', async ({ page }) => {
  await abrirHuila(page)
  const antes = await ganancia(page).innerText()
  await page.getByRole('link', { name: 'Datos', exact: true }).click()
  await page.getByRole('button', { name: /^Mercados/ }).click()
  const pedido = page.getByLabel('Pedido de Neiva')
  const original = await pedido.inputValue()
  await pedido.fill('-4')
  await pedido.press('Enter')
  await expect(page.getByText('Debe ser 0 o más.')).toBeVisible()
  await pedido.fill('12,5')
  await pedido.press('Enter')
  await expect(page.getByRole('row', { name: /Neiva/ })).toContainText('Tuyo')
  await page.getByRole('link', { name: 'Plan', exact: true }).click()
  await expect(ganancia(page)).not.toHaveText(antes.replace(/\s+/g, ' '), { useInnerText: true, timeout: 15_000 })
  await page.reload()
  await expect(zona(page)).toContainText('Huila')
  await page.getByRole('link', { name: 'Datos', exact: true }).click()
  await page.getByRole('button', { name: /^Mercados/ }).click()
  await expect(pedido).toHaveValue('12,5')
  await pedido.fill('20')
  await pedido.press('Enter')
  await page.getByRole('button', { name: 'Deshacer' }).first().click()
  await expect(pedido).toHaveValue('12,5')
  await page.getByRole('button', { name: 'Volver a los datos reales' }).click()
  await expect(pedido).toHaveValue(original)
})

test('recargar justo después de editar no pierde el cambio', async ({ page }) => {
  await abrirHuila(page, 'datos')
  await page.getByRole('button', { name: /^Mercados/ }).click()
  const pedido = page.getByLabel('Pedido de Neiva')
  for (const v of ['12,5', '13,5', '14,5']) {
    await pedido.fill(v)
    // Se recarga en el mismo instante en que se confirma.
    await Promise.all([page.waitForEvent('load'), pedido.evaluate((x: HTMLInputElement) => { x.blur(); setTimeout(() => location.reload(), 20) })])
    await page.getByRole('button', { name: /^Mercados/ }).click()
    await expect(pedido).toHaveValue(v)
  }
})

test('se agrega un lugar tocando el mapa y se elimina', async ({ page }) => {
  await abrirHuila(page, 'datos')
  await page.getByRole('button', { name: /^Acopios/ }).click()
  await page.getByRole('button', { name: 'Agregar acopio' }).click()
  await expect(page.getByText('Toca el mapa donde está el acopio.')).toBeVisible()
  await lienzo(page).click({ position: { x: 420, y: 420 } })
  const titulo = page.getByRole('heading', { name: /Acopio nuevo/ })
  await expect(titulo).toBeVisible()
  await page.locator('.inspector').getByRole('button', { name: 'Eliminar' }).click()
  await page.getByRole('button', { name: 'Sí, eliminar' }).click()
  await expect(titulo).toHaveCount(0)
})

test('un municipio se mide y se dibuja por sus calles @movil', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('ruta-acuicola-abierta', 'zona:41001'))
  const calles = page.waitForResponse((r) => /\/assets\/\d+_\d+_\d+-.*\.bin$/.test(r.url()))
  const base = page.waitForRequest(/tiles\.openfreemap\.org\/t\//)
  await page.goto('/')
  expect((await calles).ok()).toBe(true)
  await base
  await expect(ganancia(page)).toBeVisible({ timeout: 20_000 })
  await expect(page.locator('.leaflet-gl-layer canvas')).toHaveCount(1)
  // La casilla lo quita, y la próxima visita lo recuerda.
  await page.getByLabel('Calles').uncheck()
  await expect(page.locator('.leaflet-gl-layer')).toHaveCount(0)
  await page.reload()
  await expect(page.getByLabel('Calles')).not.toBeChecked()
})

test('sin las calles el municipio se calcula igual', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('ruta-acuicola-abierta', 'zona:41001'))
  await page.route(/\.bin$/, (r) => r.fulfill({ status: 200, body: 'dañado' }))
  await page.goto('/')
  await expect(ganancia(page)).toBeVisible({ timeout: 20_000 })
})

test.describe('ubicación', () => {
  test.use({ geolocation: { latitude: 4.6486, longitude: -74.0997, accuracy: 30 } })
  test('el botón lleva a donde está la persona @movil', async ({ page, context }) => {
    await context.grantPermissions(['geolocation'])
    await page.goto('/')
    const boton = page.getByRole('button', { name: 'Ir a mi ubicación' })
    await boton.click()
    await expect(boton).toHaveAttribute('aria-pressed', 'true')
    const punto = page.locator('.aqui')
    // Queda en el centro del mapa y muy cerca.
    await expect.poll(async () => {
      const [m, p] = [await lienzo(page).boundingBox(), await punto.boundingBox()]
      return Math.hypot(p!.x + p!.width / 2 - m!.x - m!.width / 2, p!.y + p!.height / 2 - m!.y - m!.height / 2)
    }).toBeLessThan(4)
    await expect(page.locator('.aqui-halo')).toBeVisible()
  })
  test('sin permiso explica cómo activarla', async ({ page }) => {
    await page.goto('/')
    // Así responde el navegador cuando la persona dice que no.
    await page.evaluate(() => {
      navigator.geolocation.watchPosition = (_, falla) => (falla?.({ code: 1 } as GeolocationPositionError), 1)
    })
    await page.getByRole('button', { name: 'Ir a mi ubicación' }).click()
    await expect(page.getByText('Tu navegador tiene bloqueada la ubicación')).toBeVisible()
  })
})

test('cerrar una ruta en uso cambia el plan', async ({ page }) => {
  await abrirHuila(page)
  await page.locator('.ocupacion:not(.faltantes) button').first().click()
  await page.locator('.envios button').first().click()
  await page.getByLabel('Ruta cerrada').check()
  await expect(page.getByText('Esta ruta no se usa en el plan.')).toBeVisible({ timeout: 15_000 })
  await page.getByRole('button', { name: 'Volver a los valores automáticos' }).click()
  await expect(page.getByLabel('Ruta cerrada')).not.toBeChecked()
})

test('los escenarios se comparan con el plan y entre sí @movil', async ({ page }) => {
  await abrirHuila(page, 'escenarios')
  await page.getByRole('button', { name: 'Crear escenario' }).click()
  const precio = page.getByLabel('Precio de venta')
  await precio.focus()
  for (let i = 0; i < 5; i++) await precio.press('ArrowLeft')
  await expect(page.locator('.impacto')).toContainText('La ganancia baja', { timeout: 15_000 })
  await page.getByRole('button', { name: 'Todos los escenarios' }).click()
  const marcas = page.locator('.tarjetas input[type=checkbox]')
  for (const i of [0, 1, 2]) await marcas.nth(i).check()
  await page.getByRole('button', { name: /Comparar 3/ }).click()
  await expect(page.getByRole('heading', { name: 'Escenarios lado a lado' })).toBeVisible()
  await expect(page.locator('.comparacion thead th')).toHaveCount(4)
  await expect(page.locator('.comparacion-ganancia b')).toHaveCount(4, { timeout: 25_000 })
})

test('planea una semana y guarda producto para el domingo', async ({ page }) => {
  await abrirHuila(page)
  await page.getByRole('button', { name: 'Una semana' }).click()
  await expect(page.getByText('Plan de 7 días')).toBeVisible({ timeout: 25_000 })
  await page.getByRole('button', { name: 'Domingo' }).click()
  await expect(page.getByRole('button', { name: 'Domingo' })).toHaveAttribute('aria-pressed', 'true')
})

test('riesgos, inversión y emisiones terminan completos', async ({ page }) => {
  await abrirHuila(page, 'analisis')
  await expect(page.locator('.bloque')).toHaveCount(6)
  await expect(page.locator('.espera')).toHaveCount(0, { timeout: 40_000 })
  await page.getByRole('button', { name: 'Emisiones' }).click()
  await expect(page.locator('.emisiones tbody tr')).toHaveCount(8, { timeout: 20_000 })
  await page.getByRole('button', { name: 'Inversión' }).click()
  await expect(page.locator('.opciones').first()).toBeVisible({ timeout: 20_000 })
  await expect(page.locator('.bloque .error')).toHaveCount(0)
  const antes = await page.getByRole('button', { name: 'Aplicar' }).count()
  expect(antes).toBeGreaterThan(2)
})

test('la tabla de costos lleva a la ruta', async ({ page }) => {
  await page.goto('/#/datos')
  await page.getByRole('button', { name: 'Rutas', exact: true }).click()
  await page.getByRole('button', { name: 'Kilómetros' }).click()
  await page.getByLabel('Filtrar filas de la tabla de costos').fill('villavicencio')
  await page.getByRole('button', { name: /Samper Mendoza y Villavicencio: 1\d\d(,\d)? km/ }).click()
  await expect(page.locator('.inspector')).toContainText('Villavicencio')
})

test('una red guardada aparte se abre, se renombra y se elimina', async ({ page }) => {
  await abrirHuila(page)
  await zona(page).click()
  await page.getByRole('button', { name: 'Guardar una copia' }).click()
  await expect(zona(page)).toContainText(/copia/i)
  await page.reload()
  await expect(zona(page)).toContainText(/copia/i)
  await zona(page).click()
  await page.getByLabel('Red abierta').fill('Mi piscícola')
  await page.getByLabel('Red abierta').press('Enter')
  await expect(zona(page)).toContainText('Mi piscícola')
  await page.getByRole('button', { name: 'Toda Colombia' }).click()
  await expect(ganancia(page)).toContainText('$1.215 M')
  await zona(page).click()
  await page.getByRole('button', { name: 'Eliminar Mi piscícola' }).click()
  await page.getByRole('button', { name: 'Sí, eliminar' }).click()
  await expect(page.getByRole('button', { name: /Mi piscícola/ })).toHaveCount(0)
})

test('un enlace compartido lleva los cambios', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await abrirHuila(page, 'datos')
  const cosecha = page.getByLabel('Cosecha de Granjas de Campoalegre')
  await cosecha.fill('77')
  await cosecha.press('Enter')
  await page.getByRole('button', { name: 'Copiar enlace para compartir' }).click()
  await expect(page.getByText('Enlace copiado')).toBeVisible()
  const url = await page.evaluate(() => navigator.clipboard.readText())
  expect(url.length).toBeLessThan(1500)
  const otra = await context.newPage()
  await otra.goto(url)
  await otra.getByRole('button', { name: 'Abrir la red' }).click()
  await otra.getByRole('link', { name: 'Datos', exact: true }).click()
  await expect(otra.getByLabel('Cosecha de Granjas de Campoalegre')).toHaveValue('77')
})

test('un archivo con errores no cambia nada', async ({ page }) => {
  await page.goto('/#/datos')
  await page.locator('input[type=file]').setInputFiles({
    name: 'malo.csv', mimeType: 'text/csv', buffer: Buffer.from('id,tipo,nombre,lat,lng\nE1,barco,X,4,-73'),
  })
  await expect(page.getByText('No se importó nada.')).toBeVisible()
  await expect(page.getByText('Fila 2. E1: el tipo debe ser')).toBeVisible()
})

test('los datos de la versión anterior se conservan', async ({ page }) => {
  await page.addInitScript((red) => {
    if (!sessionStorage.getItem('puesto')) localStorage.setItem('ruta-acuicola-1', JSON.stringify({ red, escenarios: [] }))
    sessionStorage.setItem('puesto', '1')
  }, vieja)
  await page.goto('/')
  await expect(zona(page)).toContainText('Mi red anterior')
  await expect(ganancia(page)).toBeVisible({ timeout: 20_000 })
})

for (const tema of ['light', 'dark'] as const) {
  test(`accesibilidad en tema ${tema}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: tema, reducedMotion: 'reduce' })
    await abrirHuila(page)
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
    await page.addInitScript(() => localStorage.setItem('ruta-acuicola-recorrido', 'visto'))
    await page.goto('/')
    await expect.poll(() => page.evaluate(async () => {
      const urls = (await (await caches.open('ruta-acuicola-v3')).keys()).map((r) => r.url)
      return ['index-', 'Mapa-', 'Informe-', 'Datos-'].every((n) => urls.some((u) => u.includes(n))) && urls.includes(location.origin + '/')
    }), { timeout: 15_000 }).toBe(true)
    await page.waitForLoadState('networkidle')
    await context.setOffline(true)
    await page.reload()
    await expect(ganancia(page)).toContainText('$1.215 M')
    await page.getByRole('link', { name: 'Datos', exact: true }).first().click()
    await expect(page.getByRole('heading', { name: 'Datos de la red' })).toBeVisible()
  })
})
