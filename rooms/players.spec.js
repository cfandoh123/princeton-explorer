import { expect, test } from '@playwright/test'

const named = (p, name) => p.getByRole('button', { name, exact: true })
const click = (p, name) => named(p, name).click()
const tab = (p, name) => p.locator('.room-tabs button').filter({ hasText: name }).click()
const shot = async (p, label) => {
  if (!process.env.SNAPSHOTS) return
  await p.screenshot({
    path: process.env.SNAPSHOTS + '/' + label + '.jpg',
    quality: 90,
    animations: 'disabled',
  })
}

async function visitor(page, url, errors) {
  page.on('pageerror', (e) => {
    errors.push(e.message)
    console.error(e.stack)
  })
  await page.addInitScript(() => {
    localStorage.setItem('princeton.quality', 'low')
    // Don't overwrite the machine clipboard when testing the invitation.
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        writeText: async (value) => {
          window.invite = value
        },
      },
    })
    window.roomUpdates = []
    const Socket = WebSocket
    window.WebSocket = class extends Socket {
      constructor(...args) {
        super(...args)
        if (!this.url.includes('/_room/')) return
        window.roomSocket = this
        this.addEventListener('close', (e) => (window.lastClose = e.code))
        this.addEventListener('message', (e) => {
          if (e.data !== 'pong') window.roomUpdates.push(JSON.parse(e.data))
        })
      }
    }
  })
  await page.goto(url)
  await expect(page.locator('#loading')).toHaveCount(0, { timeout: 60000 })
}

