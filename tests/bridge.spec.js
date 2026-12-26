import { expect, test } from '@playwright/test'
import { bridgeCoordinates, bridgePoint, streicker } from '../src/bridge.js'

const [north] = streicker.lines
const on = (line, u) => bridgePoint(u, line.at(u)[0])
const link = ([x, z], [X, Z], mode, height = 2) =>
  `./#view=${x.toFixed(2)},${z.toFixed(2)},${Math.atan2(X - x, -(Z - z)).toFixed(3)},0,${height},${mode}`
const state = (page) => page.evaluate(() => {
  const { p, ground, mode } = window.explorer
  return { x: p.x, z: p.z, level: ground.level ?? null, low: ground.low(p.x, p.z), mode, crown: ground.decks[0].crown }
})
// Walk through a list of points, turning towards each in turn.
async function walk(page, points) {
  await page.keyboard.down('KeyW')
  for (const [x, z] of points)
    await page.waitForFunction(([x, z]) => {
      const { p } = window.explorer
      p.yaw = Math.atan2(x - p.x, -(z - p.z))
      return Math.hypot(x - p.x, z - p.z) < .8
    }, [x, z], { polling: 'raf', timeout: 120000 })
  await page.keyboard.up('KeyW')
}

// Streicker Bridge crosses Washington Road. A visitor walks over it on its
// deck, and under it on the road.
test('the footbridge over Washington Road carries a walker and lets the road through', async ({ page }) => {
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text())
  })
  // On foot on the bank by Icahn Laboratory, facing along the west leg.
  await page.goto(link(on(north, north.from - 6), on(north, north.from), 0))
  await expect(page.locator('#loading')).toHaveCount(0, { timeout: 240000 })
  const start = await state(page)
  expect(start.mode).toBe(0)
  // Seven metres is 24 feet: the deck over the road.
  const points = []
  for (let u = north.from - 3; u <= 0; u += 3) points.push(on(north, u))
  points.push(on(north, 0))
  await walk(page, points)
  const top = await state(page)
  expect(Math.abs(bridgeCoordinates(top.x, top.z)[0])).toBeLessThan(1.5)
  expect(top.level).toBeCloseTo(top.crown, 1)
  expect(top.level - top.low).toBeGreaterThan(7)
  expect(top.level - top.low).toBeLessThan(7.6)
  await expect(page.locator('#card')).toContainText('Streicker Bridge')
  // The railing stops a walker who turns for the edge.
  await page.evaluate(() => { window.explorer.p.yaw += Math.PI / 2 })
  await page.keyboard.down('KeyW')
  await page.waitForTimeout(2500)
  await page.keyboard.up('KeyW')
  const held = await state(page)
  expect(Math.hypot(held.x - top.x, held.z - top.z)).toBeLessThan(2.6)
  expect(held.level).toBeCloseTo(top.crown, 0)

  // On the road, from the south side of the bridge to the north of it.
  await page.goto(link(bridgePoint(-1, 14), bridgePoint(-1, 0), 0))
  await page.reload()
  await expect(page.locator('#loading')).toHaveCount(0, { timeout: 240000 })
  await walk(page, [bridgePoint(-1, 6), bridgePoint(-1, 0), bridgePoint(-1, -8)])
  const through = await state(page)
  expect(bridgeCoordinates(through.x, through.z)[1]).toBeLessThan(-7)
  expect(through.level).toBeCloseTo(through.low, 1)
  expect(through.crown - through.level).toBeGreaterThan(6.5)

  // From flight above the deck, switching to a walk lands on it.
  await page.goto(`./#view=${streicker.x.toFixed(2)},${streicker.z.toFixed(2)},0,-0.6,30,1`)
  await page.reload()
  await expect(page.locator('#loading')).toHaveCount(0, { timeout: 240000 })
  expect((await state(page)).level).toBe(null)
  await page.keyboard.press('Digit1')
  await expect.poll(async () => (await state(page)).mode).toBe(0)
  await expect.poll(async () => {
    const s = await state(page)
    return s.level === null ? null : Math.abs(s.level - s.crown) < .05
  }).toBe(true)
  expect(errors).toEqual([])
})
