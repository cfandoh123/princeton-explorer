import { test, expect } from 'vitest'
import { glowRange, glowSizes, glowSteps, glowStrength } from '../src/glow'

test('the glow is drawn from ever smaller copies of the picture', () => {
  expect(glowSizes(1280, 720, 5)).toEqual([[640, 360], [320, 180], [160, 90], [80, 45], [40, 23]])
  // A very small window still gets copies it can draw into.
  for (const [width, height] of glowSizes(3, 2, 6)) expect(Math.min(width, height)).toBeGreaterThanOrEqual(2)
  expect(glowSizes(1280, 720, 0)).toEqual([])
})

test('phones and the lighter graphics levels get no glow', () => {
  expect(glowSteps.low).toBeUndefined()
  expect(glowSteps.performance).toBeUndefined()
  expect(glowSteps.balanced).toBeLessThan(glowSteps.high)
  expect(glowSteps.high).toBeLessThan(glowSteps.maximum)
})

test('what counts as bright follows the hour', () => {
  const [dayStart, dayFull] = glowRange(0)
  const [nightStart, nightFull] = glowRange(1)
  // By day, grass and blue sky stay out of it.
  expect(dayStart).toBeGreaterThan(0.5)
  // A lit window at night is about a third as bright as white in daylight.
  expect(nightStart).toBeLessThan(0.2)
  expect(nightFull).toBeLessThan(0.5)
  for (const night of [0, 0.25, 0.5, 0.75, 1]) {
    const [start, full] = glowRange(night)
    expect(full).toBeGreaterThan(start + 0.3)
  }
  expect(glowRange(7)).toEqual(glowRange(1))
  expect(glowRange(-2)).toEqual(glowRange(0))
  expect(glowStrength(1)).toBeGreaterThan(glowStrength(0))
  expect(glowStrength(3)).toBe(glowStrength(1))
  expect(dayFull).toBeGreaterThan(1)
})
