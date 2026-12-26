// The playing fields east and south of the old campus: Powers Field in
// Princeton Stadium, Finney and Campbell Fields beside it, Clarke Field for
// baseball, and Plummer Field east of Yeh College.
//
// Where each field lies is the map's own outline of it, which agrees with
// the University's campus map of September 2022. The ground under each is
// the 2015 air survey's, made into the one sloping plane that fits it best.
//
// Measured, or published:
//   - A football field is 120 yards by 160 feet, with its lines, hash marks
//     and numbers where the college rules put them.
//   - Finney and Campbell share one carpet 400 feet by 392.
//   - Clarke Field is 325 feet down the left-field line, 375 to left centre,
//     400 to centre, 375 to right centre and 315 down the right-field line.
//     The survey shows the pitcher's mound, and home plate is 59 feet
//     behind the middle of it.
//   - The survey shows four light poles at Plummer Field, 27 to 31 metres
//     tall, and four at Finney and Campbell, 23 metres tall. A photograph
//     of Plummer Field has two of its poles just where the survey does.
// Read off photographs, and so estimates: the colours, the lettering and the
// striped P of Powers Field as it was relaid in 2025, the width of its white
// border, every fence, gate, net, shelter, dugout and scoreboard, and the
// gap between Finney and Campbell. An aerial photograph of 2026 shows three
// poles at each end of their carpet: the survey has four of the six, and
// the other two are put to match. Plummer Field's pitch is worked out from
// the perspective of a photograph as 70 yards by 120, give or take three,
// and its carpet is drawn wider than the map has it to leave the room the
// photograph shows beside the pitch.
import * as T from 'three'
import { posts } from './games/kicking'

const feet = .3048, yard = .9144, inch = .0254

// ---- Plan geometry ---------------------------------------------------------
const inside = (ring, a, b) => {
  let within = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [a0, b0] = ring[i], [a1, b1] = ring[j]
    if ((b0 > b) !== (b1 > b) && a < a0 + (a1 - a0) * (b - b0) / (b1 - b0)) within = !within
  }
  return within
}
// How far a point lies outside a ring: nothing, if it is within.
function reach(ring, a, b) {
  if (inside(ring, a, b)) return 0
  let best = Infinity
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [a0, b0] = ring[j], u = ring[i][0] - a0, v = ring[i][1] - b0
    const t = Math.max(0, Math.min(1, ((a - a0) * u + (b - b0) * v) / (u * u + v * v || 1)))
    best = Math.min(best, Math.hypot(a - a0 - t * u, b - b0 - t * v))
  }
  return best
}
// Twice the area of a ring, positive if it runs anticlockwise.
const twice = (ring) => ring.reduce((sum, [a, b], i) => {
  const [c, d] = ring[(i + 1) % ring.length]
  return sum + a * d - c * b
}, 0)
// The part of one convex piece that lies within another.
function clip(piece, mask) {
  const sign = Math.sign(twice(mask)) || 1
  let out = piece
  for (let i = 0; i < mask.length && out.length; i++) {
    const [a0, b0] = mask[i], [a1, b1] = mask[(i + 1) % mask.length]
    const side = ([a, b]) => sign * ((a1 - a0) * (b - b0) - (b1 - b0) * (a - a0))
    const from = out
    out = []
    for (let k = 0; k < from.length; k++) {
      const p = from[k], q = from[(k + 1) % from.length], sp = side(p), sq = side(q)
      if (sp >= 0) out.push(p)
      if ((sp >= 0) !== (sq >= 0)) {
        const t = sp / (sp - sq)
        out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t])
      }
    }
  }
  return out.length > 2 ? out : []
}
// The two edges of a band laid along a line: for each point of the line, the
// point to its left and the point to its right, with corners carried round.
// `cap` is how far the band runs on past each end of the line: one length
// for both ends, or one for each.
function edges(points, width, closed = false, cap = 0) {
  const n = points.length, half = width / 2, [first, last] = Array.isArray(cap) ? cap : [cap, cap]
  const way = (i, j) => {
    const a = points[j][0] - points[i][0], b = points[j][1] - points[i][1], far = Math.hypot(a, b) || 1
    return [a / far, b / far]
  }
  return points.map((point, i) => {
    const before = closed ? way((i - 1 + n) % n, i) : i ? way(i - 1, i) : null
    const after = closed ? way(i, (i + 1) % n) : i < n - 1 ? way(i, i + 1) : null
    const one = before ?? after, two = after ?? before
    let side = [-one[1] - two[1], one[0] + two[0]]
    const far = Math.hypot(...side)
    // A corner sharper than a right angle is cut short, not drawn to a spike.
    const out = far < 1e-6 ? half : half / Math.max(.62, (side[0] * -one[1] + side[1] * one[0]) / far)
    side = far < 1e-6 ? [-one[1], one[0]] : [side[0] / far, side[1] / far]
    let [a, b] = point
    if (!before) [a, b] = [a - two[0] * first, b - two[1] * first]
    if (!after) [a, b] = [a + one[0] * last, b + one[1] * last]
    return [[a + side[0] * out, b + side[1] * out], [a - side[0] * out, b - side[1] * out]]
  })
}
// A band along a line, as four-sided pieces that meet at its corners.
function band(points, width, closed = false, cap = 0) {
  const sides = edges(points, width, closed, cap), pieces = []
  for (let i = 0; i < (closed ? points.length : points.length - 1); i++) {
    const j = (i + 1) % points.length
    pieces.push([sides[i][0], sides[j][0], sides[j][1], sides[i][1]])
  }
  return pieces
}
const arc = (a, b, r, from, to, steps = 32) => Array.from({ length: steps + 1 }, (_, i) => {
  const angle = from + (to - from) * i / steps
  return [a + r * Math.cos(angle), b + r * Math.sin(angle)]
})
const box = (a0, b0, a1, b1) => [[a0, b0], [a1, b0], [a1, b1], [a0, b1]]

// ---- The places ------------------------------------------------------------
// Each field has its own coordinates, in metres from its middle: `a` across
// it and `b` along it. With no turn, `a` runs east and `b` south.
function place(name, [x, z], turn, outline) {
  const across = [Math.cos(turn), -Math.sin(turn)], along = [Math.sin(turn), Math.cos(turn)]
  const site = {
    name, x, z, turn, outline,
    // The ground: a height at the middle and a fall each way, set when the
    // survey is graded.
    plane: [0, 0, 0],
    point: (a, b) => [x + a * across[0] + b * along[0], z + a * across[1] + b * along[1]],
    coordinates: (px, pz) => [(px - x) * across[0] + (pz - z) * across[1], (px - x) * along[0] + (pz - z) * along[1]],
    height: (a, b) => site.plane[0] + site.plane[1] * a + site.plane[2] * b,
    at(a, b, lift = 0) {
      const [px, pz] = site.point(a, b)
      return [px, site.height(a, b) + lift, pz]
    },
  }
  site.ring = outline.map(([a, b]) => site.point(a, b))
  const xs = site.ring.map((p) => p[0]), zs = site.ring.map((p) => p[1])
  site.bounds = [Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs)]
  return site
}

