import * as T from 'three'
import { wallFrame } from './wallFrame'
import { arch, archedWindow, battlements, crownOf, doorway, mullioned, pinnacle, turret } from './gothic'
import { baysOf } from './walls'

// Hand-built pieces for the buildings that no family describes: Nassau
// Hall's cupola and doorway, the temple fronts of Whig and Clio, Blair
// Arch, the turrets of Alexander Hall, the west front of the Chapel, the
// spires of Cleveland Tower and the seating bowl of the stadium.
// Footprints and overall heights are measured. How a height divides into
// stages, and the sizes of columns, windows and steps, are estimated from
// photographs.
const { PI, cos, sin, hypot, atan2, sqrt, min, max } = Math
const cream = '#e8dfc6', verdigris = '#7ba592', shade = '#2a2d30', gilt = '#c9a54c', bronze = '#3a2a1f'
const face = '#f3efe2', seat = '#b4b9bb', riser = '#80868a', deck = '#c9c4b8'
const clockFace = '#23262a', finial = '#8a3b2c', patina = '#44584f', carving = '#cdbfa6'
// Eight sides, with a flat one to the front.
const eight = new T.CylinderGeometry(1, 1, 1, 8).rotateY(PI / 8)
const round = new T.CylinderGeometry(1, 1, 1, 24)
// Spires, one unit high and one unit in radius at the foot.
const cone = new T.ConeGeometry(1, 1, 20), spirelet = new T.ConeGeometry(1, 1, 8).rotateY(PI / 8)
// A bell-shaped dome, one unit high and one unit in radius at its foot.
const bell = new T.LatheGeometry(
  [[1, 0], [1.03, .05], [.98, .2], [.87, .4], [.69, .6], [.47, .78], [.25, .9], [.13, .97], [.1, 1]]
    .map(([r, y]) => new T.Vector2(r, y)), 16)

const middle = (ring) => [
  ring.reduce((sum, p) => sum + p[0], 0) / ring.length,
  ring.reduce((sum, p) => sum + p[1], 0) / ring.length,
]

// A disc set flat against a wall that faces the direction (nx, nz).
function disc(b, x, y, z, nx, nz, radius, thick, color, shape = eight) {
  b.shape(shape, x, y, z, radius, thick, radius, color, atan2(nx, nz), 0, PI / 2)
}

// One wall of a ring: where it starts, how long it is and which way it runs.
function edge(ring, i) {
  const [x, z] = ring[i], [X, Z] = ring[(i + 1) % ring.length], len = hypot(X - x, Z - z)
  return { x, z, len, a: (X - x) / len, c: (Z - z) / len }
}
const longest = (ring) => ring.reduce((best, _, i) => edge(ring, i).len > edge(ring, best).len ? i : best, 0)
// The wall that looks most squarely along (nx, nz), among those of a
// length the test accepts. A wall running along (a, c) looks along (-c, a).
function facing(ring, nx, nz, fits) {
  let found, most = .7
  ring.forEach((_, i) => {
    const e = edge(ring, i), looks = -e.c * nx + e.a * nz
    if (looks > most && fits(e, i)) {
      most = looks
      found = i
    }
  })
  return found
}
// The frame of a wall of the building, standing on its base.
const onWall = (b, o, e) => wallFrame(b, e.x, o.base, e.z, e.a, e.c)

// The circle through the corners of a round turret on a footprint.
function circle(points) {
  const [mx, mz] = middle(points)
  let uu = 0, uv = 0, vv = 0, uuu = 0, vvv = 0, uvv = 0, vuu = 0
  for (const [x, z] of points) {
    const u = x - mx, v = z - mz
    uu += u * u; uv += u * v; vv += v * v
    uuu += u * u * u; vvv += v * v * v; uvv += u * v * v; vuu += v * u * u
  }
  const det = uu * vv - uv * uv
  const cu = ((uuu + uvv) * vv - (vvv + vuu) * uv) / (2 * det), cv = ((vvv + vuu) * uu - (uuu + uvv) * uv) / (2 * det)
  const r = sqrt(cu * cu + cv * cv + (uu + vv) / points.length)
  // Corners that do not lie on one circle give a wild fit.
  return det && r < 3.4 ? [mx + cu, mz + cv, r] : [mx, mz, 2.4]
}
// Each run of four or more short walls on a footprint is a round turret.
export function rounds(ring, short = 3.7) {
  const n = ring.length, start = ring.findIndex((_, i) => edge(ring, i).len >= short), found = []
  if (start < 0) return found
  let run = []
  for (let k = 1; k <= n; k++) {
    const i = (start + k) % n
    if (edge(ring, i).len < short) run.push(i)
    else {
      if (run.length >= 4) found.push(circle([...run, (run.at(-1) + 1) % n].map((j) => ring[j])))
      run = []
    }
  }
  return found
}

