// The Outdoor Court behind Dillon Gymnasium, which students call the Pit.
// It opened on 22 August 2025 on the sunken ground between the gymnasium's
// pool wing and the Class of 1986 Fitness and Wellness Center: one
// basketball court, with pickleball marked across it.
//
// Nothing here was measured on the ground. Where the court lies, and the
// pattern of its two greens, are read off an aerial photograph and the
// University's own photograph of it. Its lines are those of a school court,
// 84 feet by 50, which fit the aerial photograph. The posts, lights and
// bench stand where the photographs show them, to within a few metres.
import { basket, lines } from './games/hoops'
import * as T from 'three'

// Court coordinates: metres from the centre spot, `a` across the court
// towards the Fitness Center and `b` along it, away from the pool wing.
const centre = [-222.76, 91.29]
// The pool wing's wall runs this far round from due east, towards the north.
const turn = Math.atan2(.3255, .9455)
const across = [Math.cos(turn), -Math.sin(turn)], along = [Math.sin(turn), Math.cos(turn)]
export const courtPoint = (a, b) => [
  centre[0] + a * across[0] + b * along[0],
  centre[1] + a * across[1] + b * along[1],
]
export const courtCoordinates = (x, z) => {
  const dx = x - centre[0], dz = z - centre[1]
  return [dx * across[0] + dz * across[1], dx * along[0] + dz * along[1]]
}
// A box turned by `turn` lies square to the court.

// The edge of the green surface, clockwise from the corner where the pool
// wing meets the gymnasium's south-west arm.
const outline = [[-15.3, -15.3], [20.5, -15.3], [18.5, -5], [16.5, 5], [14, 12], [8, 17.5], [-6, 20], [-15.3, 20]]
const [halfWide, halfLong] = lines.half
const ringAt = halfLong - lines.ring

export const pit = {
  name: 'Outdoor Court',
  x: centre[0],
  z: centre[1],
  ring: outline.map(([a, b]) => courtPoint(a, b)),
  // Set when the ground is levelled: the height of the playing surface.
  floor: 0,
  // The two baskets. `out` points from the board towards the centre spot.
  // The pool wing's wall stands `wall` metres behind the north ring. The
  // south end is open.
  baskets: [-1, 1].map((end) => {
    const [x, z] = courtPoint(0, end * ringAt)
    return { x, z, out: [-end * along[0], -end * along[1]], end, wall: end < 0 ? 15.6 - ringAt : Infinity }
  }),
}
// A place on the floor given from a basket's own axes: `x` across and `z`
// out from the ring, as the rules of the game count them.
export function fromBasket(hoop, x, z) {
  const [ox, oz] = hoop.out
  // The basket's x axis is to the left of someone who faces the board.
  return [hoop.x + oz * x + ox * z, hoop.z - ox * x + oz * z]
}

// The slab under the paint is a rectangle that takes in the whole outline.
const slabFrom = [-15.3, -15.3], slabTo = [20.5, 20]
// How far a point in court coordinates lies outside the slab.
const outside = (a, b) => Math.hypot(
  Math.max(0, slabFrom[0] - a, a - slabTo[0]), Math.max(0, slabFrom[1] - b, b - slabTo[1]))

// The court is laid level. The survey was flown ten years before it was
// built and shows the sunken ground it stands on, which falls a hand's
// breadth from end to end. Hold the ground at one height under the court
// and for a little way round it, then ease back to the survey.
const hold = 4.4, ease = 3.2
const slab = .03
export function levelled(survey) {
  const heights = []
  for (let a = -14; a <= 14; a += 2) for (let b = -14; b <= 14; b += 2) heights.push(survey(...courtPoint(a, b)))
  heights.sort((one, two) => one - two)
  const level = heights[heights.length >> 1]
  pit.floor = level + slab
  return (x, z) => {
    const h = survey(x, z)
    if (Math.abs(x - centre[0]) > 40 || Math.abs(z - centre[1]) > 40) return h
    const d = outside(...courtCoordinates(x, z))
    if (d >= hold + ease) return h
    const t = Math.max(0, (d - hold) / ease)
    return level + (h - level) * t * t * (3 - 2 * t)
  }
}

