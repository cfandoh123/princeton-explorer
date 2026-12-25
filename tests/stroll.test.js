import { test, expect } from 'vitest'
import { Scene } from 'three'
import { paceRoute, rejoinPhase, turnout } from '../src/stroll'
import { walkers } from '../src/walkers'
import { greeting } from '../src/students'

test.each([0, 1, 4, 25])(
  'walker %i slows, turns without snapping and stays on the checked segment',
  (id) => {
    const walker = { id, phase: 0.13, speed: 1.34 }
    let prev,
      rest = 0,
      turns = 0
    for (let i = 0; i < 960; i++) {
      const step = (i * walker.speed) / 20
      const here = paceRoute(walker, step, 6)
      expect(here.u).toBeGreaterThanOrEqual(1)
      expect(here.u).toBeLessThanOrEqual(5)
      if (prev) {
        const angle = here.rotation - prev.rotation
        expect(Math.abs(Math.atan2(Math.sin(angle), Math.cos(angle)))).toBeLessThan(0.41)
        expect(Math.abs(here.u - prev.u)).toBeLessThanOrEqual(0.068)
        if (here.reverse !== prev.reverse) turns++
      }
      expect(here.pace).toBeGreaterThanOrEqual(0)
      expect(here.pace).toBeLessThanOrEqual(1)
      if (here.pace === 0) rest++
      prev = here
    }
    expect(turns).toBeGreaterThan(4)
    if (id === 1) expect(rest).toBeGreaterThan(20)
  },
)
test('a walker called away can return to either end of their footway or anywhere between', () => {
  for (const length of [6, 13, 50])
    for (const u of [1, 1.01, 1.29, 3, length - 1.066, length - 1]) {
      const p = { id: 1, speed: 1.32 }
      for (const step of [0, 4.3, 1795]) {
        p.phase = rejoinPhase(p, step, length, u)
        expect(paceRoute(p, step, length).u).toBeCloseTo(u, 5)
      }
    }
})
test('the late schedule keeps the first meeting and the paths shifted to the colleges', () => {
  const count = (period, moved) =>
    Array.from({ length: 80 }, (_, id) => turnout(id, period, moved)).filter(Boolean).length
  expect(count(0, false)).toBe(80)
  expect(count(2, false)).toBe(80)
  expect(count(3, false)).toBeLessThan(65)
  expect(count(3, false)).toBeGreaterThan(43)
  expect(count(3, true)).toBe(80)
  expect(turnout(0, 3, false)).toBe(true)
})
test('a nearby walker stays visible across schedule changes and can finish out of view', () => {
  const tick = walkers(
    new Scene(),
    {
      buildings: [],
      paths: [
        [
          [
            [280, -310],
            [294, -310],
          ],
          null,
          'footway',
        ],
      ],
    },
    () => 0,
    () => false,
  )
  const p = { x: 292, z: -310, yaw: 0 }
  const find = (hour, time, eye = p) => tick(time, eye, false, hour, p, {}, 0, 'none').friend
  expect(find(15, 0)?.id).toBe(1)
  expect(find(21, 50)?.id).toBe(1)
  find(21, 100, { x: 20, z: 10 })
  expect(find(21, 150)).toBeFalsy()
  find(10, 200, { x: 20, z: 10 })
  expect(find(10, 250)?.id).toBe(1)
})
test('the same short greeting can acknowledge a shower, without claiming clear weather', () => {
  expect(greeting(0, 0, 'rain')).toContain('rain')
  expect(greeting(0, 0)).not.toBe(greeting(0, 0, 'rain'))
  expect(greeting(0, 0, 'fair')).toBe(greeting(0, 0))
})
