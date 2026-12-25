import { inside, bounds } from './polygons'
export { inside, bounds }
export { local } from './place'

export function sample({ h, n, step }, x, z) {
  const a = Math.max(0, Math.min(2 * n - 0.0001, n + x / step)),
    b = Math.max(0, Math.min(2 * n - 0.0001, n + z / step))
  const i = Math.floor(a),
    j = Math.floor(b),
    w = 2 * n + 1,
    k = j * w + i,
    u = a - i,
    v = b - j
  return (
    (1 - v) * (h[k] * (1 - u) + h[k + 1] * u) +
    v * (h[k + w] * (1 - u) + h[k + w + 1] * u)
  )
}

// Whether a point lies within reach of a polyline, for mapped passages.
export function nearLine(points, x, z, reach) {
  for (let i = 1; i < points.length; i++) {
    const [a, c] = points[i - 1],
      u = points[i][0] - a,
      v = points[i][1] - c
    const t = Math.max(0, Math.min(1, ((x - a) * u + (z - c) * v) / (u * u + v * v || 1)))
    if ((x - a - t * u) ** 2 + (z - c - t * v) ** 2 < reach * reach) return true
  }
  return false
}

// A mapped archway keeps a clear way through the ground floor, up to its head.
export function inPassage(b, x, z, y) {
  return !!b.passages?.some(({ span, half, top }) => y < top && nearLine(span, x, z, half))
}

// The camera and the horizontal collision probe must agree at roof steps.
// A tower stands higher than the roof around it.
export function roofAt(b, x, z) {
  // A measured roof has a height of its own at every point.
  if (b.roofY && x !== undefined) return b.roofY(x, z)
  let top = b.top
  if (b.towers && x !== undefined)
    for (const tower of b.towers) if (tower.top > top && inside(tower.p, x, z)) top = tower.top
  return top
}

export function occupied(bs, x, z, y = -Infinity) {
  return bs.find((b) => {
    const [l, t, r, d] = b.bounds
    return (
      x >= l &&
      x <= r &&
      z >= t &&
      z <= d &&
      y < (b.towers || b.roofY ? roofAt(b, x, z) : b.top) + 0.45 &&
      inside(b.p, x, z) &&
      !b.holes.some((h) => inside(h, x, z)) &&
      !inPassage(b, x, z, y)
    )
  })
}

export function move(player, dx, dz, blocked, slide = true, maxStride = .38) {
  const n = Math.ceil(Math.hypot(dx, dz) / maxStride)
  for (let i = 0; i < n; i++) {
    if (!slide) {
      // A bicycle can brake or reverse at an edge, but cannot sidestep.
      const x = player.x + dx / n,
        z = player.z + dz / n
      if (blocked(x, z)) break
      player.x = x
      player.z = z
      continue
    }
    if (!blocked(player.x + dx / n, player.z)) player.x += dx / n
    if (!blocked(player.x, player.z + dz / n)) player.z += dz / n
  }
}

// Keep footprint order for overlapping buildings and underpasses.
export function buildingIndex(buildings) {
  const cells = new Map(),
    cell = (v) => Math.floor(v / 32),
    key = (i, j) => (i + 512) * 4096 + j + 512
  for (const building of buildings) {
    const [l, t, r, d] = building.bounds
    for (let i = cell(l); i <= cell(r); i++)
      for (let j = cell(t); j <= cell(d); j++) {
        const k = key(i, j)
        if (!cells.has(k)) cells.set(k, [])
        cells.get(k).push(building)
      }
  }
  const lookup = (x, z, y) => {
    const near = cells.get(key(cell(x), cell(z)))
    if (near) return occupied(near, x, z, y)
  }
  // Query from above. A pedestrian can walk through an archway, but its
  // roof still shelters the path.
  lookup.shelter = (x, z, ground) => {
    const near = cells.get(key(cell(x), cell(z)))
    let height = ground
    if (near) for (const b of near) {
      if (b.top > height && occupied([b], x, z, b.top - .08)) height = b.top
    }
    return height
  }
  // Reuse the movement index for the few labels that survive screen clipping.
  lookup.between = (a, b) => {
    const found = new Set()
    for (let i = cell(Math.min(a.x, b.x)); i <= cell(Math.max(a.x, b.x)); i++)
      for (let j = cell(Math.min(a.z, b.z)); j <= cell(Math.max(a.z, b.z)); j++) {
        const near = cells.get(key(i, j))
        if (near) for (const o of near) found.add(o)
      }
    return found
  }
  return lookup
}

// Split the sightline at actual footprint edges. Stepping along it in 3 m
// increments skips narrow walls and clips corners differently on each frame.
function cuts(ring, eye, dx, dz, start, end, times) {
  let [x, z] = ring.at(-1)
  for (const [X, Z] of ring) {
    const u = X - x, v = Z - z
    const det = dx * v - dz * u
    if (det) {
      const s = ((x - eye.x) * dz - (z - eye.z) * dx) / det
      const t = ((x - eye.x) * v - (z - eye.z) * u) / det
      if (s >= 0 && s <= 1 && t > start && t < end) times.push(t)
    }
    x = X
    z = Z
  }
}

export function obscured(lookup, camera, target) {
  const dx = target.x - camera.x,
    dz = target.z - camera.z
  const distance = Math.hypot(dx, dz)
  if (distance < 8) return false
  const owner = lookup(target.x, target.z)
  const dy = target.y - camera.y
  const start = 0.2 / distance, end = 1 - 0.2 / distance
  if (!lookup.between) {
    // A point-only lookup has no footprint edges to intersect.
    for (let t = start; t < end; t += 0.25 / distance) {
      const hit = lookup(camera.x + t * dx, camera.z + t * dz, camera.y + t * dy)
      if (hit && hit !== owner) return true
    }
    return false
  }
  for (const o of lookup.between(camera, target)) {
    if (o === owner || Math.min(camera.y, target.y) >= o.top + 0.45) continue
    const [l, top, r, bottom] = o.bounds
    if (l > Math.max(camera.x, target.x) || r < Math.min(camera.x, target.x) ||
        top > Math.max(camera.z, target.z) || bottom < Math.min(camera.z, target.z)) continue
    const times = [start, end]
    cuts(o.p, camera, dx, dz, start, end, times)
    for (const ring of o.holes) cuts(ring, camera, dx, dz, start, end, times)
    if (dy) {
      const roof = (o.top + 0.45 - camera.y) / dy
      if (roof > start && roof < end) times.push(roof)
    }
    times.sort((a, b) => a - b)
    const solid = (t) => occupied([o], camera.x + t * dx, camera.z + t * dz, camera.y + t * dy)
    for (let i = 1; i < times.length; i++) {
      const a = times[i - 1], b = times[i]
      if (b - a < 1e-7) continue
      const mid = (a + b) / 2
      if (!inside(o.p, camera.x + mid * dx, camera.z + mid * dz)) continue
      const inset = Math.min((b - a) / 4, 0.01 / distance)
      if (solid(mid) || solid(a + inset) || solid(b - inset)) return true
    }
  }
  return false
}