// Nassau Hall's cupola in place of the measured block: a square clock
// stage astride the ridge, an eight-sided belfry, a copper dome and a
// lantern. It rises from the ridge to the highest return of the survey.
function cupola(b, o, part) {
  const [x, z] = middle(part.p)
  let turn = 0, longest = 0
  o.p.forEach(([px, pz], i) => {
    const [qx, qz] = o.p[(i + 1) % o.p.length], len = hypot(qx - px, qz - pz)
    if (len > longest) {
      longest = len
      turn = atan2(pz - qz, qx - px)
    }
  })
  const side = sqrt(part.area), foot = o.base + o.fabric.ridge - .8, tall = o.base + part.peak - foot
  const at = (share) => foot + tall * share
  const stage = (from, to, radius, shape = eight) =>
    b.shape(shape, x, (at(from) + at(to)) / 2, z, radius, at(to) - at(from), radius, cream, turn)
  // The four faces of a stage look along these directions.
  const faces = [0, 1, 2, 3].map((k) => [cos(turn + k * PI / 2), -sin(turn + k * PI / 2)])

  b.box(x, (at(0) + at(.26)) / 2, z, side, at(.26) - at(0), side, cream, turn)
  b.box(x, at(.26), z, side + .5, .24, side + .5, cream, turn)
  for (const [nx, nz] of faces) {
    const out = side / 2 + .02
    disc(b, x + nx * out, at(.15), z + nz * out, nx, nz, side * .26, .06, shade)
    disc(b, x + nx * (out + .04), at(.15), z + nz * (out + .04), nx, nz, side * .22, .06, face)
  }

  const girth = side * .46, flat = girth * cos(PI / 8)
  stage(.26, .56, girth)
  for (const [nx, nz] of faces) {
    const out = flat + .03, wide = girth * .5, tallness = (at(.56) - at(.26)) * .5
    b.box(x + nx * out, at(.31) + tallness / 2, z + nz * out, wide, tallness, .08, shade, atan2(-nz, nx) + PI / 2)
    disc(b, x + nx * out, at(.31) + tallness, z + nz * out, nx, nz, wide / 2, .08, shade)
  }
  for (let k = 0; k < 8; k++) {
    const a = turn + PI / 8 + k * PI / 4
    b.cyl(x + cos(a) * (girth + .04), (at(.27) + at(.55)) / 2, z - sin(a) * (girth + .04), .13, at(.55) - at(.27), cream)
  }
  b.shape(eight, x, at(.56), z, girth + .32, .26, girth + .32, cream, turn)

  b.shape(bell, x, at(.56) + .1, z, girth + .12, at(.76) - at(.56), girth + .12, verdigris)
  stage(.75, .89, girth * .36)
  for (const [nx, nz] of faces) {
    const out = girth * .36 * cos(PI / 8) + .02
    b.box(x + nx * out, (at(.77) + at(.87)) / 2, z + nz * out, girth * .26, at(.87) - at(.77), .05, shade, atan2(-nz, nx) + PI / 2)
  }
  b.shape(eight, x, at(.89), z, girth * .46, .14, girth * .46, cream, turn)
  b.shape(bell, x, at(.89), z, girth * .42, at(.95) - at(.89), girth * .42, verdigris)
  b.cyl(x, (at(.94) + at(1)) / 2, z, .05, at(1) - at(.94), gilt)
  b.shape(eight, x, at(.965), z, .15, .3, .15, gilt)
  return true
}

// The front of a temple: the part of the footprint that stands forward to
// the north, between two side walls. Its three walls are left open for a
// porch of columns, and its roof ends in a pediment.
function porch(o) {
  const n = o.p.length
  let front, best = -.5
  o.p.forEach(([x, z], i) => {
    const [X, Z] = o.p[(i + 1) % n], len = hypot(X - x, Z - z)
    const before = o.p[(i + n - 1) % n], after = o.p[(i + 2) % n]
    const sides = min(hypot(x - before[0], z - before[1]), hypot(after[0] - X, after[1] - Z))
    // The outward normal of a wall running along (a, c) is (-c, a).
    const north = -(X - x) / len
    if (len < 8 || len > 18 || sides < 4 || sides > 12 || north < best) return
    best = north
    front = i
  })
  if (front === undefined) return
  o.front = front
  o.open = new Set([(front + n - 1) % n, front, (front + 1) % n])
  return front
}

