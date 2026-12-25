// Local Wrangler only. One blank tab simulates eight participants. No rendering.
import { chromium } from 'playwright'
import { protocol } from '../src/together/protocol.js'
const seconds = Number(process.argv[2] ?? 1800)
if (!Number.isSafeInteger(seconds) || seconds < 10) throw Error('Specify at least ten seconds')
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH })
try {
  const page = await browser.newPage({ serviceWorkers: 'block' })
  const port = Number(process.env.SOAK_PORT || 4201)
  if (![4201, 4203, 4204].includes(port)) throw Error('Use a local test server')
  await page.goto('http://127.0.0.1:' + port + '/')
  await page.exposeFunction('sample', (data) => console.log(JSON.stringify(data)))
  const stats = await page.evaluate(
    async ({ seconds, protocol }) => {
      if (location.hostname !== '127.0.0.1') throw Error('Expected local Wrangler')
      const room = 'ws://' + location.host + '/_room/' + crypto.randomUUID(),
        key = crypto.randomUUID()
      const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
      async function until(fn, step) {
        const deadline = performance.now() + 15000
        while (!fn()) {
          if (performance.now() > deadline) throw Error('Timeout at ' + step)
          await sleep(20)
        }
      }
      let commands = 0,
        returns = 0,
        errors = 0,
        drift = 0,
        received = 0,
        sent = 0
      const users = []
      async function open(i) {
        const prev = users[i]
        const ws = new WebSocket(room, [
          protocol,
          prev ? 'return' : i ? 'join' : 'create',
          key,
          ...(prev ? [prev.token] : []),
        ])
        const c = { ws, seq: prev?.seq ?? 0, snapshots: 0 }
        users[i] = c
        c.send = (obj) => {
          const raw = JSON.stringify(obj)
          sent += raw.length
          ws.send(raw)
        }
        ws.onmessage = (e) => {
          received += e.data.length
          const m = JSON.parse(e.data)
          if (m.type === 'joined') {
            c.id = m.id
            c.token = m.token
            if (m.moveFrames) ws.send('move-frames')
          }
          if (m.type === 'state') {
            c.state = m
            c.snapshots++
          }
          if (m.type === 'world') {
            if (!c.state || c.state.revision + 1 !== m.revision) errors++
            c.state.revision = m.revision
          }
        }
        ws.onclose = (e) => {
          c.closed = e.code
        }
        ws.onerror = () => errors++
        await until(() => c.id && c.state, 'admission')
        if (prev && prev.id !== c.id) throw Error('Identity changed')
      }
      try {
        for (let i = 0; i < 8; i++) await open(i)
        const start = performance.now()
        let sampleAt = 0,
          dropAt = 6500,
          frame = 0
        while (performance.now() - start < seconds * 1000) {
          const now = performance.now(),
            elapsed = now - start
          const z = Math.round(1400 * Math.sin(frame++ / 60)) / 100
          users.forEach((c, i) => {
            c.send({
              type: 'move',
              seq: ++c.seq,
              pose: { x: 5 * i - 20, z, mode: 1, y: 90, yaw: 0, pitch: 0, room: '' },
            })
            commands++
            if (frame % 80 === 0) c.ws.send('ping')
          })
          if (elapsed >= dropAt) {
            const slot = Math.floor(Math.random() * users.length)
            const c = users[slot]
            c.ws.close(4010)
            await until(() => c.closed, 'disconnect')
            await sleep(100 + Math.random() * 800)
            await open(slot)
            returns++
            dropAt = elapsed + 12000 + Math.random() * 16000
          }
          const last = elapsed >= seconds * 1000 - 1100
          if (elapsed >= sampleAt || last) {
            await sleep(250)
            const counts = users.map((c) => c.snapshots)
            users.forEach((c) => c.send({ type: 'resync' }))
            await until(() => users.every((c, i) => c.snapshots > counts[i]), 'snapshot')
            const expected = users[0].state
            const failures = []
            for (const c of users) {
              const s = c.state
              if (
                s.players.length !== 8 ||
                new Set(s.players.map((p) => p.id)).size !== 8 ||
                s.players.some(
                  (p) => p.away || !users.some((u) => u.id === p.id) || p.pose?.z !== z,
                ) ||
                s.carts.some((cart) => cart.driver || cart.passenger) ||
                s.revision !== expected.revision
              ) {
                errors++
                failures.push({
                  count: s.players.length,
                  away: s.players.filter((p) => p.away).length,
                  stuck: s.carts.some((cart) => cart.driver || cart.passenger),
                  delta: s.revision - expected.revision,
                  stale: s.players.filter((p) => p.pose?.z !== z).map((p) => p.pose?.z - z),
                })
              }
              drift = Math.max(drift, Math.abs(s.now - expected.now))
            }
            await window.sample({
              seconds: Math.round(elapsed / 1000),
              returns,
              commands,
              errors,
              drift,
              heap: performance.memory?.usedJSHeapSize,
              received,
              sent,
              failures,
            })
            sampleAt = elapsed + 30000
            if (last) {
              await sleep(Math.max(0, seconds * 1000 - (performance.now() - start)))
              break
            }
          }
          await sleep(Math.max(0, 100 - (performance.now() - now)))
        }
        return {
          elapsed: (performance.now() - start) / 1000,
          commands,
          returns,
          drift,
          errors,
          received,
          sent,
        }
      } finally {
        if (users[0]?.ws.readyState === 1) {
          users[0].send({ type: 'delete' })
          await until(() => users.every((c) => c.closed === 4004), 'owner cleanup')
        }
      }
    },
    { seconds, protocol },
  )
  console.log(JSON.stringify(stats))
  if (stats.errors || stats.drift > 1000 || !stats.returns) process.exitCode = 1
} finally {
  await browser.close()
}
