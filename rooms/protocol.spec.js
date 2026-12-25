import { test, expect } from '@playwright/test'
import { protocol } from '../src/together/protocol'

test('two live sockets arbitrate a cart, reconnect, share a game and restore a saved world and delete it as owner', async ({
  page,
}) => {
  // A static asset document gives us the same web origin without WebGL.
  await page.goto('/sw.js')
  const report = await page.evaluate(async (protocol) => {
    const room = crypto.randomUUID()
    const key = crypto.randomUUID()
    const url = 'ws://' + location.host + '/_room/' + room
    function connect(token, create = false, owner = false) {
      const ws = new WebSocket(url, [
        protocol,
        create ? 'create' : owner ? 'owner' : token ? 'return' : 'join',
        key,
        ...(token ? [token] : []),
      ])
      const messages = []
      const waiters = []
      function receive(msg) {
        const next = waiters.find((w) => w.matches(msg))
        if (!next) messages.push(msg)
        else {
          waiters.splice(waiters.indexOf(next), 1)
          next.resolve(msg)
        }
      }
      ws.onmessage = (e) => receive(JSON.parse(e.data))
      ws.onclose = (e) => receive({ type: 'closed', code: e.code })
      const get = (type, cond = () => true) =>
        new Promise((resolve, reject) => {
          const matches = (v) => v.type === type && cond(v)
          const i = messages.findIndex(matches)
          if (i >= 0) return resolve(messages.splice(i, 1)[0])
          const timer = setTimeout(
            () =>
              reject(
                Error(
                  'Waiting for ' +
                    type +
                    '. Received ' +
                    messages.map((v) => v.type + (v.code ?? '')),
                ),
              ),
            5000,
          )
          waiters.push({
            matches,
            resolve: (v) => {
              clearTimeout(timer)
              resolve(v)
            },
          })
        })
      return { ws, get, send: (obj) => ws.send(JSON.stringify(obj)) }
    }
    const a = connect(null, true)
    const h = await a.get('joined')
    let activeOwner = a
    let removed = false
    try {
      const b = connect()
      const g = await b.get('joined')
      const together = await a.get('state', (s) => s.players.length === 2)
      if (!h.ownerKey || g.ownerKey || JSON.stringify(together).includes(h.ownerKey))
        throw Error('Owner access leaked')
      b.send({ type: 'environment', action: 'weather', kind: 'rain', wind: 8 })
      await b.get('notice')
      a.send({ type: 'environment', action: 'weather', kind: 'marine', wind: 3 })
      const weather = await b.get('world', (m) => m.changes.climate?.kind === 'marine')
      a.send({ type: 'environment', action: 'era', year: 1910 })
      await b.get('world', (m) => m.changes.era === 1910)
      for (const u of [a, b])
        u.send({
          type: 'move',
          seq: 1,
          pose: { x: 168.5, z: -113.4, y: 3, room: '', mode: 0, pitch: 0, yaw: 0 },
        })
      await Promise.all([a.get('move'), b.get('move')])
      const claim = { type: 'board', index: 0, seat: 'driver' }
      a.send(claim)
      b.send(claim)
      const winner = (await a.get('state', (s) => s.carts[0].driver)).carts[0].driver
      const rider = winner === h.id ? b : a
      await rider.get('notice')
      rider.send({ ...claim, seat: 'passenger' })
      const cart = (await a.get('state', (s) => s.carts[0].passenger)).carts[0]
      b.send({ type: 'chat', text: 'Nice ride' })
      const note = await a.get('review')
      a.send({ type: 'judge', id: g.id, serial: note.serial, yes: true })
      const delivered = await b.get('message')
      b.ws.close(4010, 'Connection interrupted')
      await a.get('state', (s) => s.players[1]?.away)
      const ack = await b.get('closed')
      const c = connect(g.token)
      const rejoined = await c.get('joined')
      a.send({ type: 'start', game: 'lights' })
      await c.get('state', (s) => s.game?.name === 'lights')
      for (const index of [0, 1, 2]) c.send({ type: 'press', index })
      const score = (await a.get('state', (s) => s.game?.done)).game.values
      a.send({ type: 'leave' })
      await c.get('state', (s) => s.host === g.id)
      c.send({ type: 'leave' })
      await c.get('closed')
      const visit = connect()
      await visit.get('joined')
      const restored = await visit.get('state')
      const owner = connect(h.ownerKey, false, true)
      const me = await owner.get('joined')
      activeOwner = owner
      await owner.get('state', (s) => s.host === me.id)
      visit.send({ type: 'delete' })
      visit.send({ type: 'resync' })
      await visit.get('state', (s) => s.host === me.id)
      owner.send({ type: 'delete' })
      const deleted = await visit.get('closed')
      removed = deleted.code === 4004
      const stale = connect()
      const rejected = await stale.get('closed')
      return {
        ack: ack.code,
        deleted: deleted.code,
        weather: weather.changes.climate.kind,
        resumed: [restored.world.climate.kind, restored.world.era, restored.game.done],
        first: g.id,
        second: rejoined.id,
        roster: together.players.map((p) => p.id),
        message: delivered.text,
        cart: [cart.driver, cart.passenger].sort(),
        score,
        rejected: rejected.code,
      }
    } finally {
      if (!removed) {
        const cleanup =
          activeOwner.ws.readyState === WebSocket.OPEN ? activeOwner : connect(h.ownerKey, false, true)
        if (cleanup !== activeOwner) await cleanup.get('joined')
        cleanup.send({ type: 'delete' })
        if ((await cleanup.get('closed')).code !== 4004)
          throw Error('Test world removal unconfirmed')
      }
    }
  }, protocol)
  expect(report.deleted).toBe(4004)
  expect(report.weather).toBe('marine')
  expect(report.resumed).toEqual(['marine', 1910, true])
  expect(report.ack).toBe(4010)
  expect(report.first).toBe(report.second)
  expect(report.cart).toEqual(report.roster)
  expect(report.message).toBe('Nice ride')
  expect(report.score).toEqual([1, 1, 1, 1, 1])
  expect(report.rejected).toBe(4003)
})
