import { defineConfig } from 'vite'

export default defineConfig(({ command }) => ({
  // En GitHub Pages el sitio vive en /<repositorio>/.
  base: process.env.BASE_PATH || '/',
  worker: { format: 'es' as const },
  oxc: { jsx: { runtime: 'automatic' as const, importSource: 'preact' } },
  build: {
    target: 'es2023',
    // Las hojas de calles se piden de a una: ninguna viaja dentro del código.
    assetsInlineLimit: (archivo: string) => (archivo.endsWith('.bin') ? false : undefined),
  },
  optimizeDeps: { exclude: ['highs'] },
  // La política de seguridad bloquea los scripts que Vite inserta al desarrollar.
  plugins: command === 'serve'
    ? [{ name: 'sin-csp', transformIndexHtml: { order: 'pre' as const, handler: (h: string) => h.replace(/<meta http-equiv="Content-Security-Policy".*?\/>/, '') }, apply: 'serve' as const }]
    : [],
}))
