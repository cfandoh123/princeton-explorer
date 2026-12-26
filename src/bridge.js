// Streicker Bridge, the footbridge over Washington Road between Icahn
// Laboratory on the west side and Jadwin Hall and Frick Chemistry
// Laboratory on the east. Christian Menn designed it with HNTB, and it
// opened in 2010. In plan it is an X: one span over the road, and a walk
// that forks at each end of it into two curved legs.
//
// What is known. The walks are where the map has them. The walking surfaces
// are ten feet wide and rise 24 feet above the road. The main span is 34.75
// metres. Under it is one arch of weathering steel tube, 324 millimetres
// across, which the deck stiffens. The deck is concrete, 578 millimetres
// deep. The legs stand on branched columns of the same steel.
//
// What is estimated from four photographs. How wide the deck is where the
// two walks run together, and the shape of its underside. Where the arch
// comes to the ground, and how many struts and columns there are and where
// they stand. The railings: curved steel posts, tall above the roads and
// waist high elsewhere. The tall steel pole at each fork: one photograph
// shows the pole at the east fork, and the west one is assumed to match.
const feet = .3048

// ---- The plan ------------------------------------------------------------
// The two places where the walks fork, as mapped: west, then east.
const forks = [[318.27, 209.45], [326.32, 205]]
const centre = [(forks[0][0] + forks[1][0]) / 2, (forks[0][1] + forks[1][1]) / 2]
// Bridge coordinates: metres from the middle of the span. `u` runs along it
// towards the east side, and `v` across it, down Washington Road towards
// the lake.
const turn = Math.atan2(forks[0][1] - forks[1][1], forks[1][0] - forks[0][0])
const along = [Math.cos(turn), -Math.sin(turn)], across = [Math.sin(turn), Math.cos(turn)]
export const bridgePoint = (u, v) => [
  centre[0] + u * along[0] + v * across[0],
  centre[1] + u * along[1] + v * across[1],
]
export const bridgeCoordinates = (x, z) => {
  const dx = x - centre[0], dz = z - centre[1]
  return [dx * along[0] + dz * along[1], dx * across[0] + dz * across[1]]
}
// A box turned by `turn` lies square to the span.

// The four legs as mapped, each from its fork outwards and a little past
// where it comes to the ground.
const mapped = {
  icahn: [[305.16, 214.82], [300.95, 216.25], [294.11, 218.46], [287.28, 219.99], [275.99, 221.93], [267.97, 223.04]],
  southwest: [[307.47, 218.04], [303.79, 221.47], [298.7, 226.29], [294.25, 231.14], [287.1, 240.87], [282.93, 248.21], [279.91, 252.26]],
  jadwin: [[346.29, 187.65], [355.41, 176.76], [360.42, 168.35], [364.07, 162.68], [368.4, 157.79], [370.63, 156.55]],
  frick: [[341.72, 198.42], [350.97, 195.81], [360.65, 193.77], [371.23, 192.92], [382.72, 192.53], [387.77, 190.37]],
}

const smooth = (x, from, to) => {
  const t = Math.min(1, Math.max(0, (x - from) / (to - from)))
  return t * t * (3 - 2 * t)
}
// The map gives one line for the middle of the span. The two walks lie
// side by side there, this far either side of it, and close on the mapped
// lines as they part.
const apart = .6
const spread = (u) => apart * (1 - smooth(Math.abs(u), 12, 40))

// A smooth curve through points, `v` for each `u`, that never swings wider
// than the points themselves. Returns the value and the slope.
function curve(knots) {
  const count = knots.length, step = [], rate = []
  for (let i = 0; i < count - 1; i++) {
    step.push(knots[i + 1][0] - knots[i][0])
    rate.push((knots[i + 1][1] - knots[i][1]) / step[i])
  }
  const lean = new Array(count).fill(0)
  for (let i = 1; i < count - 1; i++) {
    if (rate[i - 1] * rate[i] <= 0) continue
    const one = 2 * step[i] + step[i - 1], two = step[i] + 2 * step[i - 1]
    lean[i] = (one + two) / (one / rate[i - 1] + two / rate[i])
  }
  lean[0] = rate[0]
  lean[count - 1] = rate[count - 2]
  return (u) => {
    let i = 0
    while (i < count - 2 && u > knots[i + 1][0]) i++
    const h = step[i], t = (u - knots[i][0]) / h, t2 = t * t, t3 = t2 * t
    const [a, b] = [knots[i][1], knots[i + 1][1]], [p, q] = [h * lean[i], h * lean[i + 1]]
    return [
      (2 * t3 - 3 * t2 + 1) * a + (t3 - 2 * t2 + t) * p + (3 * t2 - 2 * t3) * b + (t3 - t2) * q,
      ((6 * t2 - 6 * t) * a + (3 * t2 - 4 * t + 1) * p + (6 * t - 6 * t2) * b + (3 * t2 - 2 * t) * q) / h,
    ]
  }
}

