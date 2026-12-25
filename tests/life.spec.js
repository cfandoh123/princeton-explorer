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
  for (const key of ['hoops', 'crew', 'bonfire', 'kick', 'trail']) {
    await page.evaluate(() => window.explorer.games.browse())
    await page.locator(`dialog [data-game="${key}"]`).click()
    await expect(page.locator('#gameAct')).toBeVisible()
  }
  // A free throw taken with the Space bar is counted.
  await page.evaluate(() => window.explorer.games.open('hoops'))
  await expect(page.locator('#gameAct')).toHaveText('Shoot')
  await page.keyboard.press('Space')
  await expect(page.locator('#gameStatus')).toContainText('Shot 2 of 5', { timeout: 20000 })
  await page.keyboard.press('Escape')
  expect(errors).toEqual([])
})
