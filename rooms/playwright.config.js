import { defineConfig } from '@playwright/test'
import standard from '../playwright.config.js'
export default defineConfig({
  ...standard,
  testDir: '.',
  outputDir: '../.cache/rooms/test-results',
  timeout: 180000,
  use: { ...standard.use, baseURL: 'http://127.0.0.1:4201', serviceWorkers: 'block' },
  webServer: {
    cwd: new URL('..', import.meta.url).pathname,
    command: 'npm run rooms',
    url: 'http://127.0.0.1:4201/',
    reuseExistingServer: process.env.USE_LOCAL_ROOMS === '1',
  },
})
