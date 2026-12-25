import { expect, test } from 'vitest'
import campus from '../public/data/princeton/campus.json'
import { campusLamps, lampApart, lampPost, lampSites, lampSpacing, lanternHeight } from '../src/lamps'
import { isBulb } from '../src/lighting'
import { reflects } from '../src/glazing'
import { bounds, inside } from '../src/geo'
import { plantingMask } from '../src/planting'

const anywhere = () => true, nowhere = () => false
const walk = (points, width = 2.6, kind = 'footway', cover) => [points, width, kind, '', cover]

test('a straight walk gets a post every so often, on alternate sides, clear of its edge', () => {
  const sites = lampSites([walk([[0, 0], [200, 0]])], anywhere, nowhere)
  // The first post stands half a spacing in.
  expect(sites.map(([x]) => x)).toEqual([17, 51, 85, 119, 153, 187])
  // 0.7 m beyond the edge of a 2.6 m walk, one side then the other.
  expect(sites.map(([, z]) => +z.toFixed(6))).toEqual([2, -2, 2, -2, 2, -2])
})

test('the spacing carries on round a corner', () => {
  const sites = lampSites([walk([[0, 0], [30, 0], [30, 60]])], anywhere, nowhere)
  expect(sites.length).toBe(3)
  expect(sites[0][0]).toBeCloseTo(17)
  // 51 m along the walk is 21 m down its second leg.
  expect(sites[1][1]).toBeCloseTo(21)
  expect(sites[2][1]).toBeCloseTo(55)
})

test('streets, archways and bridges get no posts', () => {
  const line = [[0, 0], [200, 0]]
  for (const kind of ['residential', 'service', 'primary', 'steps', 'track'])
    expect(lampSites([walk(line, 6, kind)], anywhere, nowhere), kind).toEqual([])
  expect(lampSites([walk(line, 2.6, 'footway', 'arch')], anywhere, nowhere)).toEqual([])
  expect(lampSites([walk(line, 2.6, 'footway', 'bridge')], anywhere, nowhere)).toEqual([])
  for (const kind of ['footway', 'path', 'cycleway'])
    expect(lampSites([walk(line, 2.6, kind)], anywhere, nowhere).length, kind).toBe(6)
})

test('a post moves to the free side, and is left out where neither side is free', () => {
  // A wall along the north side of the walk.
  const north = lampSites([walk([[0, 0], [200, 0]])], anywhere, (x, z) => z > 0)
  expect(north.length).toBe(6)
  expect(north.every(([, z]) => z < 0)).toBe(true)
  // Paving all round the first half of the walk.
  const half = lampSites([walk([[0, 0], [200, 0]])], anywhere, (x) => x < 100)
  expect(half.map(([x]) => x)).toEqual([119, 153, 187])
  // Only the eastern part lies on the grounds.
  const east = lampSites([walk([[0, 0], [200, 0]])], (x) => x > 150, nowhere)
  expect(east.map(([x]) => x)).toEqual([153, 187])
})

test('no two posts stand close together where walks cross or run side by side', () => {
  const paths = []
  for (let i = 0; i < 6; i++) {
    paths.push(walk([[0, i * 9], [200, i * 9]]))
    paths.push(walk([[i * 9, 0], [i * 9, 200]]))
  }
  const sites = lampSites(paths, anywhere, nowhere)
  expect(sites.length).toBeGreaterThan(20)
  let nearest = Infinity
  for (let i = 0; i < sites.length; i++)
    for (let j = 0; j < i; j++)
      nearest = Math.min(nearest, Math.hypot(sites[i][0] - sites[j][0], sites[i][1] - sites[j][1]))
  expect(nearest).toBeGreaterThanOrEqual(lampApart)
})

test('the campus has several hundred posts, none in a building, on paving or crowded', () => {
  const paved = plantingMask(campus)
  const sites = campusLamps(campus, paved)
  // About 59 km of walks cross the grounds.
  expect(sites.length).toBeGreaterThan(600)
  expect(sites.length).toBeLessThan(1200)
  // A courtyard is a hole in a building's outline, and a post may stand in one.
  const footprints = campus.buildings.map(({ p, holes = [] }) => [bounds(p), p, holes])
  let courtyards = 0
  for (const [x, z] of sites) {
    expect(paved(x, z, .1), `${x},${z}`).toBe(false)
    const around = footprints.filter(([[l, t, r, b], ring]) => x >= l && x <= r && z >= t && z <= b && inside(ring, x, z))
    for (const [, , holes] of around) {
      expect(holes.some((hole) => inside(hole, x, z)), `${x},${z}`).toBe(true)
      courtyards++
    }
  }
  expect(courtyards).toBeLessThan(sites.length / 10)
  const cells = new Map()
  let nearest = Infinity
  for (const [x, z] of sites) {
    const i = Math.floor(x / lampApart), j = Math.floor(z / lampApart)
    for (let a = i - 1; a <= i + 1; a++)
      for (let b = j - 1; b <= j + 1; b++)
        for (const [u, v] of cells.get(a + ',' + b) ?? [])
          nearest = Math.min(nearest, Math.hypot(u - x, v - z))
    const key = i + ',' + j
    if (!cells.has(key)) cells.set(key, [])
    cells.get(key).push([x, z])
  }
  expect(nearest).toBeGreaterThanOrEqual(lampApart)
  expect(lampSpacing).toBeGreaterThan(lampApart)
  // The same campus always gives the same posts.
  expect(campusLamps(campus, paved)).toEqual(sites)
})

test('a post is dark iron with one lantern that lights the ground', () => {
  const parts = []
  const batch = {
    box: (x, y, z, w, h, d, c) => parts.push({ x, y, z, c, top: y + h / 2 }),
    cyl: (x, y, z, r, h, c) => parts.push({ x, y, z, c, top: y + h / 2, bottom: y - h / 2 }),
  }
  lampPost(batch, 10, 4, -6)
  const lanterns = parts.filter((part) => isBulb(part.c))
  expect(lanterns.length).toBe(1)
  expect(lanterns[0].y).toBeCloseTo(4 + lanternHeight)
  for (const part of parts) {
    expect([part.x, part.z]).toEqual([10, -6])
    // Iron is an ordinary painted surface: neither glass nor stone.
    if (!isBulb(part.c)) expect(reflects(part.c)).toBe(0)
  }
  // The post stands on the ground and is a little over head height.
  expect(Math.min(...parts.map((part) => part.bottom ?? part.top))).toBeCloseTo(4)
  const height = Math.max(...parts.map((part) => part.top)) - 4
  expect(height).toBeGreaterThan(3.5)
  expect(height).toBeLessThan(4.5)
})
