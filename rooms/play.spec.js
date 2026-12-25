import { test, expect } from '@playwright/test'
import { crowd } from './crowd.js'
import { protocol } from '../src/together/protocol.js'

// Two people in one room, each in their own browser profile.
test('two visitors share a room: they see each other, talk, travel and share the sky', async ({ browser }) => {
  const errors = []
  async function visitor(address) {
    const context = await browser.newContext()
    const page = await context.newPage()
    page.on('pageerror', (error) => errors.push(error.message))
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text())
    })
    await page.goto(address)
    await expect(page.locator('#loading')).toHaveCount(0, { timeout: 240000 })
    return page
  }
  const where = (page) => page.evaluate(() => ({ ...window.explorer.p, mode: window.explorer.mode }))
  const roster = (page) => page.evaluate(() => window.explorer.social.roster)
  const seen = async (page, name) => (await roster(page)).find((v) => v.name === name)
  const gap = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)

  const host = await visitor('./')
  await host.getByRole('button', { name: 'Play together', exact: true }).click()
  await host.getByRole('button', { name: 'Create private room', exact: true }).click()
  await expect(host.locator('#together')).toHaveAttribute('data-count', '1')
  await expect(host.locator('#room-panel')).toContainText('Stripes · You')
  await expect(host.locator('#room-panel')).toContainText('Owner access saved in this browser')
  const invite = await host.evaluate(() => {
    const key = Object.keys(localStorage).find((k) => k.startsWith('princeton.privateWorld.'))
    const saved = JSON.parse(localStorage.getItem(key))
    return './#invite=' + saved.room + '.' + saved.key
  })
  await host.keyboard.press('Escape')

  const guest = await visitor(invite)
  await expect(guest.locator('#room-panel')).toContainText('You have an invitation.')
  // The invitation leaves the address bar as soon as it is read.
  expect(new URL(guest.url()).hash).toBe('')
  await guest.getByRole('button', { name: 'Join room', exact: true }).click()
  await expect(guest.locator('#together')).toHaveAttribute('data-count', '2')
  await expect(host.locator('#together')).toHaveAttribute('data-count', '2')
  await expect(guest.locator('#room-panel')).toContainText('Ivy · You')
  await guest.keyboard.press('Escape')

  // Both stand on Cannon Green, the guest six metres behind the host.
  await host.evaluate(() => { location.hash = 'view=-282,-240,0,0.1,0,0' })
  await guest.evaluate(() => { location.hash = 'view=-282,-234,0,0.1,0,0' })
  await expect.poll(async () => (await where(host)).mode).toBe(0)
  await expect.poll(async () => (await where(guest)).mode).toBe(0)
  await expect.poll(async () => gap((await seen(guest, 'Stripes')).pose, await where(host))).toBeLessThan(0.02)
  await expect.poll(async () => gap((await seen(host, 'Ivy')).pose, await where(guest))).toBeLessThan(0.02)
  // The guest looks at the host's tiger and reads its name.
  await expect(guest.locator('.visitor-name:not([hidden])')).toHaveText('Stripes')

  // The host walks north. The guest's picture of them follows and settles
  // on the very place the host stopped.
  const before = await where(host)
  await host.keyboard.down('KeyW')
  await expect.poll(async () => before.z - (await where(host)).z, { timeout: 60000 }).toBeGreaterThan(4)
  await host.keyboard.up('KeyW')
  const stopped = await where(host)
  await expect.poll(async () => gap((await seen(guest, 'Stripes')).pose, stopped)).toBeLessThan(0.02)
  await expect.poll(async () => gap((await seen(guest, 'Stripes')).shown, stopped)).toBeLessThan(0.05)

  // A quick phrase reaches the host, who is nearby.
  await guest.getByRole('button', { name: 'Play together', exact: true }).click()
  await guest.getByRole('button', { name: 'Nearby', exact: true }).click()
  await guest.getByRole('button', { name: 'Hello!', exact: true }).click()
  await expect(host.locator('#room-flash')).toHaveText('Ivy · Hello!')
  // What a guest types waits for the host. The room holds back a second
  // message sent within about two seconds of the first.
  await guest.waitForTimeout(2600)
  await guest.getByLabel('Message nearby').fill('Race you to the lake')
  await guest.getByRole('button', { name: 'Ask host', exact: true }).click()
  await expect(host.locator('#together')).toHaveAttribute('data-review', '1')
  await host.getByRole('button', { name: 'Play together', exact: true }).click()
  await expect(host.locator('.room-request')).toContainText('Race you to the lake')
  await host.getByRole('button', { name: 'Share nearby', exact: true }).click()
  await expect(guest.locator('.room-log')).toContainText('Ivy Race you to the lake')
  await host.keyboard.press('Escape')
  await guest.keyboard.press('Escape')

  // The host chooses night, and it is night for the guest too.
  await host.locator('#time').click()
  await host.getByRole('button', { name: /^Night/ }).click()
  await expect.poll(() => host.locator('#time').textContent()).toMatch(/9:\d\d PM/)
  await expect.poll(async () => (await guest.locator('#time').textContent()) === (await host.locator('#time').textContent())).toBe(true)
  // A guest cannot change it.
  await guest.locator('#time').click()
  await expect(guest.locator('dialog')).toContainText('The host sets the time and weather in this room.')
  await expect(guest.getByRole('button', { name: /^Afternoon/ })).toBeDisabled()
  await guest.keyboard.press('Escape')

  // The host flies off across campus. The guest goes to them from the list.
  await host.evaluate(() => { location.hash = 'view=420,380,1,-0.3,60,1' })
  await expect.poll(async () => (await where(host)).mode).toBe(1)
  await expect.poll(async () => (await seen(guest, 'Stripes')).pose.mode).toBe(1)
  await guest.getByRole('button', { name: 'Play together', exact: true }).click()
  await guest.getByRole('button', { name: 'People', exact: true }).click()
  await expect(guest.locator('.room-player').filter({ hasText: 'Stripes' })).toContainText('Flying')
  await guest.locator('.room-player').filter({ hasText: 'Stripes' }).getByRole('button', { name: 'Go to' }).click()
  await expect.poll(async () => gap(await where(guest), await where(host))).toBeLessThan(40)
  expect((await where(guest)).mode).toBe(0)
  await expect.poll(async () => gap((await seen(host, 'Ivy')).pose, await where(guest))).toBeLessThan(0.02)

  // The owner deletes the room, and the guest is told and left on their own.
  await host.getByRole('button', { name: 'Play together', exact: true }).click()
  await host.getByRole('button', { name: 'People', exact: true }).click()
  host.once('dialog', (d) => d.accept())
  await host.getByRole('button', { name: 'Delete room', exact: true }).click()
  await expect(host.locator('#room-panel')).toContainText('This room was deleted by its owner.')
  await expect(guest.locator('#room-flash')).toHaveText('This room was deleted by its owner.')
  await expect(guest.locator('#together')).not.toHaveAttribute('data-count')
  expect(await host.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('princeton.privateWorld.')).length)).toBe(0)
  expect(errors).toEqual([])
})

// The same room rules with no drawing: a full room, kept busy.
test('eight wandering visitors, with links dropping and returning, end with one picture of the room', async ({ page }) => {
  await page.goto('/sw.js')
  const result = await page.evaluate(crowd, { version: protocol, seconds: 40 })
  expect(result.members).toEqual([8, 8, 8, 8, 8, 8, 8, 8])
  expect(result.missing).toBe(0)
  expect(result.worst).toBeLessThan(0.011)
  expect(result.revisions).toBe(1)
  expect(result.gaps).toBe(0)
  expect(result.returns).toBeGreaterThan(3)
  // A ninth visitor finds the room full, and a wrong key finds no room.
  expect(result.refused).toEqual([4006, 4003])
  expect(result.deleted).toBe(8)
})
