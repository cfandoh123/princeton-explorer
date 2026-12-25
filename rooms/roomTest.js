import { test as base, expect } from '@playwright/test'

// Use only with tests which create a new room in a fresh owner page.
// Clear that test world even when an assertion fails during play.
export const test = base.extend({
  page: async ({ page }, use) => {
    await use(page)
    if (page.isClosed()) throw Error('Cannot confirm test world removal after page closure')
    const connected = await page.locator('#together[data-count]').count()
    if (!connected) {
      // Reopen only the single world this isolated browser profile created.
      const saved = await page.evaluate(
        () => Object.keys(localStorage).filter((k) => k.startsWith('princeton.privateWorld.')).length,
      )
      if (!saved) return
      expect(saved).toBe(1)
      await page.goto('/')
      await expect(page.locator('#loading')).toHaveCount(0, { timeout: 60000 })
    }
    if (await page.locator('dialog[open]').count()) await page.keyboard.press('Escape')
    await page.getByRole('button', { name: 'Play together', exact: true }).click()
    if (!connected) await page.getByRole('button', { name: /Reopen world/ }).click()
    page.once('dialog', (d) => d.accept())
    await page.getByRole('button', { name: 'Delete world', exact: true }).click()
    await expect(page.locator('#room-panel')).toContainText('deleted')
  },
})

export { expect }
