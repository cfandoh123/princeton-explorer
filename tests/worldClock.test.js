import { expect, test } from 'vitest'
import { environment, changeEnvironment, worldDate, worldHour } from '../rooms/clock.js'
import { roomNow, wake, sleep } from '../rooms/lifetime.js'

test('a dormant room holds the exact simulation tick across a restart', () => {
  const s = { elapsed: 0 }
  wake(s, 100)
  expect(roomNow(s, 320)).toBe(220)
  sleep(s, 480)
  const restored = structuredClone(s)
  expect(roomNow(restored, 90000)).toBe(380)
  wake(restored, 91000)
  expect(roomNow(restored, 91100)).toBe(480)
})
test('sky and wind are anchored to room time, including after a speed change', () => {
  const w = environment(Date.UTC(2026, 11, 20, 18))
  expect(worldHour(w, 100)).toBe(14)
  const ms = worldDate(w, 12000)
  expect(changeEnvironment(w, { action: 'time', ms, speed: 60 }, 12000)).toBe(true)
  expect(worldDate(w, 13000)).toBe(ms + 60000)
  expect(changeEnvironment(w, { action: 'weather', kind: 'rain', wind: 4 }, 13000)).toBe(true)
  const last = w.climate.travel
  changeEnvironment(w, { action: 'weather', kind: 'after', wind: 0 }, 15000)
  expect(w.climate.travel - last).toBeCloseTo(8)
  for (const bad of [
    { action: 'time', ms, speed: 8000 },
    { action: 'weather', kind: 'bogus', wind: 4 },
    { action: 'season', name: 'winter' },
  ])
    expect(changeEnvironment(w, bad, 0)).toBe(false)
})
test('a summer night and a sleeping live room follow the wall clock', () => {
  const wall = Date.UTC(2026, 6, 7, 7, 15)
  const world = environment(wall)
  // 2:30 in the afternoon in Princeton, which is 18:30 UTC in summer.
  expect(world.clock.ms).toBe(Date.UTC(2026, 6, 7, 18, 30))
  const s = { world, elapsed: 0 }
  wake(s, wall)
  changeEnvironment(world, { action: 'time', live: true, speed: 1 }, 0, wall)
  sleep(s, wall + 400)
  wake(s, wall + 900000)
  expect(roomNow(s, wall + 900100)).toBe(500)
  expect(worldDate(world, 500)).toBe(wall + 900100)
})
