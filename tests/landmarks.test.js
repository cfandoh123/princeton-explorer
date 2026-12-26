import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { cornersOf, fountains, landmarks, rounds, sculpture, seating, special } from '../src/landmarks'

const campus = JSON.parse(readFileSync(new URL('../public/data/princeton/campus.json', import.meta.url)))
const mapped = (id) => structuredClone(campus.buildings.find((b) => b.id === id))
// A batch that records the height of everything drawn into it.
function recorder() {
  const heights = [], finite = (...values) => values.flat(3).forEach((v) => typeof v === 'number' && expect(Number.isFinite(v)).toBe(true))
  return {
    heights,
    calls: 0,
    shape(g, x, y, z, w, h, d) { finite(x, y, z, w, h, d); expect(Math.min(w, h, d)).toBeGreaterThan(0); heights.push(y - h / 2, y + h / 2); this.calls++ },
    box(x, y, z, w, h, d) { this.shape(null, x, y, z, w, h, d) },
    cyl(x, y, z, r, h) { this.shape(null, x, y, z, r, h, r) },
    quad(...points) { finite(points.slice(0, 4)); for (const p of points.slice(0, 4)) heights.push(p[1]); this.calls++ },
    fan(points) { finite(points); for (const p of points) heights.push(p[1]); this.calls++ },
    vertex(x, y, z) { finite(x, y, z); heights.push(y) },
  }
}

test('Whig and Clio each open a porch on the wall that faces north', () => {
  for (const id of ['w27364736', 'w27364709']) {
    const o = mapped(id), n = o.p.length
    const front = special(o).plan(o)
    const [x, z] = o.p[front], [X, Z] = o.p[(front + 1) % n]
    // No wall of the hall lies further north than its front.
    expect(Math.max(z, Z)).toBeLessThan(Math.min(...o.p.map((p) => p[1])) + 6)
    expect(Math.hypot(X - x, Z - z)).toBeGreaterThan(10)
    expect([...o.open].sort((a, b) => a - b)).toEqual([(front + n - 1) % n, front, (front + 1) % n].sort((a, b) => a - b))
    const b = recorder()
    Object.assign(o, { base: 60, skirt: 4 })
    special(o).extra(b, o, { eave: 10.3, wall: '#e2dfd5', trim: '#dcd9cf' })
    // A floor, an entablature, a door wall, eight columns and nine steps.
    expect(b.calls).toBeGreaterThan(50)
    expect(Math.max(...b.heights)).toBeLessThanOrEqual(60 + 10.3 + .01)
  }
})

test('Nassau Hall keeps its cupola between the ridge and the highest return', () => {
  const o = mapped('w27341267'), [ring, , , peak] = o.parts[0]
  Object.assign(o, { base: 60, fabric: { ridge: 17.76 } })
  const b = recorder()
  expect(landmarks[o.id].tower(b, o, { p: ring, area: 19, peak })).toBe(true)
  expect(Math.max(...b.heights)).toBeCloseTo(60 + peak, 1)
  expect(Math.min(...b.heights)).toBeGreaterThan(60 + 17.76 - 1)
})

test('the stadium seats fall from the surveyed rim to the field', () => {
  const o = mapped('r8706483')
  expect(o.rim).toHaveLength(o.p.length)
  expect(Math.max(...o.rim)).toBeGreaterThan(12)
  Object.assign(o, { base: 35, skirt: 4 })
  const b = recorder()
  expect(special(o).whole(b, o, () => 35)).toBe(true)
  expect(b.calls).toBeGreaterThan(2000)
  // Nothing stands above the highest rim, and the walls reach below the ground.
  expect(Math.max(...b.heights)).toBeLessThanOrEqual(35 + Math.max(...o.rim) + .01)
  expect(Math.min(...b.heights)).toBeLessThan(35)
  // The wall building the map leaves out is there, at the height the survey gives it.
  const wall = campus.buildings.find((other) => other.kind === 'stadium wall')
  expect(wall.h).toBeGreaterThan(17)
  expect(wall.h).toBeLessThan(23)
})

