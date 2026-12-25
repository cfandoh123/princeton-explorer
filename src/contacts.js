import { bounds, inside } from './geo'

// Campus coordinates in metres. Keep the vertical interval separate from the
// footprint so bridges, raised landings and the path below can share a cell.
export function createContacts() {
  const cells = new Map()
  const walls = []
  const cell = (value) => Math.floor(value / 8)
  const key = (i, j) => i * 4096 + j
  function insert(shape, rx, rz) {
    for (let i = cell(shape.x - rx); i <= cell(shape.x + rx); i++)
      for (let j = cell(shape.z - rz); j <= cell(shape.z + rz); j++) {
        const id = key(i, j)
        if (!cells.has(id)) cells.set(id, [])
        cells.get(id).push(shape)
      }
  }
  function circle(x, z, radius, bottom, top, meta) {
    insert({ x, z, radius, bottom, top, meta }, radius, radius)
  }
  function box(x, z, width, depth, yaw, bottom, top, meta) {
    const c = Math.cos(yaw),
      s = Math.sin(yaw),
      w = width / 2,
      d = depth / 2
    const shape = { x, z, c, s, w, d, bottom, top, meta }
    insert(shape, Math.abs(c) * w + Math.abs(s) * d, Math.abs(s) * w + Math.abs(c) * d)
    return shape
  }

  // Opt in only continuous, opaque faces. A post, handrail or a bench
  // blocks the player but should not flash a distant landmark on and off.
  function wall(...args) {
    walls.push(box(...args))
  }

  // Clip the camera-to-label segment against the local axes of the
  // few walls outside building footprints. A stepped ray skips thin rims.
  function blocksView(eye, target) {
    let start, end
    function clip(origin, direction, low, high) {
      if (Math.abs(direction) < 1e-9) return origin >= low && origin <= high
      const a = (low - origin) / direction,
        b = (high - origin) / direction
      start = Math.max(start, Math.min(a, b))
      end = Math.min(end, Math.max(a, b))
      return start <= end
    }
    const dx = target.x - eye.x,
      dy = target.y - eye.y,
      dz = target.z - eye.z
    for (const { x, z, w, d, c, s, bottom, top } of walls) {
      start = 0
      end = 1
      const a = eye.x - x,
        b = eye.z - z
      if (
        clip(eye.y, dy, bottom, top) &&
        clip(a * c - b * s, dx * c - dz * s, -w, w) &&
        clip(a * s + b * c, dx * s + dz * c, -d, d) &&
        start > 0 &&
        end < 1
      )
        return true
    }
    return false
  }
  // An edge-only obstacle still lets a visitor land in it from flight.
  // Test the actual interior, including concavities. The segment boxes
  // cover contact by the rounded player footprint before its center enters.
  function polygon(ring, bottom, top, rim = 0, meta) {
    const [l, t, r, d] = bounds(ring)
    insert({ x: (l + r) / 2, z: (t + d) / 2, ring, bottom, top, meta }, (r - l) / 2, (d - t) / 2)
    for (let i = 0; i < ring.length; i++) {
      const [x, z] = ring[i],
        [u, v] = ring[(i + 1) % ring.length]
      wall(
        (x + u) / 2,
        (z + v) / 2,
        Math.hypot(u - x, v - z) + rim,
        2 * rim,
        Math.atan2(z - v, u - x),
        bottom,
        top,
        meta,
      )
    }
  }
  function hits(x, z, radius, bottom, top, ignoreMeta) {
    for (let i = cell(x - radius); i <= cell(x + radius); i++)
      for (let j = cell(z - radius); j <= cell(z + radius); j++) {
        const near = cells.get(key(i, j))
        if (!near) continue
        for (const shape of near) {
          if (
            top <= shape.bottom ||
            bottom >= shape.top ||
            (ignoreMeta !== undefined && shape.meta === ignoreMeta)
          )
            continue
          const a = x - shape.x,
            b = z - shape.z
          if (shape.radius !== undefined) {
            if (a * a + b * b <= (shape.radius + radius) ** 2) return true
          } else if (shape.ring) {
            if (inside(shape.ring, x, z)) return true
          } else {
            // Inverse of Three's rotation about Y, including rounded corners
            // for the player's circular cross section.
            const u = Math.max(0, Math.abs(a * shape.c - b * shape.s) - shape.w)
            const v = Math.max(0, Math.abs(a * shape.s + b * shape.c) - shape.d)
            if (u * u + v * v <= radius * radius) return true
          }
        }
      }
    return false
  }
  return { circle, box, polygon, wall, hits, blocksView }
}
