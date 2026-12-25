import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { freeThrow, made, meter, basket } from '../src/games/hoops'
import {
  bonfireDrop, bonfireStart, course, crewPhase, crewPull, crewStart, crewStep, kick, kicks, posts, split, stroke, swing,
  tiers, trail, trailRead,
} from '../src/games/rules'

test('a free throw released in the band drops through the hoop, and others miss', () => {
  expect(meter(0)).toBe(0)
  expect(meter(1)).toBe(1)
  expect(meter(1.5)).toBeCloseTo(.5)
  for (const power of [.7, .76, .82]) {
    expect(made(power)).toBe(true)
    const path = freeThrow(power)
    // The ball passes down through the ring, over its centre.
    let through = false
    for (let t = 0; t < 1.3; t += .005) {
      const [x, y, z] = path(t)
      if (Math.abs(y - basket.height) < .06 && Math.hypot(x, z) < basket.radius - basket.ball) through = true
    }
    expect(through).toBe(true)
  }
  for (const power of [.1, .5, .95]) {
    expect(made(power)).toBe(false)
    expect(freeThrow(power)(1.2)[1]).toBeGreaterThanOrEqual(basket.ball - 1e-6)
  }
})

// Row a piece, pulling `late` seconds after every catch.
function row(late, frame = 1 / 60) {
  const r = crewStart()
  let frames = 0
  while (r.finish === undefined && frames++ < 60 * 400) {
    crewStep(r, frame)
    const beat = Math.round(r.time / stroke)
    if (late !== undefined && r.time >= 0 && beat > r.beat && r.time >= beat * stroke + late) crewPull(r)
  }
  return r
}

test('a crew that pulls on the catch finishes the course faster than one that is late', () => {
  const good = row(0), late = row(.3)
  expect(good.distance).toBe(course)
  expect(good.finish).toBeGreaterThan(30)
  expect(good.finish).toBeLessThan(50)
  expect(good.hits).toBe(good.strokes)
  expect(late.hits).toBe(0)
  expect(late.finish).toBeGreaterThan(good.finish + 8)
  // The same piece at a slow frame rate comes in at the same time.
  expect(row(0, 1 / 20).finish).toBeCloseTo(good.finish, 0)
})

test('rowing waits for the start, counts one pull a stroke and drifts when the crew stops', () => {
  const r = crewStart()
  expect(crewPull(r)).toBe('early')
  crewStep(r, 3)
  expect(r.time).toBe(0)
  expect(crewPull(r)).toBe('on')
  expect(crewPull(r)).toBe('repeat')
  crewStep(r, stroke)
  // A stroke later the oars are at the catch again.
  expect(Math.min(crewPhase(r.time), 1 - crewPhase(r.time))).toBeCloseTo(0, 5)
  crewStep(r, 30)
  expect(r.speed).toBeLessThan(1.3)
  expect(r.finish).toBeUndefined()
  expect(split(0)).toBe('–:––')
  expect(split(5)).toBe('1:40')
})

test('a hand that is a little late still lights the bonfire, and a very late one does not', () => {
  const build = (late) => {
    const s = bonfireStart()
    let time = 0
    while (!s.done) {
      const height = s.stack.length, target = s.stack.at(-1).x
      // Step to the next moment the swinging tier crosses the middle of the one below.
      let before = swing(time, height) - target
      for (;;) {
        time += .001
        const now = swing(time, height) - target
        if (before * now <= 0) break
        before = now
      }
      bonfireDrop(s, swing(time + late, height))
      time += late + .25
    }
    return s
  }
  // A touch screen adds about 20 ms; a person's own timing adds more.
  expect(build(.02).lit).toBe(true)
  expect(build(.02).perfect).toBe(tiers)
  expect(build(.04).lit).toBe(true)
  expect(build(.12).lit).toBe(false)
})

test('the bonfire is lit by ten tiers and lost by one that misses the stack', () => {
  const s = bonfireStart()
  for (let i = 0; i < tiers - 1; i++) expect(bonfireDrop(s, 0)).toBe('perfect')
  expect(s.done).toBe(false)
  expect(bonfireDrop(s, 0)).toBe('lit')
  expect(s.lit).toBe(true)
  expect(s.stack).toHaveLength(tiers + 1)
  expect(bonfireDrop(s, 0)).toBeUndefined()

  const t = bonfireStart()
  expect(bonfireDrop(t, .4)).toBe('placed')
  expect(t.stack[1].w).toBeCloseTo(.7)
  expect(t.stack[1].x).toBeCloseTo(.2)
  expect(bonfireDrop(t, 1.2)).toBe('miss')
  expect(t.done).toBe(true)
  expect(t.lit).toBe(false)
  for (let time = 0; time < 20; time += .1) expect(Math.abs(swing(time, 4))).toBeLessThanOrEqual(1.35)
})

test('a straight kick with enough leg is good from every mark, and the misses are called', () => {
  for (const yards of kicks) {
    const result = kick(0, .7, yards)
    expect(result.good, yards + ' yards').toBe(true)
    expect(result.call).toBe('Good!')
    const end = result.at(result.time)
    expect(end.height).toBeGreaterThan(posts.bar)
    expect(end.forward).toBeCloseTo(yards * .9144, 3)
  }
  expect(kick(0, 0, 45).call).toBe('Short')
  expect(kick(-1, .7, 35).call).toBe('Wide left')
  expect(kick(1, .7, 35).call).toBe('Wide right')
  // The wind carries a straight ball outside the upright.
  expect(kick(0, .7, 45, 2.4).call).toBe('Wide right')
  // Too much leg hooks it.
  expect(kick(.3, 1, 45).good).toBe(false)
})

test('every clue on the trail leads to a building on the map', () => {
  const campus = JSON.parse(readFileSync('public/data/princeton/campus.json', 'utf8'))
  const named = new Set(campus.buildings.filter((b) => b.campus && b.name).map((b) => b.name))
  expect(trail).toHaveLength(8)
  for (const stop of trail) {
    expect(named.has(stop.at), stop.at).toBe(true)
    expect(stop.clue).not.toContain(stop.at)
  }
  expect(trailRead('3')).toBe(3)
  expect(trailRead('99')).toBe(0)
  expect(trailRead(null)).toBe(0)
})