// The deck runs this far into the bank at each end, so that no gap opens
// where it meets the ground.
const buried = 1.5
// One walk from end to end: two legs and the span between. `side` is -1
// for the walk on the north side of the span and 1 for the one on the south.
function walkLine(west, east, side, from, to) {
  const knots = [...mapped[west]].reverse().concat(forks, mapped[east]).map(([x, z]) => {
    const [u, v] = bridgeCoordinates(x, z)
    return [u, v + side * spread(u)]
  })
  const at = curve(knots)
  return { west, east, side, at, from, to }
}
const landing = (leg, index) => bridgeCoordinates(...mapped[leg][index])[0]
// Each leg ends where the survey of 2015 shows the top of the bank: at
// Icahn, at the corner of the wood to the south-west, and on the two
// ramps of the plaza below Jadwin Hall and Frick.
const north = walkLine('icahn', 'jadwin', -1, landing('icahn', 4), 61)
const south = walkLine('southwest', 'frick', 1, landing('southwest', 5), landing('frick', 4))
const lines = [north, south]

// Ten feet of walking surface between two kerbs.
const walk = 10 * feet, kerb = .2, kerbHigh = .15, half = walk / 2 + kerb
// A walk's own width across the span at `u`: its outer edge, its middle,
// its inner edge and how far the two walks overlap there. Where they
// overlap, each keeps its own side of the line between them.
function section(line, u) {
  const [c, slope] = line.at(u), reach = half * Math.hypot(1, slope)
  const other = line === north ? south : north
  let inner = c - line.side * reach, overlap = 0
  if (u >= other.from - buried && u <= other.to + buried) {
    const [oc, oslope] = other.at(u), theirs = oc - other.side * half * Math.hypot(1, oslope)
    overlap = Math.max(0, line.side * (theirs - inner))
    if (overlap) inner = (inner + theirs) / 2
  }
  return { u, c, slope, reach, outer: c + line.side * reach, inner, overlap }
}
const onLine = (line, u, pad = 0) => u >= line.from - pad && u <= line.to + pad
// Whether a point of the plan is on the deck, or within `margin` of it.
export function onBridge(x, z, margin = 0) {
  const [u, v] = bridgeCoordinates(x, z)
  return lines.some((line) => {
    if (!onLine(line, u, buried + margin)) return false
    const [c, slope] = line.at(u)
    return Math.abs(v - c) <= (half + margin) * Math.hypot(1, slope)
  })
}
// Where the walks part at each end of the span: the two forks of the deck.
function nose(side) {
  for (let u = side * 5; Math.abs(u) < 40; u += side * .05) if (!section(north, u).overlap) return u
  return side * 40
}
const noses = [nose(-1), nose(1)]

