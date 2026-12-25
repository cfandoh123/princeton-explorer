import { test, expect } from '@playwright/test'
import { protocol } from '../src/together/protocol'

// No renderer required. Exercise actual room messages and the Worker clock,
// including an observer who missed the entire lead-up to the collision.
test('a bike hit, late join, rejected escape and recovery share one room timeline', async ({
  page,
}) => {
  await page.goto('/sw.js')
  const result = await page.evaluate(async (protocol) => {
    const address = 'ws://' + location.host + '/_room/' + crypto.randomUUID()
    const key = crypto.randomUUID()
    const sockets = []
    function open(action) {
      const ws = new WebSocket(address, [protocol, action, key])
      sockets.push(ws)
      let seq = 0
      const inbox = []
      ws.onmessage = (e) => inbox.push(JSON.parse(e.data))
      ws.onclose = (event) => inbox.push({ type: 'closed', code: event.code })
      const get = async (type, accept = () => true) => {
        const deadline = performance.now() + 9000
        while (performance.now() < deadline) {
          const next = inbox.findIndex((m) => m.type === type && accept(m))
          if (next >= 0) return inbox.splice(next, 1)[0]
          await new Promise((resolve) => setTimeout(resolve, 10))
        }
        throw Error('No ' + type + ' in ' + inbox.map((m) => m.type))
      }
      return {
        get,
        send: (msg) => ws.send(JSON.stringify(msg)),
        move(x, mode, jump = false) {
          ws.send(
            JSON.stringify({
              type: 'move',
              seq: ++seq,
              jump,
              pose: {
                x,
                y: 0.67,
                z: -28,
                mode,
                pitch: 0,
                yaw: Math.PI / 2,
                room: '',
              },
            }),
          )
        },
      }
    }
    const a = open('create')
    try {
      await a.get('joined')
      const b = open('join')
      const { id } = await b.get('joined')
      b.move(-24, 2, true)
      await a.get('move')
      a.move(-26, 2, true)
      // Keep the sweep duration independent of the guest's network latency.
      await new Promise((resolve) => setTimeout(resolve, 120))
      a.move(-24, 2)
      await b.get('move')
      const hit = (m) => !!m.changes.motion?.falls[id]
      const first = await a.get('world', hit)
      const second = await b.get('world', hit)
      const dismounted = await a.get('move', (m) => m.id === id && m.pose.mode === 0)
      const late = open('join')
      const state = await late.get('state')
      b.move(-3, 0, true)
      const correction = await b.get('correct')
      const release = (m) => m.changes.motion && !m.changes.motion.falls[id]
      const recovered = await Promise.all(
        [a, b, late].map((client) => client.get('world', release)),
      )
      const events = [first, second, state].map((m) => (m.changes ?? m.world).motion.falls[id])
      return {
        events,
        modes: [
          dismounted.pose.mode,
          state.players.find((p) => p.id === id).pose.mode,
          correction.pose.mode,
        ],
        blocked: correction.pose.x,
        elapsed: recovered[0].now - events[0].time,
        revisions: recovered.map((m) => m.revision),
      }
    } finally {
      a.send({ type: 'delete' })
      const end = await a.get('closed')
      for (const ws of sockets) ws.close(4000, 'end test')
      if (end.code !== 4004) throw Error('Test world removal unconfirmed')
    }
  }, protocol)
  expect(result.events[0].x).toEqual(-24)
  expect(result.events[1]).toEqual(result.events[0])
  expect(result.events[2]).toEqual(result.events[0])
  expect(result.modes).toEqual([0, 0, 0])
  expect(result.blocked).toBe(-24)
  expect(result.elapsed).toBeGreaterThanOrEqual(4000)
  expect(new Set(result.revisions).size).toBe(1)
})
