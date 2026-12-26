import { expect, test } from 'vitest'
import { bridgeCoordinates, bridgeDeck, bridgePlace, bridgePoint, mapBridge, onBridge, streicker, streickerBridge } from '../src/bridge'
import { stepIndex, walkingSurface } from '../src/stairs'
import { createContacts } from '../src/contacts'
import campus from '../public/data/princeton/campus.json'

const feet = .3048
// The ground about the bridge, as the survey has it in outline: the road
// in a cutting, a bank 6 metres high on the west side, and one of 4.2
// metres on the east that is further off.
function cutting(x, z) {
  const [u] = bridgeCoordinates(x, z)
  if (u < -46) return 6
  if (u < -9) return 1.1
  if (u > 56) return 4.2
  return .02 * Math.max(0, u)
}
const [north, south] = streicker.lines

// A stand-in for the builder that keeps what is drawn.
function recorder() {
  const drawn = { quads: [], boxes: [], posts: [], count: 0, trim: [], contacts: createContacts(), steps: stepIndex() }
  return Object.assign(drawn, {
    quad(a, b, c, d, tone) {
      drawn.quads.push({ corners: [a, b, c, d], tone })
      drawn.count += 6
    },
    box(x, y, z, w, h, d, tone) {
      drawn.boxes.push({ x, y, z, w, h, d, tone })
      drawn.count += 36
    },
    cyl(x, y, z, r, h, tone) {
      drawn.posts.push({ x, y, z, r, h, tone })
      drawn.count += 60
    },
  })
}

test('the bridge crosses Washington Road where the map has its walks', () => {
  // The middle of the span is on the road, and the span is square to it.
  const road = [[321.93, 208.7], [305.6, 179.04]]
  expect(Math.hypot(streicker.x - road[0][0], streicker.z - road[0][1])).toBeLessThan(2)
  const [a, b] = [bridgePoint(0, 0), bridgePoint(10, 0)]
  const way = [(b[0] - a[0]) / 10, (b[1] - a[1]) / 10]
  const street = [road[1][0] - road[0][0], road[1][1] - road[0][1]]
  expect(Math.abs(way[0] * street[0] + way[1] * street[1]) / Math.hypot(...street)).toBeLessThan(.03)
  expect(bridgeCoordinates(...bridgePoint(7, -3)).map((v) => +v.toFixed(6))).toEqual([7, -3])
  // West of the road stands Icahn, and east of it Jadwin Hall and Frick.
  const named = (name) => campus.buildings.find((b) => b.name === name).p
  const side = (name) => named(name).reduce((sum, [x, z]) => sum + bridgeCoordinates(x, z)[0], 0) / named(name).length
  expect(side('Carl Icahn Laboratory')).toBeLessThan(-40)
  expect(side('Jadwin Hall')).toBeGreaterThan(20)
  expect(side('Frick Chemistry Laboratory')).toBeGreaterThan(60)
  // Every mapped point of the four legs is on the deck, as far as each bank.
  const walks = campus.paths.filter(([points, , kind, , cover]) => kind === 'footway' && cover === 'bridge' &&
    points.some(([x, z]) => Math.hypot(x - streicker.x, z - streicker.z) < 6))
  expect(walks.length).toBe(5)
  for (const [points] of walks) for (const [x, z] of points) expect(onBridge(x, z)).toBe(true)
  // Jadwin Hall's leg and Icahn's are the north walk, the other two the south.
  expect([north.west, north.east, south.west, south.east]).toEqual(['icahn', 'jadwin', 'southwest', 'frick'])
  for (const u of [-40, -20, 20, 40]) expect(north.at(u)[0]).toBeLessThan(south.at(u)[0])
})