// ---- The deck's height ---------------------------------------------------
// The walking surface is 24 feet above the road at the middle of the span.
const rise = 24 * feet
// The deck's depth at its edges, and at the keel along the middle of it.
const edge = .25, keel = .578
// The deck falls away from the middle in a long curve to the banks, which
// are lower on the east side than on the west. `ground` is the ground it
// stands over.
export function bridgeDeck(ground) {
  const road = ground(...centre), crown = road + rise
  const bank = (line, end) => {
    const u = end < 0 ? line.from : line.to
    return ground(...bridgePoint(u, line.at(u)[0])) + .03
  }
  // One curve for each side of the road, so that the two walks are level
  // with each other where they run together.
  const west = [north.from, bank(north, -1)]
  const east = [(north.to + south.to) / 2, (bank(north, 1) + bank(south, 1)) / 2]
  const fall = (u) => {
    const [reach, level] = u < 0 ? west : east
    return crown - Math.max(0, crown - level) * (Math.abs(u / reach)) ** 1.5
  }
  // Past the forks each leg eases onto its own bank.
  const ease = new Map(lines.map((line) => [line, [-1, 1].map((end) => bank(line, end) - fall(end < 0 ? line.from : line.to))]))
  const height = (line, u) => {
    const end = u < 0 ? 0 : 1
    return fall(u) + ease.get(line)[end] * smooth(Math.abs(u), 22, Math.abs(end ? line.to : line.from))
  }
  // The underside is a shallow V. Where the walks run together it is one
  // V, with its keel on the line between them.
  function depths(part) {
    const joined = smooth(part.overlap, 0, 1.2)
    const share = Math.abs(part.c - part.outer) / Math.abs(part.inner - part.outer)
    return [edge, keel + (edge + (keel - edge) * share - keel) * joined, edge + (keel - edge) * joined]
  }
  function locate(u, v, margin = 0) {
    for (const line of lines) {
      if (!onLine(line, u, buried)) continue
      const part = section(line, u)
      const [low, high] = part.outer < part.inner ? [part.outer, part.inner] : [part.inner, part.outer]
      if (v >= low - margin && v <= high + margin) return [line, part]
    }
    return null
  }
  // The walking surface at a point of the campus, where the deck is over it.
  function top(x, z) {
    if (Math.abs(x - centre[0]) > 75 || Math.abs(z - centre[1]) > 62) return undefined
    const [u, v] = bridgeCoordinates(x, z)
    const found = locate(u, v, .02)
    return found ? height(found[0], u) : undefined
  }
  // The height of the underside at a point of the plan. A point beside
  // the deck is moved onto the nearest walk. Returns where, and how high.
  function under(u, v) {
    let best
    for (const line of lines) {
      if (!onLine(line, u, buried)) continue
      const part = section(line, u)
      const [low, high] = part.outer < part.inner ? [part.outer, part.inner] : [part.inner, part.outer]
      const at = Math.min(high, Math.max(low, v)), gap = Math.abs(at - v)
      if (best && best.gap <= gap) continue
      const [outer, middle, inner] = depths(part)
      const toInner = (at - part.c) * (part.inner - part.c) > 0
      const far = toInner ? part.inner : part.outer, share = Math.abs(at - part.c) / Math.abs(far - part.c)
      best = { gap, v: at, y: height(line, u) - (middle + ((toInner ? inner : outer) - middle) * share) }
    }
    return best && [best.v, best.y]
  }
  return { road, crown, height, depths, top, under, name: streicker.name }
}

// What the map needs to know of the bridge.
const corners = [-30, 30].flatMap((u) => lines.map((line) => bridgePoint(u, line.at(u)[0])))
export const streicker = {
  name: 'Streicker Bridge',
  year: 2010,
  x: centre[0],
  z: centre[1],
  forks,
  noses,
  // Where the two poles stand, once the bridge is built.
  poles: [],
  // The middle of the bridge, which is what a visitor is near when on it.
  bounds: [
    Math.min(...corners.map(([x]) => x)) - 2, Math.min(...corners.map(([, z]) => z)) - 2,
    Math.max(...corners.map(([x]) => x)) + 2, Math.max(...corners.map(([, z]) => z)) + 2,
  ],
  // The two walks: the legs each joins, the ends of it along the span, and
  // `at`, which gives where its middle lies across the span and how it turns.
  lines,
  walk,
  half,
  rise,
  span: 34.75,
}
// The bridge as a named place, for its label and its card.
export const bridgePlace = (ground) => ({
  name: streicker.name,
  x: streicker.x,
  z: streicker.z,
  y: ground(streicker.x, streicker.z) + rise,
  area: 900,
  year: streicker.year,
  b: { bounds: streicker.bounds },
})

// The mapped walks that the deck carries are no longer walks on the ground,
// and no tree grows up through the deck.
export function mapBridge(data) {
  for (const path of data.paths) {
    const [points, , kind, , cover] = path
    if (kind === 'footway' && cover === 'bridge' && points.every(([x, z]) => onBridge(x, z, .4))) path[4] = 'span'
  }
  if (data.trees) data.trees = data.trees.filter(([x, z]) => !onBridge(x, z, 2.4))
  return data
}