function portico(b, o, f) {
  if (o.front === undefined) return
  const n = o.p.length, [x, z] = o.p[o.front], [X, Z] = o.p[(o.front + 1) % n]
  const before = o.p[(o.front + n - 1) % n], after = o.p[(o.front + 2) % n]
  const len = hypot(X - x, Z - z), a = (X - x) / len, c = (Z - z) / len, ang = atan2(-c, a)
  const deep = min(hypot(x - before[0], z - before[1]), hypot(after[0] - X, after[1] - Z))
  // Along the front, up from the ground, and outwards from the wall line.
  const pos = (u, v, s) => [x + u * a - c * s, o.base + v, z + u * c + a * s]
  const box = (u, v, s, w, h, d, color) => b.box(...pos(u, v, s), w, h, d, color, ang)
  const podium = 1.8, top = f.eave, band = min(1.9, top * .19), shaft = top - band - podium
  const r = min(.5, len / 26)

  box(len / 2, (podium - o.skirt) / 2, -deep / 2, len, podium + o.skirt, deep, f.wall)
  box(len / 2, top - band / 2, -deep / 2, len, band, deep, f.wall)
  box(len / 2, top - band * .62, -deep / 2 + .08, len + .16, .12, deep + .16, f.trim)
  box(len / 2, top - .11, -deep / 2 + .14, len + .5, .22, deep + .28, f.trim)
  // The wall behind the columns, with its bronze door.
  b.quad(pos(0, podium, -deep + .03), pos(len, podium, -deep + .03), pos(len, top - band, -deep + .03),
    pos(0, top - band, -deep + .03), f.wall, .8)
  const door = min(4.6, shaft * .68)
  box(len / 2, podium + door / 2, -deep + .1, 2.3, door, .12, bronze)
  box(len / 2, podium + door + .16, -deep + .14, 3, .32, .2, f.trim)
  for (const side of [-1, 1]) box(len / 2 + side * 1.32, podium + door / 2, -deep + .14, .3, door, .2, f.trim)

  function column(u, s) {
    b.cyl(...pos(u, podium + .12, s), r * 1.32, .24, f.trim)
    b.cyl(...pos(u, podium + .24 + (shaft - .62) / 2, s), r, shaft - .62, f.wall)
    box(u, podium + shaft - .19, s, r * 2.5, .38, r * 2.3, f.trim)
    // The scrolls of an Ionic capital, one at each side.
    for (const side of [-1, 1])
      b.shape(eight, ...pos(u + side * r * 1.25, podium + shaft - .24, s), .2, r * 2.4, .2, f.trim, atan2(-c, a), 0, PI / 2)
  }
  const inset = r + .35
  for (let k = 0; k < 6; k++) column(inset + (len - 2 * inset) * k / 5, -inset)
  for (const u of [inset, len - inset]) {
    column(u, -deep / 2 - r)
    box(u, podium + shaft / 2, -deep + .36, r * 2.1, shaft, .7, f.wall)
  }
  // Nine steps down to the ground, between two cheek blocks.
  const steps = 9, rise = podium / steps, run = .34
  for (let k = 1; k < steps; k++) {
    const tread = podium - rise * k
    box(len / 2, (tread - o.skirt) / 2, run * (k - .5), len - 1.8, tread + o.skirt, run, f.trim)
  }
  for (const u of [.45, len - .45])
    box(u, (podium * .62 - o.skirt) / 2, steps * run / 2, .9, podium * .62 + o.skirt, steps * run, f.wall)
}

// The seating of a stadium: terraces that fall from the height the survey
// gives at each outer wall to the edge of the field. Where the survey found
// no seating behind a wall, a level deck stands in for it. This is its
// shape, for drawing it and for whatever may land on it.
export function seating(o, ground) {
  const field = o.holes[0], [cx, cz] = middle(field)
  const turns = new Set()
  for (let k = 0; k < 150; k++) turns.add(k / 150 * 2 * PI)
  for (const [x, z] of field) turns.add((atan2(z - cz, x - cx) + 2 * PI) % (2 * PI))
  // A ray to each side of every corner, so that the seating ends squarely
  // where one wall gives way to the next.
  for (const [x, z] of o.p)
    for (const nudge of [-.0015, .0015]) turns.add((atan2(z - cz, x - cx) + nudge + 2 * PI) % (2 * PI))
  // Where a ray from the middle of the field leaves a ring, and by which wall.
  function leaves(ring, dx, dz) {
    let far = 0, wall = -1
    ring.forEach(([x, z], i) => {
      const [X, Z] = ring[(i + 1) % ring.length], ex = X - x, ez = Z - z, den = dx * ez - dz * ex
      if (Math.abs(den) < 1e-9) return
      const t = ((x - cx) * ez - (z - cz) * ex) / den, s = ((x - cx) * dz - (z - cz) * dx) / den
      if (t > far && s >= -1e-6 && s <= 1 + 1e-6) {
        far = t
        wall = i
      }
    })
    return [far, wall]
  }
  const rays = [...turns].sort((one, two) => one - two).map((turn) => {
    const dx = cos(turn), dz = sin(turn), [near] = leaves(field, dx, dz), [far, wall] = leaves(o.p, dx, dz)
    // The survey's heights stand above the ground, which is lower at the
    // field than outside the bowl.
    const low = ground(cx + dx * near, cz + dz * near), high = ground(cx + dx * far, cz + dz * far)
    return { turn, dx, dz, near, far, rim: o.rim[wall] ?? 0, low, high }
  }).filter((ray) => ray.far > ray.near + 1)
  const tiers = 16, front = 1.2
  const floor = Math.min(...rays.map((ray) => ray.low)) - 1.5
  const point = (ray, share, y) => {
    const reach = ray.near + (ray.far - ray.near) * share
    return [cx + ray.dx * reach, y, cz + ray.dz * reach]
  }
  // The height of a ray's tread k, counted from the field.
  const level = (ray, k) => ray.rim < 2.6
    ? max(ray.low, ray.high) + max(.4, ray.rim)
    : ray.low + front + (ray.high + ray.rim - ray.low - front) * k / tiers
  // How high the seating stands at a place. Nothing on the field, or
  // outside the walls.
  function at(x, z) {
    const turn = (atan2(z - cz, x - cx) + 2 * PI) % (2 * PI), reach = Math.hypot(x - cx, z - cz)
    let low = 0, high = rays.length
    while (low < high) {
      const middle = (low + high) >> 1
      if (rays[middle].turn <= turn) low = middle + 1
      else high = middle
    }
    const one = rays[(low + rays.length - 1) % rays.length], two = rays[low % rays.length]
    const gap = (two.turn - one.turn + 2 * PI) % (2 * PI)
    const share = gap > 1e-9 ? ((turn - one.turn + 2 * PI) % (2 * PI)) / gap : 0
    const mix = (a, b) => a + (b - a) * share
    const near = mix(one.near, two.near), far = mix(one.far, two.far)
    if (reach < near || reach > far) return undefined
    const k = one.rim < 2.6 && two.rim < 2.6 ? 0 : Math.min(tiers, Math.floor((reach - near) / (far - near) * tiers) + 1)
    return mix(level(one, k), level(two, k))
  }
  return { rays, tiers, floor, point, level, at }
}
function terraces(b, o, ground) {
  const { rays, tiers, floor, point, level } = seating(o, ground)
  rays.forEach((one, m) => {
    const two = rays[(m + 1) % rays.length]
    if (one.rim < 2.6 && two.rim < 2.6) {
      b.quad(point(one, 0, level(one, 0)), point(two, 0, level(two, 0)), point(two, 1, level(two, 0)), point(one, 1, level(one, 0)), deck)
      b.quad(point(one, 0, floor), point(two, 0, floor), point(two, 0, level(two, 0)), point(one, 0, level(one, 0)), deck, .8)
    } else for (let k = 1; k <= tiers; k++) {
      const inner = (k - 1) / tiers, outer = k / tiers
      const below = (ray) => k === 1 ? floor : level(ray, k - 1)
      b.quad(point(one, inner, below(one)), point(two, inner, below(two)), point(two, inner, level(two, k)), point(one, inner, level(one, k)),
        k === 1 ? deck : riser, k === 1 ? .8 : 1)
      b.quad(point(one, inner, level(one, k)), point(two, inner, level(two, k)), point(two, outer, level(two, k)), point(one, outer, level(one, k)), seat)
    }
    // The back of the seating, down to the ground.
    b.quad(point(two, 1, floor), point(one, 1, floor), point(one, 1, level(one, tiers)), point(two, 1, level(two, tiers)), deck, .8)
  })
  return true
}

