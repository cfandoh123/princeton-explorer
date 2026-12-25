import { bounds, inside } from './geo.js'

// Mapped water a visitor cannot walk or ride into. An island is dry land.
// A bridge carries its path across, within half its width plus a margin.
export function waterEdges({ areas, paths = [] }) {
  const patches = areas
    .filter(([, kind]) => kind === 'water')
    .map(([p, , , holes]) => ({ p, holes: holes ?? [], rect: bounds(p) }))
  const bridges = paths
    .filter((path) => path[4] === 'bridge')
    .map(([line, width]) => ({ line, half: width / 2 + .4, rect: bounds(line) }))
  function onBridge(x, z) {
    for (const { line, half, rect: [l, t, r, b] } of bridges) {
      if (x < l - half || x > r + half || z < t - half || z > b + half) continue
      for (let i = 1; i < line.length; i++) {
        const [a, c] = line[i - 1],
          u = line[i][0] - a,
          v = line[i][1] - c
        const k = Math.max(0, Math.min(1, ((x - a) * u + (z - c) * v) / (u * u + v * v || 1)))
        if ((x - a - k * u) ** 2 + (z - c - k * v) ** 2 < half * half) return true
      }
    }
    return false
  }
  return (x, z, pad = 0) => {
    for (const { p, holes, rect: [l, t, r, b] } of patches) {
      if (x < l - pad || x > r + pad || z < t - pad || z > b + pad) continue
      if (inside(p, x, z)) {
        if (holes.some((island) => inside(island, x, z))) continue
        return !onBridge(x, z)
      }
      if (!pad) continue
      // Circular clearance keeps both wheels on land through a pivot.
      for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
        const [a, c] = p[j],
          u = p[i][0] - a,
          v = p[i][1] - c
        const k = Math.max(0, Math.min(1, ((x - a) * u + (z - c) * v) / (u * u + v * v || 1)))
        if ((x - a - k * u) ** 2 + (z - c - k * v) ** 2 < pad * pad) return !onBridge(x, z)
      }
    }
    return false
  }
}
