import { expect, test } from '@playwright/test'

// Winter on the campus: snow by the calendar, snow by the weather, and the
// link that opens on a snowfall.

const set = (page, when) =>
  page.evaluate((value) => {
    document.querySelector('#time').click()
    document.querySelector('#skyInstant').value = value
    document.querySelector('#skyDate').requestSubmit()
  }, when)
const weather = (page, kind) =>
  page.evaluate((key) => {
    document.querySelector('#time').click()
    document.querySelector('#conditions').click()
    document.querySelector(`[data-weather="${key}"]`).click()
    document.querySelector('dialog').close()
  }, kind)
const choose = (page, level) =>
  page.evaluate((value) => {
    document.querySelector('#settings').click()
    const select = document.querySelector('#quality')
    select.value = value
    select.dispatchEvent(new Event('change', { bubbles: true }))
    document.querySelector('dialog').close()
  }, level)
const snow = (page) =>
  page.evaluate(() => {
    const { snow, weather } = window.explorer
    return { lying: snow.lying.value, fresh: +snow.fresh.value.toFixed(2), flakes: weather.flakes }
  })

test('snow lies by the calendar, falls when the weather is chosen, and opens from a link', async ({ page }) => {
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text())
  })
  await page.route('**/_room/status', (route) => route.abort())
  await page.addInitScript(() => {
    try {
      localStorage.setItem('princeton.quality', 'high')
    } catch {
      /* The default level will do. */
    }
  })
  await page.goto('./#view=-282,-236,0,0.02,0,0')
  await expect(page.locator('#loading')).toHaveCount(0, { timeout: 240000 })

  // None in June. Deep and new the day after Christmas. Old in the third
  // week of January: gone from the branches, still on the lawns. Going in March.
  await set(page, '2026-06-15T15:30')
  await expect.poll(() => snow(page), { timeout: 30000 }).toEqual({ lying: 0, fresh: 0, flakes: 0 })
  await set(page, '2026-12-26T14:00')
  await expect.poll(async () => (await snow(page)).lying, { timeout: 30000 }).toBe(1)
  expect((await snow(page)).fresh).toBeGreaterThan(.8)
  await page.waitForTimeout(1500)
  await set(page, '2026-01-20T11:00')
  await expect.poll(async () => (await snow(page)).fresh, { timeout: 30000 }).toBe(0)
  expect((await snow(page)).lying).toBeGreaterThan(.9)
  await set(page, '2026-03-06T12:00')
  await expect.poll(async () => (await snow(page)).lying, { timeout: 30000 }).toBeLessThan(.6)
  expect((await snow(page)).lying).toBeGreaterThan(0)
  await page.waitForTimeout(1500)

  // Snow can be chosen in July. It falls at once and settles as it is watched.
  await set(page, '2026-07-10T14:00')
  await expect.poll(async () => (await snow(page)).lying, { timeout: 30000 }).toBe(0)
  await weather(page, 'snow')
  await expect.poll(async () => (await snow(page)).flakes, { timeout: 30000 }).toBe(22000)
  await expect.poll(async () => (await snow(page)).lying, { timeout: 30000 }).toBeGreaterThan(0)
  await expect.poll(() => snow(page), { timeout: 400000, intervals: [2000] }).toEqual({ lying: 1, fresh: 1, flakes: 22000 })
  // The lighter levels put fewer flakes in the air.
  await choose(page, 'low')
  await expect(page.locator('#world')).toHaveAttribute('data-quality', 'low')
  await expect.poll(async () => (await snow(page)).flakes, { timeout: 30000 }).toBe(7000)
  // When it stops it stays on the ground. Fair weather takes it away.
  await weather(page, 'powder')
  await expect.poll(async () => (await snow(page)).flakes, { timeout: 30000 }).toBe(0)
  expect((await snow(page)).lying).toBe(1)
  await weather(page, 'fair')
  await expect.poll(() => snow(page), { timeout: 400000, intervals: [2000] }).toEqual({ lying: 0, fresh: 0, flakes: 0 })

  // The link opens on snow that has been falling for hours.
  await page.evaluate(() => {
    location.hash = '#snow'
  })
  await expect.poll(() => snow(page), { timeout: 30000 }).toEqual({ lying: 1, fresh: 1, flakes: 7000 })
  await page.evaluate(() => document.querySelector('#time').click())
  await expect(page.locator('#conditions small')).toHaveText('Snow')
  expect(errors.filter((error) => !/_room\/status|ERR_FAILED/.test(error))).toEqual([])
})
