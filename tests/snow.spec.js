import { expect, test } from '@playwright/test'

// Winter on the campus: snow by the calendar, snow by the weather, the link
// that opens on a snowfall, and the tracks left in it.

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

// Open the campus at a view, and collect whatever goes wrong while it runs.
async function arrive(page, view) {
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
  await page.goto('./#view=' + view)
  await expect(page.locator('#loading')).toHaveCount(0, { timeout: 240000 })
  return () => errors.filter((error) => !/_room\/status|ERR_FAILED/.test(error))
}

test('snow lies by the calendar, falls when the weather is chosen, and opens from a link', async ({ page }) => {
  const errors = await arrive(page, '-282,-236,0,0.02,0,0')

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
  expect(errors()).toEqual([])
})

test('the tiger leaves paw prints in the snow, a bicycle its line, and steps crunch', async ({ page }) => {
  // On Cannon Green, facing across the lawn.
  const errors = await arrive(page, '-282,-225,0.5,0.02,0,0')
  const tracks = () => page.evaluate(() => window.explorer.tracks.count)
  const sound = () => page.evaluate(() => {
    const { active, failed, crunches } = window.explorer.sound
    return { active, failed, crunches }
  })
  // Hold a key until enough tracks have been left, however slowly the frames come.
  const until = async (key, count) => {
    await page.keyboard.down(key)
    await expect.poll(tracks, { timeout: 60000 }).toBeGreaterThanOrEqual(count)
    await page.keyboard.up(key)
  }
  // Campus sounds on, where the machine has sound to give.
  await page.evaluate(() => {
    document.querySelector('#time').click()
    document.querySelector('#conditions').click()
  })
  await page.locator('#ambience').click()
  await expect(page.locator('#ambience span')).not.toHaveText('Off')
  await page.evaluate(() => document.querySelector('dialog').close())

  // No snow in June, so no prints and no crunch.
  await set(page, '2026-06-15T15:30')
  await expect.poll(async () => (await snow(page)).lying, { timeout: 30000 }).toBe(0)
  await page.evaluate(() => document.querySelector('dialog').close())
  await page.keyboard.down('KeyW')
  await page.waitForTimeout(2500)
  await page.keyboard.up('KeyW')
  expect(await tracks()).toBe(0)
  expect((await sound()).crunches).toBe(0)

  // The day after Christmas the lawn is deep in it.
  await set(page, '2026-12-26T14:00')
  await expect.poll(async () => (await snow(page)).lying, { timeout: 30000 }).toBe(1)
  await page.evaluate(() => document.querySelector('dialog').close())
  await until('KeyW', 4)
  const walked = await page.evaluate(() => {
    const { tracks, p } = window.explorer, { mark } = tracks.mesh.geometry.attributes
    const sides = [], away = []
    for (let i = 0; i < tracks.count; i++) {
      sides.push(mark.getX(i))
      away.push(Math.hypot(tracks.mesh.instanceMatrix.array[i * 16 + 12] - p.x, tracks.mesh.instanceMatrix.array[i * 16 + 14] - p.z))
    }
    return { sides, away, drawn: tracks.mesh.count, visible: tracks.mesh.visible }
  })
  // Paws, left and right, on the way the tiger has come.
  expect(walked.sides.every((side) => Math.abs(side) === 1)).toBe(true)
  expect(new Set(walked.sides).size).toBe(2)
  expect(Math.max(...walked.away)).toBeLessThan(60)
  expect(walked.drawn).toBe(walked.sides.length)
  expect(walked.visible).toBe(true)
  const heard = await sound()
  if (heard.active && !heard.failed) expect(heard.crunches).toBeGreaterThan(0)

  // A bicycle leaves the line of its tyre.
  const before = await tracks()
  await page.keyboard.press('Digit3')
  await expect.poll(() => page.evaluate(() => window.explorer.mode), { timeout: 30000 }).toBe(2)
  await until('KeyW', before + 6)
  const line = await page.evaluate((from) => {
    const { mark } = window.explorer.tracks.mesh.geometry.attributes
    const shapes = []
    for (let i = from; i < window.explorer.tracks.count; i++) shapes.push(mark.getX(i))
    return shapes
  }, before)
  expect(line.filter((shape) => shape === 0).length).toBeGreaterThanOrEqual(6)

  // When the snow goes, the tracks go with it.
  await page.keyboard.press('Digit1')
  await set(page, '2026-06-15T15:30')
  await expect.poll(tracks, { timeout: 30000 }).toBe(0)
  expect(errors()).toEqual([])
})
