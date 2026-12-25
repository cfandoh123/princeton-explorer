import { expect } from '@playwright/test'
import { test } from './roomTest.js'

// Disturb delivery only on our second local browser. The Worker still sees
// the standard client and all the normal room admission checks.
test('a guest recovers after lost, delayed, reordered and duplicate snapshots, backgrounding and offline sleep', async ({
  page: owner,
  browser,
}) => {
  const guest = await browser.newPage({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  })
  const button = (p, name) => p.getByRole('button', { name, exact: true })
  const share = button(guest, 'Copy invitation')
  await owner.addInitScript(() => {
    localStorage.setItem('princeton.quality', 'low')
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        writeText: async (text) => {
          window.testHash = new URL(text).hash
        },
      },
    })
  })
  await guest.addInitScript(() => {
    localStorage.setItem('princeton.quality', 'low')
    window.delivered = 0
    window.identities = []
    const Native = window.WebSocket
    window.WebSocket = class extends Native {
      set onmessage(receive) {
        super.onmessage = (e) => {
          const m = JSON.parse(e.data)
          if (m.type === 'joined') identities.push(m.id)
          if (m.type === 'state') {
            if (window.disturb === 'lose') {
              window.disturb = null
              window.dropped = true
              return
            }
            if (window.disturb === 'hold') {
              window.disturb = null
              window.late = () => {
                receive(e)
                receive(e)
                window.delivered += 2
              }
              return
            }
            if (window.disturb === 'jitter') {
              window.disturb = null
              return setTimeout(
                () => {
                  receive(e)
                  window.delivered++
                },
                100 + Math.random() * 250,
              )
            }
          }
          receive(e)
        }
      }
    }
  })
  try {
    await Promise.all(
      [owner, guest].map(async (p) => {
        await p.goto('/#carts')
        await expect(p.locator('#loading')).toHaveCount(0, { timeout: 90000 })
      }),
    )
    await button(owner, 'Play together').click()
    await button(owner, 'Create private room').click()
    await button(owner, 'Copy invitation').click()
    await guest.evaluate(
      (hash) => (location.hash = hash),
      await owner.evaluate(() => window.testHash),
    )
    await button(guest, 'Join room').tap()
    await expect(share).toBeEnabled()
    await guest.evaluate(() => {
      window.disturb = 'hold'
    })
    await button(owner, 'Lock room').click()
    await guest.waitForFunction(() => window.late !== undefined)
    await guest.evaluate(() => {
      window.disturb = 'jitter'
    })
    await button(owner, 'Unlock room').click()
    await guest.waitForFunction(() => window.delivered === 1)
    await guest.evaluate(() => window.late())
    await expect(share).toBeEnabled()
    await guest.evaluate(() => {
      window.disturb = 'lose'
    })
    await button(owner, 'Lock room').click()
    await guest.waitForFunction(() => window.dropped)
    // The next server clock should repair a swallowed lifecycle snapshot.
    await expect(share).toBeDisabled({ timeout: 21000 })
    await guest.evaluate(() => {
      Object.defineProperty(document, 'hidden', { value: true, configurable: true })
      document.dispatchEvent(new Event('visibilitychange'))
      window.disturb = 'lose'
      window.dropped = false
    })
    await button(owner, 'Unlock room').click()
    await guest.waitForFunction(() => window.dropped)
    await guest.evaluate(() => {
      delete document.hidden
      document.dispatchEvent(new Event('visibilitychange'))
    })
    await expect(share).toBeEnabled()
    await guest.context().setOffline(true)
    await expect(guest.locator('#room-panel')).toContainText('Offline')
    await guest.waitForTimeout(2200)
    await guest.context().setOffline(false)
    await expect(guest.locator('#together')).toHaveAttribute('data-count', '2')
    await expect(owner.locator('#together')).toHaveAttribute('data-count', '2')
    expect(await guest.evaluate(() => window.identities)).toEqual([2, 2])
    await expect(guest.locator('#room-panel .room-player')).toHaveCount(2)
    await button(owner, 'Close').click()
  } finally {
    await guest.close()
  }
})
