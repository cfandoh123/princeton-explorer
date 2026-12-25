import { test, expect } from '@playwright/test'

const button = (page, name) => page.getByRole('button', { name, exact: true }).click()
async function game(page, index) {
  await page.locator('#games').click()
  await page.locator('.game').nth(index).click()
}

// Observe the same accepted transitions on both sockets, and verify the
// instruments and results also change on screen without reopening the station.
test('two visitors share the scoreboard, the Michelson bench, a shot and a pumpkin drop', async ({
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
              const activities = msg.world?.activities ?? msg.changes?.activities
              if (activities) {
                window.station = activities
                if (activities.hoops?.ball) window.shot = activities.hoops.ball
                if (activities.drop != null) window.drop = activities.drop
              }
            })
          }
        }
      })
    }
    await a.goto('/#carts')
    await expect(a.locator('#loading')).toHaveCount(0, { timeout: 60000 })
    await button(a, 'Play together')
    await button(a, 'Create private room')
    await button(a, 'Copy invitation')
    await b.goto(await a.evaluate(() => window.testInvite))
    await expect(b.locator('#loading')).toHaveCount(0, { timeout: 60000 })
    await button(b, 'Join room')
    await expect(a.locator('#together')).toHaveAttribute('data-count', '2')
    for (const page of [a, b]) {
      await button(page, 'Close')
      await game(page, 1)
    }
    await button(a, 'Row A · 32')
    await expect(b.locator('.board')).toContainText('PRINCETON 32')
    await button(b, 'Row B · 32')
    await expect(a.locator('.board')).toContainText('MIT 0')
    for (const page of [a, b]) {
      await page.keyboard.press('Escape')
      await game(page, 6)
      await expect(page.locator('#travel')).toBeVisible()
    }
    await a.locator('#laser-line').selectOption('532')
    await expect(b.locator('#laser-line')).toHaveValue('532')
    await b.locator('#travel').evaluate((slider) => {
      slider.value = '133'
      slider.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await expect(a.locator('#arm-travel')).toContainText('133 nm')
    await a.locator('#lab-check').click()
    await expect(b.locator('#lab-step')).toContainText('2 of 2')
    for (const page of [a, b]) await page.keyboard.press('Escape')
    await b.evaluate(() => (location.hash = 'inside-003'))
    await expect(b.locator('body')).toHaveClass(/indoors/, { timeout: 50000 })
    await game(a, 4)
    await a.locator('#start').click()
    await expect.poll(() => b.evaluate(() => window.station?.hoops?.id)).toBe(1)
    await a.locator('#throw').click()
    for (const page of [a, b]) {
      await expect.poll(() => page.evaluate(() => window.shot?.start)).toBeGreaterThan(0)
    }
    expect(await b.evaluate(() => window.shot)).toEqual(await a.evaluate(() => window.shot))
    await expect(a.locator('#stats')).toContainText('in 1 shot')
    await a.locator('#end').click()
    await a.evaluate(() => (location.hash = 'pumpkin-drop'))
    await expect(a.locator('#drop-again')).toHaveText('Drop pumpkin')
    expect(await b.evaluate(() => window.station.drop)).toBeNull()
    await a.locator('#drop-again').click()
    for (const page of [a, b]) {
      await expect.poll(() => page.evaluate(() => window.drop)).toBeGreaterThan(0)
    }
    expect(await b.evaluate(() => window.drop)).toBe(await a.evaluate(() => window.drop))
    expect(errors).toEqual([])
  } finally {
    await b.close()
  }
})