test('two walks ten feet wide run together over the road and fork at each end', () => {
  expect(streicker.walk).toBeCloseTo(3.048, 6)
  // Together for about the length of the main span.
  const [west, east] = streicker.noses
  expect(west).toBeLessThan(-10)
  expect(west).toBeGreaterThan(-19)
  expect(east).toBeGreaterThan(10)
  expect(east).toBeLessThan(19)
  expect(east - west).toBeGreaterThan(streicker.span - 9)
  expect(east - west).toBeLessThan(streicker.span + 2)
  // At the middle the deck is one piece, wider than one walk and narrower than two.
  const across = (u) => {
    let on = 0
    for (let v = -30; v <= 30; v += .05) if (onBridge(...bridgePoint(u, v))) on += .05
    return on
  }
  expect(across(0)).toBeGreaterThan(3.6)
  expect(across(0)).toBeLessThan(5.2)
  // Past the forks there are two decks, with open air between them.
  for (const u of [-30, 30]) {
    expect(across(u)).toBeGreaterThan(2 * 3.4)
    const [a, b] = [north.at(u)[0], south.at(u)[0]]
    expect(onBridge(...bridgePoint(u, (a + b) / 2))).toBe(false)
    expect(onBridge(...bridgePoint(u, a))).toBe(true)
    expect(onBridge(...bridgePoint(u, b))).toBe(true)
  }
  // The walks curve gently: no leg turns more than about thirty-five degrees from the span.
  for (const line of streicker.lines)
    for (let u = line.from; u <= line.to; u += 1) expect(Math.abs(line.at(u)[1])).toBeLessThan(.75)
})

test('the deck is 24 feet above the road and falls in a long curve to each bank', () => {
  const deck = bridgeDeck(cutting)
  expect(deck.crown - deck.road).toBeCloseTo(24 * feet, 6)
  expect(deck.top(streicker.x, streicker.z)).toBeCloseTo(deck.crown, 6)
  // No deck beside the bridge.
  expect(deck.top(...bridgePoint(0, 9))).toBe(undefined)
  expect(deck.top(streicker.x + 200, streicker.z)).toBe(undefined)
  for (const line of streicker.lines) {
    // Each end comes to the ground on its bank.
    for (const u of [line.from, line.to]) {
      const [x, z] = bridgePoint(u, line.at(u)[0])
      expect(deck.top(x, z) - cutting(x, z)).toBeCloseTo(.03, 2)
    }
    // Never steeper than a ramp, and always downhill from the middle.
    for (let u = line.from; u < line.to - .5; u += .5) {
      const here = deck.height(line, u), next = deck.height(line, u + .5)
      expect(Math.abs(next - here) / .5).toBeLessThan(.09)
      if (u < -1) expect(next).toBeGreaterThanOrEqual(here - 1e-9)
      if (u > 1) expect(next).toBeLessThanOrEqual(here + 1e-9)
    }
  }
  // Where the walks run together they are level with each other.
  for (let u = streicker.noses[0]; u <= streicker.noses[1]; u += .5)
    expect(deck.height(north, u)).toBeCloseTo(deck.height(south, u), 9)
  // The underside is the deck's depth below at the keel, and less at the edges.
  const [, keel] = deck.under(0, 0)
  expect(deck.crown - keel).toBeCloseTo(.578, 3)
  const [v, edge] = deck.under(0, -30)
  expect(v).toBeGreaterThan(-3)
  expect(deck.crown - edge).toBeCloseTo(.25, 3)
  const [, own] = deck.under(30, north.at(30)[0])
  expect(deck.height(north, 30) - own).toBeCloseTo(.578, 3)
})