// Football: the field of play is 100 yards, with an end zone of ten at each
// end, and 160 feet wide.
export const gridiron = { half: 80 * feet, goal: 50 * yard, end: 60 * yard }
// A goal's own axes, for the game that is played at it: from the turf under
// the middle of its crossbar, x to the right of a kicker who faces it, y up
// and z out into the field. `side` is -1 for the north goal and 1 for the
// south one.
export function goalFrame(site, side, a0 = 0) {
  const place = (x, z) => [a0 - side * x, side * (gridiron.end - z)]
  return {
    point: (x, z) => site.point(...place(x, z)),
    at: (x, y, z) => site.at(...place(x, z), y),
    floor: (x, z) => site.height(...place(x, z)),
    coordinates(x, z) {
      const [a, b] = site.coordinates(x, z)
      return [side * (a0 - a), gridiron.end - side * b]
    },
  }
}

// Powers Field lies in the opening of the stadium's stands, which the map
// gives. Its carpet runs to their foot.
export const powers = place('Powers Field', [512.1, 25.8], .4126,
  [[-28.9, -58.5], [29.1, -58.5], [36, -51.6], [35.5, 53.7], [30, 59.5], [-29, 59.2], [-35.5, 50.7], [-36, -52.9]])
// One carpet for two fields: Finney to the west and Campbell to the east.
const carpet = [196 * feet, 200 * feet]
export const practice = place('Finney and Campbell Fields', [724.4, 62.4], .4137,
  box(-carpet[0], -carpet[1], carpet[0], carpet[1]))
practice.fields = [['Finney Field', -29.1], ['Campbell Field', 29.1]]
// The four poles the survey shows, and two more to match them.
practice.poles = [[-61.7, -60.8, 23.1], [-60.9, 61.8, 23.2], [50.2, 62.6, 22.6], [-5.8, 63.1, 22.6], [-5.8, -63.1, 22.6], [50.2, -62.6, 22.6]]
export const plummer = place('Plummer Field', [239.25, 382.48], .3489, box(-36.5, -60.1, 36.5, 60.1))
plummer.pitch = [35 * yard, 60 * yard]
plummer.poles = [[-19.2, -63.4, 30.1], [28.5, -63, 26.8], [28.2, 63.5, 27.4], [-21.1, 64.7, 31.1]]

// Clarke Field is counted from home plate: `b` runs out over the mound to
// centre field, and `a` to the left-field side, which is the east.
const fenceAt = [[-45, 315], [-22.5, 375], [0, 400], [22.5, 375], [45, 325]]
// How far the outfield fence is from home plate, at an angle from the line
// to centre field: the one smooth curve through the five published distances.
export function fenceDistance(degrees) {
  let sum = 0
  for (const [at, far] of fenceAt) {
    let term = far * feet
    for (const [other] of fenceAt) if (other !== at) term *= (degrees - other) / (at - other)
    sum += term
  }
  return sum
}
const fencePoint = (degrees, out = 0) => {
  const angle = degrees * Math.PI / 180, far = fenceDistance(degrees) + out
  return [far * Math.sin(angle), far * Math.cos(angle)]
}
const outfield = Array.from({ length: 31 }, (_, i) => fencePoint(45 - 3 * i))
// Round behind home plate from the left-field pole to the right-field pole,
// as the map has the fences.
const backstop = [[18, -12.4], [9, -15.2], [-9, -15.2], [-18, -12.4]]
const thirdSide = [[61.7, 39.6], [26.9, 4.8], [30.7, 1]]
const firstSide = [[-30.7, 1], [-26.9, 4.8], [-64.9, 43.4], [-67.8, 51.9], [-69, 58.5]]
export const clarke = place('Clarke Field', [670.2, -119.9], .047,
  [...outfield.slice().reverse(), ...thirdSide, ...backstop, ...firstSide])
clarke.poles = [fencePoint(45), fencePoint(-45)]
// The mound is a circle 18 feet across whose middle is 59 feet from home
// plate, and the pitcher's plate on it is 60 feet 6 inches from home.
clarke.mound = [0, 59 * feet]
clarke.rubber = [0, 60.5 * feet]

export const sites = [powers, practice, plummer, clarke]

// ---- The ground ------------------------------------------------------------
// A field is laid to a plane, to drain. Take the plane that best fits the
// survey within the field, and hold the ground to it for a little way round,
// so that the terrain's own triangles lie in it under every painted line.
const hold = 4.5, ease = 6
function fit(samples) {
  // Least squares for h = c + p·a + q·b, twice: the second time without
  // what stood well clear of the first plane, such as a mound or a dugout.
  let plane = [0, 0, 0], kept = samples
  for (let pass = 0; pass < 2; pass++) {
    let n = 0, sa = 0, sb = 0, sh = 0, saa = 0, sab = 0, sbb = 0, sah = 0, sbh = 0
    for (const [a, b, h] of kept) {
      n++; sa += a; sb += b; sh += h; saa += a * a; sab += a * b; sbb += b * b; sah += a * h; sbh += b * h
    }
    const ma = sa / n, mb = sb / n, mh = sh / n
    const caa = saa - n * ma * ma, cab = sab - n * ma * mb, cbb = sbb - n * mb * mb
    const cah = sah - n * ma * mh, cbh = sbh - n * mb * mh, det = caa * cbb - cab * cab || 1
    const p = (cah * cbb - cbh * cab) / det, q = (cbh * caa - cah * cab) / det
    plane = [mh - p * ma - q * mb, p, q]
    kept = samples.filter(([a, b, h]) => Math.abs(h - plane[0] - plane[1] * a - plane[2] * b) < .2)
    if (kept.length < 12) break
  }
  return plane
}
export function graded(survey) {
  for (const site of sites) {
    const as = site.outline.map((p) => p[0]), bs = site.outline.map((p) => p[1]), samples = []
    for (let a = Math.min(...as) + 1.5; a < Math.max(...as); a += 3)
      for (let b = Math.min(...bs) + 1.5; b < Math.max(...bs); b += 3)
        if (reach(site.outline, a, b) === 0) samples.push([a, b, survey(...site.point(a, b))])
    site.plane = fit(samples)
  }
  const far = hold + ease
  return (x, z) => {
    // Each field near by pulls the ground towards its own plane, and
    // wholly so on the field and for a little way round it.
    let pull = 0, sum = 0
    for (const site of sites) {
      const [l, t, r, d] = site.bounds
      if (x < l - far || x > r + far || z < t - far || z > d + far) continue
      const [a, b] = site.coordinates(x, z), out = reach(site.outline, a, b)
      if (out >= far) continue
      const level = site.height(a, b)
      if (out <= hold) return level
      const k = (out - hold) / ease, free = k * k * (3 - 2 * k), weight = (1 - free) / free
      pull += weight
      sum += weight * level
    }
    return pull ? (survey(x, z) + sum) / (1 + pull) : survey(x, z)
  }
}