// Mark the court on the map, so that no tree or lamp post is put on it.
export function mapCourt(data) {
  if (!data.areas.some((area) => area[2] === pit.name)) data.areas.push([pit.ring, 'pitch', pit.name])
  return data
}

// ---- The painted surface -------------------------------------------------
const olive = '#9ca255', sage = '#70825f', white = '#f1f0e4'
const feet = .3048
// Whether a point of the surface is the darker green: the ring round the
// centre circle, the ground inside each three-point line apart from the
// lane, and wide discs that run off the edges beyond the court's lines.
const discs = [[-19, 12, 12.5], [19, -1, 10], [9, 19, 10], [-17, -19, 7.5]]
const middle = [6 * feet, 4.9]
function dark(a, b) {
  const far = Math.hypot(a, b)
  if (far < middle[1]) return far > middle[0]
  const end = Math.sign(b) || 1, deep = end * b
  if (Math.abs(a) < halfWide && deep < halfLong) {
    const within = deep > ringAt ? Math.abs(a) < lines.three : Math.hypot(a, deep - ringAt) < lines.three
    return within && !(Math.abs(a) < lines.lane && deep > halfLong - 19 * feet)
  }
  return discs.some(([x, y, r]) => Math.hypot(a - x, b - y) < r)
}
// Every edge of the pattern: `at` is the `a` at which a line of constant
// `b` crosses it, and `has` whether it reaches that line at all. One side
// of a circle closes on the middle above its top and below its bottom.
const chord = (x, y, r, side) => ({
  at: (b) => x + side * Math.sqrt(Math.max(0, r * r - (b - y) ** 2)),
  has: (b) => Math.abs(b - y) < r,
})
const upright = (a, from, to) => ({ at: () => a, has: (b) => b > from && b < to })
function edgeAt(points) {
  const at = (b) => {
    for (let i = 1; i < points.length; i++) {
      const [a0, b0] = points[i - 1], [a1, b1] = points[i]
      if (b >= Math.min(b0, b1) && b <= Math.max(b0, b1) && b0 !== b1) return a0 + (a1 - a0) * (b - b0) / (b1 - b0)
    }
    return points.at(-1)[0]
  }
  return { at, has: () => true }
}
const west = edgeAt([outline[0], outline[7]]), east = edgeAt(outline.slice(1, 7))
const rounds = [[0, 0, middle[0]], [0, 0, middle[1]], ...discs,
  [0, -ringAt, lines.three], [0, ringAt, lines.three]]
const edges = [
  ...rounds.flatMap(([x, y, r]) => [chord(x, y, r, -1), chord(x, y, r, 1)]),
  upright(-halfWide, -halfLong, halfLong), upright(halfWide, -halfLong, halfLong),
  ...[-1, 1].flatMap((end) => {
    const from = Math.min(end * ringAt, end * halfLong), to = Math.max(end * ringAt, end * halfLong)
    const lane = [end * (halfLong - 19 * feet), end * halfLong].sort((one, two) => one - two)
    return [
      upright(-lines.three, from, to), upright(lines.three, from, to),
      upright(-lines.lane, ...lane), upright(lines.lane, ...lane),
    ]
  }),
]
// Rows across the court. The pattern changes at these, and nowhere else,
// along a line of constant `a`.
const rows = (() => {
  const set = new Set()
  for (let b = -15.3; b < 20; b += .25) set.add(+b.toFixed(4))
  // The top and bottom of each circle, so that it closes to a point.
  for (const b of [20, ...outline.map((p) => p[1]), -halfLong, halfLong, -ringAt, ringAt,
    halfLong - 19 * feet, 19 * feet - halfLong, ...rounds.flatMap(([, y, r]) => [y - r, y + r])])
    if (b >= -15.3 && b <= 20) set.add(+b.toFixed(4))
  return [...set].sort((one, two) => one - two)
})()