// Nassau Hall's front door stands in the middle bay of the pavilion that
// the map draws forward of the north wall, under a pediment.
function pavilion(o) {
  const n = o.p.length
  o.front = facing(o.p, -.33, -.94, (e, i) =>
    e.len > 8 && e.len < 18 && edge(o.p, (i + n - 1) % n).len < 3 && edge(o.p, (i + 1) % n).len < 3)
}
function frontDoor(b, o, f) {
  if (o.front === undefined) return
  const e = edge(o.p, o.front), d = onWall(b, o, e), mid = e.len / 2, top = f.eave
  const sill = 1.3, raised = wallFrame(b, ...d.at(0, sill, 0), e.a, e.c)
  // The middle bay, with a round-headed door and a round-headed window.
  d.plane(mid - 1.9, -o.skirt, 3.8, top + o.skirt - .3, .09, f.wall)
  for (const side of [-1, 1]) d.box(mid + side * 1.9, top / 2, .34, top - .3, .1, .2, f.trim)
  doorway(raised, mid, 1.9, 2.5, f, .5, 1)
  raised.plane(mid - .95, 0, 1.9, 2.5, .1, '#4a5a66')
  archedWindow(d, mid, top * .6, 1.8, top * .2, f, .5)
  d.box(mid, top * .6 - .3, 2.9, .2, .4, .8, f.trim)
  // The pediment, and its roof back to where it meets the main slope.
  const slope = f.slope || .45, crest = e.len / 2 * slope * .9
  const left = [0, top], right = [e.len, top], apex = [mid, top + crest]
  d.poly([left, right, apex], .02, f.wall, .7)
  d.beam(left, apex, .26, .5, f.trim)
  d.beam(apex, right, .26, .5, f.trim)
  d.box(mid, top - .1, e.len + .3, .24, .1, .4, f.trim)
  for (const [u] of [left, right])
    b.fan([d.at(u, top, .25), d.at(mid, top + crest, .25), d.at(mid, top + crest, -crest / slope)], f.roof)
  // Seven steps between two blocks, each with a bronze tiger lying on it.
  const steps = 7, rise = sill / steps, run = .36
  for (let k = 0; k < steps; k++) {
    const tread = sill - rise * k
    d.box(mid, (tread - o.skirt) / 2, 4.6, tread + o.skirt, run * (k + .5), run, f.trim)
  }
  for (const side of [-1, 1]) {
    const u = mid + side * 3.1
    d.box(u, (sill - o.skirt) / 2, 1.2, sill + o.skirt, 1.5, 3, f.wall)
    d.box(u, sill + .08, 1.36, .16, 1.5, 3.1, f.trim)
    d.box(u, sill + .46, .6, .6, 1.5, 1.7, patina)
    d.box(u, sill + .95, .5, .5, 2.2, .5, patina)
    d.box(u, sill + .28, .66, .24, 2.6, .9, patina)
  }
}