// Put the map right before the campus is built from it: one field's name
// is misspelt, and the survey took each light pole for a tall thin tree.
export function mapFields(data) {
  for (const area of data.areas) {
    if (area[2] === 'Cambell Field') area[2] = 'Campbell Field'
    if (area[2] === 'Plummer Field') area[0] = plummer.ring.map(([x, z]) => [+x.toFixed(1), +z.toFixed(1)])
  }
  const poles = [practice, plummer].flatMap((site) => site.poles.map(([a, b]) => site.point(a, b)))
  data.trees = data.trees.filter(([x, z]) => !poles.some(([px, pz]) => Math.hypot(x - px, z - pz) < 2.5))
  return data
}

// The fields as places to find by name. They come before the buildings in
// the list, so that someone on Powers Field is told so, and not only that
// they are in the stadium.
export function fieldPlaces() {
  const named = (name, site, [a, b], [wide, long]) => {
    const [x, z] = site.point(a, b), half = Math.min(wide, long) * .8
    return { name, x, z, y: site.height(a, b) + 3, area: 2400, b: { bounds: [x - half, z - half, x + half, z + half] } }
  }
  return [
    named('Powers Field', powers, [0, 0], [gridiron.half, gridiron.end]),
    ...practice.fields.map(([name, a]) => named(name, practice, [a, 0], [gridiron.half, gridiron.end])),
    named('Clarke Field', clarke, [0, 62], [50, 50]),
    named('Plummer Field', plummer, [0, 0], plummer.pitch),
  ]
}

// ---- Paint -----------------------------------------------------------------
// Everything flat is drawn in the field's plane, in layers that the builder
// draws one over another: the carpet, then its lines, then what is painted
// across the lines.
function painter(batch, site) {
  const corner = ([a, b]) => site.at(a, b)
  // A flat piece with no dents in its edge, turned to face the sky.
  function piece(points, tone) {
    const area = twice(points)
    if (Math.abs(area) < 1e-9) return
    batch.fan((area > 0 ? points.slice().reverse() : points).map(corner), tone)
  }
  return {
    piece,
    rect: (a0, b0, a1, b1, tone) => piece(box(Math.min(a0, a1), Math.min(b0, b1), Math.max(a0, a1), Math.max(b0, b1)), tone),
    line(points, width, tone, closed = false) {
      for (const part of band(points, width, closed, closed ? 0 : width / 2)) piece(part, tone)
    },
    disc: (a, b, r, tone, steps = 28) => piece(arc(a, b, r, 0, 2 * Math.PI, steps).slice(1), tone),
    // Any outline, with pieces cut out of it.
    shape(outline, holes, tone) {
      const points = [outline, ...holes].flat()
      const faces = T.ShapeUtils.triangulateShape(
        outline.map(([a, b]) => new T.Vector2(a, b)), holes.map((hole) => hole.map(([a, b]) => new T.Vector2(a, b))))
      for (const face of faces) piece(face.map((i) => points[i]), tone)
    },
    // Lettering laid on the ground about a point, to be read by someone
    // who looks the way `up` points.
    write(text, [a, b], up, height, tone, options) {
      const right = [-up[1], up[0]]
      for (const part of lettering(text, height, options))
        piece(part.map(([x, y]) => [a + right[0] * x + up[0] * (y - height / 2), b + right[1] * x + up[1] * (y - height / 2)]), tone)
    },
  }
}
// A four-sided face, turned so that its front is towards `out`.
function facing(batch, a, b, c, d, tone, out = [0, 1, 0]) {
  const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]]
  const front = (u[1] * v[2] - u[2] * v[1]) * out[0] + (u[2] * v[0] - u[0] * v[2]) * out[1] + (u[0] * v[1] - u[1] * v[0]) * out[2]
  if (front < 0) batch.quad(a, d, c, b, tone)
  else batch.quad(a, b, c, d, tone)
}
// Draw something too fine to see from far off: it is left out of the
// campus's distant version.
function detail(batch, draw) {
  const start = batch.count, mark = batch.trim?.length ?? 0
  draw()
  if (!batch.trim || batch.count === start) return
  // One range for the whole of it, in place of those of its parts.
  batch.trim.length = mark
  batch.trim.push(start, batch.count)
}

// ---- Lettering -------------------------------------------------------------
// Block capitals and figures as the middle lines of their strokes, on a grid
// four wide and six tall. A stroke is as thick as the lettering is heavy.
const glyphs = {
  C: [4, [[4, 5], [3, 6], [1, 6], [0, 5], [0, 1], [1, 0], [3, 0], [4, 1]]],
  D: [4, [[0, 0], [0, 6], [3, 6], [4, 5], [4, 1], [3, 0], [0, 0]]],
  E: [4, [[4, 6], [0, 6], [0, 0], [4, 0]], [[0, 3], [3, 3]]],
  F: [4, [[4, 6], [0, 6], [0, 0]], [[0, 3], [3, 3]]],
  I: [0, [[0, 0], [0, 6]]],
  L: [4, [[0, 6], [0, 0], [4, 0]]],
  N: [4, [[0, 0], [0, 6], [4, 0], [4, 6]]],
  O: [4, [[1, 0], [0, 1], [0, 5], [1, 6], [3, 6], [4, 5], [4, 1], [3, 0], [1, 0]]],
  P: [4, [[0, 0], [0, 6], [3, 6], [4, 5], [4, 4], [3, 3], [0, 3]]],
  R: [4, [[0, 0], [0, 6], [3, 6], [4, 5], [4, 4], [3, 3], [0, 3]], [[2, 3], [4, 0]]],
  S: [4, [[4, 5], [3, 6], [1, 6], [0, 5], [0, 4], [1, 3], [3, 3], [4, 2], [4, 1], [3, 0], [1, 0], [0, 1]]],
  T: [4, [[0, 6], [4, 6]], [[2, 6], [2, 0]]],
  V: [4, [[0, 6], [2, 0], [4, 6]]],
  W: [5, [[0, 6], [1, 0], [2.5, 4.4], [4, 0], [5, 6]]],
  Y: [4, [[0, 6], [2, 3], [4, 6]], [[2, 3], [2, 0]]],
  1: [2, [[0, 4.8], [1.4, 6], [1.4, 0]]],
  2: [4, [[0, 5], [1, 6], [3, 6], [4, 5], [4, 4], [0, 1], [0, 0], [4, 0]]],
  3: [4, [[0, 5], [1, 6], [3, 6], [4, 5], [4, 4], [3, 3], [1.4, 3]], [[3, 3], [4, 2], [4, 1], [3, 0], [1, 0], [0, 1]]],
  4: [4, [[3, 0], [3, 6], [0, 2], [4, 2]]],
  5: [4, [[4, 6], [0, 6], [0, 3.4], [3, 3.4], [4, 2.4], [4, 1], [3, 0], [1, 0], [0, 1]]],
}
glyphs[0] = glyphs.O
// One stroke of a letter as the runs it is drawn in. A stroke that doubles
// back on itself, as at the corners of an N, is broken there: the upright
// or level part ends square, and the slanting part is cut off under it.
function runs(path) {
  const level = ([a, b], [c, d]) => a === c || b === d, out = []
  let run = [path[0]], from = 1
  for (let i = 1; i < path.length - 1; i++) {
    run.push(path[i])
    const [p, q, r] = [path[i - 1], path[i], path[i + 1]]
    const turn = ((q[0] - p[0]) * (r[0] - q[0]) + (q[1] - p[1]) * (r[1] - q[1])) / Math.hypot(q[0] - p[0], q[1] - p[1]) / Math.hypot(r[0] - q[0], r[1] - q[1])
    if (turn > -.17 || !(level(p, q) || level(q, r))) continue
    out.push([run, [from, +level(p, q)]])
    run = [q]
    from = +level(q, r)
  }
  run.push(path.at(-1))
  out.push([run, [from, 1]])
  return out
}
// A line of lettering as flat pieces, in its own axes: x along the line
// from its middle, y up from the foot of the letters.
export function lettering(text, height, { weight = 1, slant = 0, spacing = 1.1 } = {}) {
  const scale = height / (6 + weight), widths = [...text].map((letter) => (glyphs[letter]?.[0] ?? 1.5) + weight)
  let x = -(widths.reduce((sum, wide) => sum + wide + spacing, 0) - spacing) / 2
  const lean = slant * (3 + weight / 2), half = weight / 2, pieces = []
  ;[...text].forEach((letter, i) => {
    // No part of a letter passes the box it is drawn in.
    const within = box(x, 0, x + widths[i], 6 + weight)
    const draw = (points, closed, caps) => {
      for (const part of band(points.map(([gx, gy]) => [gx + half + x, gy + half]), weight, closed, caps)) {
        const kept = clip(part, within)
        if (kept.length) pieces.push(kept.map(([px, py]) => [(px + slant * py - lean) * scale, py * scale]))
      }
    }
    for (const path of glyphs[letter]?.slice(1) ?? []) {
      const closed = path.length > 2 && path[0][0] === path.at(-1)[0] && path[0][1] === path.at(-1)[1]
      if (closed) draw(path.slice(0, -1), true, 0)
      else for (const [points, caps] of runs(path)) draw(points, false, caps.map((cap) => cap * half))
    }
    x += widths[i] + spacing
  })
  return pieces
}

