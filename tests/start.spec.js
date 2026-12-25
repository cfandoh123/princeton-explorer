import { expect, test } from '@playwright/test'

// A start that cannot finish must say why. Before, each of these left the
// visitor on "Loading the campus…" with no word of what was wrong.

test('a browser without 3D graphics is told so', async ({ page }) => {
  // As after a browser has switched 3D graphics off: no canvas will give one.
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = function (kind, ...rest) {
      return /webgl/.test(kind) ? null : original.call(this, kind, ...rest)
    }
  })
  await page.goto('./')
  await expect(page.locator('#loading span')).toContainText('could not start 3D graphics', { timeout: 120000 })
  await expect(page.locator('#loading span')).toContainText('restart the browser')
  await expect(page.getByRole('link', { name: 'Reload campus' })).toBeVisible()
})

test('a download that fails is named', async ({ page }) => {
  // The ground heights come packed, or whole for an older browser. Lose both.
  await page.route(/heights\.packed|relief\.bin/, (route) => route.abort())
  await page.goto('./')
  await expect(page.locator('#loading span')).toContainText('Could not download', { timeout: 120000 })
  await expect(page.locator('#loading span')).toContainText('the ground heights')
  await expect(page.locator('#loading span')).toContainText('Check your connection')
  await expect(page.getByRole('link', { name: 'Reload campus' })).toBeVisible()
})

test('a slow download says what it is still waiting for, then the campus opens', async ({ page }) => {
  await page.route(/heights\.packed/, async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 15000))
    await route.continue()
  })
  await page.goto('./')
  await expect(page.locator('#loading span')).toHaveText('Still downloading the ground heights…', { timeout: 30000 })
  await expect(page.locator('#loading')).toHaveCount(0, { timeout: 240000 })
})

// Anything else that stops the start is caught by the page itself, which
// shows the reason. Before, the visitor was left on the first line for good.
test('an error while the game starts is shown with its reason', async ({ page }) => {
  await page.route(/assets\/index-[\w-]+\.js$/, (route) =>
    route.fulfill({ contentType: 'text/javascript', body: 'throw new Error("A part is missing: gearbox")' }),
  )
  await page.goto('./')
  await expect(page.locator('#loading span')).toHaveText('The campus could not start. Reload to try again.')
  await expect(page.locator('#why')).toHaveText('A part is missing: gearbox')
  await expect(page.getByRole('link', { name: 'Reload campus' })).toBeVisible()
})

test('a game script that does not arrive is reported', async ({ page }) => {
  await page.route(/assets\/index-[\w-]+\.js$/, (route) => route.abort())
  await page.goto('./')
  await expect(page.locator('#loading span')).toHaveText('The campus could not start. Reload to try again.')
  await expect(page.locator('#why')).toHaveText('Part of the game did not download.')
  await expect(page.getByRole('link', { name: 'Reload campus' })).toBeVisible()
})

test('a good start shows no failure, and a later error leaves the campus open', async ({ page }) => {
  await page.goto('./')
  await expect(page.locator('#loading')).toHaveCount(0, { timeout: 240000 })
  // Once the campus is open, a later error does not bring the loading screen back.
  await page.evaluate(() => window.dispatchEvent(new ErrorEvent('error', { message: 'late' })))
  await expect(page.locator('#loading')).toHaveCount(0)
})

