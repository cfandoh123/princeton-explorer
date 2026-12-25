import { test, expect } from 'vitest'
import { fabric, facade, familyNames, parapet, partFabric } from '../src/walls'
import { gableEnds, roof } from '../src/roofs'
import { arch, crownOf } from '../src/gothic'
import { glassTones, isWindow, leadedTones, masonry, reflects, roofing, sashTones } from '../src/glazing'
import { bounds } from '../src/geo'

// Outer rings run with negative area in the x,z plane, as the map data does.
const bar = [[0, 0], [0, 12], [40, 12], [40, 0]]
const ell = [[0, 0], [0, 30], [12, 30], [12, 12], [40, 12], [40, 0]]
const area = (ring) => Math.abs(ring.reduce((sum, [x, z], i) => {
  const [X, Z] = ring[(i + 1) % ring.length]
  return sum + x * Z - X * z
}, 0)) / 2
const building = (p, more = {}) => ({ id: 'w1', p, holes: [], h: 11, base: 3, area: area(p), bounds: bounds(p), ...more })
const edgeDistance = (ring, x, z) => Math.min(...ring.map(([a, c], i) => {
  const [A, C] = ring[(i + 1) % ring.length], u = A - a, v = C - c
  const t = Math.max(0, Math.min(1, ((x - a) * u + (z - c) * v) / (u * u + v * v)))
  return Math.hypot(x - a - t * u, z - c - t * v)
}))

test('the measured share of sloping roof decides between slate and a flat deck', () => {
  const gothic = fabric(building(bar, { campus: 1, pitch: [.8, .9], roof: [8, 16] }))
  expect(gothic).toMatchObject({ family: 'gothic', pitched: true, slope: .9 })
  // The roof climbs at the measured slope to the middle of a 12 m wing.
  expect(gothic.ridge - gothic.eave).toBeCloseTo(.9 * 6, 5)
  // The median return lies halfway up.
  expect((gothic.eave + gothic.ridge) / 2).toBeCloseTo(11, 5)

  const lab = fabric(building(bar, { campus: 1, pitch: [.1, 1.2], roof: [10, 40] }))
  expect(lab).toMatchObject({ pitched: false, eave: 11, ridge: 11 })
  expect(['brick', 'ribbon']).toContain(lab.family)
  // A tower above the roof does not lift a ridge the roof cannot reach.
  const capped = fabric(building(bar, { campus: 1, pitch: [.8, 1.3], roof: [9, 12] }))
  expect(capped.ridge).toBeLessThanOrEqual(12.6 + 1e-9)
  expect(capped.eave).toBeGreaterThanOrEqual(2.4)
})

test('homes, shops and sheds each get their own fabric', () => {
  const home = fabric(building([[0, 0], [0, 8], [11, 8], [11, 0]], { kind: 'house', h: 6 }))
  expect(home).toMatchObject({ family: 'house', pitched: true })
  expect(home.eave).toBeLessThan(6)
  expect(fabric(building(bar, { kind: 'retail', pitch: [.1, .5] })).family).toBe('shop')
  expect(fabric(building(bar, { kind: 'garage', pitch: [.9, .6] }))).toMatchObject({ family: 'plain', pitched: false })
  expect(fabric(building([[0, 0], [0, 30], [40, 30], [40, 0]], { kind: 'garage' })).family).toBe('deck')
  // The same building always draws the same colours.
  const again = fabric(building(bar, { campus: 1, pitch: [.8, .9], roof: [8, 16] }))
  expect(again.wall).toBe(fabric(building(bar, { campus: 1, pitch: [.8, .9], roof: [8, 16] })).wall)
})