// ---- Colours ---------------------------------------------------------------
const white = '#f1f0e4', black = '#1c1f1e', orange = '#e8602c', yellow = '#f0c330'
const bright = '#5f9a2f', deep = '#427c2c', apron = '#3f7a2e'
const worn = '#6f8b6c', pine = '#44673d'
const clay = '#ad8067', cinder = '#7d6257'
const steel = '#b3afa7', mesh = '#2a2c2c', screen = '#1d3a2b', lamp = '#fff3d4'
const timber = '#6f5d4d', tin = '#4f6f66', board = '#23262a', pad = '#27402f'
export const tones = { white, black, orange, yellow, bright, deep, apron, worn, pine, clay, cinder, steel, mesh, screen, timber, tin, board, pad }

// ---- A football field ------------------------------------------------------
// Its lines, hash marks and numbers, about a middle line `a0` across the site.
function football(lines, site, a0, { outline = true, gap = 0 } = {}) {
  const paint = painter(lines, site), { half, goal, end } = gridiron, thin = 4 * inch
  if (outline) paint.line([[a0 - half, -end], [a0 + half, -end], [a0 + half, end], [a0 - half, end]], thin, white, true)
  for (const side of [-1, 1]) paint.rect(a0 - half, side * goal - .1, a0 + half, side * goal + .1, white)
  for (let line = 5; line < 100; line += 5) {
    const b = -goal + line * yard
    if (line === 50 && gap) {
      paint.rect(a0 - half, b - thin / 2, a0 - gap, b + thin / 2, white)
      paint.rect(a0 + gap, b - thin / 2, a0 + half, b + thin / 2, white)
    } else paint.rect(a0 - half, b - thin / 2, a0 + half, b + thin / 2, white)
  }
  // A mark for each yard: one at each side line, and one at each hash,
  // sixty feet in from it.
  const hash = half - 60 * feet, mark = 24 * inch
  detail(lines, () => {
    for (let line = 1; line < 100; line++) {
      if (line % 5 === 0) continue
      const b = -goal + line * yard
      for (const side of [-1, 1]) {
        paint.rect(a0 + side * (half - .12), b - thin / 2, a0 + side * (half - .12 - mark), b + thin / 2, white)
        paint.rect(a0 + side * hash, b - thin / 2, a0 + side * (hash + mark), b + thin / 2, white)
      }
    }
  })
  // Numbers six feet tall, their tops nine yards in from the side line,
  // each to be read from the side line nearer to it. An arrow beside each
  // points to the nearer goal.
  const tall = 6 * feet, digit = { weight: 1, spacing: 0 }
  for (let line = 10; line < 100; line += 10) {
    const b = -goal + line * yard, label = String(line > 50 ? 100 - line : line)
    for (const side of [-1, 1]) {
      const a = a0 + side * (half - 8 * yard), up = [-side, 0], right = -side
      paint.write(label[0], [a, b - right * 3 * feet], up, tall, white, digit)
      paint.write(label[1], [a, b + right * 3 * feet], up, tall, white, digit)
      if (line === 50) continue
      const way = Math.sign(line - 50), tip = b + way * (5.2 * feet + 36 * inch), top = a - side * tall * .2
      paint.piece([[top - .23, b + way * 5.2 * feet], [top + .23, b + way * 5.2 * feet], [top, tip]], white)
    }
  }
}