// Blair Arch. The map divides the tower between Blair Hall and Buyers Hall
// along the line of its archway, and the survey gives each half a height
// of its own. It is drawn here as the one tower it is. The plan is taken
// from the corner turrets on the two footprints, and the deck and the
// turret tops from the survey. The oriel, the clock and the windows are
// estimated from a photograph of the south side.
const blairArch = { half: 2.6, rise: 4.4, crown: 2.2 }
function blairTower(b, o, part) {
  let e = edge(part.p, longest(part.p))
  // Along the archway to the north, with east to the right.
  if (e.c > 0) e = { ...e, x: e.x + e.a * e.len, z: e.z + e.c * e.len, a: -e.a, c: -e.c }
  const { a, c } = e, f = part.fabric
  const south = -.6, north = e.len + .4, west = -6.8, east = 7.75, deck = 20.5
  const at = (u, s) => [e.x + u * a - c * s, e.z + u * c + a * s]
  const passage = o.passages?.[0], half = (passage?.half ?? blairArch.half) + .05
  const spring = (passage?.top ?? o.base + blairArch.rise) - o.base, head = spring + (passage?.crown ?? blairArch.crown) + .25
  const foot = o.base - o.skirt, ang = atan2(-c, a)
  const mass = (u0, u1, s0, s1, y0, y1) =>
    b.box(...[at((u0 + u1) / 2, (s0 + s1) / 2)].flatMap(([x, z]) => [x, (y0 + y1) / 2, z]), u1 - u0, y1 - y0, s1 - s0, f.wall, ang)
  // A pier to each side of the archway, and the tower over them.
  mass(south, north, west, -half, foot, o.base + head)
  mass(south, north, half, east, foot, o.base + head)
  mass(south, north, west, east, o.base + head, o.base + deck)

  const wide = east - west, deep = north - south
  const walls = [
    [wallFrame(b, ...flat(at(south, west), o.base), -c, a), wide, -west],
    [wallFrame(b, ...flat(at(south, east), o.base), a, c), deep],
    [wallFrame(b, ...flat(at(north, east), o.base), c, -a), wide, east],
    [wallFrame(b, ...flat(at(north, west), o.base), -a, -c), deep],
  ]
  for (const [d, len, door] of walls) {
    battlements(d, len, deck, f)
    for (const v of [head + 1.3, deck * .7, deck - .14]) d.box(len / 2, v, len + .1, .22, .06, .18, f.trim)
    if (door === undefined) {
      for (const u of [len * .3, len * .7]) archedWindow(d, u, deck * .76, 1.3, 2.2, f)
      continue
    }
    // The wall over the archway, cut to its pointed head, and the moulding
    // that follows the head.
    const curve = arch(2 * half, 1, (head - .25 - spring) / crownOf(2 * half))
    const rim = arch(2 * half + 1, 1, (head + .2 - spring) / crownOf(2 * half + 1))
    const point = ([u, v]) => [door + u, spring + v], apex = curve.length >> 1
    d.poly([[door - half, head], ...curve.slice(0, apex + 1).map(point), [door, head]], 0, f.wall)
    d.poly([[door + half, head], [door, head], ...curve.slice(apex).map(point)], 0, f.wall)
    for (let k = 1; k < curve.length; k++)
      b.quad(d.at(...point(curve[k - 1]), .05), d.at(...point(curve[k]), .05), d.at(...point(rim[k]), .05), d.at(...point(rim[k - 1]), .05), f.trim, .9)
    for (const side of [-1, 1]) d.box(door + side * (half + .25), spring / 2, .5, spring, .05, .2, f.trim)
    // An oriel over the arch, then the clock between two windows.
    const sill = head + 1.6, bay = deck * .7 - sill - .5
    d.box(door, sill + bay / 2, 4.6, bay, .4, .8, f.trim)
    for (let k = 0; k < 4; k++) d.plane(door - 2 + k * 1.02 + .1, sill + .5, .74, bay - 1, .82, f.glass)
    clock(b, d, door, deck * .84, 1.5)
    for (const side of [-1, 1]) mullioned(d, door + side * 4.3, deck * .78, 2, 2.3, f)
  }
  // The corner turrets, as high as the survey found each.
  const tops = [[south, west, 27.9], [north, west, 25.4], [north, east, 25.7], [south, east, 28.3]]
  for (const [u, s, top] of tops) {
    const [x, z] = at(u, s)
    turret(b, x, foot, z, 1.7, top - .56 + o.skirt, f)
  }
  return true
}
const flat = ([x, z], y) => [x, y, z]

