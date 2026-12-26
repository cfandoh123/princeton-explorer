import { expect, test } from '@playwright/test'

// The field goal is kicked on Powers Field itself, at the north posts, by
// the tiger.
test('the tiger kicks field goals on Powers Field', async ({ page }) => {
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text())
  })
  // Start on foot at midfield, as someone who has walked into the stadium.
  await page.goto('./#view=512,26,0,0,2,0')
  await expect(page.locator('#loading')).toHaveCount(0, { timeout: 240000 })
  const kicker = () => page.evaluate(() => window.explorer.kicker.state)
  await expect(page.locator('#interact')).toContainText('Kick a field goal')
  await page.keyboard.press('KeyE')
  await expect(page.locator('dialog h2')).toHaveText('Field goal')
  await expect(page.locator('dialog [data-round]')).toHaveCount(2)
  await page.locator('dialog [data-round="five"]').click()
  await expect.poll(async () => (await kicker()).active).toBe(true)
  await expect(page.locator('#kicks')).toBeVisible()
  await expect(page.locator('#kickFrom')).toHaveText('Five kicks')
  await expect(page.locator('#kickCount')).toContainText('Kick 1 of 5')
  await expect(page.locator('#kickYards')).toHaveText('22 yards')
  await expect(page.locator('#kickWind')).toContainText(/Wind \d+ mph|No wind/)
  // The rest of the screen is cleared for the game.
  await expect(page.locator('#modes')).toBeHidden()
  await expect(page.locator('#interact')).toBeHidden()
  // The tiger jogs to the ball, on foot, and stands behind it facing the posts.
  await expect.poll(async () => (await kicker()).phase, { timeout: 60000 }).toBe('aim')
  const stance = await page.evaluate(() => {
    const { p, mode, kicker, ground } = window.explorer, { ball, spot } = kicker.state
    return { mode, at: [p.x, p.z], ball, spot, teed: ball[1] - ground(ball[0], ball[2]), posed: !!p.lift }
  })
  expect(stance.mode).toBe(0)
  const away = Math.hypot(stance.ball[0] - stance.at[0], stance.ball[2] - stance.at[1])
  expect(away).toBeGreaterThan(2.5)
  expect(away).toBeLessThan(3.5)
  expect(stance.posed).toBe(true)
  // The ball stands on its tee.
  expect(stance.teed).toBeGreaterThan(.1)
  expect(stance.teed).toBeLessThan(.25)
  // 22 yards out, in the middle of the field.
  expect(stance.spot[0]).toBeCloseTo(0, 6)
  expect(stance.spot[1]).toBeCloseTo(22 * .9144, 6)
  // The green on the bar begins where the kick has the leg to get there.
  const first = await kicker()
  expect(first.need).toBeGreaterThan(.1)
  expect(first.need).toBeLessThan(.35)
  expect(Math.abs(first.aim)).toBeLessThanOrEqual(1)

  // Stop the line near the middle of the posts, then hold until the bar is
  // well into the green, and let go. Done inside the page, frame by frame,
  // so that a slow machine aims as truly as a fast one.
  const strike = (aim, level) => page.evaluate(([aim, level]) => new Promise((done) => {
    const game = window.explorer.kicker
    const frame = () => {
      const { phase, aim: now, level: filled } = game.state
      if (phase === 'aim' && Math.abs(now - aim) < .22) {
        game.hold(true)
        game.hold(false)
      } else if (phase === 'set') game.hold(true)
      else if (phase === 'charge' && filled >= level) {
        game.hold(false)
        return done()
      }
      requestAnimationFrame(frame)
    }
    requestAnimationFrame(frame)
  }), [aim, level])
  // What happens is watched from inside the page too.
  await page.evaluate(() => {
    const seen = window.seen = { phases: [], strode: false, swung: false, lowest: Infinity, last: null }
    const frame = () => {
      const { kicker, p, ground } = window.explorer, { phase, ball } = kicker.state
      if (seen.phases.at(-1) !== phase) seen.phases.push(phase)
      if (phase === 'run' && !p.lift) seen.strode = true
      if (phase === 'strike' && p.lift?.kick !== undefined) seen.swung = true
      if (phase === 'watch') {
        seen.lowest = Math.min(seen.lowest, ball[1] - ground(ball[0], ball[2]))
        seen.last = ball
      }
      requestAnimationFrame(frame)
    }
    requestAnimationFrame(frame)
  })
  await strike(0, .45)
  await expect.poll(async () => (await kicker()).kick, { timeout: 60000 }).toBe(1)
  const made = await kicker()
  expect(Math.abs(made.aim)).toBeLessThan(.22)
  expect(made.level).toBeGreaterThanOrEqual(.45)
  expect(made.level).toBeLessThan(.7)
  expect(made.last).toEqual({ good: true, call: 'It is good!' })
  expect(made.made).toBe(1)
  expect(made.longest).toBe(22)
  await expect(page.locator('#kickPips li.in')).toHaveCount(1)
  await expect(page.locator('#kickCall')).toHaveText('It is good!')

  // The second kick is from 30 yards, on the left hash.
  await expect.poll(async () => (await kicker()).phase, { timeout: 60000 }).toBe('aim')
  // For the first the tiger ran up, swung a leg at the ball and watched it
  // go, then jogged to the next one.
  const seen = await page.evaluate(() => window.seen)
  expect(seen.phases.join(' ')).toBe('aim set charge run strike watch walk aim')
  expect(seen.strode).toBe(true)
  expect(seen.swung).toBe(true)
  // The ball went over the end line, 22 yards on, and came down behind the
  // posts without sinking into the ground.
  const far = Math.hypot(stance.ball[0] - stance.at[0], stance.ball[2] - stance.at[1])
  const on = [(stance.ball[0] - stance.at[0]) / far, (stance.ball[2] - stance.at[1]) / far]
  const flown = (seen.last[0] - stance.ball[0]) * on[0] + (seen.last[2] - stance.ball[2]) * on[1]
  expect(flown).toBeGreaterThan(22 * .9144)
  expect(flown).toBeLessThan(22 * .9144 + 45)
  expect(seen.lowest).toBeGreaterThan(.05)
  // Tapped with the Space bar and not held, a kick has no leg and falls short.
  await expect(page.locator('#kickYards')).toHaveText('30 yards')
  await expect(page.locator('#kickCount')).toContainText('Kick 2 of 5 · 1 made')
  const second = await kicker()
  expect(second.spot[0]).toBeLessThan(-6)
  expect(second.need).toBeGreaterThan(first.need)
  await page.keyboard.press('Space')
  await expect.poll(async () => (await kicker()).phase).toBe('set')
  await page.keyboard.press('Space')
  await expect.poll(async () => (await kicker()).kick, { timeout: 60000 }).toBe(2)
  const short = await kicker()
  expect(short.last).toEqual({ good: false, call: 'Short.' })
  expect(short.made).toBe(1)
  expect(short.missed).toBe(1)
  await expect(page.locator('#kickPips li.out')).toHaveCount(1)

  // The button on the screen aims and kicks too.
  await expect.poll(async () => (await kicker()).phase, { timeout: 60000 }).toBe('aim')
  const button = page.locator('#kickGo')
  await expect(button).toContainText('Set the aim')
  const box = await button.boundingBox()
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.down()
  await page.mouse.up()
  await expect.poll(async () => (await kicker()).phase).toBe('set')
  await expect(button).toContainText('Hold for power')
  await page.mouse.down()
  await page.waitForFunction(() => window.explorer.kicker.state.level >= .5, null, { polling: 'raf', timeout: 60000 })
  await page.mouse.up()
  await expect.poll(async () => (await kicker()).kick, { timeout: 60000 }).toBe(3)
  expect(typeof (await kicker()).last.good).toBe('boolean')

  // Going long starts from 25 yards and counts the misses.
  await page.evaluate(() => window.explorer.kicker.start('long'))
  await expect(page.locator('#kickFrom')).toHaveText('Go long')
  await expect(page.locator('#kickYards')).toHaveText('25 yards')
  await expect(page.locator('#kickCount')).toContainText('3 misses left')
  const long = await kicker()
  expect(long.kind).toBe('long')
  expect(long.kick).toBe(0)

  // Esc ends the game and gives the campus back.
  await page.keyboard.press('Escape')
  await expect.poll(async () => (await kicker()).active).toBe(false)
  await expect(page.locator('#kicks')).toBeHidden()
  await expect(page.locator('#modes')).toBeVisible()
  expect(await page.evaluate(() => window.explorer.p.lift ?? null)).toBe(null)
  // The walk across the field works as before.
  const from = await page.evaluate(() => [window.explorer.p.x, window.explorer.p.z])
  await page.keyboard.down('KeyS')
  await expect.poll(async () => {
    const [x, z] = await page.evaluate(() => [window.explorer.p.x, window.explorer.p.z])
    return Math.hypot(x - from[0], z - from[1])
  }, { timeout: 60000 }).toBeGreaterThan(.5)
  await page.keyboard.up('KeyS')
  expect(errors).toEqual([])
})