// ---- Powers Field ----------------------------------------------------------
// The striped P in the middle is nine metres tall. Black shows round its
// edge and in bands across it.
function monogram(lines, inks, site) {
  const tall = 9, slant = .16, up = [1, 0], right = [0, 1]
  const onto = (parts) => parts.map((part) => part.map(([x, y]) => [up[0] * (y - tall / 2) + right[0] * x, up[1] * (y - tall / 2) + right[1] * x]))
  const under = painter(lines, site), over = painter(inks, site)
  for (const part of onto(lettering('P', tall + .5, { weight: 2.05, slant }))) under.piece(part, black)
  const body = lettering('P', tall, { weight: 1.5, slant }).map((part) => part.map(([x, y]) => [x, y + .25]))
  // Bands of orange that lean back across the letter, with gaps between.
  const lean = [Math.cos(.5), Math.sin(.5)], across = [-lean[1], lean[0]], pitch = 1.5
  for (let k = -8; k <= 8; k++) {
    const from = k * pitch, to = from + pitch * .64
    const strip = [[from, -20], [to, -20], [to, 20], [from, 20]].map(([u, v]) => [across[0] * u + lean[0] * v, tall / 2 + across[1] * u + lean[1] * v])
    for (const part of body) {
      const shown = clip(part, strip)
      if (shown.length) over.piece(onto([shown])[0], orange)
    }
  }
  return tall / 2 + .6
}
function powersField(layers, decor, fixtures) {
  const [turf, lines, inks] = layers, site = powers
  const ground = painter(turf, site), paint = painter(lines, site), { half, goal, end } = gridiron
  // White round the field: two yards of it, and six where the teams stand.
  const edge = half + 2 * yard, bench = half + 6 * yard, back = end + 2 * yard, team = 25 * yard
  const border = [[-edge, -back], [edge, -back], [edge, -team], [bench, -team], [bench, team], [edge, team],
    [edge, back], [-edge, back], [-edge, team], [-bench, team], [-bench, -team], [-edge, -team]]
  ground.shape(site.outline, [border], apron)
  ground.shape(border, [box(-half, -end, half, end)], white)
  for (const side of [-1, 1]) ground.rect(-half, side * goal, half, side * end, black)
  // Mown in bands of five yards, light at each goal line.
  for (let k = 0; k < 20; k++)
    ground.rect(-half, -goal + k * 5 * yard, half, -goal + (k + 1) * 5 * yard, Math.min(k, 19 - k) % 2 ? deep : bright)
  const reach = monogram(lines, inks, site)
  football(lines, site, 0, { outline: false, gap: reach })
  // The name in each end zone, to be read from the middle of the field.
  for (const side of [-1, 1])
    paint.write('PRINCETON', [0, side * (goal + end) / 2], [0, side], 5.2, orange, { weight: 1.35, slant: .16, spacing: .95 })
  // By each 25-yard line, the field's name on one side and the league's
  // on the other.
  const inset = half - 15 * yard
  for (const side of [-1, 1]) {
    const words = { weight: 1.05, spacing: .9 }
    paint.write('POWERS', [side * (inset - .85), side * team], [-side, 0], 1.25, white, words)
    paint.write('FIELD', [side * (inset + .85), side * team], [-side, 0], 1.25, white, words)
    paint.write('IVY', [-side * inset, side * team], [1, 0], 2.3, white, { weight: 1.2, slant: .1 })
  }
  for (const side of [-1, 1]) goalpost(decor, site, 0, side)
  // Orange pylons at the corners of each end zone.
  detail(decor, () => {
    for (const a of [-half, half]) for (const b of [-end, -goal, goal, end]) {
      const [x, y, z] = site.at(a + Math.sign(a) * .06, b + Math.sign(b) * .06)
      decor.box(x, y + .23, z, .1, .46, .1, orange, site.turn)
    }
  })
  // The banks of lamps on the rim of the stands light the whole field.
  for (const a of [-12, 12]) for (const b of [-41, -14, 14, 41]) fixtures?.push([...site.at(a, b, 30), 24, .4])
}

// A yellow goal: one post behind the end line, an arm that reaches forward
// to a crossbar ten feet up, and two uprights 18 feet 6 inches apart.
function goalpost(batch, site, a0, side) {
  const { end } = gridiron, { bar, set } = posts, wide = posts.wide / 2, top = bar + posts.tall
  const [fx, fy, fz] = site.at(a0, side * (end + set))
  const at = (a, b, up) => {
    const [x, y, z] = site.at(a0 + a, side * (end + b))
    return [x, y + up, z]
  }
  batch.cyl(fx, fy + (bar - .5) / 2, fz, .09, bar - .5, yellow)
  batch.cyl(fx, fy + .9, fz, .24, 1.8, black)
  batch.contacts?.circle(fx, fz, .28, fy - .3, fy + bar)
  beam(batch, at(0, set, bar - .5), at(0, set * .45, bar - .08), .16, yellow)
  beam(batch, at(0, set * .45, bar - .08), at(0, 0, bar), .16, yellow)
  beam(batch, at(-wide, 0, bar), at(wide, 0, bar), .14, yellow)
  for (const a of [-wide, wide]) beam(batch, at(a, 0, bar), at(a, 0, top), .1, yellow)
}

// ---- Finney and Campbell Fields ---------------------------------------------
function practiceFields(layers, decor, fixtures, ground) {
  const [turf, lines] = layers, site = practice
  painter(turf, site).shape(site.outline, [], worn)
  for (const [, a0] of site.fields) football(lines, site, a0)
  // A black fence three metres tall round the carpet, with a way in on
  // each side.
  const [wide, long] = [carpet[0] + .8, carpet[1] + .8]
  fence(decor, site, gated(wide, long, [['n', 0], ['e', 0], ['s', 26], ['w', 0]], 4), 3, { wires: 7 })
  // A tall net behind each goal line at the north end keeps the ball in.
  for (const [, a0] of site.fields) net(decor, site, [-20, -10, 0, 10, 20].map((a) => [a0 + a, -long]), 8, 0)
  // Each pole lights the field in front of it.
  for (const [a, b, tall] of site.poles) {
    const aims = [-1, 1].map((turn) => [a + turn * 16 + (a < -40 ? 12 : a > 40 ? -12 : 0), b - Math.sign(b) * 34])
    mast(decor, site, a, b, tall, aims, fixtures, ground)
  }
  for (const a of [-45, -15, 15, 45]) fixtures?.push([...site.at(a, 0, 23), 22, .3])
}

// ---- Plummer Field ---------------------------------------------------------
function plummerField(layers, decor, fixtures, ground) {
  const [turf, lines] = layers, site = plummer, [wide, long] = site.pitch
  painter(turf, site).shape(site.outline, [], pine)
  const paint = painter(lines, site), thin = .12
  // A soccer pitch of 70 yards by 120.
  paint.line([[-wide, -long], [wide, -long], [wide, long], [-wide, long]], thin, white, true)
  paint.line([[-wide, 0], [wide, 0]], thin, white)
  paint.line(arc(0, 0, 9.15, 0, 2 * Math.PI, 56).slice(1), thin, white, true)
  paint.disc(0, 0, .2, white, 12)
  for (const side of [-1, 1]) {
    const line = side * long
    paint.line([[-20.16, line], [-20.16, line - side * 16.5], [20.16, line - side * 16.5], [20.16, line]], thin, white)
    paint.line([[-9.16, line], [-9.16, line - side * 5.5], [9.16, line - side * 5.5], [9.16, line]], thin, white)
    paint.disc(0, line - side * 11, .2, white, 12)
    // The arc of the circle about the penalty spot that lies outside the box.
    const open = Math.acos(5.5 / 9.15), toward = side > 0 ? -Math.PI / 2 : Math.PI / 2
    paint.line(arc(0, line - side * 11, 9.15, toward - open, toward + open, 24), thin, white)
    for (const edge of [-1, 1]) {
      const from = side > 0 ? (edge > 0 ? Math.PI : -Math.PI / 2) : (edge > 0 ? Math.PI / 2 : 0)
      paint.line(arc(edge * wide, line, 1, from, from + Math.PI / 2, 8), thin, white)
    }
    soccerGoal(decor, site, side * long, side)
  }
  // A low black fence round the carpet, as the photograph shows, and the
  // four poles the survey shows.
  // The gate on the east side is where the map brings a walk to the field,
  // and the one by the north-west corner is in the photograph.
  fence(decor, site, gated(37.1, 60.7, [['n', -27], ['e', -.8], ['s', 12], ['w', 20]], 3), 1.2, { wires: 4 })
  for (const [a, b, tall] of site.poles)
    mast(decor, site, a, b, tall, [[-14, b - Math.sign(b) * 32], [14, b - Math.sign(b) * 32]], fixtures, ground)
  for (const a of [-16, 16]) fixtures?.push([...site.at(a, 0, 26), 24, .3])
  // A shelter for each team along the east side: a bench under a hood of
  // tinted plastic, open to the pitch.
  for (const b of [-13, 13]) shelter(decor, site, 34.9, b, 9)
}

