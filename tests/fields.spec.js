import { expect, test } from '@playwright/test'
import { clarke, fenceDistance, plummer, powers } from '../src/fields.js'

const link = ([x, z], [X, Z], mode, height = 2) =>
  `./#view=${x.toFixed(2)},${z.toFixed(2)},${Math.atan2(X - x, -(Z - z)).toFixed(3)},0,${height},${mode}`
const where = (page) => page.evaluate(() => {
  const { p, mode } = window.explorer
  return { x: p.x, z: p.z, mode }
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
// Walk straight ahead for a while, as against a fence.
async function push(page, towards, time = 3000) {
  await page.evaluate(([x, z]) => {
    const { p } = window.explorer
    p.yaw = Math.atan2(x - p.x, -(z - p.z))
  }, towards)
  await page.keyboard.down('KeyW')
  await page.waitForTimeout(time)
  await page.keyboard.up('KeyW')
}

// The playing fields are fenced. A visitor comes in by a gate, is told
// which field it is, and is stopped by the fences.
test('a walker comes onto the playing fields by their gates and is kept in by their fences', async ({ page }) => {
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text())
  })
  // On the walk east of Plummer Field, facing its gate.
  await page.goto(link(plummer.point(41, -.8), plummer.point(30, -.8), 0))
  await expect(page.locator('#loading')).toHaveCount(0, { timeout: 240000 })
  expect((await where(page)).mode).toBe(0)
  await walk(page, [plummer.point(36, -.8), plummer.point(24, -.8), plummer.point(26, 22)])
  await expect(page.locator('#card')).toContainText('Plummer Field')
  // Away from the gate the fence stops a walker short of the walk outside.
  await push(page, plummer.point(45, 22))
  const held = plummer.coordinates(...Object.values(await where(page)).slice(0, 2))
  expect(held[0]).toBeGreaterThan(33)
  expect(held[0]).toBeLessThan(37.1)

  // At Clarke Field the pitcher's mound is a rise underfoot, and the
  // outfield fence is 400 feet from home plate in centre field.
  const rise = await page.evaluate(([on, off]) => {
    const { ground } = window.explorer
    return ground(...on) - ground(...off)
  }, [clarke.point(...clarke.rubber), clarke.point(6, clarke.rubber[1])])
  expect(rise).toBeGreaterThan(.2)
  expect(rise).toBeLessThan(.3)
  const deep = fenceDistance(0)
  await page.goto(link(clarke.point(0, deep - 5), clarke.point(0, deep + 10), 0))
  await page.reload()
  await expect(page.locator('#loading')).toHaveCount(0, { timeout: 240000 })
  await push(page, clarke.point(0, deep + 10))
  const stopped = clarke.coordinates(...Object.values(await where(page)).slice(0, 2))
  expect(stopped[1]).toBeGreaterThan(deep - 3)
  expect(stopped[1]).toBeLessThan(deep)
  await expect(page.locator('#card')).toContainText('Clarke Field')

  // From the air, Powers Field is named; a visitor who comes down on the
  // fifty-yard line is told where they are.
  await page.goto(`./#view=${powers.x.toFixed(2)},${(powers.z + 60).toFixed(2)},0,-0.5,40,1`)
  await page.reload()
  await expect(page.locator('#loading')).toHaveCount(0, { timeout: 240000 })
  await expect(page.locator('#labels button', { hasText: 'Powers Field' })).toBeVisible()
  await page.goto(`./#view=${powers.x.toFixed(2)},${powers.z.toFixed(2)},0,-0.6,12,1`)
  await page.reload()
  await expect(page.locator('#loading')).toHaveCount(0, { timeout: 240000 })
  await page.keyboard.press('Digit1')
  await expect.poll(async () => (await where(page)).mode).toBe(0)
  await expect(page.locator('#card')).toContainText('Powers Field')
  expect(errors).toEqual([])
})
