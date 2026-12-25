import { test, expect } from '@playwright/test'
import { protocol } from '../src/together/protocol'

test('eight moving visitors converge after a delay, stale input, resync and reconnect', async ({
  page,
}) => {
  await page.goto('/sw.js')
  const metrics = await page.evaluate(async (version) => {
    const url = 'ws://' + location.host + '/_room/' + crypto.randomUUID()
    const key = crypto.randomUUID()
    const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
    const sockets = []
    const clients = []
    async function until(predicate) {
      const deadline = performance.now() + 6500
      while (!predicate()) {
        if (performance.now() > deadline) throw Error('Room did not converge')
        await wait(20)
      }
    }
    async function connect(slot, previous) {
      const ws = new WebSocket(url, [
        version,
        previous ? 'return' : slot ? 'join' : 'create',
        key,
        ...(previous ? [previous.token] : []),
      ])
      sockets.push(ws)
      const c = {
        seq: previous?.seq ?? 0,
        ws,
        updates: 0,
        snapshots: 0,
        errors: 0,
        send(msg) {
          ws.send(JSON.stringify(msg))
        },
      }
      function process(m) {
        if (m.type === 'joined') Object.assign(c, { id: m.id, token: m.token })
        if (m.type === 'state') {
          c.snapshots++
          c.state = m
        }
        if (m.type === 'world') {
          if (++c.state.revision !== m.revision) c.errors++
          Object.assign(c.state.world, m.changes)
        }
        if (m.type === 'move') {
          c.updates++
          const p = c.state.players.find((v) => v.id === m.id)
          if (p) p.pose = m.pose
        }
      }
      ws.onmessage = (e) => {
        const m = JSON.parse(e.data)
        if (slot === 6) setTimeout(() => process(m), 100)
        else process(m)
      }
      await until(() => c.state && c.id)
      clients[slot] = c
    }
    try {
      for (let i = 0; i < 8; i++) await connect(i)
      const owner = clients[0]
      for (let frame = 0; frame < 20; frame++) {
        clients.forEach((c, i) => {
          const pose = {
            x: i * 30 - 90,
            z: frame,
            y: 90,
            mode: 1,
            room: '',
            pitch: 0,
            yaw: Math.PI,
          }
          c.send({ type: 'move', seq: ++c.seq, pose })
          if (frame === 12)
            c.send({ type: 'move', seq: c.seq - 1, jump: true, pose: { ...pose, z: -222 } })
        })
        if (frame % 5 === 0)
          owner.send({ type: 'environment', action: 'weather', kind: 'rain', wind: frame / 5 })
        if (frame === 9) {
          const prev = clients[7]
          prev.ws.close(4010)
          await until(() => owner.state.players.find((p) => p.id === prev.id)?.away)
          await connect(7, prev)
          if (prev.id !== clients[7].id) throw Error('Reconnect lost member identity')
        }
        await wait(100)
      }
      await until(() =>
        clients.every((c) => c.state.players.every((p) => p.id === c.id || p.pose?.z === 19)),
      )
      const counts = clients.map((c) => c.snapshots)
      clients.forEach((c) => c.send({ type: 'resync' }))
      await until(() => clients.every((c, i) => c.snapshots > counts[i]))
      const result = clients.map(({ state: s, errors }) => ({
        errors,
        wind: s.world.climate.wind,
        revision: s.revision,
        positions: s.players.map((p) => p.pose.z),
      }))
      return result
    } finally {
      try {
        const owner = clients[0]
        if (owner) {
          let deleted = false
          owner.ws.onclose = (event) => {
            deleted = event.code === 4004
          }
          owner.send({ type: 'delete' })
          await until(() => deleted && sockets.every((s) => s.readyState === WebSocket.CLOSED))
        }
      } finally {
        for (const ws of sockets) ws.close(4000)
      }
    }
  }, protocol)
  expect(metrics).toHaveLength(8)
  expect(metrics[0]).toMatchObject({ errors: 0, wind: 3, positions: Array(8).fill(19) })
  expect(new Set(metrics.map((v) => JSON.stringify(v))).size).toBe(1)
})
