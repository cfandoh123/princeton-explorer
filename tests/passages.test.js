import { test, expect } from 'vitest'
import { mapPassages, opening, passageHalf } from '../src/passages'
import { bounds, inPassage, occupied } from '../src/geo'

// A hall around a court, 40 m by 30 m, wound as the map data is.
const hall = (more = {}) => {
  const p = [[0, 0], [0, 30], [40, 30], [40, 0]]
  return { p, holes: [[[10, 10], [30, 10], [30, 20], [10, 20]]], bounds: bounds(p), base: 0, top: 14, fabric: { eave: 11 }, ...more }
}
const walls = (o) => [o.p, ...o.holes].flatMap((ring) => ring.map(([x, z], i) => {
  const [X, Z] = ring[(i + 1) % ring.length], len = Math.hypot(X - x, Z - z)
  return { from: [x, z], to: [X, Z], cut: opening(o, x, z, (X - x) / len, (Z - z) / len, len) }
}))
const arch = (line, width = 2.6) => [line, width, 'footway', '', 'arch']

test('an archway opens the walls it crosses and no others', () => {
  const o = hall()
  // From the street, through the north range, into the court.
  mapPassages({ buildings: [o], paths: [arch([[20, -1], [20, 11]])] }, () => 0)
  const [passage] = o.passages, half = passageHalf(2.6)
  // The passage is the covered part of the path, and a step beyond each wall.
  expect(passage.span.map(([x]) => x)).toEqual([20, 20])
  expect(passage.span[0][1]).toBeLessThanOrEqual(0)
  expect(passage.span[0][1]).toBeGreaterThan(-.6)
  expect(passage.span[1][1]).toBeGreaterThanOrEqual(10)
  expect(passage.span[1][1]).toBeLessThan(10.6)
  // Flat ground and a tall wall give the full headroom.
  expect(passage.top).toBeCloseTo(4.2, 6)
  const cut = walls(o).filter((wall) => wall.cut)
  expect(cut.map((wall) => [wall.from, wall.to])).toEqual([[[40, 0], [0, 0]], [[10, 10], [30, 10]]])
  for (const { from, to, cut: [a, c, head] } of cut) {
    expect(c - a).toBeGreaterThan(2 * half - .25)
    expect(c - a).toBeLessThanOrEqual(2 * half)
    // Both openings are centred on the path, at x = 20.
    expect(from[0] + Math.sign(to[0] - from[0]) * (a + c) / 2).toBeCloseTo(20, 1)
    expect(head).toBeCloseTo(4.2, 6)
  }
  // A walker passes under the range and is stopped beside the passage and above it.
  expect(occupied([o], 20, 5, 1.86)).toBeUndefined()
  expect(occupied([o], 20 + half + .3, 5, 1.86)).toBe(o)
  expect(occupied([o], 20, 5, 5)).toBe(o)
})

test('a low wall and a slope still leave headroom over the highest ground', () => {
  // The ground climbs four metres through the range, and the eaves are low.
  const ground = (x, z) => Math.max(0, Math.min(4, z * .4))
  const o = hall({ base: 1.5, fabric: { eave: 5 } })
  mapPassages({ buildings: [o], paths: [arch([[20, -1], [20, 11]])] }, ground)
  expect(o.passages[0].top).toBeCloseTo(6.5, 6)
  for (const z of [.5, 5, 9.5]) expect(inPassage(o, 20, z, ground(20, z) + 2.1)).toBe(true)
  // Taller walls keep the head under the eaves instead.
  const tall = hall({ base: 1.5, fabric: { eave: 9 } })
  mapPassages({ buildings: [tall], paths: [arch([[20, -1], [20, 11]])] }, ground)
  expect(tall.passages[0].top).toBeCloseTo(8.2, 6)
})

test('an opening beside a corner carries on round it, and a wall alongside stays whole', () => {
  // The path enters half a metre from the end of the north wall.
  const o = hall()
  mapPassages({ buildings: [o], paths: [arch([[.5, -1], [.5, 5], [-1, 5]])] }, () => 0)
  const cut = walls(o).filter((wall) => wall.cut)
  const north = cut.find((wall) => wall.from[0] === 40), west = cut.find((wall) => wall.from[0] === 0 && wall.to[1] === 30)
  // It runs to the corner on the north wall and continues down the west one.
  expect(north.cut[1]).toBeCloseTo(40, 6)
  expect(west.cut[0]).toBe(0)
  expect(west.cut[1]).toBeGreaterThan(5)
  expect(cut).toHaveLength(2)
  // A passage that ends on the wall line, as mapped ones do, still opens it.
  const flush = hall()
  mapPassages({ buildings: [flush], paths: [arch([[20, .004], [20, 9.996]])] }, () => 0)
  expect(walls(flush).filter((wall) => wall.cut)).toHaveLength(2)
  // Two passages that cross inside one building are both kept.
  const pair = hall()
  mapPassages({ buildings: [pair], paths: [arch([[20, -1], [20, 11]]), arch([[19, -1], [21, 11]])] }, () => 0)
  expect(pair.passages).toHaveLength(2)
})

test('an archway on the line between two halls opens both', () => {
  // Two ranges share a wall at x = 20. The path runs a hand's width inside the first.
  const range = (l, r) => {
    const p = [[l, 0], [l, 10], [r, 10], [r, 0]]
    return { p, holes: [], bounds: bounds(p), base: 0, top: 12, fabric: { eave: 9 } }
  }
  const west = range(0, 20), east = range(20, 40)
  mapPassages({ buildings: [west, east], paths: [arch([[19.9, -1], [19.9, 11]], 2.2)] }, () => 0)
  expect(west.passages).toHaveLength(1)
  expect(east.passages).toHaveLength(1)
  // A walker on the path, and a hand's breadth either side of it, is clear of both.
  for (const x of [19.68, 19.9, 20.12])
    for (const z of [.5, 5, 9.5]) expect(occupied([west, east], x, z, 1.86)).toBeUndefined()
  // Each range opens its end walls beside the shared one, and the whole shared wall.
  for (const o of [west, east]) {
    const cut = walls(o).filter((wall) => wall.cut)
    expect(cut).toHaveLength(3)
    const shared = cut.find((wall) => wall.from[0] === 20 && wall.to[0] === 20)
    expect(shared.cut.slice(0, 2)).toEqual([0, 10])
  }
  // A path beside a building in the open air opens nothing.
  const lone = range(0, 20)
  mapPassages({ buildings: [lone], paths: [arch([[20.5, -1], [20.5, 11]])] }, () => 0)
  expect(lone.passages).toBeUndefined()
})
