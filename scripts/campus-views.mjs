// Run against a production preview. URLs use the same share links as visitors.
import { chromium } from '@playwright/test'
import { mkdir } from 'node:fs/promises'
const output = process.argv[2] || '.cache/views'
await mkdir(output, { recursive: true })
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH,
  args: ['--enable-unsafe-swiftshader'],
})
const page = await browser.newPage({ viewport: { width: 1080, height: 660 } })
page.on('pageerror', (e) => {
  console.error(e)
  process.exitCode = 1
})
page.on('console', (m) => {
  if (m.type() === 'error') console.error(m.text().slice(0, 500))
})
await page.clock.setFixedTime(new Date('2026-12-19T22:00:00Z'))
try {
  for (const route of process.argv.length > 3
    ? process.argv.slice(3)
    : [
        'inside-016',
        'inside-019',
        'inside-021',
        'inside-026',
        'inside-037',
        'inside-040',
        'inside-043',
        'inside-044',
        'inside-072',
        'inside-074',
        'inside-091',
        'mobile-inside-019',
        'mobile-inside-040',
        'at=-22,-137,0,0.61,2.2,1',
        'beckman-apron',
        'resnick-corner',
        'mobile-resnick-corner',
      ]) {
    const mobile = route.startsWith('mobile-')
    const slug = route.replace(/^mobile-/, '')
    await page.setViewportSize(mobile ? { width: 390, height: 844 } : { width: 1080, height: 660 })
    await page.goto('http://127.0.0.1:4173/#' + slug)
    await page.waitForSelector(
      slug.startsWith('inside') ? '.room-view #roomType' : 'body:not(.indoors) #modes .selected',
      { timeout: 120000 },
    )
    if (
      !slug.startsWith('inside') &&
      !(await page.locator('body').evaluate((b) => b.classList.contains('photo')))
    )
      await page.keyboard.press('p')
    await page.evaluate(async () => {
      await document.fonts.ready
      for (let i = 0; i < 4; i++) await new Promise(requestAnimationFrame)
    })
    console.log(route, await page.locator('#roomType').innerText())
    await page.screenshot({ path: output + '/' + route + '.jpg', quality: 89, timeout: 60000 })
    if (!slug.startsWith('inside')) await page.keyboard.press('p')
  }
} finally {
  await browser.close()
}