test('the stadium seats give a height to whatever comes down on them', () => {
  const o = mapped('r8706483'), stands = seating(o, () => 35)
  const field = o.holes[0], cx = field.reduce((sum, [x]) => sum + x, 0) / field.length, cz = field.reduce((sum, [, z]) => sum + z, 0) / field.length
  // Nothing on the field, and nothing beyond the walls.
  expect(stands.at(cx, cz)).toBe(undefined)
  expect(stands.at(cx + 12, cz - 20)).toBe(undefined)
  expect(stands.at(cx + 400, cz)).toBe(undefined)
  expect(stands.at(cx, cz - 400)).toBe(undefined)
  // Along a ray behind the north goal the seats start at the front wall and
  // climb, step by step, to the rim.
  const north = stands.rays.filter((ray) => ray.dz < -.9 && ray.rim > 8)
  expect(north.length).toBeGreaterThan(10)
  for (const ray of [north[0], north[north.length >> 1], north.at(-1)]) {
    const heights = []
    for (let share = .01; share < 1; share += .02) {
      const [x, , z] = stands.point(ray, share, 0)
      heights.push(stands.at(x, z))
    }
    expect(heights.every(Number.isFinite)).toBe(true)
    expect(heights[0]).toBeCloseTo(stands.level(ray, 1), 1)
    expect(heights[0]).toBeGreaterThan(35 + 1.2)
    expect(heights.at(-1)).toBeCloseTo(35 + ray.rim, 1)
    for (let i = 1; i < heights.length; i++) expect(heights[i]).toBeGreaterThanOrEqual(heights[i - 1] - 1e-9)
    // Sixteen treads, so the heights along the ray take sixteen values.
    expect(new Set(heights.map((y) => y.toFixed(3))).size).toBe(stands.tiers)
    // Just short of the seats there is the field, and just past them nothing.
    expect(stands.at(...stands.point(ray, -.02, 0).filter((v, i) => i !== 1))).toBe(undefined)
    expect(stands.at(...stands.point(ray, 1.02, 0).filter((v, i) => i !== 1))).toBe(undefined)
  }
})

test('a building with no landmark draws as its family says', () => {
  expect(special({ id: 'w1', holes: [] })).toBeUndefined()
})

const fabric = { eave: 9.4, ridge: 21.6, slope: .79, bay: 5.2, wall: '#8a5a44', trim: '#d8d2c2', glass: '#384447', roof: '#565a60' }

test('Blair Arch is one tower over an archway that both halls share', () => {
  const blair = mapped('w40719672'), buyers = mapped('w40719660')
  expect(special(blair).archway).toBe(special(buyers).archway)
  expect(special(blair).archway.half * 2).toBeGreaterThan(4.5)
  // The half on Buyers Hall draws nothing, so the tower is not drawn twice.
  expect(special(buyers).tower(recorder(), buyers, {})).toBe(true)
  const b = recorder(), [ring, top, , peak] = blair.parts[0]
  Object.assign(blair, { base: 60, skirt: 3, passages: [{ half: 2.6, top: 64.4, crown: 2.2 }] })
  expect(special(blair).tower(b, blair, { p: ring, peak, fabric: { ...fabric, eave: top } })).toBe(true)
  expect(b.calls).toBeGreaterThan(80)
  // The south turrets stand 27.9 m and 28.3 m over the ground in the survey.
  expect(Math.max(...b.heights)).toBeGreaterThan(60 + 27.5)
  expect(Math.max(...b.heights)).toBeLessThan(60 + 29.5)
  expect(Math.min(...b.heights)).toBeCloseTo(57)
})

test('Alexander Hall carries a cone on each of its four round turrets', () => {
  const o = mapped('w40719692'), turrets = rounds(o.p)
  expect(turrets).toHaveLength(4)
  for (const [x, z, r] of turrets) {
    expect(r).toBeGreaterThan(1.5)
    expect(r).toBeLessThan(3.4)
    // Each stands at a corner of the hall.
    expect(Math.min(...o.p.map((p) => Math.hypot(p[0] - x, p[1] - z)))).toBeLessThan(r + 1.5)
  }
  Object.assign(o, { base: 60, skirt: 2 })
  expect(special(o).plan(o)).toBeUndefined()
  const [x, z] = o.p[o.front], [X, Z] = o.p[(o.front + 1) % o.p.length]
  expect(Math.hypot(X - x, Z - z)).toBeGreaterThan(30)
  const b = recorder()
  special(o).extra(b, o, fabric)
  // The turrets beside the gable are the highest thing, at about 24 m.
  expect(Math.max(...b.heights)).toBeGreaterThan(60 + 23.5)
  expect(Math.max(...b.heights)).toBeLessThan(60 + 25)
})

test('the Chapel opens its west front for a great window', () => {
  const o = mapped('w27341319')
  Object.assign(o, { base: 60, skirt: 2 })
  const front = special(o).plan(o), [x, z] = o.p[front], [X, Z] = o.p[(front + 1) % o.p.length]
  expect([...o.open]).toEqual([front])
  // The front is the wall furthest west.
  expect(Math.min(x, X)).toBeCloseTo(Math.min(...o.p.map((p) => p[0])))
  const b = recorder()
  special(o).extra(b, o, { ...fabric, eave: 15, slope: .87 })
  expect(b.calls).toBeGreaterThan(90)
  expect(Math.max(...b.heights)).toBeLessThan(60 + 30)
})

