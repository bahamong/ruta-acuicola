import { defineConfig, devices } from '@playwright/test'

const URL = 'http://localhost:4173'

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  reporter: 'list',
  use: { baseURL: URL, colorScheme: 'light', serviceWorkers: 'block' },
  projects: [
    { name: 'escritorio', use: { ...devices['Desktop Chrome'] } },
    { name: 'movil', use: { ...devices['Pixel 7'] }, grep: /@movil/ },
  ],
  // Requiere haber compilado antes con `npm run build`.
  webServer: { command: 'npm run preview -- --port 4173 --strictPort', url: URL, reuseExistingServer: !process.env.CI },
})
