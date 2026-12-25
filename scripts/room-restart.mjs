// Destructive only to its own disposable local Wrangler child and test database.
import { spawn } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { once } from 'node:events'
import { setTimeout as wait } from 'node:timers/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright'
import { protocol } from '../src/together/protocol.js'
if (process.platform === 'win32') throw Error('This test uses POSIX process groups')
const base = 'http://127.0.0.1:4205/'
const responds = async () =>
  fetch(base + 'sw.js', { signal: AbortSignal.timeout(1500) }).then(
    () => true,
    () => false,
  )
if (await responds()) throw Error('Reserve loopback port 4205 for this test')
const db = await mkdtemp(join(tmpdir(), 'campus-restart-'))
let server, browser
async function start() {
  server = spawn(
    'npx',
    [
      '--yes',
      'wrangler@4.176.0',
      'dev',
      '--local',
      '--ip',
      '127.0.0.1',
      '--port',
      '4205',
      '--inspector-port',
      '0',
      '--persist-to',
      db,
      '--show-interactive-dev-session=false',
    ],
    {
      cwd: 'rooms',
      stdio: 'ignore',
      detached: true,
      env: {
        ...process.env,
        WRANGLER_SEND_METRICS: 'false',
        X_LOCAL_OBSERVABILITY: 'false',
        X_LOCAL_EXPLORER: 'false',
      },
    },
  )
  const end = Date.now() + 60000
  while (!(await responds())) {
    if (server.exitCode !== null || Date.now() > end) throw Error('Local Wrangler did not start')
    await wait(200)
  }
}
async function stop() {
  if (!server || server.exitCode !== null || server.signalCode !== null) return
  const closed = once(server, 'exit')
  process.kill(-server.pid, 'SIGTERM')
  await closed
  server = null
  for (let i = 0; i < 25 && (await responds()); i++) await wait(100)
  if (await responds()) throw Error('Test server still running')
}
try {
  await start()
  browser = await chromium.launch({ executablePath: process.env.CHROME_PATH })
  const page = await browser.newPage({ serviceWorkers: 'block' })
  await page.goto(base + 'sw.js')
  await page.evaluate(async (version) => {
    const key = crypto.randomUUID()
    const url = 'ws://127.0.0.1:4205/_room/' + crypto.randomUUID()
    const tickets = []
    window.until = async (fn) => {
      const end = Date.now() + 15000
      while (!fn()) {
        if (Date.now() > end) throw Error('Expected transition did not arrive')
        await new Promise((r) => setTimeout(r, 25))
      }
    }
    window.visit = async (index) => {
      const previous = tickets[index]
      const ws = new WebSocket(url, [
        version,
        previous ? 'return' : index ? 'join' : 'create',
        key,
        ...(previous ? [previous.token] : []),
      ])
      const client = { send: (obj) => ws.send(JSON.stringify(obj)) }
      ws.onmessage = (e) => {
        const msg = JSON.parse(e.data)
        if (msg.type === 'joined') tickets[index] = msg
        if (msg.type === 'state') client.state = msg
      }
      ws.onclose = (e) => (client.code = e.code)
      await until(() => client.state || client.code)
      if (!client.state || (previous && previous.id !== tickets[index].id))
        throw Error('Identity lost')
      return client
    }
    window.a = await visit(0)
    window.b = await visit(1)
    for (const c of [a, b])
      c.send({
        type: 'move',
        seq: 1,
        pose: { x: 168.5, z: -113.4, y: 3, room: '', mode: 0, pitch: 0, yaw: 0 },
      })
    await new Promise((r) => setTimeout(r, 200))
    a.send({ type: 'environment', action: 'era', year: 1957 })
    a.send({ type: 'board', index: 0, seat: 'driver' })
    await until(() => b.state.carts[0].driver === 1)
    b.send({ type: 'board', index: 0, seat: 'passenger' })
    await until(() => a.state.carts[0].passenger === 2)
  }, protocol)
  await wait(350)
  await stop()
  await page.waitForFunction(() => window.a.code && window.b.code)
  await start()
  const report = await page.evaluate(async () => {
    const owner = await visit(0)
    const second = await visit(1)
    await until(() => owner.state.players.every((p) => !p.away))
    const ok = [owner, second].every(
      (c) =>
        c.state.host === 1 &&
        c.state.world.era === 1957 &&
        c.state.players.length === 2 &&
        new Set(c.state.players.map((p) => p.id)).size === 2 &&
        c.state.carts.every((cart) => !cart.driver && !cart.passenger),
    )
    owner.send({ type: 'delete' })
    await until(() => owner.code === 4004 && second.code === 4004)
    return { sameIdentities: true, stateAndSeats: ok, deleted: true }
  })
  console.log(report)
  if (!report.stateAndSeats) throw Error('Restart diverged')
} finally {
  await browser?.close()
  await stop()
  await rm(db, { recursive: true, force: true })
}