test('two local visitors join, review chat, play together, ride, reconnect and leave', async ({
  page: a,
  browser,
}) => {
  const errors = []
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 1,
  })
  const b = await ctx.newPage()
  try {
    await visitor(a, '/#carts', errors)
    await expect(a.locator('#interact')).toHaveText('Drive cart')
    await click(a, 'Play together')
    await shot(a, 'start')
    await click(a, 'Create private room')
    await click(a, 'Copy invitation')
    const url = await a.evaluate(() => window.invite)
    expect(url).toMatch(/^http:\/\/127.0.0.1:4201\/#invite=/)
    await visitor(b, url, errors)
    await expect(b).toHaveURL('http://127.0.0.1:4201/')
    expect(await b.evaluate(() => window.roomSocket)).toBeUndefined()
    await shot(b, 'join')
    await click(b, 'Join room')
    await expect(b.locator('.room-list')).toContainText('Comet · You')
    await click(b, 'Jade scarf')
    await expect(named(b, 'Jade scarf')).toHaveAttribute('aria-pressed', 'true')
    await expect(a.locator('#together')).toHaveAttribute('data-count', '2')
    await shot(a, 'roster')
    await shot(b, 'roster-mobile')
    await click(b, 'Close')
    await b.evaluate(() => (location.hash = 'carts'))
    await expect(b.locator('#interact')).toHaveText('Drive cart')
    await click(b, 'Play together')
    await tab(b, 'Nearby')
    await b.getByLabel('Message nearby').fill('Ready for Ditch Day?')
    await click(b, 'Ask host')
    await expect(b.locator('.room-log')).not.toContainText('Ready for Ditch Day?')
    await expect(a.locator('#together')).toHaveAttribute('data-review', '1')
    await tab(a, 'Nearby')
    await shot(a, 'review')
    await click(a, 'Share nearby')
    await expect(b.locator('.room-log')).toContainText('Ready for Ditch Day?')
    await click(a, '👋')
    await expect(b.locator('.room-log')).toContainText('👋')
    await shot(b, 'nearby-mobile')
    await tab(a, 'Games')
    await a.getByText('Ditch Day stack', { exact: false }).first().click()
    await tab(b, 'Games')
    for (const [p, i] of [
      [a, 0],
      [b, 1],
      [a, 2],
    ]) {
      const before = await p.locator('.room-switches').innerText()
      await p.locator('.room-switches button').nth(i).click()
      for (const v of [a, b]) await expect(v.locator('.room-switches')).not.toHaveText(before)
    }
    await expect(b.locator('#room-panel')).toContainText('Stack solved!')
    await shot(b, 'solved-mobile')
    await click(a, 'Next house')
    await expect(b.locator('#room-panel')).toContainText('Dabney')
    await click(a, 'Close')
    await click(b, 'Close')
    await a.locator('#interact').click()
    await expect(a.locator('#interact')).toHaveText('Park cart')
    await expect(b.locator('#interact')).toHaveText('Ride along')
    await shot(a, 'driver-solo')
    await shot(b, 'driver')
    await b.locator('#interact').click()
    await expect(b.locator('#interact')).toHaveText('Leave cart')
    await expect(b.locator('#stick')).toBeHidden()
    await shot(a, 'driver-paired')
    await shot(b, 'passenger')
    const position = () =>
      b.evaluate(() => window.roomUpdates.findLast((m) => m.type === 'move' && m.id === 1)?.pose.z)
    const before = await position()
    await b.locator('#mini').click()
    const driverPin = b.locator('#atlas .team-pin')
    await expect(driverPin).toContainText('Quasar')
    const driverTop = () => driverPin.evaluate((node) => node.style.top)
    const initialTop = await driverTop()
    await a.keyboard.down('w')
    try {
      await expect.poll(position).toBeGreaterThan(before + 1.2)
    } finally {
      await a.keyboard.up('w')
    }
    await expect.poll(driverTop).not.toBe(initialTop)
    await b.keyboard.press('Escape')
    await expect(b.locator('#interact')).toHaveText('Leave cart')
    for (const page of [a, b]) {
      await expect(page.locator('.team-edge .team-pin')).toHaveCount(0)
      await expect(page.locator('.team-mini .team-pin')).toHaveCount(1)
    }
    await shot(b, 'ride')
    await b.locator('#interact').click()
    await expect(b.locator('#interact')).toHaveText('Ride along')
    await a.locator('#interact').click()
    await expect(a.locator('#interact')).toHaveText('Drive cart')
    // Simulate an interrupted socket inside this browser instance.
    await b.evaluate(() => window.roomSocket.close(4010, 'link interruption'))
    await expect
      .poll(
        () =>
          b.evaluate(() => ({
            ids: window.roomUpdates.filter((m) => m.type === 'joined').map((m) => m.id),
            closed: window.lastClose,
            ready: window.roomSocket.readyState,
          })),
        { timeout: 8000 },
      )
      .toEqual({ ids: [2, 2], closed: 4010, ready: 1 })
    await expect(b.locator('#together')).toHaveAttribute('data-count', '2')
    await click(a, 'Play together')
    await tab(a, 'People')
    await click(a, 'Lock room')
    await expect(named(a, 'Unlock room')).toBeVisible()
    await click(a, 'Leave room')
    await expect(a.locator('#together')).not.toHaveAttribute('data-count', '2')
    await click(b, 'Play together')
    await expect(b.locator('.room-list')).toContainText('Host')
    await expect(named(b, 'Unlock room')).toBeVisible()
    await tab(b, 'Games')
    await click(b, 'End game')
    await b.locator('.room-game').filter({ hasText: 'Campus relay' }).click()
    await click(b, 'Show route')
    await expect(b.locator('#directions')).toContainText('Nassau Hall')
    await shot(b, 'relay')
    await b.locator('#routeReadout').click()
    await expect(b.locator('#routePreview')).toContainText('Nassau Hall')
    await shot(b, 'relay-map')
    await click(b, 'Close')
    await click(b, 'Play together')
    await tab(b, 'People')
    await click(b, 'Leave room')
    await expect(b.locator('dialog')).not.toBeVisible()
    await expect(b.locator('.visitor-name')).toHaveCount(0)
    await expect(b.locator('#directions')).toBeHidden()
    expect(errors).toEqual([])
  } finally {
    await ctx.close()
  }
})

