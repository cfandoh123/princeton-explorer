import { expect, test } from './roomTest.js'

const click = (page, name) => page.getByRole('button', { name, exact: true }).click()
const go = (page, hash) => page.evaluate((hash) => (location.hash = hash), hash)

test('the same sky and Throop geometry follow visitors and survive an empty world', async ({
  page: a,
  browser,
}) => {
  const b = await browser.newPage({
    hasTouch: true,
    isMobile: true,
    viewport: { width: 390, height: 844 },
  })
  const errors = []
  try {
    for (const page of [a, b]) {
      page.on('pageerror', (e) => errors.push(e.message))
      await page.addInitScript(() => {
        localStorage.setItem('princeton.quality', 'low')
        Object.defineProperty(navigator, 'clipboard', {
          value: { writeText: async (value) => (window.invite = value) },
        })
      })
    }
    await a.goto('/#carts')
    await click(a, 'Play together')
    await click(a, 'Create private room')
    await click(a, 'Copy invitation')
    const link = await a.evaluate(() => window.invite)
    await click(a, 'Close')
    await b.goto(link)
    await click(b, 'Join room')
    await expect(b.locator('.room-list')).toContainText('Comet')
    await click(b, 'Close')
    await a.locator('#time').click()
    await a.locator('.sky-moon').click()
    await expect(b.locator('#time')).toHaveText(/9:30/)
    await a.locator('#time').click()
    await a.locator('#conditions').click()
    await a.locator('[data-weather=rain]').click()
    await a.locator('#wind').press('End')
    await a.locator('#applyWeather').click()
    await b.locator('#time').click()
    await expect(b.locator('#sync-time')).toBeDisabled()
    await expect(b.locator('#conditions small')).toContainText('Rain')
    await b.locator('#conditions').click()
    await expect(b.locator('#wind')).toBeDisabled()
    await expect(b.locator('#wind')).toHaveValue('9')
    await b.locator('#applyWeather').click()
    for (const page of [a, b]) {
      await go(page, 'throop-2026')
      await expect(page.locator('button[data-year="2026"]')).toHaveAttribute('aria-pressed', 'true')
    }
    await a.locator('button[data-year="1910"]').click()
    await expect(b.locator('button[data-year="1910"]')).toHaveAttribute('aria-pressed', 'true')
    await expect(b.locator('button[data-year="1957"]')).toBeDisabled()
    await expect(b.locator('#history canvas')).toHaveAttribute('data-year', '1910')
    await expect(b.locator('#history h3')).toHaveText('Pasadena Hall')
    if (process.env.SNAPSHOTS)
      await b.screenshot({
        path: process.env.SNAPSHOTS + '/shared-era.jpg',
        animations: 'disabled',
      })
    for (const page of [b, a]) {
      await click(page, 'Close')
      await click(page, 'Play together')
      await click(page, 'Leave room')
      await expect(page.locator('#time')).toHaveText(/2:30/)
    }
    await a.evaluate(() => history.replaceState(null, '', '/'))
    await a.reload()
    await expect(a.locator('#loading')).toHaveCount(0, { timeout: 60000 })
    await click(a, 'Play together')
    await a.getByRole('button', { name: /Reopen world/ }).click()
    await expect(a.locator('#room-panel')).toContainText('Owner access saved')
    await click(a, 'Close')
    await expect(a.locator('#time')).toHaveText(/9:3/)
    await a.locator('#time').click()
    await expect(a.locator('#conditions small')).toContainText('Rain')
    await click(a, 'Close')
    await click(a, 'Play together')
    a.once('dialog', (d) => d.accept())
    await click(a, 'Delete world')
    await expect(a.locator('#room-panel')).toContainText('deleted')
    await expect(a.getByRole('button', { name: /Reopen world/ })).toHaveCount(0)
    expect(errors).toEqual([])
  } finally {
    await b.close()
  }
})
