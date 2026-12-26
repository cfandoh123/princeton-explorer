import { bounds, inside } from './geo'

const cell = (x) => Math.floor(x / 6)

// A campus path can have hundreds of corners. Only edges crossing the
// sample's row can affect the even-odd test. Preserve the arithmetic and
// half-open endpoint rules of inside(), including at shared vertices.
export function plantingRing(points) {
  const [left, top, right, bottom] = bounds(points)
  const rows = new Map()
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const [a, b] = points[i], [c, d] = points[j]
    if (b === d) continue
    for (let z = cell(Math.min(b, d)); z <= cell(Math.max(b, d)); z++) {
      if (!rows.has(z)) rows.set(z, [])
      rows.get(z).push(a, b, c - a, d, d - b)
    }
  }
  return (x, z) => {
    if (x < left || x > right || z < top || z > bottom) return false
    const row = rows.get(cell(z))
    if (!row) return false
    let odd = false
    for (let i = 0; i < row.length; i += 5) {
      const b = row[i + 1]
      if ((b > z) !== (row[i + 3] > z) &&
          x < row[i + 2] * (z - b) / row[i + 4] + row[i]) odd = !odd
    }
    return odd
  }
}

// Six-metre cells accelerate candidates. Each predicate retains the exact
// edge test so a boundary or a later site cannot shift the planting order.
function plantingGrid() {
  const cells = new Map()
  const key = (i, j) => (i + 2048) * 4096 + j + 2048
  function add([l, t, r, b], pad, hit) {
    for (let i = cell(l - pad); i <= cell(r + pad); i++)
      for (let j = cell(t - pad); j <= cell(b + pad); j++) {
        const k = key(i, j)
        if (!cells.has(k)) cells.set(k, [])
        cells.get(k).push(hit)
      }
  }
  function hits(x, z, r = 0.65) {
    return !!cells.get(key(cell(x), cell(z)))?.some((hit) => hit(x, z, r))
  }
  return { add, hits }
}

// The builder interleaves individual specimens and procedural groups.
// Include every newly appended tall tree before testing the next one.
export function canopySpacing(trees, gap = 2.5) {
  const { add, hits } = plantingGrid()
  let next = 0
  return (x, z) => {
    while (next < trees.length) {
      const [a, b, , height] = trees[next++]
      if (height > 5) add([a, b, a, b], gap, (u, v) => (u - a) ** 2 + (v - b) ** 2 < gap * gap)
    }
    return hits(x, z)
  }
}

// Where a trunk may not stand: on a path or street, in water, on a car
// park or playing field, or inside a building. Each path keeps its full
// painted width plus a verge.
export function plantingMask(data) {
  const { add, hits } = plantingGrid()
  const { edge, exclude } = shapes(add)
  for (const [line, w] of data.paths)
    for (let i = 1; i < line.length; i++)
      edge(line[i - 1], line[i], w / 2 + 0.5)
  for (const [ring, kind, , holes] of data.areas)
    if (kind === 'water' || kind === 'lot' || kind === 'pitch' || kind === 'paved') exclude(ring, holes)
  for (const { p, holes } of data.buildings) exclude(p, holes)
  return hits
}

// What is under a foot, as the plan of the ground is painted: 'hard' on a
// walk, a street and its pavements, a car park or a paved court, 'water' on
// a pond or the lake, and 'lawn' everywhere else. `isStreet` tells a street
// from a walk by its kind.
export function groundCover(data, isStreet) {
  const hard = plantingGrid(), water = plantingGrid()
  const firm = shapes(hard.add), wet = shapes(water.add), { edge } = firm
  for (const [line, w, kind, , cover] of data.paths) {
    // A walk carried on a bridge's deck is not on the ground.
    if (cover === 'span') continue
    // A street has a pavement either side. A walk is painted a little wide.
    const half = isStreet(kind) ? (kind === 'service' ? w / 2 : w / 2 + 1.8) : w / 2 + .25
    for (let i = 1; i < line.length; i++) edge(line[i - 1], line[i], half)
  }
  for (const [ring, kind, , holes] of data.areas) {
    if (kind === 'lot' || kind === 'paved') firm.exclude(ring, holes)
    else if (kind === 'water') wet.exclude(ring, holes)
  }
  return (x, z) => (water.hits(x, z, 0) ? 'water' : hard.hits(x, z, 0) ? 'hard' : 'lawn')
}

// The two shapes a mask is made of: a line with a width, and a ring with
// holes in it. `add` files each under the cells it touches.
function shapes(add) {
  function edge([x, z], [X, Z], width = 0) {
    const dx = X - x,
      dz = Z - z,
      len = dx * dx + dz * dz || 1
    add(
      [Math.min(x, X), Math.min(z, Z), Math.max(x, X), Math.max(z, Z)],
      width + 1.5,
      (u, v, r) => {
        const t = Math.min(1, Math.max(0, ((u - x) * dx + (v - z) * dz) / len))
        return (u - x - t * dx) ** 2 + (v - z - t * dz) ** 2 < (width + r) ** 2
      },
    )
  }
  function exclude(ring, holes = []) {
    const contains = (p) => p.length > 12 ? plantingRing(p) : (x, z) => inside(p, x, z)
    const outer = contains(ring), inner = holes.map(contains)
    add(bounds(ring), 0, (x, z) => outer(x, z) && !inner.some((hit) => hit(x, z)))
    for (const p of [ring, ...holes])
      p.forEach((a, i) => edge(a, p[(i + 1) % p.length]))
  }
  return { edge, exclude }
}
