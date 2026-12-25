import { writeFile } from 'node:fs/promises'
import assert from 'node:assert/strict'

// Compare both lenses at the same stops without driving the rider with a
// camera script. The keyboard and interaction button are the real inputs.
export async function groundViews({ go, page, dir, shot, day, night, hold, frameSample }) {
  const stats = {}
  const capture = async (name, first) => {
    await page.waitForFunction((first) => qa.p.firstPerson === first, first, { timeout: 4000 })
    await page.evaluate(async () => {
      let last = qa.cam.fov
      for (let i = 0; i < 100; ++i) {
        await new Promise(requestAnimationFrame)
        if (qa.cam.fov === last) break
        last = qa.cam.fov
      }
    })
    const key = (first ? 'first-' : 'follow-') + name
    await shot(key)
    stats[key] = await page.evaluate(() => ({
      ...qa.last,
      body: [qa.p.x, qa.p.z, qa.p.yaw],
      camera: qa.cam.position.toArray(),
    }))
    if (first) {
      // Coasting integrates the last few millimetres over real frame intervals.
      const follow = stats['follow-' + name].body
      assert.ok(
        stats[key].body.every((v, i) => Math.abs(v - follow[i]) < 1e-5),
        name,
      )
    }
  }
  for (const first of [false, true]) {
    await page.evaluate((t) => qa.fixed(t), day)
    await go('red-door')
    if (first) await page.keyboard.press('v')
    await capture('terrace', first)
    await go('cloister-bench')
    await page.locator('#interact').filter({ hasText: 'Sit on bench' }).click({ timeout: 6000 })
    await capture('bench', first)
    await go('bike')
    await capture('bridge', first)
    await page.evaluate(() => {
      qa.p.orbit = 1.08
    })
    await capture('shoulder', first)
    await page.evaluate(() => {
      qa.p.orbit = 0
    })
    const sample = await hold('w', 140, undefined, true)
    stats[first ? 'first-ride' : 'follow-ride'] = frameSample(sample.slice(20), 'bridge')
    await page.evaluate(() => {
      qa.setMode(2)
      Object.assign(qa.p, { x: -131.015, z: -171.31, yaw: 0, pitch: -0.047 })
    })
    await hold('w', 18)
    await capture('stairs', first)
    if (first) stats.steps = await stairControls(page)
    await go('carts')
    await page.locator('#interact').filter({ hasText: 'Drive cart' }).click({ timeout: 6000 })
    await capture('drive', first)
    await page.evaluate((t) => {
      qa.fixed(t)
      qa.p.pitch = -0.43
    }, night)
    await capture('wheel', first)
  }
  await writeFile(dir + '/ground.json', JSON.stringify(stats, null, 2))
}

// Watch the centre of the real handlebar for clipping or sudden image
// jumps as each wheel crosses a riser on the north Beckman flight.
async function stairControls(page) {
  const results = await page.evaluate(async () => {
    const { p, keys, avatar, cam } = qa
    const bike = avatar.models[1]
    const point = cam.position.clone()
    const samples = []
    qa.driving = true
    try {
      for (const up of [true, false]) {
        qa.setMode(2)
        const z = up ? -171.31 : -177.81
        Object.assign(p, { x: -131.015, z, yaw: up ? 0 : Math.PI, pitch: -0.047, orbit: 0 })
        keys.KeyW = true
        let previous,
          visible = 0,
          blocked = 0,
          jump = 0
        const frames = 62
        for (let i = 0; i < frames; i++) {
          await new Promise(requestAnimationFrame)
          bike.updateMatrixWorld()
          cam.updateMatrixWorld()
          point.set(0, 1.14, -0.44).applyMatrix4(bike.matrixWorld).project(cam)
          if (Math.max(Math.abs(point.x), Math.abs(point.y), Math.abs(point.z)) < 1) visible++
          if (previous !== undefined) jump = Math.max(jump, Math.abs(point.y - previous) / 2)
          previous = point.y
          if (qa.sight(cam.position.x, cam.position.z, cam.position.y)) blocked++
        }
        samples.push({ up, frames, visible, blocked, jump, travelled: (p.z - z) * (up ? -1 : 1) })
      }
    } finally {
      keys.KeyW = false
      qa.driving = false
    }
    return samples
  })
  for (const sample of results) {
    assert.ok(sample.travelled > 6, 'Ride across the whole flight')
    assert.equal(sample.visible, sample.frames)
    assert.equal(sample.blocked, 0)
    assert.ok(sample.jump < 0.03, 'Handlebar jumped on a riser')
  }
  return results
}

// Opening a speaker can stall the first input long before the render loop
// measures a frame. Start at the actual click and measure through ignition.
async function firstDrive(page) {
  const button = page.locator('#interact').filter({ hasText: 'Drive cart' })
  await button.evaluate((el) => {
    el.addEventListener(
      'click',
      () => {
        const start = performance.now(),
          gaps = []
        qa.boarding = new Promise((resolve) => {
          let last = start
          function frame() {
            const now = performance.now()
            gaps.push(now - last)
            last = now
            if (now - start < 700) requestAnimationFrame(frame)
            else resolve({ first: gaps[0], longest: Math.max(...gaps), frames: gaps.length })
          }
          requestAnimationFrame(frame)
        })
      },
      { once: true, capture: true },
    )
  })
  await button.click({ timeout: 10000 })
  await page.waitForFunction(() => qa.fleet.active)
  return page.evaluate(() => qa.boarding)
}