// ---- Building it ---------------------------------------------------------
const concrete = '#c9c5ba', pier = '#b4b0a5', rust = '#6f4330', steel = '#cdd2d4', lamp = '#fff3d4', dark = '#2a2c2c'
const minus = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
// A four-sided face that looks towards `out`.
function face(batch, a, b, c, d, tone, out) {
  if (dot(cross(minus(b, a), minus(c, a)), out) < 0) batch.quad(a, d, c, b, tone)
  else batch.quad(a, b, c, d, tone)
}
// A round bar from one point to another.
function tube(batch, from, to, radius, tone, sides = 8) {
  const axis = minus(to, from), length = Math.hypot(...axis)
  if (length < 1e-6) return
  const way = axis.map((value) => value / length)
  let side = cross(way, [0, 1, 0])
  if (Math.hypot(...side) < 1e-4) side = [1, 0, 0]
  side = side.map((value) => value / Math.hypot(...side))
  const up = cross(side, way)
  const rim = (k) => {
    const angle = (k / sides) * Math.PI * 2, c = Math.cos(angle) * radius, s = Math.sin(angle) * radius
    return [side[0] * c + up[0] * s, side[1] * c + up[1] * s, side[2] * c + up[2] * s]
  }
  for (let k = 0; k < sides; k++) {
    const one = rim(k), two = rim(k + 1)
    const plus = (point, offset) => [point[0] + offset[0], point[1] + offset[1], point[2] + offset[2]]
    face(batch, plus(from, one), plus(from, two), plus(to, two), plus(to, one), tone, plus(one, two))
  }
}

// The stations along a walk at which its shape is taken: every metre and a
// half, counted from the middle of the span so that the two walks agree,
// and at each end of it, where it comes to the ground and where it stops.
const pace = 1.5
function stations({ from, to }) {
  const list = [from - buried, from]
  for (let k = Math.ceil(from / pace); k * pace < to - .2; k++) if (k * pace > from + .2) list.push(k * pace)
  list.push(to, to + buried)
  return list
}