test('a visitor on the deck is carried by it, and one on the road passes beneath', () => {
  const steps = stepIndex()
  const deck = bridgeDeck(cutting)
  steps.decks.push(deck)
  const ground = walkingSurface(cutting, steps)
  const [x, z] = [streicker.x, streicker.z]
  // With no level, the ground is the road.
  expect(ground(x, z)).toBeCloseTo(cutting(x, z), 9)
  expect(ground.low(x, z)).toBeCloseTo(cutting(x, z), 9)
  // On the road, the deck is far overhead.
  ground.level = cutting(x, z)
  expect(ground(x, z)).toBeCloseTo(cutting(x, z), 9)
  // At the deck's height, it carries.
  ground.level = deck.crown
  expect(ground(x, z)).toBeCloseTo(deck.crown, 9)
  expect(ground.low(x, z)).toBeCloseTo(cutting(x, z), 9)
  // Beside the deck the ground is the ground, whatever the level.
  expect(ground(...bridgePoint(0, 12))).toBeCloseTo(cutting(...bridgePoint(0, 12)), 9)
  // Walking on from the Icahn bank: each step finds the deck within reach.
  ground.level = undefined
  let [u, level] = [north.from - 3, undefined]
  let last
  for (; u <= north.to + 3; u += .12) {
    const [px, pz] = bridgePoint(u, north.at(u)[0])
    ground.level = level
    const y = ground(px, pz)
    if (last !== undefined) expect(Math.abs(y - last)).toBeLessThan(.24)
    last = level = y
    if (u > north.from + 1 && u < north.to - 1) expect(y).toBeCloseTo(deck.top(px, pz), 9)
  }
  // And off again at the far bank, onto the ground.
  expect(last).toBeCloseTo(cutting(...bridgePoint(north.to + 3, north.at(north.to + 3)[0])), 1)
  // Coming down from flight above the deck lands on it.
  ground.level = cutting(x, z) + 39
  expect(ground(x, z)).toBeCloseTo(deck.crown, 9)
})

test('the bridge is built of a concrete deck, a steel arch, columns and railings', () => {
  const batch = recorder(), fixtures = []
  const { deck, columns } = streickerBridge(batch, cutting, fixtures)
  expect(batch.steps.decks).toEqual([deck])
  const concrete = batch.quads.filter(({ tone }) => tone === '#c9c5ba')
  const rust = batch.quads.filter(({ tone }) => tone === '#6f4330')
  expect(concrete.length).toBeGreaterThan(600)
  expect(rust.length).toBeGreaterThan(200)
  // Every corner of the walking surface is at the deck's height, and faces up.
  const normal = ([a, b, c]) => {
    const p = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], q = [c[0] - a[0], c[1] - a[1], c[2] - a[2]]
    return [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]]
  }
  let tops = 0, area = 0
  for (const { corners } of concrete) {
    const heights = corners.map(([x, y, z]) => [y, deck.top(x, z)])
    if (!heights.every(([y, top]) => top !== undefined && Math.abs(y - top) < 1e-6)) continue
    const n = normal(corners), size = Math.hypot(...n)
    if (n[1] / size < .9) continue
    tops++
    area += size
  }
  expect(tops).toBeGreaterThan(140)
  // About 110 metres of walk on each line, 3.45 metres wide, less what they share.
  expect(area).toBeGreaterThan(600)
  expect(area).toBeLessThan(820)
  // The arch: its highest point under the middle, its feet on the verges
  // half a span away, and nothing of it lower than 17 feet 6 inches over
  // the road's lanes.
  // The two poles in the forks are of the same steel, and stand far higher.
  const tubes = rust.flatMap(({ corners }) => corners).filter(([, y]) => y < deck.crown)
  const high = tubes.reduce((best, p) => (p[1] > best[1] ? p : best))
  expect(Math.abs(bridgeCoordinates(high[0], high[2])[0])).toBeLessThan(7)
  expect(high[1]).toBeLessThan(deck.crown - .25)
  expect(rust.flatMap(({ corners }) => corners).some(([, y]) => y > deck.crown + 8)).toBe(true)
  for (const [x, y, z] of tubes) {
    const [u] = bridgeCoordinates(x, z)
    if (Math.abs(u) < 5) expect(y - cutting(x, z)).toBeGreaterThan(17.5 * feet)
    expect(y).toBeGreaterThan(cutting(x, z) - 1.01)
  }
  const feetOfArch = batch.boxes.filter(({ tone, w }) => tone === '#b4b0a5' && w === 1.7)
  expect(feetOfArch.length).toBe(2)
  for (const { x, z } of feetOfArch) expect(Math.abs(Math.abs(bridgeCoordinates(x, z)[0]) - streicker.span / 2)).toBeLessThan(.6)
  // Ten columns, each on a round footing under one of the legs.
  expect(columns).toBe(batch.posts.length)
  expect(columns).toBeGreaterThanOrEqual(8)
  for (const { x, z } of batch.posts) {
    expect(onBridge(x, z)).toBe(true)
    expect(Math.abs(bridgeCoordinates(x, z)[0])).toBeGreaterThan(Math.max(...streicker.noses.map(Math.abs)))
  }
  // Railings of steel, left off the distant version, and a pole in each fork.
  const steel = batch.boxes.filter(({ tone }) => tone === '#cdd2d4')
  expect(steel.length).toBeGreaterThan(900)
  expect(batch.trim.length).toBeGreaterThan(200)
  expect(streicker.poles.length).toBe(2)
  expect(fixtures.length).toBe(2)
  for (const [x, z] of streicker.poles) expect(onBridge(x, z)).toBe(false)

  // What stops a visitor. On the deck, the way along it is clear and the
  // railings close both sides. Under it, the road is clear.
  const hits = (x, z, floor) => batch.contacts.hits(x, z, .22, floor, floor + 1.86)
  for (const line of streicker.lines)
    for (let u = line.from + .5; u <= line.to - .5; u += .25) {
      const [x, z] = bridgePoint(u, line.at(u)[0])
      expect(hits(x, z, deck.top(x, z)), `${line.east} ${u}`).toBe(false)
    }
  for (const u of [-35, -8, 0, 8, 35]) {
    const [c, slope] = north.at(u), out = (streicker.half - .1) * Math.hypot(1, slope)
    const [x, z] = bridgePoint(u, c - out)
    expect(hits(x, z, deck.top(x, z))).toBe(true)
  }
  for (let v = -20; v <= 20; v += .5) {
    const [x, z] = bridgePoint(0, v)
    expect(hits(x, z, cutting(x, z))).toBe(false)
  }
  // A camera in flight cannot pass through the deck.
  expect(batch.contacts.hits(streicker.x, streicker.z, .22, deck.crown - 1.2, deck.crown + .2)).toBe(true)
  // Near a bank the deck is too low to walk under: three metres short of
  // the east one it is a hand's breadth above the ground.
  const [bx, bz] = bridgePoint(north.to - 3, north.at(north.to - 3)[0])
  expect(deck.top(bx, bz) - cutting(bx, bz)).toBeGreaterThan(.15)
  expect(hits(bx, bz, cutting(bx, bz))).toBe(true)
})

