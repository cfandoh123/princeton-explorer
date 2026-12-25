import { test, expect } from '@playwright/test'

test('movement metrics stay local and support copying or manual selection while offline', async ({
  page,
  context,
}) => {
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.addInitScript(() => {
    localStorage.setItem('princeton.quality', 'low')
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        async writeText(text) {
          if (window.copied) throw new Error('Denied')
          window.copied = text
        },
      },
    })
  })
  await page.goto('./?private=test-only#nassau-hall')
  await page.click('#settings', { timeout: 90000 })
  await expect(page.locator('#install')).toContainText('Ready offline')
  await context.setOffline(true)
  await page.click('#close')
  // Exclude initial shader warmup.
  await page.waitForTimeout(1310)
  await page.keyboard.down('ArrowRight')
  await page.evaluate(async () => {
    for (let i = 0; i < 21; i++) await new Promise(requestAnimationFrame)
  })
  await page.keyboard.up('ArrowRight')
  await page.click('#settings')
  await page.click('#diagnostics')
  const stats = page.locator('#local-stats')
  await expect(stats).toContainText('Moving frames')
  await expect(stats).toContainText('This edition is saved offline')
  expect(await page.evaluate(() => window.copied)).toBeUndefined()
  await page.click('#copy-stats')
  await expect(page.locator('#stats-note')).toContainText('copied')
  const text = await page.evaluate(() => window.copied)
  expect(text).toMatch(/Median draw calls\s+[1-9]/)
  expect(text).toMatch(/Median triangles\s+[1-9]/)
  expect(text).not.toMatch(
    /https?:|127\.0\.0\.1|private|test-only|Nassau Hall|nassau-hall|cookie|userAgent/i,
  )
  await page.click('#copy-stats')
  await expect(stats.locator('textarea')).toHaveValue(text)
  await page.click('#clear-stats')
  await expect(stats).not.toContainText('Moving frames')
  await page.click('#back-settings')
  await page.click('#diagnostics')
  await expect(stats).not.toContainText('Moving frames')
  expect(errors).toEqual([])
})