// Cut the surface into rows, and each row where an edge of the pattern
// crosses it, so that no two pieces overlap: two sheets of paint a hair
// apart would flicker when seen from across the campus.
function paint(batch, y) {
  for (let i = 1; i < rows.length; i++) {
    const b0 = rows[i - 1], b1 = rows[i], mid = (b0 + b1) / 2
    const left = west.at(mid), right = east.at(mid)
    if (b1 - b0 < 1e-4 || right - left < 1e-4) continue
    const cuts = edges.filter((edge) => edge.has(mid)).map((edge) => [edge.at(mid), edge])
      .filter(([a]) => a > left && a < right)
    cuts.push([left, west], [right, east])
    cuts.sort((one, two) => one[0] - two[0])
    const at = ([, edge], b) => Math.min(east.at(b), Math.max(west.at(b), edge.at(b)))
    let from = 0
    for (let k = 1; k < cuts.length; k++) {
      const tone = dark((cuts[k - 1][0] + cuts[k][0]) / 2, mid)
      // Run pieces of one colour together.
      if (k < cuts.length - 1 && dark((cuts[k][0] + cuts[k + 1][0]) / 2, mid) === tone) continue
      const start = cuts[from], end = cuts[k]
      const corner = (cut, b) => {
        const [x, z] = courtPoint(at(cut, b), b)
        return [x, y, z]
      }
      batch.quad(corner(start, b0), corner(start, b1), corner(end, b1), corner(end, b0), tone ? sage : olive)
      from = k
    }
  }
}

// A painted line, as a ribbon just above the surface.
function ribbon(batch, points, y, width = lines.width, tone = white) {
  for (let i = 1; i < points.length; i++) {
    const [a0, b0] = points[i - 1], [a1, b1] = points[i]
    const length = Math.hypot(a1 - a0, b1 - b0)
    if (length < 1e-6) continue
    // Half a width to the side, and as much past each end to square the corners.
    const ta = (a1 - a0) / length * width / 2, tb = (b1 - b0) / length * width / 2
    const corner = (a, b) => {
      const [x, z] = courtPoint(a, b)
      return [x, y, z]
    }
    batch.quad(
      corner(a0 - ta + tb, b0 - tb - ta), corner(a0 - ta - tb, b0 - tb + ta),
      corner(a1 + ta - tb, b1 + tb + ta), corner(a1 + ta + tb, b1 + tb - ta), tone)
  }
}
const arc = (x, y, r, from, to, steps = 40) => Array.from({ length: steps + 1 }, (_, i) => {
  const angle = from + (to - from) * i / steps
  return [x + r * Math.cos(angle), y + r * Math.sin(angle)]
})

function markings(batch, y) {
  const start = batch.count
  ribbon(batch, [[-halfWide, -halfLong], [halfWide, -halfLong], [halfWide, halfLong], [-halfWide, halfLong], [-halfWide, -halfLong]], y)
  ribbon(batch, [[-halfWide, 0], [halfWide, 0]], y)
  ribbon(batch, arc(0, 0, 6 * feet, 0, 2 * Math.PI, 48), y)
  for (const end of [-1, 1]) {
    const base = end * halfLong, line = end * (halfLong - 19 * feet), ring = end * ringAt
    ribbon(batch, [[-lines.lane, base], [-lines.lane, line], [lines.lane, line], [lines.lane, base]], y)
    // The half of the free-throw circle that faces the middle of the court.
    ribbon(batch, arc(0, line, 6 * feet, 0, -end * Math.PI, 24), y)
    ribbon(batch, [[-lines.three, base], ...arc(0, ring, lines.three, Math.PI, Math.PI + end * Math.PI, 48), [lines.three, base]], y)
    // Marks along the lane where players line up for a free throw.
    for (const side of [-1, 1])
      for (const from of [7, 11, 14, 17])
        ribbon(batch, [[side * lines.lane, end * (halfLong - from * feet)], [side * (lines.lane + .2), end * (halfLong - from * feet)]], y)
  }
  // The pickleball court across the middle: 44 feet by 20, with the lines
  // seven feet either side of the net.
  const wide = 22 * feet, deep = 10 * feet, thin = .038
  ribbon(batch, [[-wide, -deep], [wide, -deep], [wide, deep], [-wide, deep], [-wide, -deep]], y, thin)
  for (const side of [-1, 1]) {
    ribbon(batch, [[side * 7 * feet, -deep], [side * 7 * feet, deep]], y, thin)
    ribbon(batch, [[side * 7 * feet, 0], [side * wide, 0]], y, thin)
  }
  // Paint is too thin to see from far off.
  batch.trim.push(start, batch.count)
}