test('the map keeps the deck clear: its walks are off the ground and no tree stands in it', () => {
  const data = {
    paths: campus.paths.map((path) => [...path]),
    trees: [[streicker.x, streicker.z, 0, 20, 4], [streicker.x + 150, streicker.z, 0, 20, 4], ...campus.trees.slice(0, 50)],
  }
  mapBridge(data)
  const spans = data.paths.filter((path) => path[4] === 'span')
  expect(spans.length).toBe(5)
  expect(spans.some((path) => path[3] === 'Streicker Bridge')).toBe(true)
  // The ramps beyond the banks stay on the ground, as do bridges elsewhere.
  expect(data.paths.filter((path) => path[4] === 'bridge').length).toBe(campus.paths.filter((path) => path[4] === 'bridge').length - 5)
  expect(data.trees.some(([x, z]) => x === streicker.x && z === streicker.z)).toBe(false)
  expect(data.trees.some(([x]) => x === streicker.x + 150)).toBe(true)
  for (const [x, z] of data.trees) expect(onBridge(x, z, 2.4)).toBe(false)
  // Marking it twice changes nothing more.
  mapBridge(data)
  expect(data.paths.filter((path) => path[4] === 'span').length).toBe(5)
  // The bridge is a named place, with its year.
  const place = bridgePlace(cutting)
  expect(place.name).toBe('Streicker Bridge')
  expect(place.year).toBe(2010)
  expect(place.y).toBeCloseTo(cutting(streicker.x, streicker.z) + 24 * feet, 6)
  const [l, t, r, d] = place.b.bounds
  expect(l).toBeLessThan(streicker.x - 20)
  expect(r).toBeGreaterThan(streicker.x + 20)
  expect(t).toBeLessThan(streicker.z)
  expect(d).toBeGreaterThan(streicker.z)
})