test('parking during a menu and moving between real interiors keeps the room in sync', async ({
  page: a,
  browser,
}) => {
  const errors = []
  const ctx = await browser.newContext({
    viewport: { width: 844, height: 390 },
    isMobile: true,
    hasTouch: true,
  })
  const b = await ctx.newPage()
  try {
    await visitor(a, '/#carts', errors)
    await click(a, 'Play together')
    await click(a, 'Create private room')
    await click(a, 'Copy invitation')
    await visitor(b, await a.evaluate(() => window.invite), errors)
    await click(b, 'Join room')
    await expect(b.locator('.room-player')).toHaveCount(2)
    await shot(b, 'join-landscape')
    for (const page of [a, b]) await click(page, 'Close')
    // A saved solo view must leave room vehicles parked until the visitor
    // actually asks to board and the room grants a seat.
    await b.evaluate(() => (location.hash = 'at=168.5,-109,3.141593,0,1.8,2,first,cart,0'))
    await expect(b.locator('.mode.selected')).toHaveText(/Walk/)
    await expect(b.locator('#interact')).toHaveText('Drive cart')
    await expect(b.locator('#interact')).not.toHaveClass(/in-cart/)
    await b.evaluate(() => (location.hash = 'carts'))
    await a.keyboard.press('e')
    await expect(b.locator('#interact')).toHaveText('Ride along')
    // Delay delivery to the requesting player only. The real local room
    // grants the passenger seat just before that player opens a report.
    await b.evaluate(() => {
      const socket = window.roomSocket, receive = socket.onmessage, pending = []
      socket.onmessage = event => pending.push(event)
      window.deliver = () => {
        socket.onmessage = receive
        for (const event of pending) receive.call(socket, event)
      }
    })
    const hasPassenger = page => page.evaluate(() =>
      window.roomUpdates.findLast(m => m.type === 'state').carts.some(c => c.passenger))
    await b.keyboard.press('e')
    await expect.poll(() => hasPassenger(a)).toBe(true)
    await expect.poll(() => hasPassenger(b)).toBe(true)
    await b.evaluate(() => new Promise(resolve => {
      addEventListener('hashchange', () => {
        window.deliver()
        resolve()
      }, { once: true })
      location.hash = 'at=168.5,-109,3.141593,0,1.8,2,first,cart,0'
    }))
    await expect.poll(() => hasPassenger(a)).toBe(false)
    await expect.poll(() => hasPassenger(b)).toBe(false)
    await expect(b.locator('#interact')).toBeVisible()
    await expect(b.locator('#interact')).toHaveText('Ride along')
    await expect(b.locator('#interact')).not.toHaveClass(/in-cart/)
    await b.keyboard.press('e')
    await expect(b.locator('#interact')).toHaveText('Leave cart')
    await click(b, 'Play together')
    await a.keyboard.down('w')
    try {
      await expect
        .poll(() =>
          b.evaluate(
            () => window.roomUpdates.findLast((m) => m.type === 'move' && m.id === 1)?.pose.z,
          ),
        )
        .toBeGreaterThan(-104)
    } finally {
      await a.keyboard.up('w')
    }
    await a.keyboard.press('e')
    await expect(a.locator('#interact')).toHaveText('Drive cart')
    await expect(b.locator('.room-list')).not.toContainText('Passenger')
    await click(b, 'Close')
    await expect(b.locator('#interact')).toHaveText('Drive cart')
    const join = async (page, hash, label) => {
      await page.evaluate((hash) => (location.hash = hash), hash)
      await expect(page.locator('#roomType')).toContainText(label)
    }
    await join(a, 'inside-051', 'Red Door')
    await shot(a, 'cafe-alone')
    await join(b, 'inside-051', 'Red Door')
    await expect
      .poll(() =>
        a.evaluate(
          () => window.roomUpdates.findLast((m) => m.type === 'move' && m.id === 2)?.pose.room,
        ),
      )
      .toBe('051')
    await b.keyboard.down('w')
    try {
      await expect(a.locator('.visitor-name')).toBeVisible()
    } finally {
      await b.keyboard.up('w')
    }
    await shot(a, 'cafe-peer')
    await shot(b, 'cafe-landscape')
    for (let cycle = 0; cycle < 2; cycle++) {
      await join(b, 'inside-052', 'Browne')
      await expect(a.locator('.visitor-name')).not.toBeVisible()
      await join(b, 'inside-051', 'Red Door')
    }
    await click(a, 'Play together')
    await click(a, 'Mute')
    await click(b, 'Play together')
    await tab(b, 'Nearby')
    await expect(b.locator('#room-panel')).toContainText('muted')
    await click(a, 'Remove')
    await click(a, 'Remove & lock')
    await expect(b.locator('#room-panel')).toContainText('closed')
    await expect(a.locator('.visitor-name')).toHaveCount(0)
    await click(a, 'Leave room')
    expect(errors).toEqual([])
  } finally {
    await ctx.close()
  }
})