// ---- What stands on the court ---------------------------------------------
const black = '#1c1f1e', steel = '#b3afa7', glass = '#c7d6d8', iron = '#e0562b', stone = '#dcd8cc', lamp = '#fff3d4'
const boardAt = halfLong - 4 * feet, postAt = halfLong + 1.15

// A basket: a padded post behind the baseline, an arm that reaches over it,
// a glass board and the ring. The net is hung by the game, which shakes it.
function hoop(batch, end, y) {
  const at = (a, b) => courtPoint(a, end * b)
  const box = (a, b, up, w, h, d, tone, rx = 0) => {
    const [x, z] = at(a, b)
    batch.box(x, y + up, z, w, h, d, tone, turn, 0, rx)
  }
  const [px, pz] = at(0, postAt)
  batch.cyl(px, y + 1.78, pz, .085, 3.56, black)
  batch.cyl(px, y + .92, pz, .17, 1.84, black)
  batch.contacts?.circle(px, pz, .2, y - .2, y + 3.6)
  const reach = postAt - boardAt - .03
  box(0, postAt - reach / 2, 3.5, .1, .12, reach, black)
  const brace = Math.hypot(1.25, .95)
  box(0, postAt - .625, 3.0, .07, .07, brace, black, end * Math.atan2(.95, 1.25))
  // The board, its frame, and the square above the ring.
  const { wide, low, high } = basket.board, tall = high - low, face = boardAt
  box(0, face + .017, low + tall / 2, wide, tall, .03, glass)
  for (const side of [-1, 1]) box(side * (wide / 2 - .025), face + .012, low + tall / 2, .05, tall, .044, white)
  for (const up of [low + .025, high - .025]) box(0, face + .012, up, wide, .05, .044, white)
  const square = [24 * .0254, 18 * .0254]
  for (const side of [-1, 1]) box(side * square[0] / 2, face - .004, basket.height + square[1] / 2, .05, square[1], .012, white)
  for (const up of [basket.height + .025, basket.height + square[1]]) box(0, face - .004, up, square[0] + .05, .05, .012, white)
  // The ring, in short straight pieces, and the plate that holds it.
  box(0, ringAt + (basket.radius + basket.glass) / 2, basket.height - .012, .13, .02, basket.glass - basket.radius, iron)
  const pieces = 20, [rx, rz] = at(0, ringAt)
  for (let i = 0; i < pieces; i++) {
    const angle = (i + .5) / pieces * 2 * Math.PI
    batch.box(rx + Math.cos(angle) * basket.radius, y + basket.height, rz + Math.sin(angle) * basket.radius,
      2 * Math.PI * basket.radius / pieces + .006, .017, .017, iron, Math.PI / 2 - angle)
  }
}

