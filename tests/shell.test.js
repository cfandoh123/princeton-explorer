import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { inside } from '../src/geo'
import { shellHeight, shellRoof, wallTops } from '../src/shell'

const campus = JSON.parse(readFileSync(new URL('../public/data/princeton/campus.json', import.meta.url)))
const shelled = campus.buildings.filter((b) => b.shell)

test('Jadwin Gymnasium and Lewis Library carry a measured roof that covers the footprint', () => {
  expect(shelled.map((b) => b.name).sort()).toEqual(['Jadwin Gymnasium', 'Lewis Library'])
  for (const b of shelled) {
    const [x0, z0, step, columns, rows, heights] = b.shell
    expect(heights).toHaveLength(columns * rows)
    expect(Math.min(...heights)).toBeGreaterThanOrEqual(25)
    expect(Math.max(...heights)).toBeLessThan(300)
    for (const [x, z] of b.p) {
      expect(x).toBeGreaterThanOrEqual(x0)
      expect(x).toBeLessThanOrEqual(x0 + step * (columns - 1))
      expect(z).toBeGreaterThanOrEqual(z0)
      expect(z).toBeLessThanOrEqual(z0 + step * (rows - 1))
    }
  }
})

test('the height of a measured roof runs evenly between its nodes', () => {
  const high = shellHeight([10, 20, 2, 3, 2, [100, 120, 140, 200, 220, 240]])
  expect(high(10, 20)).toBeCloseTo(10)
  expect(high(12, 20)).toBeCloseTo(12)
  expect(high(11, 21)).toBeCloseTo(16)
  expect(high(14, 22)).toBeCloseTo(24)
  // Beyond the grid it holds the height at the edge.
  expect(high(-50, 20)).toBeCloseTo(10)
})

test('a measured roof stays over its footprint and meets the top of every wall', () => {
  const ground = (x, z) => 40 + x * .01
  for (const source of shelled) {
    const o = structuredClone(source)
    o.base = 40 + o.p.reduce((sum, p) => sum + p[0], 0) / o.p.length * .01
    o.wallTops = wallTops(o, ground)
    expect(o.wallTops).toHaveLength(o.p.length)
    const high = shellHeight(o.shell), points = [], quads = []
    const b = { vertex: (x, y, z) => points.push([x, y, z]), quad: (...corners) => quads.push(corners.slice(0, 4)) }
    shellRoof(b, o, { wall: '#aaaaaa', roof: '#888888' }, ground)
    expect(points.length % 3).toBe(0)
    expect(points.length).toBeGreaterThan(1500)
    // The area drawn is the area of the footprint.
    let drawn = 0, twice = 0
    for (let k = 0; k < points.length; k += 3) {
      const [[x1, , z1], [x2, , z2], [x3, , z3]] = points.slice(k, k + 3)
      drawn += Math.abs((x2 - x1) * (z3 - z1) - (x3 - x1) * (z2 - z1)) / 2
      for (const [x, y, z] of points.slice(k, k + 3)) expect(y).toBeCloseTo(ground(x, z) + high(x, z))
      const cx = (x1 + x2 + x3) / 3, cz = (z1 + z2 + z3) / 3
      if (drawn && Math.abs((x2 - x1) * (z3 - z1) - (x3 - x1) * (z2 - z1)) > .5) expect(inside(o.p, cx, cz)).toBe(true)
    }
    o.p.forEach(([x, z], i) => {
      const [X, Z] = o.p[(i + 1) % o.p.length]
      twice += x * Z - X * z
    })
    expect(drawn).toBeCloseTo(Math.abs(twice) / 2, 0)
    // No wall stands higher than the roof over it.
    for (const [foot, , roofEnd, roofStart] of quads) {
      expect(roofStart[1]).toBeGreaterThanOrEqual(foot[1] - 1e-6)
      expect(roofEnd[1]).toBeGreaterThanOrEqual(foot[1] - 1e-6)
    }
  }
})