// The roof over an ell is the two hipped roofs of its bars, joined.
const hip = ([l, t, r, d]) => (x, z) => Math.max(0, Math.min(x - l, r - x, z - t, d - z))
const shapes = [
  ['a bar', bar, hip([0, 0, 40, 12])],
  ['an ell', ell, (x, z) => Math.max(hip([0, 0, 12, 30])(x, z), hip([0, 0, 40, 12])(x, z))],
]
test.each(shapes)('a pitched roof over %s covers it once, in flat facets', (_, p, climb) => {
  const o = building(p, { campus: 1, pitch: [.8, .9], roof: [8, 16] })
  const f = fabric(o)
  // The roof reaches its ridge, and its limit stands just over that.
  expect(f.cap).toBeCloseTo(f.ridge - f.eave + .05, 6)
  const points = []
  const slopes = roof({ vertex: (x, y, z) => points.push([x, y, z]) }, o, f)
  // The roof also answers for its own height, for the walls and dormers that meet it.
  expect(slopes(6, 6)).toBeCloseTo(f.slope * climb(6, 6), 6)
  expect(points.length % 3).toBe(0)
  let covered = 0, top = -Infinity
  for (let i = 0; i < points.length; i += 3) {
    const tri = points.slice(i, i + 3)
    covered += area(tri.map(([x, , z]) => [x, z]))
    let mean = 0, cx = 0, cz = 0
    for (const [x, y, z] of tri) {
      const height = y - o.base - f.eave
      // Every corner sits on the roof.
      expect(height).toBeCloseTo(f.slope * climb(x, z), 6)
      top = Math.max(top, height)
      mean += height / 3
      cx += x / 3
      cz += z / 3
    }
    // And so does the middle, so no facet spans a hip, a valley or a ridge.
    expect(mean).toBeCloseTo(f.slope * climb(cx, cz), 6)
  }
  expect(covered).toBeCloseTo(o.area, 4)
  // Both wings are 12 m wide, so each ridge stands six metres in.
  expect(top).toBeCloseTo(f.slope * 6, 6)
  expect(f.ridge - f.eave).toBeCloseTo(top, 6)
})

test('a roof the survey shows stopping short ends in a level deck', () => {
  const o = building(bar, { campus: 1, pitch: [.8, 1.3], roof: [9, 12] })
  const f = fabric(o)
  expect(f.cap).toBeCloseTo(3.6, 6)
  const points = []
  roof({ vertex: (x, y, z) => points.push([x, y, z]) }, o, f)
  const heights = points.map(([, y]) => y - o.base - f.eave)
  expect(Math.max(...heights)).toBeCloseTo(3.6, 6)
  expect(Math.min(...heights)).toBeCloseTo(0, 6)
  for (const [x, y, z] of points)
    expect(y - o.base - f.eave).toBeCloseTo(Math.min(3.6, 1.3 * edgeDistance(bar, x, z)), 6)
})

test('a flat roof is the footprint at the eaves, courtyard left open', () => {
  const court = [[10, 3], [30, 3], [30, 9], [10, 9]]
  const o = building(bar, { campus: 1, holes: [court], pitch: [.05, 1] })
  o.area -= area(court)
  const points = []
  roof({ vertex: (x, y, z) => points.push([x, y, z]) }, o, fabric(o))
  let covered = 0
  for (let i = 0; i < points.length; i += 3) covered += area(points.slice(i, i + 3).map(([x, , z]) => [x, z]))
  expect(covered).toBeCloseTo(o.area, 6)
  expect(new Set(points.map(([, y]) => y))).toEqual(new Set([o.base + 11]))
})

test('a gable end has no slope of its own and the wall rises to the ridge', () => {
  // Without a survey, the short ends of a bar are gables and its long walls are not.
  expect([...gableEnds(building(bar))]).toEqual([0, 2])
  // Each wing of an ell ends in one. The walls in the inner corner do not.
  expect([...gableEnds(building(ell))]).toEqual([1, 4])
  // A square has no short end, and a wide hall is hipped.
  expect(gableEnds(building([[0, 0], [0, 10], [10, 10], [10, 0]])).size).toBe(0)
  expect(gableEnds(building([[0, 0], [0, 20], [60, 20], [60, 0]])).size).toBe(0)
  // The survey's answer stands, even when it finds none.
  expect([...gableEnds(building(bar, { gables: [2] }))]).toEqual([2])
  expect(gableEnds(building(bar, { gables: [] })).size).toBe(0)

  const o = building(bar, { campus: 1, pitch: [.8, .9], roof: [8, 16] })
  const f = fabric(o), points = []
  const slopes = roof({ vertex: (x, y, z) => points.push([x, y, z]) }, o, f, new Set([0, 2]))
  // The ridge runs the whole length: the height depends only on the distance
  // from the two long walls.
  for (const [x, y, z] of points) expect(y - o.base - f.eave).toBeCloseTo(.9 * Math.min(z, 12 - z), 6)
  expect(slopes(.01, 6)).toBeCloseTo(.9 * 6, 6)
  let covered = 0
  for (let i = 0; i < points.length; i += 3) covered += area(points.slice(i, i + 3).map(([x, , z]) => [x, z]))
  expect(covered).toBeCloseTo(o.area, 4)
  // One gable and one hip.
  const mixed = roof({ vertex() {} }, building(bar, { area: 480 }), f, new Set([0]))
  expect(mixed(.01, 6)).toBeCloseTo(5.4, 6)
  expect(mixed(39.99, 6)).toBeCloseTo(.009, 6)
})

