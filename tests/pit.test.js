import { expect, test } from 'vitest'
import { courtCoordinates, courtPoint, fromBasket, levelled, mapCourt, outdoorCourt, pit } from '../src/pit'
import { basket, lines } from '../src/games/hoops'
import { inside } from '../src/geo'

// A stand-in for the builder that keeps what is drawn.
function recorder() {
  const drawn = { quads: [], boxes: [], posts: [], treads: [], solids: [], seats: [], count: 0, trim: [] }
  return Object.assign(drawn, {
    quad(a, b, c, d, tone) {
      drawn.quads.push({ corners: [a, b, c, d], tone, at: drawn.count })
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
    steps: { add: (...tread) => drawn.treads.push(tread) },
    contacts: { circle: (...shape) => drawn.solids.push(shape), box: (...shape) => drawn.solids.push(shape) },
    bench: (...seat) => drawn.seats.push(seat),
  })
}
const area = ([a, b, c, d]) => {
  const half = (p, q, r) => ((q[2] - p[2]) * (r[0] - p[0]) - (q[0] - p[0]) * (r[2] - p[2])) / 2
  return [half(a, b, c), half(a, c, d)]
}
const ringArea = (ring) => Math.abs(ring.reduce((sum, [x, z], i) => {
  const [X, Z] = ring[(i + 1) % ring.length]
  return sum + (x * Z - X * z) / 2
}, 0))

test('the court lies in the angle of the gymnasium, clear of its walls', () => {
  // The corner where the pool wing meets the south-west arm, and the
  // directions of those two walls, from the mapped footprint.
  const corner = [-242.49, 81.59]
  for (const [x, z] of pit.ring) {
    const east = (x - corner[0]) * .9455 + (z - corner[1]) * -.3255
    const south = (x - corner[0]) * .3255 + (z - corner[1]) * .9455
    expect(east).toBeGreaterThan(0)
    expect(south).toBeGreaterThan(0)
    // Short of the Fitness Center, whose wall is 46 metres along.
    expect(east).toBeLessThan(40)
  }
  expect(courtCoordinates(...courtPoint(3, -7)).map((v) => +v.toFixed(6))).toEqual([3, -7])
})

test('the ground is held level under the court and eases back to the survey', () => {
  const slope = (x, z) => -6 + .01 * (z - pit.z) + .004 * (x - pit.x)
  const ground = levelled(slope)
  const level = ground(pit.x, pit.z)
  expect(pit.floor).toBeCloseTo(level + .03, 6)
  expect(Math.abs(level - slope(pit.x, pit.z))).toBeLessThan(.05)
  for (const [x, z] of pit.ring) expect(ground(x, z)).toBeCloseTo(level, 9)
  // Three metres beyond the paint, which the ground mesh's posts need.
  expect(ground(...courtPoint(-15.3 - 4, 0))).toBeCloseTo(level, 9)
  // Back to the survey ten metres out, and between the two on the way.
  const far = courtPoint(0, 31)
  expect(ground(...far)).toBe(slope(...far))
  const part = courtPoint(0, 26)
  expect(ground(...part)).toBeGreaterThan(level)
  expect(ground(...part)).toBeLessThan(slope(...part))
})

test('the paint covers the surface once, in two greens, with every face upwards', () => {
  levelled(() => -5.9)
  const b = recorder()
  outdoorCourt(b, [])
  const paint = b.quads.filter(({ corners }) => corners.every((p) => Math.abs(p[1] - pit.floor) < 1e-9))
  const tones = new Map()
  for (const { corners, tone } of paint) {
    for (const part of area(corners)) {
      expect(part).toBeGreaterThanOrEqual(-1e-9)
      tones.set(tone, (tones.get(tone) ?? 0) + part)
    }
    for (const [x, , z] of corners) {
      const [a, c] = courtCoordinates(x, z)
      expect(a).toBeGreaterThan(-15.31)
      expect(a).toBeLessThan(20.51)
      expect(c).toBeGreaterThan(-15.31)
      expect(c).toBeLessThan(20.01)
    }
  }
  expect(tones.size).toBe(2)
  const total = [...tones.values()].reduce((sum, value) => sum + value, 0)
  // Pieces that overlapped or left a gap would not add up to the outline.
  expect(Math.abs(total - ringArea(pit.ring))).toBeLessThan(.5)
  const [light, dark] = [...tones.values()].sort((one, two) => two - one)
  expect(dark / light).toBeGreaterThan(.3)
  expect(dark / light).toBeLessThan(1.1)
})

test('the lines are those of a school court and are left off the far view', () => {
  levelled(() => -5.9)
  const b = recorder()
  outdoorCourt(b, [])
  const marks = b.quads.filter(({ corners }) => corners[0][1] > pit.floor + .005)
  expect(marks.length).toBeGreaterThan(100)
  expect(b.trim.length).toBe(2)
  for (const { at } of marks) {
    expect(at).toBeGreaterThanOrEqual(b.trim[0])
    expect(at).toBeLessThan(b.trim[1])
  }
  for (const { corners } of marks) for (const part of area(corners)) expect(part).toBeGreaterThanOrEqual(-1e-9)
  // The outer lines reach the four corners of an 84 by 50 foot court.
  const reach = marks.flatMap(({ corners }) => corners.map(([x, , z]) => courtCoordinates(x, z)))
  expect(Math.max(...reach.map(([a]) => Math.abs(a)))).toBeCloseTo(25 * .3048 + lines.width / 2, 3)
  expect(Math.max(...reach.map(([, c]) => Math.abs(c)))).toBeCloseTo(42 * .3048 + lines.width / 2, 3)
})

test('two baskets face each other, ten feet up, with the board fifteen inches behind', () => {
  levelled(() => -5.9)
  const b = recorder()
  const lights = []
  outdoorCourt(b, lights)
  expect(pit.baskets.length).toBe(2)
  for (const hoop of pit.baskets) {
    expect(Math.hypot(...hoop.out)).toBeCloseTo(1, 3)
    // Out from the board is towards the centre spot.
    const [x, z] = fromBasket(hoop, 0, 42 * .3048 - lines.ring)
    expect(Math.hypot(x - pit.x, z - pit.z)).toBeLessThan(.01)
    // The ring: pieces of iron in a circle of nine inches at ten feet.
    const iron = b.boxes.filter((box) => Math.abs(box.y - pit.floor - basket.height) < 1e-6 &&
      Math.abs(Math.hypot(box.x - hoop.x, box.z - hoop.z) - basket.radius) < 1e-6)
    expect(iron.length).toBeGreaterThanOrEqual(16)
    // The glass: its face is 15 inches behind the middle of the ring.
    const glass = b.boxes.find((box) => Math.abs(box.w - basket.board.wide) < 1e-6 && box.h > 1 &&
      Math.hypot(box.x - hoop.x, box.z - hoop.z) < 1)
    const behind = -((glass.x - hoop.x) * hoop.out[0] + (glass.z - hoop.z) * hoop.out[1])
    expect(behind - glass.d / 2).toBeCloseTo(basket.glass, 2)
    expect(glass.y - glass.h / 2 - pit.floor).toBeCloseTo(basket.board.low, 3)
    // A place to the right of someone facing the board is on their right.
    const [rx, rz] = fromBasket(hoop, 1, 4)
    const toBoard = [-hoop.out[0], -hoop.out[1]]
    const side = (rx - hoop.x) * -toBoard[1] + (rz - hoop.z) * toBoard[0]
    expect(Math.abs(side)).toBeCloseTo(1, 6)
  }
  // Each post, mast and the net can be walked into, and the bench sat on.
  expect(b.solids.length).toBe(7)
  expect(b.seats.length).toBe(1)
  // Four floodlights, each aimed inside the court's lines.
  expect(lights.length).toBe(4)
  for (const [x, y, z, beam, power] of lights) {
    const [a, c] = courtCoordinates(x, z)
    expect(Math.abs(a)).toBeLessThan(25 * .3048)
    expect(Math.abs(c)).toBeLessThan(42 * .3048)
    expect(y - pit.floor).toBeGreaterThan(6)
    expect(beam * power).toBeGreaterThan(0)
  }
  // The slab a walker stands on is level with the paint.
  const [, y, , , h] = b.treads[0]
  expect(y + h / 2).toBeCloseTo(pit.floor, 9)
})

test('the court is put on the map once, as a pitch that trees keep off', () => {
  const data = { areas: [] }
  mapCourt(data)
  mapCourt(data)
  expect(data.areas.length).toBe(1)
  const [ring, kind, name] = data.areas[0]
  expect(kind).toBe('pitch')
  expect(name).toBe('Outdoor Court')
  expect(inside(ring, pit.x, pit.z)).toBe(true)
  expect(ring.length).toBe(8)
})
