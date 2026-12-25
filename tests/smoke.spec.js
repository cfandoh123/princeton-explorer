import { expect, test } from '@playwright/test'
import { protocol, service } from '../src/together/protocol.js'

// One pass through what Princeton Explorer does today: load the campus,
// travel in each mode, open the map and the sky, and raise no errors.
test('the campus loads, moves and opens its panels without errors', async ({ page }) => {
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text())
  })
  // A build that names a room server asks it whether rooms are open. That
  // server is no part of this test, and it does not answer a page served
  // from this computer, so the question is answered here.
  await page.route('**/_room/status', (route) =>
    route.fulfill({ json: { service, protocol }, headers: { 'Access-Control-Allow-Origin': '*' } }),
  )
  await page.goto('./')
  await expect(page.locator('#loading')).toHaveCount(0, { timeout: 240000 })
  await expect(page).toHaveTitle('Princeton Explorer')
  // Set VITE_ROOMS_URL for this test as it was for the build, and the test
  // expects the build to offer rooms.
  if (process.env.VITE_ROOMS_URL)
    await expect(page.getByRole('button', { name: 'Play together', exact: true })).toBeVisible()
  const state = () => page.evaluate(() => ({ ...window.explorer.p, mode: window.explorer.mode }))
  const census = await page.evaluate(() => window.explorer.census)
  expect(census.buildings).toBeGreaterThan(1500)
  expect(census.trees).toBeGreaterThan(5000)
  expect((await state()).mode).toBe(1)
  await expect(page.locator('#labels button:not([hidden])').first()).toBeVisible()
  // A building's name can drift over a control as the view turns. The
  // control must still get the click: stand a name on the menu button and
  // on the small map, and ask what a click there would reach.
  const reached = await page.evaluate(() =>
    ['#settings', '#mini'].map((control) => {
      const box = document.querySelector(control).getBoundingClientRect()
      const name = document.createElement('button')
      name.textContent = 'A name in the way'
      Object.assign(name.style, { left: box.left - 20 + 'px', top: box.top - 5 + 'px', width: box.width + 40 + 'px', height: box.height + 10 + 'px' })
      document.querySelector('#labels').append(name)
      const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2)
      name.remove()
      return !!hit?.closest(control)
    }),
  )
  expect(reached).toEqual([true, true])

  // A shared view opens where it says, on foot.
  await page.evaluate(() => { location.hash = 'view=-282,-240,0,0.1,0,0' })
  await expect.poll(async () => (await state()).mode).toBe(0)
  const before = await state()
  // Hold the key until the ground is covered. A slow machine draws few
  // frames and each frame moves the player a bounded step, so the clock
  // says little about the distance. Facing north, forward is toward
  // negative z.
  await page.keyboard.down('KeyW')
  await expect.poll(async () => before.z - (await state()).z, { timeout: 60000 }).toBeGreaterThan(2)
  await page.keyboard.up('KeyW')
  const after = await state()
  await expect(page.locator('#card h3')).toBeVisible()

  await page.keyboard.press('Digit3')
  expect((await state()).mode).toBe(2)
  await page.keyboard.down('KeyW')
  await expect.poll(async () => {
    const ridden = await state()
    return Math.hypot(ridden.x - after.x, ridden.z - after.z)
  }, { timeout: 60000 }).toBeGreaterThan(3)
  await page.keyboard.up('KeyW')

  await page.keyboard.press('Digit2')
  await page.keyboard.press('KeyM')
  await expect(page.locator('dialog h2')).toHaveText('Campus map')
  // Typing goes to the open dialog's search field without a click.
  await page.keyboard.type('Nassau Hall')
  await expect(page.locator('#find input')).toHaveValue('Nassau Hall')
  await page.keyboard.press('Enter')
  await expect(page.locator('dialog')).not.toHaveAttribute('open', '')
  const visit = await state()
  expect(visit.mode).toBe(1)
  expect(Math.abs(visit.x + 282)).toBeLessThan(40)

  await page.locator('#time').click()
  await expect(page.locator('dialog h2')).toHaveText('Princeton sky')
  await expect(page.locator('.sky-clock span')).toContainText('Eastern time')
  await page.locator('.sky-presets button').nth(2).click()
  await expect(page.locator('#time')).toContainText('PM')
  await page.keyboard.press('KeyH')
  await expect(page.locator('dialog h2')).toHaveText('Controls')
  await expect(page.locator('dialog .affiliation')).toContainText('not affiliated with Princeton University')
  await page.locator('#close').click()

  await page.evaluate(() => { location.hash = 'telescope' })
  await expect(page.locator('dialog h2')).toHaveText('Princeton telescope')
  await expect(page.locator('#eyepiece')).toBeVisible()
  await expect(page.locator('#eyepiece')).toHaveAttribute('data-state', 'ready', { timeout: 60000 })
  expect(errors).toEqual([])
})
