// Check every JS chunk, including lazy imports saved by the offline installer.
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
const dir = process.argv[2] ?? 'dist'
const scripts = readdirSync(dir, { recursive: true }).filter((name) => name.endsWith('.js'))
if (!scripts.includes('sw.js')) throw Error('Missing offline installer')
for (const path of scripts) {
  if (
    /princeton-room-v\d|Create private room|\/_room\/|princeton\.privateWorld\./.test(
      readFileSync(join(dir, path), 'utf8'),
    )
  )
    throw Error('Unexpected room code in ' + path)
}
console.log('Solo check passed for ' + scripts.length + ' scripts')