test('a scheduled building takes its family and materials from its row', () => {
  const o = building(bar, { campus: 1, pitch: [.8, .9], roof: [8, 16], style: ['gothic', 'redbrick', 'limestone', 'greenslate', 3.3, { tall: 1, head: 'pointed' }] })
  const f = fabric(o)
  expect(f).toMatchObject({ family: 'gothic', bay: 3.3, tall: true, head: 'pointed', trim: masonry.limestone[0] })
  expect(masonry.redbrick).toContain(f.wall)
  expect(roofing.greenslate).toContain(f.roof)
  // A flat roof in the schedule stays flat whatever the survey says.
  expect(fabric(building(bar, { pitch: [.8, .9], style: ['brick', 'redbrick', 'limestone', 'flat', 3.6] })).pitched).toBe(false)
  // The schedule can give a pitch the survey missed.
  expect(fabric(building(bar, { pitch: [.3, .4], style: ['classical', 'marble', 'marble', 'slate', 3, { pitch: .4 }] }))).toMatchObject({ pitched: true, slope: .4 })
  // A house on campus is a house.
  expect(masonry.clapboard.concat(masonry.redbrick)).toContain(fabric(building(bar, { campus: 1, style: ['house'] })).wall)
  // A tower keeps its hall's walls under a flat deck. A dining hall keeps a pitched roof.
  expect(partFabric(f, 21, 0)).toMatchObject({ wall: f.wall, pitched: false, eave: 21, ridge: 21 })
  expect(partFabric(f, 25, 18)).toMatchObject({ pitched: true, eave: 18, ridge: 25, cap: 7, roof: f.roof })
})

test('every family draws a wall with finite geometry and keeps inside it', () => {
  for (const family of familyNames) {
    const o = building(bar, { style: [family], pitch: [.1, .5] })
    const f = fabric(o)
    expect(f.family).toBe(family)
    const calls = []
    const number = (...values) => values.flat(3).forEach((v) => typeof v === 'number' && expect(Number.isFinite(v)).toBe(true))
    const d = {
      plane: (u, v, w, h, ...rest) => { number(u, v, w, h); expect(w).toBeGreaterThan(0); expect(h).toBeGreaterThan(0); calls.push(['plane', u, v, w, h, ...rest]) },
      box: (u, v, w, h, s, depth, ...rest) => { number(u, v, w, h, s, depth); expect(Math.min(w, h, depth)).toBeGreaterThan(0); calls.push(['box', u, v]) },
      beam: (...a) => { number(a); calls.push(['beam']) },
      poly: (points, ...rest) => { number(points); expect(points.length).toBeGreaterThan(2); calls.push(['poly']) },
      post: (...a) => { number(a); calls.push(['post']) },
    }
    const wall = { len: 30, height: 11, lift: 0, skirt: 4, index: 0 }
    facade(o, f, wall, d)
    parapet(f, wall, d)
    // The wall itself, from the skirt to the eaves.
    expect(calls[0].slice(0, 5)).toEqual(['plane', 0, -4, 30, 15])
    if (family !== 'plain') expect(calls.length).toBeGreaterThan(4)
    // Windows stay on the wall.
    for (const [kind, u, v, w, h, , color] of calls)
      if (kind === 'plane' && color === f.glass) {
        expect(u).toBeGreaterThanOrEqual(0)
        expect(u + w).toBeLessThanOrEqual(30)
        expect(v).toBeGreaterThanOrEqual(0)
        expect(v + h).toBeLessThanOrEqual(11)
      }
  }
})