function shelter(batch, site, a, b, long) {
  const deep = 1.5, tall = 2.1, hood = '#4a3b33'
  const at = (across, along, up) => {
    const [x, y, z] = site.at(a + across, b + along)
    return [x, y + up, z]
  }
  // The hood curves up from the back and over, in flat strips.
  const curve = [[deep / 2, 0], [deep / 2, 1.2], [deep * .3, 1.75], [0, 2.02], [-deep * .42, tall]]
  const [backward] = [site.at(a + 1, b)].map(([x, , z]) => [x - site.at(a, b)[0], .6, z - site.at(a, b)[2]])
  for (let i = 1; i < curve.length; i++) {
    const [a0, h0] = curve[i - 1], [a1, h1] = curve[i]
    facing(batch, at(a0, -long / 2, h0), at(a0, long / 2, h0), at(a1, long / 2, h1), at(a1, -long / 2, h1), hood, backward)
  }
  for (const end of [-long / 2, long / 2]) batch.fan(curve.map(([across, up]) => at(across, end, up)), hood)
  detail(batch, () => {
    for (let along = -long / 2; along <= long / 2 + .01; along += long / 4) beam(batch, at(-deep * .42, along, 0), at(-deep * .42, along, tall), .05, steel)
  })
  const [x, y, z] = site.at(a + .15, b)
  batch.box(x, y + .45, z, .36, .05, long - .6, steel, site.turn)
  batch.bench?.(x, z, y + .47, .4, long - .6, site.turn)
  const [bx, , bz] = site.at(a + deep / 2, b)
  batch.contacts?.box(bx, bz, .2, long, site.turn, y - .2, y + tall)
}

// A soccer goal, 24 feet by 8, with its net.
function soccerGoal(batch, site, line, side) {
  const half = 12 * feet, tall = 8 * feet, deep = 2, shelf = .8, thick = .12, net = '#d9ddd8'
  const at = (a, b, up) => {
    const [x, y, z] = site.at(a, line + side * b)
    return [x, y + up, z]
  }
  for (const a of [-half, half]) {
    const [x, y, z] = at(a, 0, 0)
    batch.cyl(x, y + tall / 2, z, thick / 2, tall, white)
    batch.contacts?.circle(x, z, .1, y - .2, y + tall)
  }
  beam(batch, at(-half, 0, tall), at(half, 0, tall), thick, white)
  detail(batch, () => {
    for (const a of [-half, half]) {
      beam(batch, at(a, 0, tall), at(a, shelf, tall), .05, white)
      beam(batch, at(a, shelf, tall), at(a, deep, 0), .05, white)
      beam(batch, at(a, 0, .03), at(a, deep, .03), .05, white)
    }
    beam(batch, at(-half, deep, .03), at(half, deep, .03), .05, white)
    beam(batch, at(-half, shelf, tall), at(half, shelf, tall), .05, white)
    // The net: cords down the back and across it.
    for (let a = -half + .6; a < half - .3; a += .6) {
      beam(batch, at(a, 0, tall), at(a, shelf, tall), .012, net)
      beam(batch, at(a, shelf, tall), at(a, deep, 0), .012, net)
    }
    for (let k = 1; k < 5; k++) {
      const t = k / 5, b = shelf + (deep - shelf) * t, up = tall * (1 - t)
      beam(batch, at(-half, b, up), at(half, b, up), .012, net)
    }
  })
  const [x, , z] = at(0, deep * .75, 0), y = site.height(0, line)
  batch.contacts?.box(x, z, 2 * half, .5, site.turn, y - .2, y + tall * .6)
}

