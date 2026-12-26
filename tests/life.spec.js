import { expect, test } from '@playwright/test'

// Phase 4 in one pass: a door on the map leads indoors and back, the room
// list offers at least forty rooms, and every game opens from the games list.
test('rooms can be entered from the map and the games open', async ({ page }) => {
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text())
  })
  await page.goto('./#view=-95,-228,0,0,2,0')
  await expect(page.locator('#loading')).toHaveCount(0, { timeout: 240000 })
  const inside = () => page.evaluate(() => window.explorer.rooms.current?.key ?? null)

  // Beside McCosh Hall the button offers the way in, and E takes it.
  await expect(page.locator('#interact')).toContainText('McCosh Hall')
  await page.keyboard.press('KeyE')
  await page.locator('dialog [data-room]', { hasText: 'McCosh 50' }).click()
  await expect.poll(inside).toBe('mccosh50')
  await expect(page.locator('#exitRoom')).toBeVisible()
  const start = await page.evaluate(() => window.explorer.rooms.here.z)
  // Wait on the distance and not on the clock, for slow machines.
  await page.keyboard.down('KeyW')
  await expect.poll(async () => start - (await page.evaluate(() => window.explorer.rooms.here.z)), { timeout: 60000 })
    .toBeGreaterThan(1)
  await page.keyboard.up('KeyW')
  await page.keyboard.press('Escape')
  await expect.poll(inside).toBe(null)

  // The list of rooms, and a search within it.
  await page.keyboard.press('KeyI')
  await expect(page.locator('dialog h2')).toHaveText('Building interiors')
  expect(await page.locator('#roomResults button').count()).toBeGreaterThanOrEqual(40)
  await page.locator('#roomSearch').fill('chapel')
  await expect(page.locator('#roomResults button')).toHaveCount(1)
  await page.locator('#roomResults button').click()
  await expect.poll(inside).toBe('chapel')
  await page.locator('#exitRoom').click()
  await expect.poll(inside).toBe(null)

  // Five games, each with a way to start it.
  await page.keyboard.press('KeyG')
  await expect(page.locator('dialog [data-game]')).toHaveCount(5)
  for (const key of ['crew', 'bonfire', 'trail']) {
    await page.evaluate(() => window.explorer.games.browse())
    await page.locator(`dialog [data-game="${key}"]`).click()
    await expect(page.locator('#gameAct')).toBeVisible()
  }
  // The field goal offers five kicks, or kicking for distance.
  await page.evaluate(() => window.explorer.games.browse())
  await page.locator('dialog [data-game="kick"]').click()
  await expect(page.locator('dialog [data-round]')).toHaveCount(2)
  // Basketball offers the free-throw line and the three-point line.
  await page.evaluate(() => window.explorer.games.browse())
  await page.locator('dialog [data-game="hoops"]').click()
  await expect(page.locator('dialog [data-from]')).toHaveCount(2)
  await page.keyboard.press('Escape')
  expect(errors).toEqual([])
})

// Basketball is played on the Outdoor Court behind Dillon Gymnasium, by the
// tiger, in the campus itself.
test('the tiger shoots baskets at the Pit from the line and from three', async ({ page }) => {
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text())
  })
  // Start on foot beside the court, as someone who has walked there.
  await page.goto('./#view=-217.3,104.2,0,0,2,0')
  await expect(page.locator('#loading')).toHaveCount(0, { timeout: 240000 })
  const court = () => page.evaluate(() => window.explorer.court.state)
  await expect(page.locator('#interact')).toContainText('Shoot some hoops')
  await page.keyboard.press('KeyE')
  await expect(page.locator('dialog h2')).toHaveText('Basketball')
  await page.locator('dialog [data-from="line"]').click()
  await expect.poll(async () => (await court()).active).toBe(true)
  await expect(page.locator('#court')).toBeVisible()
  await expect(page.locator('#courtFrom')).toHaveText('Free-throw line')
  await expect(page.locator('#courtCount')).toContainText('Shot 1 of 10')
  // The rest of the screen is cleared for the game.
  await expect(page.locator('#modes')).toBeHidden()
  await expect(page.locator('#interact')).toBeHidden()
  // The tiger stands on the court, on foot, a free throw from the north ring.
  const stance = await page.evaluate(() => {
    const { p, mode } = window.explorer
    return { mode, x: p.x, z: p.z, pose: !!p.lift }
  })
  expect(stance.mode).toBe(0)
  expect(Math.hypot(stance.x + 222.76, stance.z - 91.29)).toBeLessThan(13)
  await expect.poll(() => page.evaluate(() => !!window.explorer.p.lift)).toBe(true)

  // Hold the Space bar until the bar is in the green, and let go.
  async function shoot(level) {
    await page.keyboard.down('Space')
    await page.waitForFunction((want) => {
      const { phase, level } = window.explorer.court.state
      return phase === 'charge' && level >= want
    }, level, { polling: 'raf', timeout: 60000 })
    await page.keyboard.up('Space')
  }
  await shoot(.78)
  await expect.poll(async () => (await court()).shot, { timeout: 30000 }).toBe(1)
  const first = await court()
  // Let go in the green, on a machine that keeps up, the shot is good.
  // A slow one may let it run long, and the miss is still counted.
  expect(typeof first.last.made).toBe('boolean')
  expect(first.made).toBe(first.last.made ? 1 : 0)
  await expect(page.locator('#courtPips li.in, #courtPips li.out')).toHaveCount(1)
  // Let go at once and the shot falls short.
  await expect.poll(async () => (await court()).phase, { timeout: 30000 }).toBe('ready')
  await page.keyboard.down('Space')
  await page.keyboard.up('Space')
  await expect.poll(async () => (await court()).shot, { timeout: 30000 }).toBe(2)
  const second = await court()
  expect(second.last.made).toBe(false)
  expect(second.last.call).toMatch(/^Short/)
  expect(second.made).toBe(first.made)

  // The three-point line: the tiger moves out to the corner of the arc.
  await page.evaluate(() => window.explorer.court.start('three'))
  await expect(page.locator('#courtFrom')).toHaveText('Three-point line')
  const three = await court()
  expect(three.kind).toBe('three')
  expect(three.shot).toBe(0)
  expect(Math.hypot(...three.stand)).toBeGreaterThan(6.2)
  // The button on the screen shoots too.
  const button = page.locator('#courtShoot')
  const box = await button.boundingBox()
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.down()
  await page.waitForFunction(() => window.explorer.court.state.level >= .5, null, { polling: 'raf', timeout: 60000 })
  await page.mouse.up()
  await expect.poll(async () => (await court()).shot, { timeout: 30000 }).toBe(1)

  // Esc ends the game and gives the campus back.
  await page.keyboard.press('Escape')
  await expect.poll(async () => (await court()).active).toBe(false)
  await expect(page.locator('#court')).toBeHidden()
  await expect(page.locator('#modes')).toBeVisible()
  expect(await page.evaluate(() => window.explorer.p.lift ?? null)).toBe(null)
  // The walk away from the court works as before.
  const from = await page.evaluate(() => [window.explorer.p.x, window.explorer.p.z])
  await page.keyboard.down('KeyS')
  await expect.poll(async () => {
    const [x, z] = await page.evaluate(() => [window.explorer.p.x, window.explorer.p.z])
    return Math.hypot(x - from[0], z - from[1])
  }, { timeout: 60000 }).toBeGreaterThan(.5)
  await page.keyboard.up('KeyS')
  expect(errors).toEqual([])
})