test('a visitor passes the Cahill lobby glass without crossing into its chat or labels', async ({
  page: observer,
  browser,
}) => {
  const errors = []
  const ctx = await browser.newContext()
  const guest = await ctx.newPage()
  try {
    await visitor(observer, '/#room=017,main,0.57,-2.42,3.14159,-0.13', errors)
    await expect(observer.locator('#roomType')).toContainText('Cahill')
    await click(observer, 'Play together')
    await click(observer, 'Create private room')
    await click(observer, 'Copy invitation')
    await visitor(guest, await observer.evaluate(() => window.invite), errors)
    await click(guest, 'Join room')
    await expect(observer.locator('.room-player')).toHaveCount(2)
    for (const page of [observer, guest]) await click(page, 'Close')
    // Compare the clear center of the left pane to itself. This catches
    // a frozen window even when both browsers have the right network pose.
    async function pane() {
      const png = await observer.screenshot({ clip: { x: 597, y: 339, width: 86, height: 110 } })
      return observer.evaluate(async (encoded) => {
        const img = await createImageBitmap(
          await (await fetch('data:image/png;base64,' + encoded)).blob(),
        )
        const ctx = new OffscreenCanvas(8, 10).getContext('2d')
        ctx.drawImage(img, 0, 0, 8, 10)
        img.close()
        return [...ctx.getImageData(0, 0, 8, 10).data]
      }, png.toString('base64'))
    }
    const empty = await pane()
    async function difference() {
      const pixels = await pane()
      return pixels.reduce((sum, c, i) => sum + Math.abs(c - empty[i]), 0) / pixels.length
    }
    await shot(observer, 'glass-empty')
    const outside = async (x) => {
      await guest.evaluate((x) => (location.hash = 'at=' + x + ',228.4,3.14,0,1.7,0'), x)
      await expect
        .poll(() =>
          observer.evaluate(
            () => window.roomUpdates.findLast((m) => m.type === 'move' && m.id === 2)?.pose.x,
          ),
        )
        .toBeCloseTo(x, 1)
      await expect(observer.locator('.visitor-name')).not.toBeVisible()
    }
    await outside(-74.25)
    await expect.poll(difference).toBeGreaterThan(12)
    await shot(observer, 'glass-door')
    await outside(-71.1)
    await expect.poll(difference).toBeLessThan(6)
    await shot(observer, 'glass-side')
    await click(guest, 'Play together')
    await expect(guest.locator('.room-list')).toContainText('Indoors')
    await tab(guest, 'Nearby')
    await click(guest, 'Hello!')
    await expect(guest.locator('.room-log')).toContainText('Hello!')
    expect(
      await observer.evaluate(() => window.roomUpdates.some((m) => m.type === 'message')),
    ).toBe(false)
    await shot(guest, 'glass-chat')
    expect(errors).toEqual([])
  } finally {
    await ctx.close()
  }
})