// Alexander Hall: the long south wall rises into a gable with a rose window,
// and the round turrets on the footprint carry conical slate roofs. The
// survey gives the turret tops: about 23.7 m beside the gable and 15.1 m
// at the north end.
function roseFront(o) {
  o.front = facing(o.p, 0, 1, (e) => e.len > 25)
}
function alexander(b, o, f) {
  const e = o.front === undefined ? null : edge(o.p, o.front)
  for (const [x, z, r] of rounds(o.p)) {
    // How far the turret stands from the gable wall.
    const off = e ? Math.abs((x - e.x) * -e.c + (z - e.z) * e.a) : Infinity
    const top = off < 8 ? 23.7 : 15.1, spire = off < 8 ? 6.4 : 4.2, drum = top - spire
    b.cyl(x, o.base + (drum - o.skirt) / 2, z, r + .12, drum + o.skirt, f.wall)
    b.cyl(x, o.base + drum - .1, z, r + .3, .24, f.trim)
    if (off < 8) for (let k = 0; k < 8; k++) {
      // The open arcade of the belfry.
      const turn = k * PI / 4
      b.box(x + cos(turn) * (r + .1), o.base + drum - 1.7, z - sin(turn) * (r + .1), .1, 2.2, r * .42, shade, turn)
    }
    b.shape(cone, x, o.base + drum + spire / 2, z, r + .42, spire, r + .42, f.roof)
    b.cyl(x, o.base + top + .35, z, .07, .7, finial)
  }
  if (!e) return
  const d = onWall(b, o, e), mid = e.len / 2, y = f.eave + 5.4
  // The gable stands as high as the ridge, and its roof runs back to where
  // the main roof reaches that height.
  const crest = f.ridge - f.eave, back = crest / (f.slope || .8), apex = [mid, f.eave + crest]
  d.poly([[0, f.eave], [e.len, f.eave], apex], 0, f.wall, .52)
  for (const u of [0, e.len]) {
    d.beam([u, f.eave + .1], [mid, f.eave + crest + .1], .2, .5, f.trim)
    b.quad(d.at(u, f.eave, .2), d.at(...apex, .2), d.at(...apex, -back), d.at(u, f.eave, -back), f.roof)
  }
  const [x, , z] = d.at(mid, 0, .06)
  disc(b, x, o.base + y, z, -e.c, e.a, 3.3, .12, f.trim, round)
  disc(b, x - e.c * .06, o.base + y, z + e.a * .06, -e.c, e.a, 2.85, .12, f.glass, round)
  for (let k = 0; k < 4; k++)
    b.box(...d.at(mid, y, .16), 5.7, .14, .1, f.trim, atan2(-e.c, e.a), k * PI / 4)
  disc(b, x - e.c * .1, o.base + y, z + e.a * .1, -e.c, e.a, .55, .14, f.trim, round)
  // The band of carving under the window.
  d.box(mid, f.eave + 1, e.len * .62, 1.3, .08, .18, carving)
}

// The University Chapel: a great window and a doorway in the west front,
// between two slender turrets, and a pinnacled buttress between each pair
// of windows along the nave. The front's peak is the survey's.
function westFront(o) {
  o.front = facing(o.p, -.91, .42, (e) => e.len > 14)
  if (o.front !== undefined) o.open = new Set([o.front])
  return o.front
}
function chapel(b, o, f) {
  const n = o.p.length
  if (o.front !== undefined) {
    const e = edge(o.p, o.front), d = onWall(b, o, e), mid = e.len / 2, top = f.eave
    d.plane(0, -o.skirt, e.len, top + o.skirt, 0, f.wall)
    for (const v of [.95, top - .12]) d.box(mid, v, e.len + .1, .22, .05, .16, f.trim)
    const w = min(7.6, e.len * .42), sill = 7.4
    const peak = top + (e.len / 2) * f.slope - 3, tall = max(3, peak - crownOf(w) - sill)
    archedWindow(d, mid, sill, w, tall, f)
    for (const k of [1, 2, 4, 5]) d.box(mid - w / 2 + w * k / 6, sill + tall / 2, .1, tall, .07, .14, f.trim)
    d.box(mid, sill + tall * .5, w, .1, .07, .14, f.trim)
    doorway(d, mid, 3.4, 3.6, f, 1, 1)
    for (const u of [0, e.len]) {
      const [x, , z] = d.at(u, 0, .1), rise = top + 7.5
      b.shape(eight, x, o.base + (rise - o.skirt) / 2, z, 1.25, rise + o.skirt, 1.25, f.wall)
      b.shape(eight, x, o.base + rise, z, 1.42, .24, 1.42, f.trim)
      b.shape(spirelet, x, o.base + rise + 2.1, z, 1.2, 4.2, 1.2, f.trim)
    }
  }
  for (let i = 0; i < n; i++) {
    const e = edge(o.p, i)
    if (e.len < 30) continue
    const d = onWall(b, o, e), bays = baysOf(e.len, f.bay), span = e.len / bays, top = f.eave
    for (let k = 0; k <= bays; k++) {
      d.box(k * span, (top * .62 - o.skirt) / 2, 1, top * .62 + o.skirt, 1, 2, f.wall)
      d.box(k * span, top * .62 + .08, 1.1, .16, 1, 2.1, f.trim)
      d.box(k * span, top * .81, .9, top * .38, .6, 1.2, f.wall)
      d.box(k * span, top + .08, 1, .16, .6, 1.3, f.trim)
      pinnacle(b, ...d.at(k * span, top + .1, .7), .8, 3.6, f, atan2(-e.c, e.a))
    }
  }
}

