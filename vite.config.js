import { availableParallelism } from 'node:os'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { gzipSync } from 'node:zlib'
import { packHeights } from './src/heightPacking.js'

// The one place a build names its campus. src/place.js names it for the page.
const site = 'data/princeton/'
const survey = JSON.parse(readFileSync('public/' + site + 'relief.json', 'utf8'))
export default {
  base: './',
  // The address of the room server, or nothing for a solo build. Naming it
  // here lets a solo build drop the room code entirely.
  define: { 'import.meta.env.VITE_ROOMS_URL': JSON.stringify(process.env.VITE_ROOMS_URL ?? '') },
  test: { include: ['tests/*.test.js'], maxWorkers: Math.min(2, availableParallelism()) },
  plugins: [
    {
      name: 'campus-heights',
      apply: 'build',
      generateBundle() {
        const file = readFileSync('public/' + site + 'relief.bin')
        const data = new Int16Array(file.buffer, file.byteOffset, file.length / 2)
        this.emitFile({
          type: 'asset',
          fileName: site + 'heights.packed',
          source: gzipSync(packHeights(data, survey.width), { level: 9 }),
        })
      },
    },
    {
      name: 'offline-campus',
      apply: 'build',
      enforce: 'post',
      generateBundle: {
        // Hash the final chunks, after Vite replaces dynamic-import preload markers.
        order: 'post',
        handler(_, bundle) {
          // Version the entire playable snapshot, including un-hashed survey data.
          const worker = readFileSync('src/offline-worker.js', 'utf8')
          const files = [
            'app.webmanifest',
            'campus-192.png',
            'campus-512.png',
            'campus-maskable.png',
            site + 'campus.json',
            site + 'terrain.json',
            site + 'relief.bin',
            'data/stars.json',
            ...Object.keys(bundle),
          ].sort()
          const hash = createHash('sha256').update(worker)
          const integrity = {}
          for (const path of files) {
            const asset = bundle[path]
            const bytes = asset ? (asset.code ?? asset.source) : readFileSync('public/' + path)
            hash.update(path).update(bytes)
            // Hosts may rewrite the HTML. The worker checks its release stamp.
            if (path !== 'index.html')
              integrity[path] = 'sha256-' + createHash('sha256').update(bytes).digest('base64')
          }
          const revision = hash.digest('hex').slice(0, 20)
          // Keep the document, its early fetches and the matching campus data
          // attached to the same release, including on an offline recovery tab.
          const entry = bundle['index.html']
          entry.source = entry.source
            .toString()
            .replace('<html ', '<html data-release="' + revision + '" ')
            .replaceAll('?v=princeton1', '?v=' + revision)
          this.emitFile({
            type: 'asset',
            fileName: 'sw.js',
            source: `const revision = "${revision}", files = ${JSON.stringify(files)}, integrity = ${JSON.stringify(integrity)}, site = "${site}", surveyBytes = ${survey.width * survey.height * 2}\n${worker}`,
          })
        },
      },
    },
  ],
}