test.describe('small touch screens', () => {
  test.use({ viewport: { width: 320, height: 568 }, isMobile: true, hasTouch: true })
  test('a host and passenger can rotate during a shared ride and still manage the room', async ({
    page: host,
    browser,
  }) => {
    const errors = []
    const ctx = await browser.newContext({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
      deviceScaleFactor: 1,
    })
    const guest = await ctx.newPage()
    const tap = (page, button) => named(page, button).tap()
    async function within(page, label) {
      await shot(page, label)
      const over = await page.locator('dialog[open]').evaluate((panel) => {
        const rect = panel.getBoundingClientRect()
        const limits = [Math.max(0, rect.left), Math.min(innerWidth, rect.right)]
        const errors = []
        if (panel.scrollWidth > panel.clientWidth + 1)
          errors.push('scroll ' + (panel.scrollWidth - panel.clientWidth))
        for (const el of panel.querySelectorAll(
          'button,input,.room-player strong,.room-player small',
        )) {
          const { left, right, width } = el.getBoundingClientRect()
          if (width > 0 && (left < limits[0] - 1 || right > limits[1] + 1))
            errors.push(el.textContent || el.tagName)
        }
        return errors
      })
      expect.soft(over, label).toEqual([])
    }
    try {
      await visitor(host, '/#carts', errors)
      await tap(host, 'Play together')
      await tap(host, 'Create private room')
      await tap(host, 'Copy invitation')
      await visitor(guest, await host.evaluate(() => window.invite), errors)
      await tap(guest, 'Join room')
      await expect(host.locator('.room-list')).toContainText('Comet')
      await within(host, 'host-small')
      await tap(host, 'Mute')
      await expect(named(host, 'Unmute')).toBeVisible()
      await tap(host, 'Remove')
      await expect(named(host, 'Remove & lock')).toBeVisible()
      await within(host, 'host-confirm')
      await host.setViewportSize({ width: 568, height: 320 })
      await within(host, 'host-rotated')
      await tap(host, 'Unmute')
      await expect(named(host, 'Mute')).toBeVisible()
      await tap(host, 'Close')
      await tap(guest, 'Close')
      await guest.evaluate(() => (location.hash = 'carts'))
      await expect(guest.locator('#interact')).toHaveText('Drive cart')
      await host.locator('#interact').tap()
      await expect(guest.locator('#interact')).toHaveText('Ride along')
      await guest.locator('#interact').tap()
      await expect(guest.locator('#interact')).toHaveText('Leave cart')
      await guest.setViewportSize({ width: 844, height: 390 })
      await host.setViewportSize({ width: 320, height: 568 })
      await expect(host.locator('#stick')).toBeVisible()
      await expect(guest.locator('#stick')).toBeHidden()
      await expect(guest.locator('#interact')).toBeInViewport()
      const clearAction = async (p) => {
        await expect(p.locator('#interact.in-cart')).toBeInViewport({ ratio: 0.99 })
        const overlap = await p.locator('#interact').evaluate((button) => {
          const b = button.getBoundingClientRect()
          return [...document.querySelectorAll('#stick,#actions,#modes,#tools,#mini')]
            .filter((el) => {
              const r = el.getBoundingClientRect()
              return (
                r.width > 0 &&
                r.left < b.right &&
                r.right > b.left &&
                r.top < b.bottom &&
                r.bottom > b.top
              )
            })
            .map((el) => el.id)
        })
        expect.soft(overlap).toEqual([])
      }
      await expect(host.locator('#brand svg')).toBeVisible()
      await clearAction(host)
      await clearAction(guest)
      await shot(host, 'driving-small')
      await shot(guest, 'riding-wide')
      for (const player of [host, guest]) {
        await player.keyboard.press('v')
        expect(await player.evaluate(() => localStorage.getItem('princeton.groundView'))).toBe('first')
      }
      await expect(host.locator('#interact')).toHaveText('Park cart')
      await expect(guest.locator('#interact')).toHaveText('Leave cart')
      await expect(guest.locator('#stick')).toBeHidden()
      await shot(host, 'driver-eye')
      await shot(guest, 'passenger-eye')
      for (const player of [host, guest]) await player.keyboard.press('v')
      await host.setViewportSize({ width: 568, height: 320 })
      await clearAction(host)
      await shot(host, 'driving-short')
      await tap(guest, 'Play together')
      await within(guest, 'passenger-list')
      await tab(guest, 'Nearby')
      await guest.getByLabel('Message nearby').fill('See you at the cafe')
      await guest.setViewportSize({ width: 390, height: 844 })
      await expect(guest.getByLabel('Message nearby')).toHaveValue('See you at the cafe')
      await within(guest, 'passenger-chat')
      await tap(guest, 'Close')
      await guest.locator('#interact').tap()
      await expect(guest.locator('#interact')).toHaveText('Ride along')
      await host.locator('#interact').tap()
      await expect(host.locator('#interact')).not.toHaveClass(/in-cart/)
      await tap(guest, 'Play together')
      await tab(guest, 'People')
      await tap(guest, 'Leave room')
      await tap(host, 'Play together')
      await tab(host, 'People')
      await tap(host, 'Leave room')
      expect(errors).toEqual([])
    } finally {
      await ctx.close()
    }
  })
})