// The corners of a tower's ring: where two full walls meet, or the middle
// of a run of short walls that the map draws in place of a corner. Each is
// [x, z, drawn], and drawn is true for the second kind.
export function cornersOf(ring, full = 4) {
  const n = ring.length, long = (i) => edge(ring, i).len >= full, start = ring.findIndex((_, i) => long(i))
  const found = []
  if (start < 0) return found
  let run = []
  // Begin after a full wall, so that no run is cut in two where the ring closes.
  for (let step = 1; step <= n; step++) {
    const k = (start + step) % n
    if (!long(k)) run.push(ring[k], ring[(k + 1) % n])
    else if (run.length) {
      found.push([...middle(run), true])
      run = []
    } else found.push([...ring[k], false])
  }
  return found
}

// Cleveland Tower: an eight-sided turret under a spire at each corner of
// the top stage, and a pinnacle at the middle of each wall. The spires end
// at the highest return of the survey.
function spires(b, o, part) {
  const f = part.fabric, rise = part.peak - f.eave
  // Only the top stage carries them.
  if (rise < 6 || o.towers.some((other) => other.fabric.eave > f.eave)) return
  const shaft = rise * .46, foot = o.base + f.eave
  for (const [x, z] of cornersOf(part.p)) {
    b.shape(eight, x, foot + (shaft - 3) / 2, z, 1.3, shaft + 3, 1.3, f.wall)
    b.shape(eight, x, foot + shaft, z, 1.48, .22, 1.48, f.trim)
    for (let k = 0; k < 8; k += 2)
      b.box(x + cos(k * PI / 4) * 1.22, foot + shaft * .62, z - sin(k * PI / 4) * 1.22, .1, shaft * .5, .5, shade, k * PI / 4)
    b.shape(spirelet, x, foot + shaft + (rise - shaft) / 2, z, 1.25, rise - shaft, 1.25, f.trim)
  }
  for (let i = 0; i < part.p.length; i++) {
    const e = edge(part.p, i)
    if (e.len >= 4) pinnacle(b, e.x + e.a * e.len / 2, foot + .9, e.z + e.c * e.len / 2, .7, rise * .36, f, atan2(-e.c, e.a))
  }
  return true
}

// A clock on a wall: a gilt rim, a dark face and two hands.
function clock(b, d, u, v, radius) {
  const [x, y, z] = d.at(u, v, .06), [ox, , oz] = d.at(u, v, 1.06), nx = ox - x, nz = oz - z
  disc(b, x, y, z, nx, nz, radius, .1, gilt, round)
  disc(b, x + nx * .05, y, z + nz * .05, nx, nz, radius * .88, .1, clockFace, round)
  d.box(u, v + radius * .3, .08, radius * .6, .16, .04, gilt)
  d.box(u + radius * .21, v, radius * .42, .08, .16, .04, gilt)
}

// East Pyne's tower: a clock on each full wall, and the stair turret that
// the map draws at one corner, as high as the survey found it.
function clockTower(b, o, part) {
  const f = part.fabric
  part.p.forEach((_, i) => {
    const e = edge(part.p, i)
    if (e.len >= 5) clock(b, onWall(b, o, e), e.len / 2, f.eave - 6.4, min(1.3, e.len * .16))
  })
  for (const [x, z, drawn] of cornersOf(part.p, 3))
    if (drawn) turret(b, x, o.base + f.eave - 4, z, 1.5, part.peak - f.eave + 3.4, f)
  return true
}

// Fine Hall's tower ends in two blank storeys, and its corner piers stand
// a little above the roof.
function blankCrown(b, o, part) {
  const f = part.fabric, band = 5.4
  part.p.forEach((_, i) => {
    const e = edge(part.p, i)
    if (e.len >= 5) onWall(b, o, e).box(e.len / 2, f.eave - band / 2 + .2, e.len + .2, band + .4, .1, .4, f.wall)
  })
  for (const [x, z, drawn] of cornersOf(part.p, 5))
    if (drawn) b.box(x, o.base + f.eave - band / 2 + .9, z, 4.6, band + 1.8, 4.6, f.wall, atan2(-edge(part.p, 0).c, edge(part.p, 0).a) + PI / 4)
  return true
}

// Prospect House: wide eaves under each low roof.
function wideEaves(b, o, part) {
  const f = part.fabric
  part.p.forEach((_, i) => {
    const e = edge(part.p, i)
    if (e.len < 1.2) return
    const d = onWall(b, o, e)
    d.box(e.len / 2, f.eave - .1, e.len + 1.5, .2, .3, 1.1, f.trim)
    for (let u = .6; u < e.len - .3; u += 1.3) d.box(u, f.eave - .42, .16, .44, .22, .5, f.trim)
  })
}

