import { test, expect } from './roomTest.js'

const button = (page, name) => page.getByRole('button', { name, exact: true }).click()
const go = (page, hash) => page.evaluate((h) => (location.hash = h), hash)

test('only the full map lets a visitor teleport to a teammate outdoors or on a library floor', async ({
  page: a,
  browser,
}) => {
  const b = await browser.newPage()
  const errors = []
  try {
    for (const p of [a, b]) {
      p.on('pageerror', (e) => errors.push(e.message))
      await p.addInitScript(() => {
        localStorage.setItem('princeton.quality', 'low')
        window.WebSocket = class extends WebSocket {
          constructor(...args) {
            super(...args)
            if (this.url.includes('/_room/')) window.roomSocket = this
          }
        }
        Object.defineProperty(navigator, 'clipboard', {
          value: {
            writeText: async (value) => {
              window.invite = value
            },
          },
        })
      })
    }
    await a.goto('/#carts')
    await expect(a.locator('#loading')).toHaveCount(0, { timeout: 60000 })
    await button(a, 'Play together')
    await button(a, 'Create private room')
    await expect(a.locator('dialog h2')).toHaveText('Private room')
    await button(a, 'Copy invitation')
    await b.goto(await a.evaluate(() => window.invite))
    await button(b, 'Join room')
    await expect(b.locator('.room-list')).toContainText('Comet')
    for (const p of [a, b]) await button(p, 'Close')
    await go(b, 'at=-24,-33,0,-0.12,1.7,0')
    await expect(a.locator('.team-mini .directional')).toHaveCount(1)
    await expect(a.locator('.team-mini button, .team-edge button')).toHaveCount(0)
    await a.keyboard.press('m')
    const pin = a.locator('.team-atlas .team-pin')
    await expect(pin).toHaveText('Comet')
    await pin.click()
    await button(a, 'Cancel')
    await expect(a.locator('.team-travel')).toHaveCount(0)
    await pin.click()
    if (process.env.SNAPSHOTS)
      await a.screenshot({ path: process.env.SNAPSHOTS + '/teammate-jump.jpg', quality: 85 })
    // Hold both room replies. Cancel the first request after the server
    // accepts it and release the delayed reply while the retry is in flight.
    await a.evaluate(() => {
      const socket = window.roomSocket
      const receive = socket.onmessage
      const pending = (window.delayedTravel = [])
      socket.onmessage = (event) => {
        if (event.data !== 'pong' && JSON.parse(event.data).teleport) pending.push(event)
        else receive.call(socket, event)
      }
      window.deliverTravel = () => {
        receive.call(socket, pending.shift())
        if (!pending.length) socket.onmessage = receive
      }
    })
    await button(a, 'Teleport to Comet')
    await expect.poll(() => a.evaluate(() => window.delayedTravel.length)).toBe(1)
    await button(a, 'Cancel')
    await pin.click()
    await button(a, 'Teleport to Comet')
    await expect.poll(() => a.evaluate(() => window.delayedTravel.length)).toBe(2)
    await a.evaluate(() => window.deliverTravel())
    await expect(a.locator('.team-travel')).toBeVisible()
    await a.evaluate(() => window.deliverTravel())
    await expect(a.locator('#atlas')).toBeHidden()
    await expect(a.locator('.team-mini .directional')).toHaveCount(0)
    await expect(a.locator('.visitor-name:visible')).toHaveText('Comet')
    await go(b, 'inside-043-2')
    await a.keyboard.press('m')
    await expect(pin).toContainText('Fairchild · 2')
    await pin.click()
    await button(a, 'Teleport to Comet')
    await expect(a.locator('#libraryLevel')).toContainText('2')
    expect(errors).toEqual([])
  } finally {
    await b.close()
  }
})
