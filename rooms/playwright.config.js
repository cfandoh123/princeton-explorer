import { defineConfig } from '@playwright/test'
import { fileURLToPath } from 'node:url'
import standard from '../playwright.config.js'

// Browser tests for private rooms. They build the game with rooms on and
// run it beside the room server on this computer. Set USE_LOCAL_ROOMS=1 to
// use a server that npm run rooms has already started.
export default defineConfig({
  ...standard,
  testDir: '.',
  outputDir: '../.cache/rooms/test-results',
  timeout: 600000,
  use: { ...standard.use, baseURL: 'http://127.0.0.1:4201', serviceWorkers: 'block', actionTimeout: 30000 },
  webServer: {
    cwd: fileURLToPath(new URL('..', import.meta.url)),
    command: 'npm run rooms',
    url: 'http://127.0.0.1:4201/',
    timeout: 300000,
    reuseExistingServer: process.env.USE_LOCAL_ROOMS === '1',
  },
})