test('Nassau Hall has its door in the pavilion at the middle of the north front', () => {
  const o = mapped('w27341267')
  Object.assign(o, { base: 60, skirt: 1 })
  special(o).plan(o)
  const xs = o.p.map((p) => p[0]), [x] = o.p[o.front], [X] = o.p[(o.front + 1) % o.p.length]
  expect(Math.abs((x + X) / 2 - (Math.min(...xs) + Math.max(...xs)) / 2)).toBeLessThan(4)
  const b = recorder()
  special(o).extra(b, o, { ...fabric, eave: 10.6, slope: .43 })
  // The pediment rises over the eaves, and nothing else does.
  expect(Math.max(...b.heights)).toBeGreaterThan(60 + 12)
  expect(Math.max(...b.heights)).toBeLessThan(60 + 14.5)
})

test('Cleveland Tower ends in four spires at the height of the survey', () => {
  const o = mapped('r34377'), parts = o.parts.map(([p, top, , peak]) => ({ p, peak, fabric: { ...fabric, eave: top } }))
  Object.assign(o, { base: 60, towers: parts })
  const high = parts.reduce((one, two) => two.fabric.eave > one.fabric.eave ? two : one)
  for (const part of parts) {
    const b = recorder(), drawn = special(o).crown(b, o, part)
    if (part !== high) expect(drawn).toBeUndefined()
    else {
      expect(drawn).toBe(true)
      expect(Math.max(...b.heights)).toBeCloseTo(60 + part.peak)
    }
  }
})

test('the bronze stands in the pool beside Robertson Hall', () => {
  const inside = (ring, x, z) => ring.reduce((odd, [x1, z1], i) => {
    const [x2, z2] = ring[(i + 1) % ring.length]
    return (z1 > z) !== (z2 > z) && x < (x2 - x1) * (z - z1) / (z2 - z1) + x1 ? !odd : odd
  }, false)
  for (const [x, z, tall] of fountains) {
    expect(campus.areas.filter(([ring, kind]) => kind === 'water' && inside(ring, x, z))).toHaveLength(1)
    const b = recorder()
    sculpture(b, x, 50, z, tall)
    expect(Math.max(...b.heights)).toBeCloseTo(50 + tall)
  }
})

test('a tower has a corner where full walls meet and where the map draws a pier', () => {
  const square = [[0, 0], [10, 0], [10, 10], [0, 10]]
  expect(cornersOf(square)).toEqual([[10, 0, false], [10, 10, false], [0, 10, false], [0, 0, false]])
  // Fine Hall's tower is a core with a cluster of piers at each corner.
  const fine = cornersOf(mapped('w140418364').parts[0][0], 5)
  expect(fine).toHaveLength(4)
  expect(fine.every(([, , drawn]) => drawn)).toBe(true)
})

test('Firestone Library has the tower the survey shows, up to its pinnacles', () => {
  const o = mapped('w27341305'), b = recorder()
  Object.assign(o, { base: 60, skirt: 2 })
  special(o).extra(b, o, fabric)
  expect(Math.max(...b.heights)).toBeCloseTo(60 + 32.3)
  expect(Math.min(...b.heights)).toBeGreaterThanOrEqual(60 + 14)
})

test('the screen at Frist stands clear of the north wall', () => {
  const o = mapped('w27341386'), boxes = []
  const b = { box: (x, y, z, w, h, d) => boxes.push([x, y, z, w, h, d]) }
  special(o).extra(b, o, fabric, () => 50)
  // At least eight piers and one lintel over them.
  expect(boxes.length).toBeGreaterThan(8)
  for (const [x, y, z, , h] of boxes) {
    expect(o.p.every(([px, pz]) => Math.hypot(px - x, pz - z) > 4)).toBe(true)
    expect(y + h / 2).toBeLessThan(50 + 6.3)
  }
  const lintel = boxes.at(-1)
  expect(lintel[3]).toBeGreaterThan(50)
  expect(lintel[1] - lintel[4] / 2).toBeCloseTo(50 + 5.2)
})

test('the crowns of East Pyne, Fine Hall and Prospect House stay at the top of their towers', () => {
  for (const [id, least, most] of [['r34660', -7, 5], ['w140418364', -6, 2], ['w27341367', -1, .2]]) {
    const o = mapped(id)
    Object.assign(o, { base: 60, skirt: 2 })
    for (const [p, top, , peak] of o.parts) {
      const b = recorder()
      special(o).crown(b, o, { p, peak, fabric: { ...fabric, eave: top } })
      expect(b.calls).toBeGreaterThan(3)
      expect(Math.min(...b.heights)).toBeGreaterThan(60 + top + least - 1.5)
      expect(Math.max(...b.heights)).toBeLessThan(60 + Math.max(top, peak) + most)
    }
  }
  expect(special(mapped('w27341367')).hipped).toBeGreaterThan(1)
})

test('McCosh Hall has battlements along its eaves', () => {
  const o = mapped('w40718042'), b = recorder()
  Object.assign(o, { base: 60, skirt: 2 })
  special(o).extra(b, o, fabric)
  expect(Math.min(...b.heights)).toBeGreaterThanOrEqual(60 + fabric.eave)
  expect(Math.max(...b.heights)).toBeLessThan(60 + fabric.eave + 1.2)
})