test('an archway through a Gothic hall has a pointed head and a square one elsewhere', () => {
  const shapes = (style, opening) => {
    const o = building(bar, { style, pitch: [.1, .5] }), kinds = []
    const d = { plane: () => kinds.push('plane'), box: () => kinds.push('box'), beam: () => kinds.push('beam'), poly: (points) => kinds.push(points), post() {} }
    facade(o, fabric(o), { len: 30, height: 11, lift: 0, skirt: 4, index: 0, opening }, d)
    return kinds
  }
  const pointed = shapes(['gothic'], [10, 14, 3, 1.2])
  const fans = pointed.filter(Array.isArray)
  expect(fans).toHaveLength(2)
  // Each fan starts at a top corner and runs down the curve to the springing.
  expect(fans[0][0]).toEqual([10, 4.2])
  expect(fans[0][1][0]).toBeCloseTo(10, 6)
  expect(fans[0][1][1]).toBeCloseTo(3, 6)
  expect(fans[0].at(-1)[0]).toBeCloseTo(12, 6)
  expect(fans[0].at(-1)[1]).toBeCloseTo(4.2, 6)
  expect(fans[1].at(-1)[0]).toBeCloseTo(14, 6)
  expect(pointed.filter((k) => k === 'beam').length).toBeGreaterThan(8)
  // No crown, no arch.
  expect(shapes(['brick'], [10, 14, 3, 0]).filter(Array.isArray)).toHaveLength(0)
  // A low wall leaves the arch only the room it has.
  const low = building(bar, { style: ['gothic'], pitch: [.1, .5] }), tops = []
  facade(low, fabric(low), { len: 30, height: 4, lift: 0, skirt: 4, index: 0, opening: [10, 14, 3, 1.2] },
    { plane() {}, box() {}, beam() {}, poly: (points) => tops.push(Math.max(...points.map((q) => q[1]))), post() {} })
  expect(Math.max(...tops)).toBeCloseTo(3.5, 6)
})

test('an arch runs from springing to springing over its crown', () => {
  for (const [sharp, flat] of [[.5, 1], [1, 1], [1.4, 1], [.9, .5]]) {
    const points = arch(3, sharp, flat, 6), crown = crownOf(3, sharp, flat)
    expect(points[0][0]).toBeCloseTo(-1.5, 9)
    expect(points[0][1]).toBeCloseTo(0, 9)
    expect(points.at(-1)[0]).toBeCloseTo(1.5, 9)
    expect(points[6][0]).toBeCloseTo(0, 9)
    expect(points[6][1]).toBeCloseTo(crown, 9)
    // It rises all the way to the crown and falls all the way down.
    for (let k = 1; k <= 6; k++) expect(points[k][1]).toBeGreaterThan(points[k - 1][1])
    points.forEach(([x, y], k) => {
      expect(points[12 - k][0]).toBeCloseTo(-x, 9)
      expect(points[12 - k][1]).toBeCloseTo(y, 9)
    })
  }
  // A round arch rises half its span and an equilateral one about seven eighths of it.
  expect(crownOf(3, .5)).toBeCloseTo(1.5, 9)
  expect(crownOf(3, 1)).toBeCloseTo(3 * Math.sqrt(3) / 2, 9)
})

test('Gothic halls have leaded lights, Georgian halls and houses have sashes, the rest plate glass', () => {
  const glassOf = (family) => fabric(building(bar, { style: [family, 'argillite', 'limestone', 'slate', 3.4] })).glass
  expect(leadedTones).toContain(glassOf('gothic'))
  for (const family of ['georgian', 'classical', 'house', 'shop']) expect(sashTones, family).toContain(glassOf(family))
  for (const family of ['brick', 'ribbon', 'glass', 'precast', 'deck', 'colonnade']) expect(glassTones, family).toContain(glassOf(family))
  // A house the map gives no style still gets sashes.
  expect(sashTones).toContain(fabric(building(bar, { kind: 'house' })).glass)
})

test('each kind of glass has its own tones, and all of them are windows', () => {
  const all = [...glassTones, ...leadedTones, ...sashTones]
  expect(new Set(all).size).toBe(all.length)
  const codes = (tones) => [...new Set(tones.map(reflects))]
  expect(codes(glassTones)).toEqual([1])
  expect(codes(leadedTones)).toEqual([23])
  expect(codes(sashTones)).toEqual([24])
  for (const tone of all) expect(isWindow(reflects(tone)), tone).toBe(true)
  // The marks of a square window ride above the code and do not change it.
  expect(isWindow(23 + 32 + 64)).toBe(true)
  expect(isWindow(24 + 128)).toBe(true)
  // Stone, brick and slate are not windows.
  for (const tone of [...masonry.argillite, ...masonry.redbrick, ...roofing.slate]) expect(isWindow(reflects(tone)), tone).toBe(false)
  // The same building keeps its glass from one visit to the next.
  const o = building(bar, { style: ['gothic', 'argillite', 'limestone', 'slate', 3.4] })
  expect(fabric(o).glass).toBe(fabric(o).glass)
})
