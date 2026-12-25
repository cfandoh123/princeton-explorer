// A long run of a full room on this computer. Start the room server with
// npm run rooms, then: node scripts/room-soak.mjs [seconds]
// Eight visitors wander for half an hour by default, dropping and
// returning, and must end with one picture of the room. No drawing.
import { chromium } from 'playwright'
import { crowd } from '../rooms/crowd.js'
import { protocol } from '../src/together/protocol.js'

const seconds = Number(process.argv[2] ?? 1800)
if (!Number.isSafeInteger(seconds) || seconds < 10) throw Error('Give at least ten seconds')
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH })
let result
try {
  const page = await browser.newPage({ serviceWorkers: 'block' })
  await page.goto('http://127.0.0.1:4201/sw.js')
  await page.exposeFunction('crowdReport', (data) => console.log(JSON.stringify(data)))
  result = await page.evaluate(crowd, { version: protocol, seconds })
} finally {
  await browser.close()
}
console.log(JSON.stringify(result))
const sound =
  result.members.every((n) => n === 8) &&
  result.missing === 0 &&
  result.worst < 0.011 &&
  result.revisions === 1 &&
  result.gaps === 0 &&
  result.deleted === 8
if (!sound) throw Error('The room drifted apart')
console.log('Room held together for ' + result.seconds + ' seconds')
