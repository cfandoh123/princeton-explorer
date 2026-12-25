import { expect, test } from '@playwright/test'

// The light and lens of the heavier graphics levels: a second, wide shadow
// picture and a glow around bright things. Phones and the lighter levels
// must not pay for either. The same levels give laid stone its relief.

async function open(page, quality) {
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text())
  })
  await page.route('**/_room/status', (route) => route.abort())
  await page.addInitScript((level) => {
    try {
      localStorage.setItem('princeton.quality', level)
    } catch {
      /* The default level will do. */
    }
    // Count the sizes the game draws into, to see which pictures it makes.
    const sizes = (window.drawnSizes = new Map())
    const viewport = WebGL2RenderingContext.prototype.viewport
    WebGL2RenderingContext.prototype.viewport = function (x, y, width, height) {
      sizes.set(width + 'x' + height, (sizes.get(width + 'x' + height) ?? 0) + 1)
      return viewport.call(this, x, y, width, height)
    }
  }, quality)
  await page.goto('./#view=-282,-236,0,0.02,0,0')
  await expect(page.locator('#loading')).toHaveCount(0, { timeout: 240000 })
  // Mid-afternoon in June, whatever the hour of the test.
  await page.evaluate(() => {
    document.querySelector('#time').click()
    document.querySelector('#skyInstant').value = '2026-06-15T15:30'
    document.querySelector('#skyDate').requestSubmit()
  })
  return errors.filter((error) => !/_room\/status|ERR_FAILED/.test(error))
}
const wide = (page) =>
  page.evaluate(() => {
    const { light } = window.explorer.shadows
    // On foot the picture reaches a little over 600 m; the lawn is not at sea level.
    const reach = light.shadow.camera.right
    return { on: light.visible, drawn: !!light.shadow.map && !light.shadow.needsUpdate, size: light.shadow.mapSize.x, reach: reach < 640 ? 600 : Math.round(reach) }
  })
const sizes = (page) => page.evaluate(() => Object.fromEntries(window.drawnSizes))
// Whether stone, brick, slate and paving stand out from their joints, and
// how many pixels across each of their pictures is.
const stone = (page) => page.evaluate(() => [window.explorer.surfaces.relief.value, window.explorer.surfaces.made])
// How many lamp posts stand beside the walks.
const lamps = (page) => page.evaluate(() => window.explorer.census.lamps)
const choose = (page, level) =>
  page.evaluate((value) => {
    document.querySelector('#settings').click()
    const select = document.querySelector('#quality')
    select.value = value
    select.dispatchEvent(new Event('change', { bubbles: true }))
    document.querySelector('dialog').close()
  }, level)

test('High draws the wide shadow picture and the glow, and Low draws neither', async ({ page }) => {
  const errors = await open(page, 'high')
  await expect.poll(() => wide(page), { timeout: 60000 }).toEqual({ on: true, drawn: true, size: 2048, reach: 600 })
  await expect(page.locator('#world')).toHaveAttribute('data-quality', 'high')
  expect(await stone(page)).toEqual([1, 1024])
  expect(await lamps(page)).toBeGreaterThan(600)
  // The glow halves the picture five times on High.
  const picture = await page.evaluate(() => {
    const canvas = document.querySelector('#world')
    return [canvas.width, canvas.height]
  })
  const halves = []
  for (let i = 0, [width, height] = picture; i < 5; i++) {
    width = Math.max(2, Math.ceil(width / 2))
    height = Math.max(2, Math.ceil(height / 2))
    halves.push(width + 'x' + height)
  }
  await expect
    .poll(async () => {
      const drawn = await sizes(page)
      return halves.filter((size) => drawn[size] > 0)
    }, { timeout: 30000 })
    .toEqual(halves)

  // The best level draws the wide picture twice as finely.
  await choose(page, 'maximum')
  await expect.poll(() => wide(page), { timeout: 90000 }).toEqual({ on: true, drawn: true, size: 4096, reach: 600 })

  // Low: no second light, no glow, and nothing drawn into the wide picture.
  await choose(page, 'low')
  await expect(page.locator('#world')).toHaveAttribute('data-quality', 'low')
  await expect.poll(async () => (await wide(page)).on, { timeout: 30000 }).toBe(false)
  expect(await stone(page)).toEqual([0, 1024])
  await page.evaluate(() => window.drawnSizes.clear())
  await page.keyboard.down('ArrowUp')
  await page.waitForTimeout(2500)
  await page.keyboard.up('ArrowUp')
  const low = await sizes(page)
  expect(Object.keys(low).filter((size) => /^(2048|4096)x/.test(size))).toEqual([])
  expect(Object.keys(low).length).toBeLessThanOrEqual(3)

  // And back: the pictures return without a reload.
  await choose(page, 'balanced')
  await expect.poll(() => wide(page), { timeout: 90000 }).toEqual({ on: true, drawn: true, size: 2048, reach: 600 })
  expect(await stone(page)).toEqual([1, 1024])
  expect(errors).toEqual([])
})