test('track teammates while stationary, on the open map and across floors', async ({
  page: a,
  browser,
}) => {
  const errors = []
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  })
  const b = await ctx.newPage()
  const go = (page, hash) => page.evaluate((h) => (location.hash = h), hash)
  try {
    await visitor(a, '/#carts', errors)
    await click(a, 'Play together')
    await click(a, 'Create private room')
    await click(a, 'Copy invitation')
    const url = await a.evaluate(() => window.invite)
    await visitor(b, url, errors)
    await click(b, 'Join room')
    await expect(b.locator('.room-list')).toContainText('Comet')
    for (const page of [a, b]) await click(page, 'Close')
    await go(b, 'at=-70,110,0,-0.2,6,1')
    await expect(a.locator('.team-mini .directional')).toHaveCount(1)
    await expect(a.locator('.team-edge')).toContainText(/Comet · \d+ m/)
    await expect(b.locator('.team-edge')).toContainText('Quasar')
    await shot(a, 'marker-far')
    await shot(b, 'marker-mobile')
    await a.keyboard.press('m')
    const pin = a.locator('#atlas .team-pin')
    await expect(pin).toHaveCount(1)
    await expect(pin).toContainText('Comet')
    const left = () => pin.evaluate((node) => node.style.left)
    const start = await left()
    await go(b, 'at=90,150,0,-0.2,6,1')
    await expect.poll(left).not.toEqual(start)
    const tag = pin.locator('.person-chip')
    await expect(tag).toBeVisible()
    await expect.poll(() => tag.evaluate((el) => {
      const a = el.getBoundingClientRect()
      return Array.from(document.querySelectorAll('#pins button')).some((place) => {
        const b = place.getBoundingClientRect()
        return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top
      })
    })).toBe(false)
    await shot(a, 'marker-atlas')
    await a.evaluate(() => window.roomSocket.close(4010, 'map reconnect'))
    await expect
      .poll(() => a.evaluate(() => window.roomUpdates.filter((m) => m.type === 'joined').length))
      .toBe(2)
    await expect(pin).toContainText('Comet')
    await go(b, 'inside-043-b')
    await expect(pin).toContainText('Fairchild · B')
    await go(b, 'inside-043-2')
    await expect(pin).toContainText('Fairchild · 2')
    await shot(a, 'marker-floor')
    await a.keyboard.press('Escape')
    await go(b, 'carts')
    await expect(a.locator('.team-atlas')).toHaveCount(0)
    await expect(a.locator('.team-mini .directional')).toHaveCount(0)
    await expect(a.locator('.team-edge .team-pin')).toHaveCount(0)
    // Fill the remaining slots with six lightweight clients. Their markers
    // must fit on a small screen even if players share a scarf or heading.
    await b.evaluate(async (url) => {
      const [room, key] = new URL(url).hash.slice(8).split('.')
      window.others = []
      for (let i = 0; i < 6; i++)
        await new Promise((resolve, reject) => {
          const ws = new WebSocket('ws://' + location.host + '/_room/' + room, [
            'campus-room-v2',
            'join',
            key,
          ])
          window.others.push(ws)
          ws.onerror = () => reject(Error('extra player failed to join'))
          ws.onmessage = (e) => {
            if (JSON.parse(e.data).type !== 'joined') return
            const angle = (i * Math.PI) / 3
            ws.send(
              JSON.stringify({
                type: 'move', seq: 1,
                pose: {
                  room: '',
                  // Fly above the campus so synthetic spawns clear roofs and trees.
                  mode: 1,
                  x: 168 + 220 * Math.sin(angle),
                  z: -109 + 220 * Math.cos(angle),
                  y: 80,
                  pitch: 0,
                  yaw: 0,
                },
              }),
            )
            resolve()
          }
        })
    }, url)
    await expect(b.locator('#together')).toHaveAttribute('data-count', '8')
    await expect
      .poll(() =>
        b
          .locator('.team-edge .team-pin')
          .evaluateAll((nodes) => nodes.map((n) => n.getAttribute('aria-label')).join(' ')),
      )
      .toContain('Photon')
    for (const [width, height] of [
      [390, 844],
      [844, 390],
    ]) {
      await b.setViewportSize({ width, height })
      await expect
        .poll(() =>
          b.locator('.team-edge .team-pin').evaluateAll((nodes) => {
            const rects = nodes.map((node) => node.getBoundingClientRect())
            const controls = Array.from(document.querySelectorAll('#interact,#stick,#mini'), (n) =>
              n.getBoundingClientRect(),
            ).filter((r) => r.height > 0)
            // Six distant guests spaced 60 degrees apart, plus the host nearby.
            if (controls.length !== 3 || rects.length !== 6) return false
            if (rects.some((r) => !r.width || !r.height)) return false
            return rects.every(
              (r, i) =>
                controls.every(
                  (s) =>
                    s.right <= r.left ||
                    s.left >= r.right ||
                    s.bottom <= r.top ||
                    s.top >= r.bottom,
                ) &&
                r.left >= 0 &&
                r.right <= innerWidth &&
                r.top >= 0 &&
                r.bottom <= innerHeight &&
                rects
                  .slice(i + 1)
                  .every(
                    (s) =>
                      s.right <= r.left ||
                      s.left >= r.right ||
                      s.bottom <= r.top ||
                      s.top >= r.bottom,
                  ),
            )
          }),
        )
        .toBe(true)
      await shot(b, 'marker-' + width)
    }
    await go(a, 'inside-043-1')
    await expect(a.locator('#libraryLevel')).toBeVisible()
    await b.evaluate(() =>
      window.others.forEach((ws) => ws.send(JSON.stringify({ type: 'leave' }))),
    )
    await click(b, 'Play together')
    await click(b, 'Leave room')
    await expect(b.locator('.team-layer')).toHaveCount(0)
    await expect(a.locator('.team-layer')).toHaveCount(0)
    await a.keyboard.press('Escape')
    await expect(a.locator('.team-mini .team-pin')).toHaveCount(0)
    await click(a, 'Play together')
    await click(a, 'Leave room')
    expect(errors).toEqual([])
  } finally {
    await ctx.close()
  }
})

