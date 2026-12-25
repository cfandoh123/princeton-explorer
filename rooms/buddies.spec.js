import { test, expect } from './roomTest.js'

test('make friends across conversations, walk together and dismiss in a private room', async ({
  page,
  browser,
}) => {
  page.setDefaultTimeout(8000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  const click = (name) => page.getByRole('button', { name, exact: true }).click()
  const conversation = page.locator('#talk')
  const open = async () => {
    await expect(conversation).toContainText('Maya')
    await conversation.click()
  }
  const shot = async (name) => {
    if (process.env.SNAPSHOTS)
      await page.screenshot({ path: process.env.SNAPSHOTS + '/' + name + '.jpg' })
  }
  await page.addInitScript(() => {
    localStorage.setItem('princeton.quality', 'low')
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: async (v) => (window.invite = v) },
    })
  })
  await page.goto('/#at=-22,-22.6,0,0,1.8,0')
  await expect(page.locator('#loading')).toHaveCount(0, { timeout: 60000 })
  await open()
  await page.locator('[data-topic=coffee]').click()
  await page.locator('[data-topic=coffee]').click()
  await expect(page.getByText('Make friends', { exact: true })).toHaveCount(0)
  await page.keyboard.press('Escape')
  await open()
  await page.locator('[data-topic=pond]').click()
  await shot('invitation')
  await click('Make friends')
  await shot('friends')
  await click('Walk with me')
  await page.locator('#settings').click()
  await click('Stop following · Maya A.')
  await page.reload()
  await expect(page.locator('#loading')).toHaveCount(0, { timeout: 60000 })
  await click('Play together')
  await click('Create private room')
  await click('Copy invitation')
  await click('Close')
  await open()
  await click('Walk with me')
  const stop = page.getByRole('button', { name: 'Stop following · Maya A.' })
  await page.locator('#settings').click()
  await expect(stop).toBeVisible()
  await click('Close')
  const guest = await browser.newPage()
  try {
    await guest.addInitScript(() => {
      localStorage.setItem('princeton.quality', 'low')
      const Socket = WebSocket
      window.WebSocket = class extends Socket {
        constructor(...args) {
          super(...args)
          this.addEventListener('message', (e) => {
            if (e.data === 'pong') return
            const msg = JSON.parse(e.data)
            const motion = msg.changes?.motion ?? msg.world?.motion ?? msg.state?.world?.motion
            if (motion) window.buddy = motion.students[0]?.buddy ?? null
          })
        }
      }
    })
    await guest.goto(await page.evaluate(() => window.invite))
    await guest.getByRole('button', { name: 'Join room' }).click()
    await expect.poll(() => guest.evaluate(() => window.buddy?.owner)).toBe(1)
    const start = await guest.evaluate(() => window.buddy.z)
    await page.evaluate(() => (location.hash = 'at=-22,-65,0,-0.4,40,1'))
    await expect.poll(() => guest.evaluate(() => window.buddy?.z)).toBeLessThan(start - 1)
    await page.locator('#settings').click()
    await stop.click()
    await expect.poll(() => guest.evaluate(() => window.buddy?.owner == null)).toBe(true)
    await page.evaluate(() => (location.hash = 'at=-22,-22.6,0,0,1.8,0'))
    await open()
    await click('Unfriend')
    await expect(page.getByText('Make friends', { exact: true })).toBeVisible()
    expect(errors).toEqual([])
  } finally {
    await guest.close()
  }
})