test('a phone takes the smaller pictures of stone, without relief', async ({ browser }) => {
  const context = await browser.newContext({
    userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Mobile Safari/537.36',
    viewport: { width: 390, height: 780 },
    hasTouch: true,
  })
  const page = await context.newPage()
  const errors = await open(page, 'auto')
  await expect(page.locator('#world')).toHaveAttribute('data-quality', 'low')
  expect(await stone(page)).toEqual([0, 512])
  // The walks have their lamp posts on a phone too.
  expect(await lamps(page)).toBeGreaterThan(600)
  // Walls and paving are still drawn from the pictures: let a few frames pass.
  await page.waitForTimeout(1500)
  expect(errors).toEqual([])
  await context.close()
})

test('the wide picture widens in flight and is not drawn after dark', async ({ page }) => {
  const errors = await open(page, 'high')
  await expect.poll(async () => (await wide(page)).drawn, { timeout: 60000 }).toBe(true)
  await page.evaluate(() => {
    location.hash = '#view=120,330,0.35,-0.3,170,1'
  })
  await expect.poll(async () => (await wide(page)).reach, { timeout: 30000 }).toBeGreaterThan(1300)
  await expect.poll(async () => (await wide(page)).drawn, { timeout: 30000 }).toBe(true)
  // Night: lit windows and lamp posts glow, and the sun casts nothing.
  await page.evaluate(() => {
    document.querySelector('#time').click()
    document.querySelector('#skyInstant').value = '2026-06-15T23:30'
    document.querySelector('#skyDate').requestSubmit()
  })
  await page.waitForTimeout(1500)
  await page.evaluate(() => window.drawnSizes.clear())
  await page.evaluate(() => {
    location.hash = '#view=-282,-236,0,0.02,0,0'
  })
  await page.waitForTimeout(3000)
  const night = await sizes(page)
  // The sharp picture still follows the visitor; only one 2048 picture is drawn.
  expect(night['2048x2048'] ?? 0).toBeLessThanOrEqual(2)
  expect(errors).toEqual([])
})

test('trees and lawns follow the calendar', async ({ page }) => {
  const errors = await open(page, 'high')
  const day = () => page.evaluate(() => window.explorer.season.day.value)
  const set = (when) =>
    page.evaluate((value) => {
      document.querySelector('#time').click()
      document.querySelector('#skyInstant').value = value
      document.querySelector('#skyDate').requestSubmit()
    }, when)
  // The fifteenth of June is the 166th day of the year.
  await expect.poll(async () => Math.floor(await day()), { timeout: 30000 }).toBe(166)
  // Bare twigs in January, blossom in April, colour in October, fallen
  // leaves in November: each is drawn for a while, by day and after dark.
  for (const [when, number] of [['2026-01-20T14:00', 20], ['2026-04-16T10:00', 106], ['2026-10-28T15:00', 301], ['2026-11-12T22:30', 316]]) {
    await set(when)
    await expect.poll(async () => Math.floor(await day()), { timeout: 30000 }).toBe(number)
    await page.waitForTimeout(1200)
  }
  // The lighter levels draw the same seasons.
  await choose(page, 'low')
  await expect(page.locator('#world')).toHaveAttribute('data-quality', 'low')
  await set('2026-02-10T12:00')
  await expect.poll(async () => Math.floor(await day()), { timeout: 30000 }).toBe(41)
  await page.waitForTimeout(1200)
  expect(errors).toEqual([])
})