// ---- Clarke Field ----------------------------------------------------------
function clarkeField(layers, decor, fixtures, ground) {
  const [turf, lines, , raised] = layers, site = clarke
  const dirt = painter(turf, site), paint = painter(lines, site)
  // The diamond's own axes: along the first-base line and the third-base
  // line from home plate.
  const diamond = ([u, v]) => [(v - u) * Math.SQRT1_2, (u + v) * Math.SQRT1_2]
  const base = 90 * feet, path = 3 * feet, round = 13 * feet, wide = 1.5
  const mound = 59 * feet * Math.SQRT1_2, skin = 95 * feet
  // The warning track, inside the fence all the way round.
  const edge = edges(site.outline, 9, true)
  const inner = edge.map(([left, right]) => (reach(site.outline, ...left) === 0 ? left : right))
  site.outline.forEach((point, i) => {
    const j = (i + 1) % site.outline.length
    dirt.piece([point, site.outline[j], inner[j], inner[i]], cinder)
  })
  // The skin of the infield: bare earth from the base lines out to an arc
  // 95 feet from the mound, round the grass of the diamond.
  const far = Math.sqrt(skin * skin - (mound + wide) ** 2) + mound
  const turn = Math.atan2(-(mound + wide), far - mound), behind = Math.atan2(round ** 2 > wide ** 2 ? Math.sqrt(round ** 2 - wide ** 2) : 0, -wide)
  const outer = [
    ...arc(mound, mound, skin, turn, Math.PI / 2 - turn, 40),
    ...arc(0, 0, round, behind, 2 * Math.PI - (behind - Math.PI / 2), 22),
  ]
  // The grass within: the square of the base lines, less a path three feet
  // wide along each and a bite round each base.
  const cut = Math.sqrt(round * round - path * path), small = Math.atan2(path, cut), large = Math.atan2(cut, path)
  const grass = [
    ...arc(0, 0, round, small, large, 8),
    ...arc(0, base, round, -large, -small, 8),
    ...arc(base, base, round, Math.PI + small, Math.PI + large, 8),
    ...arc(base, 0, round, Math.PI - large, Math.PI - small, 8),
  ]
  dirt.shape(outer.map(diamond), [grass.map(diamond)], clay)
  // Foul lines to the poles, the batter's boxes, the plate and the bases.
  for (const pole of site.poles) paint.line([[0, 0], pole], .1, white)
  const plate = 8.5 * inch
  for (const side of [-1, 1]) {
    const near = side * (plate + 6 * inch), far = near + side * 4 * feet
    paint.line([[near, plate - 3 * feet], [far, plate - 3 * feet], [far, plate + 3 * feet], [near, plate + 3 * feet]], .06, white, true)
  }
  // The plate's point is where the foul lines meet.
  paint.piece([[0, 0], [plate, plate], [plate, 2 * plate], [-plate, 2 * plate], [-plate, plate]], white)
  for (const [u, v] of [[base, 0], [base, base], [0, base]]) {
    const [a, b] = diamond([u, v])
    paint.piece([[a, b - .27], [a + .27, b], [a, b + .27], [a - .27, b]], white)
  }
  // The mound: ten inches high, with a level top for the pitcher's plate.
  const [ma, mb] = site.mound, [ra, rb] = site.rubber, high = 10 * inch, top = 1
  const rim = arc(ma, mb, 9 * feet, 0, 2 * Math.PI, 24), crown = arc(ra, rb - .2, top, 0, 2 * Math.PI, 24)
  for (let i = 1; i < rim.length; i++) {
    // Each face of the slope as two flat pieces.
    const [low0, low1, high0, high1] = [site.at(...rim[i - 1]), site.at(...rim[i]), site.at(...crown[i - 1], high), site.at(...crown[i], high)]
    raised.fan([low0, high0, high1], clay)
    raised.fan([low0, high1, low1], clay)
  }
  raised.fan(crown.slice(1).reverse().map((point) => site.at(...point, high)), clay)
  raised.fan([[-.3, .08], [.3, .08], [.3, -.08], [-.3, -.08]].map(([a, b]) => site.at(ra + a, rb + b, high + .01)), white)
  const [mx, my, mz] = site.at(ra, rb - .2)
  decor.steps?.add(mx, my + high / 2, mz, 2 * top, high, 2 * top, clay, site.turn)

  // The outfield fence: eight feet of green screen from pole to pole, with
  // a taller screen in centre field for the batter to see the ball against.
  for (let i = 1; i < outfield.length; i++) panel(decor, site, outfield[i - 1], outfield[i], 8 * feet, screen)
  panel(decor, site, fencePoint(5.5, .7), fencePoint(-5.5, .7), 7, screen)
  for (const pole of site.poles) {
    const [x, y, z] = site.at(...pole)
    decor.cyl(x, y + 4.6, z, .09, 9.2, yellow)
    decor.contacts?.circle(x, z, .14, y - .2, y + 9)
  }
  // Lower black fences down each side, with a way in beyond each dugout,
  // and a tall net on poles behind the plate.
  // Each side, from its pole in towards home: the fence, a gate, the
  // dugout, and the fence again round to the net.
  const sides = [
    [site.poles[0], ...thirdSide, backstop[0]],
    [site.poles[1], ...firstSide.slice().reverse(), backstop.at(-1)],
  ]
  for (const side of sides) {
    const [corner, jog, net] = side.slice(-3), last = side.at(-4)
    const way = [last[0] - corner[0], last[1] - corner[1]], span = Math.hypot(...way)
    const along = (d) => [corner[0] + way[0] / span * d, corner[1] + way[1] / span * d]
    fence(decor, site, [[...side.slice(0, -3), along(22.5)]], 1.8, { wires: 5 })
    dugout(decor, site, along(.6), along(19))
    fence(decor, site, [[corner, jog, net]], 1.8, { wires: 5 })
  }
  net(decor, site, backstop, 9)
  scoreboard(decor, site, fencePoint(27, 5), ground)
  // A white flagpole in the right-field corner.
  const [fx, fz] = site.point(-76, 63), fy = ground(fx, fz)
  decor.cyl(fx, fy + 7, fz, .08, 14, white)
  decor.contacts?.circle(fx, fz, .14, fy - .2, fy + 14)
}

// A dugout: a low shed open to the field, with a bench along its back wall.
function dugout(batch, site, from, to) {
  const long = Math.hypot(to[0] - from[0], to[1] - from[1]), deep = 3.4, tall = 2.5
  const way = [(to[0] - from[0]) / long, (to[1] - from[1]) / long]
  // It stands back from the fence line, away from the field.
  const out = [-way[1], way[0]], middle = [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2]
  const fixed = reach(site.outline, middle[0] + out[0] * 2, middle[1] + out[1] * 2) === 0 ? [-out[0], -out[1]] : out
  const at = (d, back) => [from[0] + way[0] * d + fixed[0] * back, from[1] + way[1] * d + fixed[1] * back]
  const yaw = site.turn + Math.atan2(way[0], way[1])
  const put = (d, back, up, w, h, dz, tone) => {
    const [x, y, z] = site.at(...at(d, back))
    batch.box(x, y + up, z, w, h, dz, tone, yaw)
  }
  put(long / 2, deep, tall / 2, .16, tall, long, timber)
  for (const end of [0, long]) put(end, deep / 2, tall / 2, deep, tall, .16, timber)
  put(long / 2, deep / 2, tall + .08, deep + .7, .16, long + .5, tin)
  for (let d = 0; d <= long + .1; d += long / 4) {
    const [x, y, z] = site.at(...at(d, 0))
    batch.cyl(x, y + tall / 2, z, .06, tall, mesh)
  }
  put(long / 2, deep - .55, .45, .4, .06, long - 1, steel)
  const [bx, by, bz] = site.at(...at(long / 2, deep - .55))
  batch.bench?.(bx, bz, by + .48, .4, long - 1, yaw)
  const [cx, cy, cz] = site.at(...at(long / 2, deep))
  batch.contacts?.box(cx, cz, .3, long, yaw, cy - .2, cy + tall)
  for (const end of [0, long]) {
    const [ex, ey, ez] = site.at(...at(end, deep / 2))
    batch.contacts?.box(ex, ez, deep, .3, yaw, ey - .2, ey + tall)
  }
}

// The scoreboard beyond the left-field fence, turned to face home plate.
function scoreboard(batch, site, [a, b], ground) {
  const [x, z] = site.point(a, b), y = ground(x, z), yaw = site.turn + Math.atan2(a, b)
  const wide = 8.4, tall = 3.4, foot = 3.2
  for (const side of [-1, 1]) {
    const px = x + side * Math.cos(yaw) * wide * .32, pz = z - side * Math.sin(yaw) * wide * .32
    batch.cyl(px, y + (foot + tall) / 2, pz, .14, foot + tall, mesh)
    batch.contacts?.circle(px, pz, .2, y - .2, y + foot + tall)
  }
  batch.box(x, y + foot + tall / 2, z, wide, tall, .3, board, yaw)
  batch.box(x, y + foot + tall + .45, z, wide, .9, .3, orange, yaw)
}