test('fixed teammate stays on the map and compass through flight, pitch and name changes', async ({
  page: a,
  browser,
}) => {
  const errors = []
  const b = await browser.newPage()
  const go = (page, hash) => page.evaluate((h) => (location.hash = 'at=' + h), hash)
  try {
    await visitor(a, '/#at=-24,-28,0,-0.12,1.7,0', errors)
    await click(a, 'Play together')
    await click(a, 'Create private room')
    await click(a, 'Copy invitation')
    await visitor(b, await a.evaluate(() => window.invite), errors)
    await click(b, 'Join room')
    const name = b.getByLabel('Display name')
    await expect(name).toHaveAttribute('placeholder', 'Comet')
    await name.fill('Blue Jay')
    await click(b, 'Save name')
    await expect(a.locator('.room-list')).toContainText('Blue Jay')
    await click(b, 'Jade scarf')
    await shot(b, 'display-name')
    for (const p of [a, b]) await click(p, 'Close')
    await go(b, '6,-88,0,-0.1,80,1')
    const dot = a.locator('.team-compass i')
    const pin = a.locator('.team-mini .team-pin')
    await expect(dot).toHaveAttribute('aria-label', 'Blue Jay')
    await expect(dot).toHaveClass(/airborne/)
    const offset = () =>
      dot.evaluate((node) => {
        const rect = node.getBoundingClientRect()
        const ruler = document.querySelector('#compass').getBoundingClientRect()
        return [
          rect.x + rect.width / 2 - ruler.x - ruler.width / 2,
          rect.y + rect.height / 2 - ruler.y,
        ].map(Math.round)
      })
    const relativeX = () =>
      pin.evaluate((n) => Math.round((parseFloat(n.style.left) / 100 - 0.5) * 256))
    await expect.poll(relativeX).toBe(30)
    await expect.poll(offset).toEqual([34, 42])
    await shot(a, 'flight-bearing')
    await shot(b, 'flying-scarf')
    await go(a, '-20,-28,0,-0.46,50,1')
    await expect.poll(relativeX).toBe(26)
    await expect.poll(offset).toEqual([30, 42])
    await go(a, '-20,-28,0,0.36,50,1')
    await expect.poll(offset).toEqual([30, 42])
    await go(b, '-24,-33,0,-0.12,1.7,0')
    await expect(pin).not.toHaveClass(/airborne/)
    await expect
      .poll(() => a.locator('.team-edge .team-pin').evaluate((n) => parseFloat(n.style.top)))
      .toBeGreaterThan(70)
    await shot(a, 'ground-bearing')
    await go(a, '-24,-28,0,-0.12,1.7,0')
    await expect(a.locator('.visitor-name:visible')).toHaveText('Blue Jay')
    await shot(a, 'walking-scarf')
    await click(b, 'Play together')
    await click(b, 'Reset')
    await expect(a.locator('.visitor-name:visible')).toHaveText('Comet')
    expect(errors).toEqual([])
  } finally {
    await b.close()
  }
})