// A square tower that stands on a building: battlements, two tall windows
// in each wall and a pinnacle at each corner.
function belfry(b, o, f, [cx, cz], [ax, az], wide, from, top, peak) {
  const span = hypot(ax, az), a = ax / span, c = az / span, half = wide / 2, ang = atan2(-c, a)
  const at = (u, s) => [cx + u * a - c * s, cz + u * c + a * s]
  b.box(cx, o.base + (from + top) / 2, cz, wide, top - from, wide, f.wall, ang)
  for (const [u, s, A, C] of [[-half, -half, -c, a], [-half, half, a, c], [half, half, c, -a], [half, -half, -a, -c]]) {
    const d = wallFrame(b, ...flat(at(u, s), o.base), A, C), tall = (top - from) * .34
    battlements(d, wide, top, f)
    for (const v of [from + (top - from) * .42, top - .14]) d.box(wide / 2, v, wide + .1, .22, .06, .18, f.trim)
    for (const share of [.3, .7]) archedWindow(d, wide * share, top - tall - 3.4, 1.5, tall, f)
    pinnacle(b, ...flat(at(u, s), o.base + top - 1), 1.1, peak - top + 1, f, ang)
  }
}
// Firestone Library's tower, which the measured blocks leave out. The
// survey shows it about 10 m square around this point, with its roof at
// 29.1 m and its pinnacles at 32.3 m. Its windows are estimated from a
// photograph.
const firestone = (b, o, f) => belfry(b, o, f, [-120.3, -359.1], [.38, .92], 9.8, 14, 29.1, 32.3)

// McCosh Hall: a battlemented parapet along the eaves of every full wall.
function battled(b, o, f) {
  o.p.forEach((_, i) => {
    const e = edge(o.p, i)
    if (e.len >= 3) battlements(onWall(b, o, e), e.len, f.eave, f)
  })
}

// The limestone screen that stands free in front of Frist's north wall:
// slab piers under one long lintel. Its height, its spacing and its
// distance from the wall are estimated from a photograph.
function screen(b, o, f, ground) {
  const front = facing(o.p, -.51, -.86, (e) => e.len > 12)
  if (front === undefined) return
  const { a, c } = edge(o.p, front), nx = -c, nz = a
  let out = -Infinity, from = Infinity, to = -Infinity
  o.p.forEach((_, i) => {
    const e = edge(o.p, i)
    if (-e.c * nx + e.a * nz < .9 || e.len < 6) return
    for (const [x, z] of [[e.x, e.z], [e.x + e.a * e.len, e.z + e.c * e.len]]) {
      out = max(out, x * nx + z * nz)
      from = min(from, x * a + z * c)
      to = max(to, x * a + z * c)
    }
  })
  const off = out + 8, count = max(2, Math.round((to - from) / 8.6)), ang = atan2(-c, a)
  const place = (along) => [along * a + off * nx, along * c + off * nz]
  const piers = Array.from({ length: count + 1 }, (_, k) => place(from + (to - from) * k / count))
  const head = max(...piers.map(([x, z]) => ground(x, z))) + 5.2
  for (const [x, z] of piers) {
    const foot = ground(x, z) - .4
    b.box(x, (foot + head) / 2, z, 2.2, head - foot, .55, f.trim, ang)
  }
  const [x, z] = place((from + to) / 2)
  b.box(x, head + .35, z, to - from + 2.6, .7, .7, f.trim, ang)
}

// The bronze in the pool beside Robertson Hall, by the pool's place on the
// map and the height the survey found over the water.
export const fountains = [[90, -300, 5.8]]
export function sculpture(b, x, y, z, tall) {
  const shards = [[0, 0, 1, .9, 0], [.9, .5, .78, .7, .22], [-.8, .6, .7, .7, -.26], [.3, -1, .62, .6, .16], [-.9, -.7, .5, .8, -.2], [1.4, -.6, .4, .6, .34]]
  shards.forEach(([dx, dz, share, girth, lean], k) =>
    b.box(x + dx, y + tall * share / 2, z + dz, girth, tall * share, girth * .55, patina, k * 1.1, lean))
  b.cyl(x, y + .15, z, 2.6, .3, patina)
}

// By the building's id on the map. tower replaces one measured part, crown
// replaces the turrets on one, plan runs before the walls are drawn and
// names a gable, extra adds to the drawn building, whole replaces it,
// archway gives the measure of the passage through it, and hipped gives
// each flat part a low roof that rises this far above its eaves.
const temple = { plan: porch, extra: portico }
export const landmarks = {
  w27341267: { tower: cupola, plan: pavilion, extra: frontDoor },
  w27364736: temple,
  w27364709: temple,
  w40719672: { tower: blairTower, archway: blairArch },
  w40719660: { tower: () => true, archway: blairArch },
  w40719692: { plan: roseFront, extra: alexander },
  w27341319: { plan: westFront, extra: chapel },
  r34377: { crown: spires },
  r34660: { crown: clockTower },
  w140418364: { crown: blankCrown },
  w27341367: { hipped: 1.4, crown: wideEaves },
  w27341305: { extra: firestone },
  w27341386: { extra: screen },
  w40718042: { extra: battled },
}
// Any stadium with a surveyed rim is drawn as terraces.
export const special = (o) => landmarks[o.id] ?? (o.rim && o.holes.length ? { whole: terraces } : undefined)