// A tall steel mast, padded at the foot, with a floodlight turned on the court.
function mast(batch, a, b, y, fixtures) {
  const [x, z] = courtPoint(a, b), tall = 7.6
  batch.cyl(x, y + tall / 2, z, .075, tall, steel)
  batch.cyl(x, y + .8, z, .16, 1.6, black)
  batch.contacts?.circle(x, z, .19, y - .2, y + tall)
  const lean = Math.sign(a) * .5
  const [hx, hz] = courtPoint(a - lean, b)
  batch.box(hx, y + tall + .04, hz, 1.1, .08, .1, steel, turn)
  const [lx, lz] = courtPoint(a - 1.9 * lean, b)
  batch.box(lx, y + tall, lz, .5, .1, .32, black, turn, Math.sign(a) * .3)
  batch.box(lx, y + tall - .06, lz, .42, .03, .26, lamp, turn, Math.sign(a) * .3)
  // Each lamp throws its light at the near half of the court.
  const [tx, tz] = courtPoint(a * .42, b)
  fixtures?.push([tx, y + tall, tz, 10.5, .5])
}

// A pickleball net on its stand. The photograph shows one standing on the
// court. Here the court is kept clear for basketball, so the net is
// wheeled to the west side.
const parked = -12.6
function net(batch, y) {
  const half = 11 * feet, tall = .91
  for (const side of [-1, 1]) {
    const [x, z] = courtPoint(parked, side * (half + .08))
    batch.cyl(x, y + tall / 2, z, .028, tall, black)
    batch.box(x, y + .02, z, .7, .04, .06, black, turn)
  }
  const [x, z] = courtPoint(parked, 0)
  batch.box(x, y + tall - .025, z, .016, .05, 2 * half, white, turn)
  for (const up of [.14, .33, .52, .71]) batch.box(x, y + up, z, .008, .012, 2 * half, black, turn)
  for (let b = -half + .3; b < half - .1; b += .3) {
    const [sx, sz] = courtPoint(parked, b)
    batch.box(sx, y + tall / 2 + .05, sz, .008, tall - .2, .012, black, turn)
  }
  batch.contacts?.box(x, z, .12, 2 * half + .3, turn, y - .2, y + tall)
}

export function outdoorCourt(batch, fixtures) {
  const y = pit.floor
  // The slab keeps a walker's feet on the paint, not a finger's width under it.
  const [sx, sz] = courtPoint(2.6, 2.35)
  batch.steps?.add(sx, y - .5, sz, 35.8, 1, 35.3, olive, turn)
  paint(batch, y)
  markings(batch, y + .012)
  for (const end of [-1, 1]) hoop(batch, end, y)
  for (const a of [-10.4, 10.4]) for (const b of [-5.5, 5.5]) mast(batch, a, b, y, fixtures)
  net(batch, y)
  // The stone bench along the planting on the east side.
  const [bx, bz] = courtPoint(13.4, 9.6), angle = turn - Math.atan2(2.5, 7)
  batch.box(bx, y + .23, bz, .55, .46, 4.6, stone, angle)
  batch.bench?.(bx, bz, y + .46, .55, 4.6, angle)
}

// ---- The nets, which the game shakes ---------------------------------------
// Strands from the ring down to a narrower hem, crossing as they go.
export function netShape() {
  const top = basket.radius, hem = .13, drop = .43, strands = 12, links = 4
  const points = []
  const at = (turn, level) => {
    const r = top + (hem - top) * level ** .7
    return [Math.cos(turn) * r, -drop * level, Math.sin(turn) * r]
  }
  for (let i = 0; i < strands; i++)
    for (const way of [-1, 1])
      for (let k = 0; k < links; k++) {
        const one = at((i + way * k / 2) / strands * 2 * Math.PI, k / links)
        const two = at((i + way * (k + 1) / 2) / strands * 2 * Math.PI, (k + 1) / links)
        // A flat strand a few millimetres wide, facing outwards.
        const width = .006
        points.push(
          one[0], one[1] + width, one[2], one[0], one[1] - width, one[2], two[0], two[1] - width, two[2],
          one[0], one[1] + width, one[2], two[0], two[1] - width, two[2], two[0], two[1] + width, two[2])
      }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(points, 3))
  g.computeVertexNormals()
  return g
}