// ---- Fences, nets and lights -------------------------------------------------
// A four-sided bar from one point to another.
function beam(batch, from, to, thick, tone) {
  const axis = [to[0] - from[0], to[1] - from[1], to[2] - from[2]], long = Math.hypot(...axis)
  if (long < 1e-6) return
  const flat = Math.hypot(axis[0], axis[2])
  const side = flat < 1e-6 ? [1, 0, 0] : [axis[2] / flat, 0, -axis[0] / flat]
  const up = [
    (side[1] * axis[2] - side[2] * axis[1]) / long,
    (side[2] * axis[0] - side[0] * axis[2]) / long,
    (side[0] * axis[1] - side[1] * axis[0]) / long,
  ]
  const half = thick / 2
  const corners = [[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([s, u]) => [
    half * (s * side[0] + u * up[0]), half * (s * side[1] + u * up[1]), half * (s * side[2] + u * up[2])])
  const plus = (p, q) => [p[0] + q[0], p[1] + q[1], p[2] + q[2]]
  for (let k = 0; k < 4; k++) {
    const one = corners[k], two = corners[(k + 1) % 4]
    facing(batch, plus(from, one), plus(to, one), plus(to, two), plus(from, two), tone, plus(one, two))
  }
}
// The runs of a fence round a rectangle, broken where there is a way in.
// A gate is given by its side and how far along that side its middle is.
function gated(wide, long, gates, opening) {
  const corners = { n: [[-wide, -long], [wide, -long]], e: [[wide, -long], [wide, long]], s: [[wide, long], [-wide, long]], w: [[-wide, long], [-wide, -long]] }
  const runs = []
  let run = []
  for (const side of ['n', 'e', 's', 'w']) {
    const [from, to] = corners[side], upright = side === 'e' || side === 'w'
    run.push(from)
    for (const [, at] of gates.filter(([where]) => where === side)) {
      const sign = Math.sign((upright ? to[1] - from[1] : to[0] - from[0]))
      const near = at - sign * opening / 2, far = at + sign * opening / 2
      run.push(upright ? [from[0], near] : [near, from[1]])
      runs.push(run)
      run = [upright ? [from[0], far] : [far, from[1]]]
    }
  }
  // The last run comes round to the first corner, and joins the first run.
  runs[0] = [...run, ...runs[0]]
  return runs
}
// A wire fence on steel posts: a rail along the top, and wires that stand
// for the mesh, which are too fine to see from far off.
function fence(batch, site, runs, tall, { wires = 5, tone = mesh } = {}) {
  for (const run of runs)
    for (let i = 1; i < run.length; i++) {
      const [a0, b0] = run[i - 1], [a1, b1] = run[i], long = Math.hypot(a1 - a0, b1 - b0)
      if (long < .2) continue
      const bays = Math.max(1, Math.round(long / 3))
      for (let k = i === 1 ? 0 : 1; k <= bays; k++) {
        const [x, y, z] = site.at(a0 + (a1 - a0) * k / bays, b0 + (b1 - b0) * k / bays)
        batch.cyl(x, y + tall / 2, z, .04, tall, tone)
      }
      const from = site.at(a0, b0), to = site.at(a1, b1)
      const raised = (p, up) => [p[0], p[1] + up, p[2]]
      detail(batch, () => {
        beam(batch, raised(from, tall), raised(to, tall), .05, tone)
        for (let k = 0; k < wires; k++) {
          const up = .06 + (tall - .12) * k / wires
          beam(batch, raised(from, up), raised(to, up), .016, tone)
        }
      })
      const yaw = site.turn + Math.atan2(a1 - a0, b1 - b0)
      batch.contacts?.box((from[0] + to[0]) / 2, (from[2] + to[2]) / 2, .14, long, yaw, Math.min(from[1], to[1]) - .2, Math.max(from[1], to[1]) + tall)
    }
}
// A solid screen between two points.
function panel(batch, site, [a0, b0], [a1, b1], tall, tone) {
  const from = site.at(a0, b0), to = site.at(a1, b1), long = Math.hypot(a1 - a0, b1 - b0)
  const yaw = site.turn + Math.atan2(a1 - a0, b1 - b0), y = (from[1] + to[1]) / 2
  batch.box((from[0] + to[0]) / 2, y + tall / 2, (from[2] + to[2]) / 2, .08, tall, long + .04, tone, yaw)
  batch.contacts?.box((from[0] + to[0]) / 2, (from[2] + to[2]) / 2, .2, long, yaw, y - .2, y + tall)
}
// A tall net on poles, with a padded wall at its foot if it has one.
function net(batch, site, points, tall, wall = 1) {
  for (let i = 0; i < points.length; i++) {
    const [x, y, z] = site.at(...points[i])
    batch.cyl(x, y + tall / 2, z, .09, tall, mesh)
    batch.contacts?.circle(x, z, .14, y - .2, y + tall)
    if (!i) continue
    const from = site.at(...points[i - 1]), to = [x, y, z]
    if (wall) panel(batch, site, points[i - 1], points[i], wall, pad)
    detail(batch, () => {
      const raised = (p, up) => [p[0], p[1] + up, p[2]]
      beam(batch, raised(from, tall), raised(to, tall), .03, mesh)
      for (let up = wall + .6; up < tall; up += .7) beam(batch, raised(from, up), raised(to, up), .014, mesh)
      const long = Math.hypot(to[0] - from[0], to[2] - from[2]), bays = Math.round(long / .8)
      for (let k = 1; k < bays; k++) {
        const t = k / bays, foot = [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t, from[2] + (to[2] - from[2]) * t]
        beam(batch, raised(foot, wall), raised(foot, tall), .014, mesh)
      }
    })
  }
}
// A light pole: a steel mast with a bank of lamps turned on the field. It
// throws a pool of light at each of the places it is aimed at.
function mast(batch, site, a, b, tall, aims, fixtures, ground) {
  const [x, z] = site.point(a, b), y = ground(x, z)
  batch.cyl(x, y + tall / 2, z, .19, tall, steel)
  batch.cyl(x, y + 1, z, .3, 2, mesh)
  batch.contacts?.circle(x, z, .34, y - .3, y + tall)
  // The bank faces the middle of what it lights.
  const [ta, tb] = aims.reduce(([sa, sb], [pa, pb]) => [sa + pa / aims.length, sb + pb / aims.length], [0, 0])
  const yaw = site.turn + Math.atan2(ta - a, tb - b)
  // Three rows of six lamps on a frame at the top.
  const side = [Math.cos(yaw), -Math.sin(yaw)], front = [Math.sin(yaw), Math.cos(yaw)]
  for (const up of [tall - 2.9, tall - 1.95, tall - 1]) {
    batch.box(x, y + up, z, 4.6, .09, .1, steel, yaw)
    for (let k = -2.5; k <= 2.5; k++) {
      const lx = x + side[0] * k * .76 + front[0] * .2, lz = z + side[1] * k * .76 + front[1] * .2
      batch.box(lx, y + up + .34, lz, .52, .5, .32, mesh, yaw, 0, .5)
      batch.box(lx + front[0] * .16, y + up + .26, lz + front[1] * .16, .44, .4, .05, lamp, yaw, 0, .5)
    }
  }
  for (const k of [-2.3, 2.3]) batch.box(x + side[0] * k, y + tall - 1.95, z + side[1] * k, .07, 2, .07, steel, yaw)
  for (const [pa, pb] of aims) fixtures?.push([...site.at(pa, pb, tall), 24, .34])
}

// ---- All of them -----------------------------------------------------------
// `layers` are sheets of paint, drawn one over another: carpet and bare
// earth, then lines, then what is painted across the lines, and last
// what is heaped up from the ground, which is the pitcher's mound. What
// stands on a field goes with the rest of the campus's furniture.
export function playingFields(layers, decor, fixtures, ground) {
  powersField(layers, decor, fixtures)
  practiceFields(layers, decor, fixtures, ground)
  plummerField(layers, decor, fixtures, ground)
  clarkeField(layers, decor, fixtures, ground)
}
