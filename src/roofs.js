import * as T from 'three'

// Roofs over any footprint. The survey gives the eaves, the pitch and the
// ridge. The roof climbs at that pitch from every wall, so each wing gets
// its own ridge, with a hip at every outer corner and a valley at every
// inner one. A wall that ends a wing in a gable gives the roof no slope of
// its own: the two slopes beside it run on to the wall, which rises to meet
// them.

// Keep the part of a convex polygon where a * x + c * z lies in [lo, hi].
function strip(points, a, c, lo, hi) {
  for (const [sign, limit] of [[1, hi], [-1, -lo]]) {
    const next = []
    let p = points.at(-1), h = limit - sign * (a * p[0] + c * p[1])
    for (const q of points) {
      const k = limit - sign * (a * q[0] + c * q[1])
      if (k >= 0 !== h >= 0) {
        const t = h / (h - k)
        next.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t])
      }
      if (k >= 0) next.push(q)
      p = q
      h = k
    }
    if (next.length < 3) return null
    points = next
  }
  return points
}

function triangles(o) {
  const outer = o.p.map(([x, z]) => new T.Vector2(x, z))
  const holes = o.holes.map((ring) => ring.map(([x, z]) => new T.Vector2(x, z)))
  const points = [o.p, ...o.holes].flat()
  return T.ShapeUtils.triangulateShape(outer, holes).map((tri) => tri.map((i) => points[i]))
}

