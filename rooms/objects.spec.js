import { test, expect } from './roomTest.js'

const button = (page, name) => page.getByRole('button', { name, exact: true }).click()
const goto = (page, hash) =>
  page.evaluate((value) => {
    location.hash = value
  }, hash)
const phase = (page) => page.evaluate(() => window.objects?.cannon.phase)
const seats = (page) => page.evaluate(() => Object.keys(window.objects.seats))
const snapshot = async (page, name) => {
  if (process.env.SNAPSHOTS)
    await page.screenshot({ path: process.env.SNAPSHOTS + '/' + name + '.jpg', quality: 80 })
}

test('two visitors share a cannon tip, lift, bench and Red Door service', async ({
  browser,
  page: a,
}) => {
  const b = await browser.newPage()
  const errors = []
  try {
    for (const page of [a, b]) {
      page.on('pageerror', (e) => errors.push(e.message))
      await page.addInitScript(() => {
        localStorage.setItem('princeton.quality', 'low')
        Object.defineProperty(navigator, 'clipboard', {
          value: {
            writeText: async (value) => {
              window.testInvite = value
            },
          },
        })
        const Socket = WebSocket
        window.WebSocket = class extends Socket {
          constructor(...args) {
            super(...args)
            if (!this.url.includes('/_room/')) return
            this.addEventListener('message', (e) => {
              if (e.data === 'pong') return
              const msg = JSON.parse(e.data)
              window.objects = msg.world?.objects ?? msg.changes?.objects ?? window.objects
            })
          }
        }
      })
    }
    await a.goto('/#at=197.03,101.53,0.18,-0.16,1.7,0')
    await expect(a.locator('#loading')).toHaveCount(0, { timeout: 60000 })
    await button(a, 'Play together')
    await button(a, 'Create private room')
    await button(a, 'Copy invitation')
    await b.goto(await a.evaluate(() => window.testInvite))
    await expect(b.locator('#loading')).toHaveCount(0, { timeout: 60000 })
    await button(b, 'Join room')
    await expect(a.locator('#together')).toHaveAttribute('data-count', '2')
    for (const page of [a, b]) await button(page, 'Close')
    await goto(b, 'at=199,96.90,-1.39,-0.3,1.7,0')
    const first = a.locator('#interact'),
      second = b.locator('#interact')
    await a.keyboard.down('w')
    try {
      await expect.poll(() => phase(b), { timeout: 15000 }).toMatch(/falling|down/)
    } finally {
      await a.keyboard.up('w')
    }
    await expect(second).toHaveText('Lift the cannon')
    await snapshot(b, 'shared-cannon')
    await second.click()
    await expect.poll(() => phase(a)).toBe('rising')
    await expect.poll(() => phase(a), { timeout: 13000 }).toBe('up')
    await goto(a, 'cloister-bench')
    await goto(b, 'at=208.45,108.71,3.14,-0.18,1.7,0')
    await expect(first).toHaveText('Sit on bench')
    await expect(second).toHaveText('Sit on bench')
    await first.click()
    await expect(first).toHaveText('Stand up')
    await expect.poll(() => seats(b)).toHaveLength(1)
    const owner = await seats(b)
    await second.click()
    await expect(b.locator('#room-flash')).toHaveText('That seat is unavailable.')
    await expect(first).toHaveText('Stand up')
    expect(await seats(b)).toEqual(owner)
    await first.click()
    await expect.poll(() => seats(b)).toHaveLength(0)
    await second.click()
    await expect(second).toHaveText('Stand up')
    await expect.poll(() => seats(a)).toHaveLength(1)
    expect(await seats(a)).not.toEqual(owner)
    await second.click()
    await expect.poll(() => seats(a)).toHaveLength(0)

    const pickup = 'room=051,main,0,1.13,1.57,-0.2'
    await goto(b, 'room=051,main,-0.85,1.13,1.57,-0.2')
    await goto(a, 'room=051,main,3.5,-4.18,3.14,-0.15')
    await expect(b.locator('#roomType')).toContainText('Red Door')
    await expect(first).toHaveText('Order at the register')
    await first.click()
    await a.locator('#withPastry').click()
    await expect(b.locator('#roomType')).toContainText('Making order 1')
    expect(await b.evaluate(() => window.objects.orders[0].pastry)).toBe(true)
    await expect(b.locator('#room-flash')).toBeHidden()
    await snapshot(b, 'shared-barista')
    await goto(a, pickup)
    await expect(first).toHaveText(/Pick up espresso and croissant/, { timeout: 12000 })
    await first.click()
    await expect
      .poll(() => b.evaluate(() => window.objects.orders.filter((q) => !q.collected)))
      .toEqual([])
    expect(errors).toEqual([])
  } finally {
    await b.close()
  }
})