// Fixed inputs on two straight sections of the actual scene. This measures
// travel in metres, independently from frame pacing in the flight benchmark.
export async function groundControls({ go, page, dir }) {
  const log = {}
  for (const vehicle of ['bike', 'cart']) {
    await go(vehicle === 'bike' ? 'bike' : 'carts')
    if (vehicle === 'cart') log.boarding = await firstDrive(page)
    const trial = await page.evaluate(async (vehicle) => {
      const { p, keys } = qa
      const home =
        vehicle === 'bike' ? { x: -32.5, z: 98, yaw: 0 } : { x: 157, z: -113, yaw: Math.PI }
      const before = () => Object.assign(p, home, { speed: 0, reverseHold: 0 })
      async function input(frames, ...pressed) {
        for (const key of ['KeyW', 'KeyS', 'ShiftLeft', 'Space']) keys[key] = pressed.includes(key)
        for (let i = 0; i < frames; i++) await new Promise(requestAnimationFrame)
        const position = Math.hypot(p.x - home.x, p.z - home.z)
        return { position, speed: p.speed, braking: p.braking, pedalling: p.pedalling }
      }
      qa.driving = true
      try {
        const summary = {}
        for (const key of ['coast', 'stop', 'reverse', 'blur']) {
          before()
          const first = await input(1, 'KeyW')
          const release = await input(29, 'KeyW')
          const next = key === 'stop' ? ['Space'] : key === 'reverse' ? ['KeyS'] : []
          if (key === 'blur') window.dispatchEvent(new Event('blur'))
          const short = await input(1, ...next)
          const end = await input(13, ...next)
          const rest = await input(key === 'reverse' ? 24 : 60, ...next)
          summary[key] = { first, release, short, end, rest }
          await input(1)
        }
        return summary
      } finally {
        qa.driving = false
        keys.KeyW = keys.KeyS = keys.Space = false
        qa.setMode(0)
      }
    }, vehicle)
    log[vehicle] = trial
    await writeFile(dir + '/vehicle-controls.json', JSON.stringify(log, null, 2))
    const { coast, stop, reverse, blur } = trial
    assert.ok(coast.first.speed > 0 && coast.first.speed < 2)
    assert.ok(coast.release.speed > 9 && coast.release.speed < 11)
    assert.ok(coast.short.position > coast.release.position && !coast.short.pedalling)
    assert.ok(Math.abs(coast.rest.position - 5.5) < 0.02)
    assert.equal(coast.rest.speed, 0)
    assert.ok(stop.short.braking)
    assert.ok(
      stop.rest.position < coast.rest.position - 0.8 && stop.rest.position > stop.release.position,
    )
    assert.equal(stop.end.speed, 0)
    assert.equal(reverse.end.speed, 0)
    assert.ok(reverse.rest.speed < -4 && reverse.rest.position < reverse.end.position)
    assert.equal(blur.short.speed, 0)
    assert.equal(blur.rest.position, blur.release.position)
  }
  if (process.env.MOBILE === '1') {
    await go('bike')
    log.touch = await touchControls(page)
    await writeFile(dir + '/vehicle-controls.json', JSON.stringify(log, null, 2))
    const { touchEnd: released, touchCancel: cancelled } = log.touch
    assert.ok(released.yaw > 0 && cancelled.yaw > 0)
    assert.ok(released.extra > 0.2)
    assert.equal(cancelled.extra, 0)
    assert.equal(cancelled.speed, 0)
  }
  return log
}

// Send a real diagonal pointer through Chromium's emulated touchscreen.
// Lifting a finger lets the rider coast. An OS cancellation suspends input.
async function touchControls(page) {
  const input = await page.context().newCDPSession(page)
  const stick = await page.locator('#stick').boundingBox()
  const x = stick.x + stick.width / 2,
    y = stick.y + stick.height / 2
  const send = (type, ...touchPoints) =>
    input.send('Input.dispatchTouchEvent', { type, touchPoints })
  const results = {}
  try {
    for (const end of ['touchEnd', 'touchCancel']) {
      await page.evaluate((end) => {
        qa.setMode(2)
        qa.driving = true
        Object.assign(qa.p, { x: -32.5, z: 98, yaw: 0 })
        window.addEventListener(
          end === 'touchEnd' ? 'pointerup' : 'pointercancel',
          () => {
            const { x, z, yaw, speed } = qa.p
            qa.lifted = { x, z, yaw, speed }
          },
          { once: true },
        )
      }, end)
      await send('touchStart', { id: 1, x, y })
      await send('touchMove', { id: 1, x: x + 9, y: y - 33 })
      await page.waitForFunction(() => qa.p.speed > 5, null, { timeout: 3000 })
      await send(end)
      await page.waitForFunction(() => !qa.p.speed, null, { timeout: 4000 })
      results[end] = await page.evaluate(() => {
        const { x, z, yaw, speed } = qa.lifted
        return { yaw, speed, extra: Math.hypot(qa.p.x - x, qa.p.z - z) }
      })
    }
    return results
  } finally {
    await page.evaluate(() => (qa.driving = false))
    await input.detach()
  }
}