export function streickerBridge(batch, ground, fixtures) {
  const deck = bridgeDeck(ground)
  // A point of the plan as a point of the campus, at a height.
  const at = (u, v, y) => {
    const [x, z] = bridgePoint(u, v)
    return [x, y, z]
  }
  const floorAt = (u, v) => ground(...bridgePoint(u, v))
  const up = [0, 1, 0], down = [0, -1, 0]
  const small = []
  const fine = (draw) => {
    const start = batch.count
    draw()
    small.push(start, batch.count)
  }

  for (const line of lines) {
    const parts = stations(line).map((u) => {
      const part = section(line, u)
      return { ...part, y: deck.height(line, u), depths: deck.depths(part) }
    })
    const outward = (v) => [across[0] * v, 0, across[1] * v]
    for (let i = 0; i < parts.length - 1; i++) {
      const a = parts[i], b = parts[i + 1]
      const [ae, am, ai] = a.depths, [be, bm, bi] = b.depths
      // The walking surface, then the two halves of the underside.
      face(batch, at(a.u, a.outer, a.y), at(a.u, a.inner, a.y), at(b.u, b.inner, b.y), at(b.u, b.outer, b.y), concrete, up)
      face(batch, at(a.u, a.outer, a.y - ae), at(a.u, a.c, a.y - am), at(b.u, b.c, b.y - bm), at(b.u, b.outer, b.y - be), concrete, down)
      face(batch, at(a.u, a.c, a.y - am), at(a.u, a.inner, a.y - ai), at(b.u, b.inner, b.y - bi), at(b.u, b.c, b.y - bm), concrete, down)
      // An edge is open unless the other walk lies against it.
      const open = [['outer', line.side, ae, be], ['inner', -line.side, ai, bi]].filter(
        ([key]) => key === 'outer' || !(a.overlap && b.overlap))
      for (const [key, way, da, db] of open) {
        const ka = a[key] - way * kerb * a.reach / half, kb = b[key] - way * kerb * b.reach / half
        // The face of the deck, the top of the kerb and its inner side.
        face(batch, at(a.u, a[key], a.y + kerbHigh), at(b.u, b[key], b.y + kerbHigh), at(b.u, b[key], b.y - db), at(a.u, a[key], a.y - da), concrete, outward(way))
        face(batch, at(a.u, a[key], a.y + kerbHigh), at(a.u, ka, a.y + kerbHigh), at(b.u, kb, b.y + kerbHigh), at(b.u, b[key], b.y + kerbHigh), concrete, up)
        face(batch, at(a.u, ka, a.y + kerbHigh), at(b.u, kb, b.y + kerbHigh), at(b.u, kb, b.y), at(a.u, ka, a.y), concrete, outward(-way))
        // The railing stops where the leg comes to the ground.
        if (a.u >= line.from - 1e-6 && b.u <= line.to + 1e-6) railing(a, b, key, way, b.u >= line.to - 1e-6)
      }
      // Solid to anyone below, and to a camera in flight.
      const low = Math.min(a.y, b.y) - .08
      const v0 = Math.min(a.outer, a.inner, b.outer, b.inner), v1 = Math.max(a.outer, a.inner, b.outer, b.inner)
      const [x, z] = bridgePoint((a.u + b.u) / 2, (v0 + v1) / 2)
      batch.contacts?.box(x, z, b.u - a.u + .02, v1 - v0, turn, low - .6, low)
      abutment(line, a, b)
    }
  }

  // Curved steel posts with a rail and wires between them. They are tall
  // on the outer side wherever the deck is well above the ground.
  function railing(a, b, key, way, last) {
    const inset = kerb / 2
    const va = a[key] - way * inset * a.reach / half, vb = b[key] - way * inset * b.reach / half
    const [x0, z0] = bridgePoint(a.u, va), [x1, z1] = bridgePoint(b.u, vb)
    const run = Math.hypot(x1 - x0, z1 - z0), yaw = Math.atan2(z0 - z1, x1 - x0)
    const tilt = Math.atan2(b.y - a.y, run)
    const tall = key === 'outer' && (a.y + b.y) / 2 - floorAt((a.u + b.u) / 2, (va + vb) / 2) > 3.6
    // The way out over the edge, and which way a post leans for it.
    const out = [across[0] * way, across[1] * way], turned = Math.sign(out[0] * Math.sin(yaw) + out[1] * Math.cos(yaw)) || 1
    const post = (x, y, z) => {
      let reach = 0, foot = y + kerbHigh
      for (const [length, lean, width] of tall ? [[.95, .23, .13], [.9, .03, .1], [.9, -.25, .07]] : [[.95, .07, .1]]) {
        const mid = reach + Math.sin(lean) * length / 2
        batch.box(x + out[0] * mid, foot + Math.cos(lean) * length / 2, z + out[1] * mid, width, length, .035, steel, yaw, 0, turned * lean)
        reach += Math.sin(lean) * length
        foot += Math.cos(lean) * length
      }
    }
    fine(() => {
      post(x0, a.y, z0)
      if (last) post(x1, b.y, z1)
      const bar = (high, off, thick) => batch.box(
        (x0 + x1) / 2 + out[0] * off, (a.y + b.y) / 2 + high, (z0 + z1) / 2 + out[1] * off,
        run + .02, thick, thick, steel, yaw, tilt)
      bar(kerbHigh + .95, -.05, .05)
      for (const [high, off] of tall ? [[.42, .05], [.72, .09], [1.6, .22], [2.3, .2]] : [[.45, .02], [.75, .04]]) bar(high, off, .018)
    })
    batch.contacts?.box((x0 + x1) / 2, (z0 + z1) / 2, run + .06, .1, yaw, Math.min(a.y, b.y) - .2, Math.max(a.y, b.y) + (tall ? 2.8 : 1.25))
  }

  // Where a leg nears its bank the ground is built up under it in concrete.
  function abutment(line, a, b) {
    const u = (a.u + b.u) / 2, c = (a.c + b.c) / 2
    const head = Math.min(a.y, b.y) - edge - .04
    const span = [-1, 0, 1].map((k) => floorAt(u, c + k * (half - .3)))
    if (Math.abs(u) < 30 || head - Math.max(...span) > 2.3) return
    const foot = Math.min(...span) - .6
    if (head - foot < .15) return
    const [x, z] = bridgePoint(u, c), yaw = turn - Math.atan((a.slope + b.slope) / 2)
    const long = (b.u - a.u) * Math.hypot(1, (a.slope + b.slope) / 2) + .04
    batch.box(x, (head + foot) / 2, z, long, head - foot, 2 * half - .5, pier, yaw)
    batch.contacts?.box(x, z, long, 2 * half - .5, yaw, foot, head)
  }

  // The arch: straight lengths of tube from a footing on each verge to the
  // underside of the deck at the middle. It crosses a little askew, so
  // that its east foot stands beside the drive to the stadium and not in it.
  const reach = streicker.span / 2, askew = 2.2, bore = .162
  const archV = (u) => -askew * u / reach
  const feetAt = [-1, 1].map((end) => floorAt(end * reach, archV(end * reach)) + .35)
  const [, soffit] = deck.under(0, 0)
  const head = soffit - bore - .02
  const archY = (u) => head - (head - feetAt[u < 0 ? 0 : 1]) * (u / reach) ** 2
  const node = (k) => {
    const u = k * reach / 4
    return at(u, archV(u), archY(u))
  }
  for (let k = -4; k < 4; k++) {
    tube(batch, node(k), node(k + 1), bore, rust, 10)
    // Low enough to walk into near each footing.
    for (let t = .1; t < 1; t += .2) {
      const u = (k + t) * reach / 4, y = archY(u), [x, z] = bridgePoint(u, archV(u))
      if (y - ground(x, z) < 2.5) batch.contacts?.box(x, z, 1, .44, turn, y - .3, y + .3)
    }
  }
  // At each joint of the arch a pair of struts goes up to the deck in a V.
  // Past a fork they part, one to each leg.
  for (const k of [-3, -2, -1, 1, 2, 3]) {
    const from = node(k), u = k * reach / 4
    for (const way of [-1, 1]) {
      const target = u + way * (1.3 + .3 * Math.abs(k))
      const merged = section(north, target).overlap > 0
      for (const v of merged ? [archV(target)] : [north.at(target)[0], south.at(target)[0]]) {
        const [tv, ty] = deck.under(target, v)
        tube(batch, from, at(target, tv, ty + .03), .07, rust, 6)
      }
    }
  }
  for (const end of [-1, 1]) {
    const u = end * (reach + .35), v = archV(u), [x, z] = bridgePoint(u, v), y = ground(x, z)
    batch.box(x, y + .05, z, 1.7, 1.1, 1.1, pier, turn)
    batch.contacts?.box(x, z, 1.7, 1.1, turn, y - .5, y + .65)
  }

  // The legs stand on columns that branch like trees: a trunk on a round
  // footing, and two arms up to the keel of the deck.
  const columns = [[north, -23], [north, -41], [south, -23], [south, -41], [north, 25], [north, 37], [north, 49], [south, 25], [south, 37], [south, 49]]
  let stood = 0
  for (const [line, u] of columns) {
    const [c, slope] = line.at(u), [x, z] = bridgePoint(u, c), base = ground(x, z)
    const [, under] = deck.under(u, c)
    if (under - base < 2.6) continue
    stood++
    batch.cyl(x, base + .15, z, .42, .9, pier)
    const split = base + .6 + (under - base - .6) * .6
    tube(batch, [x, base + .5, z], [x, split, z], .13, rust, 8)
    for (const way of [-1, 1]) {
      const reachU = u + way * 1.25, [, top] = deck.under(reachU, line.at(reachU)[0])
      tube(batch, [x, split - .05, z], at(reachU, c + slope * way * 1.25, top + .03), .085, rust, 6)
    }
    batch.contacts?.circle(x, z, .45, base - .3, base + 2.4)
  }

  // A tall steel pole stands in each fork, with a light at its head.
  for (const [i, u] of noses.entries()) {
    const out = Math.sign(u) * .55, v = section(north, u).inner
    const [x, z] = bridgePoint(u + out, v), y = deck.height(north, u)
    tube(batch, [x, y - 1, z], [x, y + 9, z], .11, rust, 8)
    batch.box(x, y + 9.05, z, .5, .1, .5, dark)
    batch.box(x, y + 8.96, z, .34, .06, .34, lamp)
    fixtures?.push([x, y + 8.9, z, 9, .45])
    batch.contacts?.circle(x, z, .16, y - 1, y + 3)
    streicker.poles[i] = [x, z]
  }

  if (batch.trim) batch.trim.push(...small)
  batch.steps?.decks?.push(deck)
  return { deck, columns: stood }
}
