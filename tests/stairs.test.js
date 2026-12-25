import { test, expect } from 'vitest'
import { mappedStairs, stepIndex, walkingSurface } from '../src/stairs'
import { passableStep, groundStride } from '../src/motion'

// The stair builder draws into a batch. Here only the treads matter.
function stairs(paths, terrain) {
  const steps = stepIndex()
  const b = { steps, box() {}, cyl() {}, tread: (...args) => steps.add(...args) }
  const flights = mappedStairs(b, { paths }, terrain, terrain)
  return { flights, steps, ground: walkingSurface(terrain, steps) }
}
// Walk a straight line on short strides, as the game does, and report where it stops.
function walk(ground, [x, z], [X, Z], pad = .22) {
  const length = Math.hypot(X - x, Z - z), n = Math.ceil(length / groundStride)
  for (let i = 1; i <= n; i++) {
    const from = [x + (X - x) * (i - 1) / n, z + (Z - z) * (i - 1) / n], to = [x + (X - x) * i / n, z + (Z - z) * i / n]
    if (ground.railBlocked(...to, pad) || !passableStep(ground(...from), ground(...to))) return length * (i - 1) / n
  }
  return length
}
const flight = (line, width = 2.2) => [line, width, 'steps', '']

test('a straight flight climbs an even slope and keeps walkers on it', () => {
  const slope = (x, z) => z * .4
  const { flights, steps, ground } = stairs([flight([[0, 0], [0, 10]])], slope)
  expect(flights).toBe(1)
  expect(steps.landings).toHaveLength(1)
  expect(walk(ground, [0, -2], [0, 12])).toBeCloseTo(14, 6)
  expect(walk(ground, [0, 12], [0, -2])).toBeCloseTo(14, 6)
  // The rails stop a walker stepping off the side half way up.
  expect(walk(ground, [0, 5], [3, 5])).toBeLessThan(1)
  // A walk that turns off at the head of the flight is not fenced in.
  expect(walk(ground, [0, 10], [3, 10])).toBeCloseTo(3, 6)
  expect(walk(ground, [0, 0], [-3, 0])).toBeCloseTo(3, 6)
})

test('a flight over a sharp bank still has risers a walker can climb', () => {
  // Level ground, a bank that falls 1.2 m in a metre, then level again.
  const bank = (x, z) => 1.2 * Math.max(0, Math.min(1, z - 6))
  const { flights, ground } = stairs([flight([[0, 0], [0, 8.2]])], bank)
  expect(flights).toBe(1)
  expect(walk(ground, [0, -1], [0, 9.5])).toBeCloseTo(10.5, 6)
  expect(walk(ground, [0, 9.5], [0, -1])).toBeCloseTo(10.5, 6)
})

test('a stair that turns is a flight for each run, and a fan of flights has no rails', () => {
  const slope = (x, z) => (x + z) * .3
  // One mapped stair that turns a right angle.
  const bent = stairs([flight([[0, 0], [0, 6], [6, 6]])], slope)
  expect(bent.flights).toBe(2)
  expect(bent.steps.landings.map(({ x, z, length }) => [x, z, length])).toEqual([[0, 0, 6], [0, 6, 6]])
  // A slight kink is still one flight.
  expect(stairs([flight([[0, 0], [.3, 4], [0, 8]])], slope).flights).toBe(1)
  // Three flights spread from one landing. A walker can take any of them.
  const fan = stairs([flight([[0, 0], [-4, 6]]), flight([[0, 0], [0, 7]]), flight([[0, 0], [4, 6]])], (x, z) => z * .35)
  expect(fan.flights).toBe(3)
  for (const end of [[-4, 6], [0, 7], [4, 6]]) {
    const length = Math.hypot(...end)
    expect(walk(fan.ground, [0, 0], end)).toBeCloseTo(length, 6)
    expect(walk(fan.ground, end, [0, 0])).toBeCloseTo(length, 6)
  }
})
