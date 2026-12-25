import { expect, test } from '@playwright/test'
import { protocol } from '../src/together/protocol.js'

test('full, locked, removed, overlapping, expired, owner return and deletion are distinct', async ({
  page,
}) => {
  await page.goto('/sw.js')
  const result = await page.evaluate(async (version) => {
    const url = 'ws://' + location.host + '/_room/' + crypto.randomUUID()
    const key = crypto.randomUUID()
    const sockets = []
    const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
    async function wait(fn) {
      const end = Date.now() + 12000
      while (!fn()) {
        if (Date.now() > end) throw Error('Room transition timed out')
        await sleep(25)
      }
    }
    async function open(action, token) {
      const ws = new WebSocket(url, [version, action, key, ...(token ? [token] : [])])
      const c = { ws, send: (msg) => ws.send(JSON.stringify(msg)) }
      sockets.push(c)
      ws.onmessage = (e) => {
        const m = JSON.parse(e.data)
        if (m.type === 'joined') c.member = m
        if (m.type === 'state') c.state = m
      }
      ws.onclose = (e) => {
        c.closed = e.code
      }
      await wait(() => c.closed || (c.state && c.member))
      return c
    }
    let owner = await open('create')
    const info = {}
    try {
      const a = await open('join')
      owner.send({ type: 'lock', on: true })
      await wait(() => a.state.locked)
      info.locked = (await open('join')).closed
      owner.send({ type: 'lock', on: false })
      await wait(() => !a.state.locked)
      const guests = []
      for (let i = 0; i < 6; i++) guests.push(await open('join'))
      info.full = (await open('join')).closed
      info.overlap = (await open('return', a.member.token)).closed
      const removed = guests.pop()
      owner.send({ type: 'kick', id: removed.member.id })
      await wait(() => removed.closed && a.state.locked)
      info.removed = removed.closed
      const ownerKey = owner.member.ownerKey
      owner.send({ type: 'leave' })
      await wait(() => a.state.host === a.member.id)
      info.transfer = true
      owner = await open('owner', ownerKey)
      info.reclaimed = owner.state.host === owner.member.id
      a.ws.close(4010)
      await wait(() => owner.state.players.find((p) => p.id === a.member.id)?.away)
      const start = performance.now()
      await sleep(42000)
      const back = await open('return', a.member.token)
      info.recovered = back.member?.id === a.member.id
      info.after = Math.round(performance.now() - start)
      back.ws.close(4010)
      await wait(() => owner.state.players.find((p) => p.id === a.member.id)?.away)
      await sleep(46000)
      info.expired = (await open('return', a.member.token)).closed
      info.remaining = owner.state.players.length
      info.ghosts = owner.state.players.some((p) => p.away)
      owner.send({ type: 'delete' })
      await wait(() => owner.closed && guests.every((g) => g.closed))
      info.deleted = guests.every((g) => g.closed === 4004)
      return info
    } finally {
      if (owner.ws.readyState === 1) owner.send({ type: 'delete' })
      for (const x of sockets) if (x.ws.readyState === 1 && x !== owner) x.ws.close(4000)
    }
  }, protocol)
  expect(result).toMatchObject({
    locked: 4005,
    full: 4006,
    overlap: 4013,
    removed: 4007,
    transfer: true,
    reclaimed: true,
    recovered: true,
    expired: 4011,
    remaining: 6,
    ghosts: false,
    deleted: true,
  })
  expect(result.after).toBeGreaterThanOrEqual(41999)
})

test('a host shares one meeting point, reopens a saved room, then forgets owner access', async ({
  page: a,
  browser,
}) => {
  const b = await browser.newPage({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  })
  const btn = (p, name) => p.getByRole('button', { name, exact: true })
  for (const p of [a, b])
    await p.addInitScript(() => {
      localStorage.setItem('princeton.quality', 'low')
      Object.defineProperty(navigator, 'clipboard', {
        value: {
          writeText: async (text) => {
            window.invitation = text
          },
        },
      })
    })
  try {
    await a.goto('/#carts')
    await expect(a.locator('#loading')).toHaveCount(0, { timeout: 60000 })
    await btn(a, 'Play together').focus()
    await a.keyboard.press('Enter')
    await btn(a, 'Create private room').click()
    await btn(a, 'Copy invitation').click()
    await btn(a, 'Pin meeting here').click()
    await expect(btn(a, 'Clear meeting pin')).toBeVisible()
    await b.goto('/')
    await expect(b.locator('#loading')).toHaveCount(0, { timeout: 60000 })
    await b.evaluate(
      (hash) => (location.hash = hash),
      await a.evaluate(() => new URL(window.invitation).hash),
    )
    await btn(b, 'Join room').tap()
    await expect(b.locator('#together')).toHaveAttribute('data-count', '2')
    await b.keyboard.press('Escape')
    await b.keyboard.press('m')
    await expect(b.locator('#atlas .meeting-pin')).toHaveAccessibleName('Room meeting point')
    await btn(a, 'Clear meeting pin').click()
    await expect(b.locator('#atlas .meeting-pin')).toHaveCount(0)
    await btn(a, 'Leave room').click()
    await btn(a, 'Play together').click()
    await a.getByRole('button', { name: /Reopen world/ }).click()
    await expect(btn(a, 'Delete world')).toBeVisible()
    // A second isolated browser tab shares the owner profile. Forget there
    // without closing the live owner's connection, then clean up the world.
    const other = await a.context().newPage()
    await other.goto('/')
    await expect(other.locator('#loading')).toHaveCount(0, { timeout: 60000 })
    await btn(other, 'Play together').click()
    other.once('dialog', (d) => d.accept())
    await btn(other, 'Forget').click()
    await expect(other.getByRole('button', { name: /Reopen world/ })).toHaveCount(0)
    await other.close()
  } finally {
    if (await btn(a, 'Delete world').isVisible()) {
      a.once('dialog', (d) => d.accept())
      await btn(a, 'Delete world').click()
      await expect(a.locator('#room-panel')).toContainText('deleted')
    }
    await b.close()
  }
})
