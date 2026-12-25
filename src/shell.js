import * as T from 'three'

// A measured roof: heights above the ground at the nodes of a square grid,
// from scripts/shells.py. It stands in for the roof of a building that no
// family of roofs describes.

// The height of the roof above the ground at a point, between the nodes
// around it.
export function shellHeight([x0, z0, step, columns, rows, heights]) {
  const node = (i, j) => heights[j * columns + i] / 10
  return (x, z) => {
    const u = Math.min(columns - 1, Math.max(0, (x - x0) / step)), v = Math.min(rows - 1, Math.max(0, (z - z0) / step))
    const i = Math.min(columns - 2, Math.floor(u)), j = Math.min(rows - 2, Math.floor(v)), s = u - i, t = v - j
    return (node(i, j) * (1 - s) + node(i + 1, j) * s) * (1 - t) + (node(i, j + 1) * (1 - s) + node(i + 1, j + 1) * s) * t
  }
}

// How high each outer wall can stand before it meets the roof, above the
// base of the building.
export function wallTops(o, ground) {
  const high = shellHeight(o.shell)
  return o.p.map(([x, z], i) => {
    const [X, Z] = o.p[(i + 1) % o.p.length], count = Math.max(1, Math.ceil(Math.hypot(X - x, Z - z)))
    let low = Infinity
    for (let k = 0; k <= count; k++) {
      const px = x + (X - x) * k / count, pz = z + (Z - z) * k / count
      low = Math.min(low, ground(px, pz) + high(px, pz) - o.base)
    }
    // A little under the lowest sample, for the dips between samples.
    return Math.max(2.4, low - .2)
  })
}

// The part of a ring inside one half-plane: where keep(point) is not negative.
function trim(ring, keep) {
  const out = []
  ring.forEach((p, i) => {
    const q = ring[(i + 1) % ring.length], a = keep(p), b = keep(q)
    if (a >= 0) out.push(p)
    if ((a >= 0) !== (b >= 0)) {
      const t = a / (a - b)
      out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t])
    }
  })
  return out
}

// The roof over the footprint, cell by cell, and the wall between the top
// of each family wall and the roof's edge. A cell that climbs steeply is a
// wall of the building and takes the wall's colour.
export function shellRoof(b, o, f, ground) {
  const [x0, z0, step, columns, rows, heights] = o.shell, high = shellHeight(o.shell)
  const y = (x, z) => ground(x, z) + high(x, z)
  for (let j = 0; j < rows - 1; j++)
    for (let i = 0; i < columns - 1; i++) {
      const l = x0 + i * step, t = z0 + j * step, r = l + step, d = t + step
      let piece = o.p
      for (const keep of [(p) => p[0] - l, (p) => r - p[0], (p) => p[1] - t, (p) => d - p[1]]) {
        piece = trim(piece, keep)
        if (piece.length < 3) break
      }
      piece = piece.filter(([px, pz], k) => {
        const [qx, qz] = piece[(k + 1) % piece.length]
        return Math.hypot(qx - px, qz - pz) > 1e-6
      })
      if (piece.length < 3) continue
      const corners = [0, 1, columns, columns + 1].map((k) => heights[j * columns + i + k] / 10)
      const color = Math.max(...corners) - Math.min(...corners) > step * 1.4 ? f.wall : f.roof
      for (const face of T.ShapeUtils.triangulateShape(piece.map(([px, pz]) => new T.Vector2(px, pz)), []))
        for (const k of face) b.vertex(piece[k][0], y(...piece[k]), piece[k][1], color)
    }
  o.p.forEach(([x, z], i) => {
    const [X, Z] = o.p[(i + 1) % o.p.length], count = Math.max(1, Math.ceil(Math.hypot(X - x, Z - z) / step * 2))
    const foot = o.base + o.wallTops[i], at = (k) => [x + (X - x) * k / count, z + (Z - z) * k / count]
    for (let k = 0; k < count; k++) {
      const [px, pz] = at(k), [qx, qz] = at(k + 1)
      b.quad([px, foot, pz], [qx, foot, qz], [qx, Math.max(foot, y(qx, qz)), qz], [px, Math.max(foot, y(px, pz)), pz], f.wall, .83)
    }
  })
}