// Points spread through the footprint: the middle of every triangle and a
// run along each of its edges, which include the diagonals that cross
// every wing.
function* interior(tris) {
  for (const [a, b, c] of tris) {
    yield [(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3]
    for (const [p, q] of [[a, b], [b, c], [c, a]])
      for (let i = 1; i < 8; i++)
        yield [p[0] + (q[0] - p[0]) * i / 8, p[1] + (q[1] - p[1]) * i / 8]
  }
}

// How far the roof climbs for each unit of slope: half the width of the
// widest wing.
export function reach(o) {
  const at = roofField([o.p, ...o.holes], 1, Infinity)
  let far = 1
  for (const [x, z] of interior((o.tris ??= triangles(o)))) far = Math.max(far, at(x, z))
  return far
}

// The walls of the outer ring, counted from 0, that end a wing in a gable.
// The survey says which they are. Without it, a gable is the short end of
// a wing: both corners turn outwards, and the walls either side run back
// from it side by side for at least a third of its length.
export function gableEnds(o, span = 13) {
  if (o.gables) return new Set(o.gables)
  const ends = new Set(), p = o.p, n = p.length
  if (n < 4) return ends
  for (let i = 0; i < n; i++) {
    const [ax, az] = p[i], [cx, cz] = p[(i + 1) % n], [px, pz] = p[(i + n - 1) % n], [nx, nz] = p[(i + 2) % n]
    const u = [cx - ax, cz - az], before = [ax - px, az - pz], after = [nx - cx, nz - cz]
    const len = Math.hypot(...u), first = Math.hypot(...before), second = Math.hypot(...after)
    if (len < 3.2 || len > span || Math.min(first, second) < Math.max(2.5, .35 * len)) continue
    if (len > .95 * Math.min(first, second) && n === 4) continue
    if ((before[0] * after[0] + before[1] * after[1]) / (first * second) > -.8) continue
    // Outer rings run with negative area, so an outward corner turns this way.
    if (before[0] * u[1] - before[1] * u[0] >= 0 || u[0] * after[1] - u[1] * after[0] >= 0) continue
    ends.add(i)
  }
  return ends
}

// A flat roof is the footprint at the eaves. A pitched roof climbs at one
// slope from every wall but the gable ends, inner courts included. Returns
// the height of a pitched roof above its eaves at any point, for the gable
// walls, dormers and chimneys that meet it.
export function roof(b, o, f, gables) {
  const y = o.base + f.eave
  const tris = (o.tris ??= triangles(o))
  delete o.tris
  if (!f.pitched) {
    for (const tri of tris) for (const [x, z] of tri) b.vertex(x, y, z, f.roof)
    return null
  }
  // Axes of the longest wall.
  let longest = 0, a = 1, c = 0
  for (let i = 0; i < o.p.length; i++) {
    const [x, z] = o.p[i], [X, Z] = o.p[(i + 1) % o.p.length], length = Math.hypot(X - x, Z - z)
    if (length > longest) {
      longest = length
      a = (X - x) / length
      c = (Z - z) / length
    }
  }
  const at = roofField([o.p, ...o.holes], f.slope, f.cap, true, gables)
  const size = (piece) => {
    let twice = 0
    for (let i = 0; i < piece.length; i++) {
      const [x, z] = piece[i], [X, Z] = piece[(i + 1) % piece.length]
      twice += x * Z - X * z
    }
    return Math.abs(twice) / 2
  }
  // One plane serves a piece when a single wall, or the cap, is the lowest
  // surface at every corner. Otherwise cut the piece along the fold where
  // two of them meet, so hips, valleys and ridges come out straight.
  function cover(piece, depth) {
    const corners = piece.map(([x, z]) => at(x, z))
    let shared = corners[0].on
    for (let i = 1; i < corners.length && shared.length; i++)
      shared = shared.filter((surface) => corners[i].on.includes(surface))
    if (shared.length || depth >= 5) {
      for (let k = 2; k < piece.length; k++)
        for (const i of [0, k - 1, k]) b.vertex(piece[i][0], y + corners[i].y, piece[i][1], f.roof)
      return
    }
    let first, most = 0
    for (const corner of corners)
      for (const surface of corner.on) {
        const count = corners.filter((other) => other.on.includes(surface)).length
        if (count > most) {
          most = count
          first = surface
        }
      }
    const second = first && corners.find((corner) => !corner.on.includes(first)).on[0]
    const u = second ? first.plane[0] - second.plane[0] : 0, v = second ? first.plane[1] - second.plane[1] : 0,
      w = second ? first.plane[2] - second.plane[2] : 0, norm = Math.hypot(u, v)
    if (norm > 1e-6) {
      const one = strip(piece, u / norm, v / norm, -Infinity, -w / norm),
        two = strip(piece, u / norm, v / norm, -w / norm, Infinity)
      if (one && two && size(one) > 1e-4 && size(two) > 1e-4) {
        cover(one, depth + 1)
        cover(two, depth + 1)
        return
      }
    }
    // The fold lies elsewhere, around a corner or a third wall. Quarter the piece.
    let mu = 0, mv = 0
    for (const [x, z] of piece) {
      mu += (a * x + c * z) / piece.length
      mv += (a * z - c * x) / piece.length
    }
    for (const [lo, hi] of [[-Infinity, mu], [mu, Infinity]]) {
      const half = strip(piece, a, c, lo, hi)
      if (half)
        for (const [from, to] of [[-Infinity, mv], [mv, Infinity]]) {
          const quarter = strip(half, -c, a, from, to)
          if (quarter && size(quarter) > 1e-5) cover(quarter, depth + 1)
        }
    }
  }
  const cell = Math.min(5, Math.max(2.2, Math.sqrt(o.area) / 8))
  for (const tri of tris) {
    const us = tri.map(([x, z]) => a * x + c * z), vs = tri.map(([x, z]) => a * z - c * x)
    for (let i = Math.floor(Math.min(...us) / cell); i <= Math.floor(Math.max(...us) / cell); i++) {
      const column = strip(tri, a, c, i * cell, (i + 1) * cell)
      if (!column) continue
      for (let j = Math.floor(Math.min(...vs) / cell); j <= Math.floor(Math.max(...vs) / cell); j++) {
        const piece = strip(column, -c, a, j * cell, (j + 1) * cell)
        if (piece && size(piece) > 1e-5) cover(piece, 0)
      }
    }
  }
  return roofField([o.p, ...o.holes], f.slope, f.cap, false, gables)
}

// A roof that climbs at one slope from every wall. Over the strip of ground
// in front of a wall it is that wall's plane. Past the end of two walls
// that meet at an inner corner, their planes carry on and cross in a
// valley, so the higher of the two is the roof. The roof is the lowest of
// all of these, and of a level cap if it has one. A gable wall of the
// outer ring has no plane.
// Returns the height at a point. With detail, returns that and the planes
// that reach it there, within a millimetre.
export function roofField(rings, slope, cap, detail = false, gables) {
  const walls = []
  for (const ring of rings) {
    const first = walls.length
    for (let i = 0; i < ring.length; i++) {
      const [x, z] = ring[i], [X, Z] = ring[(i + 1) % ring.length], len = Math.hypot(X - x, Z - z)
      if (len < 1e-6) continue
      const ux = (X - x) / len, uz = (Z - z) / len
      // Height over the wall's line, positive on the building's side of it.
      const gable = ring === rings[0] && !!gables?.has(i)
      walls.push({ x, z, ux, uz, len, gable, plane: [slope * uz, -slope * ux, -slope * (uz * x - ux * z)] })
    }
    for (let i = first; i < walls.length; i++) {
      const wall = walls[i], next = i + 1 < walls.length ? i + 1 : first
      wall.next = next
      // The next wall turns away from the building at an inner corner.
      wall.inner = walls[next].ux * wall.uz - walls[next].uz * wall.ux < -1e-9
    }
  }
  const level = { plane: [0, 0, cap] }
  const along = new Float64Array(walls.length), off = new Float64Array(walls.length)
  return (x, z) => {
    let y = cap, nearest = Infinity
    for (let i = 0; i < walls.length; i++) {
      const wall = walls[i], dx = x - wall.x, dz = z - wall.z
      const t = (along[i] = dx * wall.ux + dz * wall.uz), d = (off[i] = dx * wall.uz - dz * wall.ux)
      if (wall.gable) continue
      if (t >= 0 && t <= wall.len) {
        if (slope * Math.abs(d) < y) y = slope * Math.abs(d)
      } else {
        const end = t < 0 ? t : t - wall.len
        nearest = Math.min(nearest, Math.hypot(end, d))
      }
    }
    for (let i = 0; i < walls.length; i++) {
      const wall = walls[i], j = wall.next
      if (wall.inner && along[i] > wall.len && along[j] < 0)
        y = Math.min(y, slope * Math.max(off[i], off[j], 0))
    }
    // No wall faces this point and no valley covers it.
    if (y === Infinity) y = slope * nearest
    if (!detail) return y
    const on = []
    for (let i = 0; i < walls.length; i++) {
      const wall = walls[i], j = wall.next
      if (wall.gable) continue
      if (along[i] >= 0 && along[i] <= wall.len && slope * Math.abs(off[i]) <= y + .001) on.push(wall)
      if (wall.inner && along[i] > wall.len && along[j] < 0) {
        const high = Math.max(off[i], off[j], 0)
        if (slope * high > y + .001) continue
        if (off[i] >= high - .001 / slope) on.push(wall)
        if (off[j] >= high - .001 / slope) on.push(walls[j])
      }
    }
    if (cap <= y + .001) on.push(level)
    return { y, on }
  }
}


// The wall of a gable end above the eaves. It follows the roof up to the
// ridge. On a Gothic hall it stands a little proud of the slates under a
// stone coping. rise gives the height of the roof above the eaves at a
// distance along the wall.
export function gableWall(f, { len, height }, d, rise) {
  const steps = Math.max(2, Math.ceil(len / .5) * 2), all = []
  for (let k = 0; k <= steps; k++) all.push([(len * k) / steps, rise((len * k) / steps)])
  // Beside a turret the roof can leave a sample or two with nothing to hold
  // it down. No slope climbs 2.5 m in three samples, so such a sample takes
  // the height before it.
  const heights = all.map(([, y]) => y)
  for (let k = 0; k <= steps; k++) {
    const around = [heights[k - 3], heights[k + 3]].filter((y) => y !== undefined)
    if (heights[k] - Math.max(...around) > 2.5) all[k][1] = k ? all[k - 1][1] : heights[k + 3]
  }
  // Keep only the points where the slope changes.
  const line = all.filter(([, y], k) =>
    !k || k === steps || Math.abs(y - all[k - 1][1] - (all[k + 1][1] - y)) > .02)
  const proud = f.family === 'gothic' ? .32 : 0
  for (let k = 1; k < line.length; k++) {
    const [u, y] = line[k - 1], [U, Y] = line[k]
    d.poly([[u, height], [U, height], [U, height + Y + proud], [u, height + y + proud]], 0, f.wall, .52)
    if (proud) d.beam([u, height + y + proud], [U, height + Y + proud], .16, .46, f.trim)
    else d.beam([u, height + y + .02], [U, height + Y + .02], .2, .12, f.trim)
  }
}

// Gabled dormers along the roof of a Gothic range, one to every other bay,
// wherever the slope behind the eaves is long enough to hold one.
export function dormers(b, f, { len, height, index }, d, slopes) {
  if (f.family !== 'gothic' || f.tall || f.slope < .5 || len < 8 || f.ridge - f.eave < 2.6) return
  const bays = Math.max(1, Math.floor((len - .8) / f.bay)), span = len / bays
  const front = .9, tall = 1.45, peak = .6, half = .78
  const at = (u, s) => slopes(...d.at(u, 0, s).filter((_, axis) => axis !== 1))
  for (let k = (index % 2 ? 0 : 1); k < bays; k += 2) {
    const u = (k + .5) * span, foot = at(u, -front)
    const back = front + tall / f.slope, far = front + (tall + peak) / f.slope
    // Only on this wall's own slope, and clear of hips, valleys and the ridge.
    if (Math.abs(foot - f.slope * front) > .08 || at(u, -far) < f.slope * far - .08) continue
    if (at(u - half, -far) < f.slope * far - .08 || at(u + half, -far) < f.slope * far - .08) continue
    const low = height + foot, top = low + tall
    const p = (du, v, s) => d.at(u + du, v, -s)
    b.quad(p(-half, low, front), p(half, low, front), p(half, top, front), p(-half, top, front), f.wall, .8)
    b.fan([p(-half, top, front), p(half, top, front), p(0, top + peak, front)], f.wall, .8)
    b.quad(p(-.42, low + .3, front - .03), p(.42, low + .3, front - .03), p(.42, top - .1, front - .03), p(-.42, top - .1, front - .03), f.glass)
    for (const side of [-1, 1]) {
      b.fan([p(side * half, low, front), p(side * half, top, front), p(side * half, top, back)], f.wall, .7)
      b.quad(p(side * (half + .12), top - .06, front - .12), p(0, top + peak, front - .12), p(0, top + peak, far), p(side * (half + .12), top - .06, back), f.roof)
    }
  }
}

// Chimney stacks rising through the eaves of a long range, with a stone cap
// and a pair of pots.
export function chimneys(f, { len, height, index }, d) {
  const gothic = f.family === 'gothic' && !f.tall
  if (!(gothic || f.family === 'georgian') || len < 13) return
  const every = 15, count = Math.max(1, Math.round(len / every))
  // A stack stands at the eaves, so under a high roof it stops short of the ridge.
  const top = Math.min(f.ridge - f.eave + 1.5, 5.5)
  for (let k = 0; k < count; k++) {
    if ((k + index) % 2) continue
    const u = ((k + .5) * len) / count + 1.7
    if (u > len - 1) continue
    d.box(u, height + top / 2 - .4, 1.25, top + .8, -.6, .8, f.wall)
    d.box(u, height + top + .06, 1.4, .14, -.6, .95, f.trim)
    for (const side of [-.3, .3]) d.box(u + side, height + top + .32, .26, .4, -.6, .26, '#8e4a37')
  }
}
