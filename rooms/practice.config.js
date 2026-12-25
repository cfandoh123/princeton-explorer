import rooms from './playwright.config.js'

// These cases create fresh worlds and delete them before finishing.
// Require an explicitly started gateway, never fall back to local storage.
export default {
  ...rooms,
  globalSetup: './checkPractice.js',
  testMatch: [
    'buddies.spec.js',
    'teleport.spec.js',
    'protocol.spec.js',
    'world.spec.js',
    'impacts.spec.js',
    'convergence.spec.js',
    'objects.spec.js',
  ],
  use: { ...rooms.use, baseURL: 'http://127.0.0.1:4202', trace: 'off' },
  outputDir: '../.cache/rooms/practice-results',
  webServer: undefined,
}
