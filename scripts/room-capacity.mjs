// Run with npm run serve:rooms after npm run build:rooms. Loopback only.
// Simulate live application traffic without allocating 100 WebGL renderers.
import { chromium } from 'playwright'
import { protocol } from '../src/together/protocol.js'

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH })
try {
  const page = await browser.newPage({ serviceWorkers: 'block' })
  await page.goto('http://127.0.0.1:4201/sw.js')
  const stats = await page.evaluate(async (version) => {
    if (location.origin !== 'http://127.0.0.1:4201') throw Error('Start the local room emulator')
    const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
    async function until(check, stage) {
      const end = performance.now() + 12000
      while (!check()) {
        if (performance.now() > end) throw Error('Timeout during ' + stage)
        await sleep(20)
      }
    }
    const rooms = Array.from({ length: 13 }, (_, i) => ({
      url: 'ws://127.0.0.1:4201/_room/' + crypto.randomUUID(),
      key: crypto.randomUUID(),
      members: [],
      count: i === 12 ? 4 : 8,
    }))
    const delays = [],
      joins = [],
      sentAt = []
    let packets = 0,
      updates = 0,
      gaps = 0,
      errors = 0
    function connect(room) {
      const start = performance.now()
      const ws = new WebSocket(room.url, [
        version,
        room.members.length ? 'join' : 'create',
        room.key,
      ])
      const c = { ws, positions: new Map(), snapshots: 0 }
      room.members.push(c)
      ws.onmessage = ({ data }) => {
        const event = JSON.parse(data)
        if (event.type === 'moves' || event.type === 'move') packets++
        if (event.type === 'moves') event.moves.forEach(process)
        else process(event)
      }
      function process(m) {
        if (m.type === 'joined') {
          if (m.moveFrames) ws.send('move-frames')
          joins.push(performance.now() - start)
          c.id = m.id
        }
        if (m.type === 'state') {
          c.state = m
          c.snapshots++
        }
        if (m.type === 'world' && ++c.state.revision !== m.revision) gaps++
        if (m.type === 'move') {
          if (!c.state.players.some((p) => p.id === m.id)) errors++
          c.positions.set(m.id, m.pose.z)
          delays.push(performance.now() - sentAt[Math.round(m.pose.z * 4)])
          updates++
        }
      }
      ws.onerror = () => errors++
      ws.onclose = ({ code }) => {
        c.closed = code
      }
      return c
    }
    const clients = () => rooms.flatMap((r) => r.members)
    try {
      for (let i = 0; i < 8; i++) {
        const wave = rooms.filter((r) => r.count > i).map(connect)
        await until(() => wave.every((c) => c.id && c.state), 'admission')
      }
      const all = clients()
      await until(
        () => rooms.every((r) => r.members.every((c) => c.state.players.length === r.count)),
        'rosters',
      )
      const started = performance.now()
      const frames = 300
      for (let n = 0; n < frames; n++) {
        sentAt.push(performance.now())
        rooms.forEach((r, i) =>
          r.members.forEach((c, j) => {
            const pose = {
              x: j * 5 - 20 + i / 10,
              z: n / 4,
              mode: 1,
              y: 90,
              room: '',
              pitch: 0,
              yaw: 0,
            }
            c.ws.send(JSON.stringify({ type: 'move', seq: n + 1, pose }))
            if (n % 80 === 0) c.ws.send('ping')
          }),
        )
        await sleep(Math.max(0, 100 - (performance.now() - sentAt[n])))
      }
      const seconds = (performance.now() - started) / 1000
      const finalZ = (frames - 1) / 4
      await until(
        () =>
          rooms.every((r) =>
            r.members.every((c) =>
              r.members.every((p) => p === c || c.positions.get(p.id) === finalZ),
            ),
          ),
        'movement convergence',
      )
      for (const c of all) {
        c.before = c.snapshots
        c.ws.send('{"type":"resync"}')
      }
      await until(() => all.every((c) => c.snapshots > c.before), 'final snapshots')
      rooms.forEach((r, i) =>
        r.members.forEach((c) => {
          if (
            c.state.players.length !== r.count ||
            c.state.players.some(
              (p) =>
                p.pose?.z !== finalZ ||
                p.pose.x !== r.members.findIndex((v) => v.id === p.id) * 5 - 20 + i / 10,
            )
          )
            errors++
        }),
      )
      function latency(list) {
        list.sort((a, b) => a - b)
        return [0.5, 0.95, 0.99].map((p) => Math.round(list[Math.floor(list.length * p)]))
      }
      return {
        players: all.length,
        rooms: rooms.length,
        seconds,
        sent: all.length * frames,
        updates,
        packets,
        admissionMs: latency(joins),
        movementMs: latency(delays),
        gaps,
        errors,
        closed: all.filter((c) => c.closed).length,
      }
    } finally {
      for (const r of rooms) {
        const first = r.members[0]
        if (first?.ws.readyState === WebSocket.OPEN) first.ws.send('{"type":"delete"}')
      }
      await until(() => clients().every((c) => c.closed), 'room cleanup')
      if (clients().some((c) => c.closed !== 4004)) throw Error('Unexpected disconnect')
    }
  }, protocol)
  console.log(JSON.stringify(stats))
  if (
    stats.errors ||
    stats.gaps ||
    stats.closed ||
    stats.players !== 100 ||
    stats.movementMs[1] > 250
  )
    throw Error('Check local room capacity and frame latency')
} finally {
  await browser.close()
}
