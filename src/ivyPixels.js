// A picture of ivy on a wall, made once when the game starts: a few
// thousand leaves laid one over another from the back to the front. It
// repeats without a seam and is plain pixels, like the pictures of stone.
//
// A pixel holds the same four things as theirs:
//   R  the tone of its leaf, 128 being the ivy's own colour
//   G  its warmth, from blue-green (0) through neutral (128) to yellow-green
//   B  how dark it is: all of it between the leaves, part of it under the
//      edge of a leaf that lies over it
//   A  how far it stands out, 255 being the layer's `depth` in metres

// Sizes are in metres. It follows the five layers of stone in the stack.
export const growth = {
  // English ivy: leaves of three to five lobes about 9 cm long, hanging
  // tip down. Sizes are typical ones, not measured on the campus.
  ivy: { layer: 5, width: 3.2, height: 3.2, depth: 0.03 },
}
const leavesPerSquareMetre = 480

function seeded(seed) {
  return () => (seed = (seed * 16807) % 2147483647) / 2147483647
}

// One leaf as three lobes. Each is an oval: where its centre lies along
// and across the leaf, its half-length and half-width, and how it leans, all
// as shares of the leaf's length. The stalk is at the top.
// Kept as plain numbers, six to a lobe: this runs for every pixel of every leaf.
const lobes = new Float64Array([
  [0, 0.14, 0.5, 0.27, 0],
  [-0.25, -0.13, 0.33, 0.21, 0.75],
  [0.25, -0.13, 0.33, 0.21, -0.75],
].flatMap(([x, y, long, wide, lean]) => [x, y, 1 / (long * long), 1 / (wide * wide), Math.cos(lean), Math.sin(lean)]))

// How far inside the leaf a point is: 1 at the middle of a lobe, 0 on the
// edge and below 0 outside. Lengths are shares of the leaf's length.
function within(p, q) {
  let best = -1
  for (let n = 0; n < lobes.length; n += 6) {
    const u = p - lobes[n], v = q - lobes[n + 1]
    const a = u * lobes[n + 4] - v * lobes[n + 5], b = u * lobes[n + 5] + v * lobes[n + 4]
    const inside = 1 - a * a * lobes[n + 3] - b * b * lobes[n + 2]
    if (inside > best) best = inside
  }
  return best
}

export function ivyPixels(size = 1024, out = new Uint8Array(size * size * 4), rand = seeded(9241)) {
  const { width, height } = growth.ivy
  const sx = size / width, sy = size / height
  const wrap = (i) => ((i % size) + size) % size
  // Bare of leaves: dark, and flat against the wall.
  for (let k = 0; k < out.length; k += 4) {
    out[k] = 70
    out[k + 1] = 128
    out[k + 2] = 255
    out[k + 3] = 0
  }
  const level = new Float32Array(size * size)
  const count = Math.round(leavesPerSquareMetre * width * height)
  for (let n = 0; n < count; n++) {
    const cx = rand() * width, cy = rand() * height
    const long = 0.07 + 0.05 * rand()
    // Most leaves hang tip down. Some turn well to one side.
    const turn = (rand() - 0.5) * (rand() < 0.25 ? 2.6 : 1.1)
    const c = Math.cos(turn), s = Math.sin(turn)
    // Later leaves lie over earlier ones.
    const stand = 0.18 + 0.5 * (n / count) + 0.14 * rand()
    const tilt = (rand() - 0.5) * 0.3
    const tone = (rand() - 0.5) * 1.1, warmth = (rand() - 0.5) * 0.9 + (rand() < 0.12 ? 0.5 : 0)
    // No part of a leaf lies further than this from where it is counted from.
    const reach = long * 0.66
    const i0 = Math.floor((cx - reach) * sx), i1 = Math.ceil((cx + reach) * sx)
    const j0 = Math.floor((cy - reach) * sy), j1 = Math.ceil((cy + reach) * sy)
    for (let j = j0; j <= j1; j++) {
      // Up the picture is up the wall, and a leaf is measured down from its stalk.
      const y = (cy - (j + 0.5) / sy) / long
      for (let i = i0; i <= i1; i++) {
        const x = ((i + 0.5) / sx - cx) / long
        // Across the leaf and down it.
        const p = x * c + y * s, q = -x * s + y * c
        const inside = within(p, q)
        if (inside <= 0) continue
        const at = wrap(j) * size + wrap(i), k = 4 * at
        // Domed, a little cupped along the midrib, and tipped one way.
        const rib = Math.max(0, 1 - Math.abs(p) / 0.035)
        const high = Math.min(1, stand + 0.2 * Math.sqrt(inside) + tilt * p - 0.05 * rib)
        level[at] = high
        // Paler along the midrib and the two side veins, darker at the edge.
        const vein = Math.max(rib, Math.max(0, 1 - Math.abs(Math.abs(p) - 0.42 * (0.2 - q)) / 0.03) * (q < 0.15 ? 1 : 0))
        const shade = tone + 0.3 * vein - 0.45 * (1 - Math.min(1, inside / 0.25))
        out[k] = Math.round(128 + 127 * Math.max(-1, Math.min(1, shade)))
        out[k + 1] = Math.round(128 + 127 * Math.max(-1, Math.min(1, warmth)))
        out[k + 2] = 0
        out[k + 3] = Math.round(255 * Math.max(0, high))
      }
    }
  }
  // A leaf shades whatever lies just below its lower edge: light falls from above.
  const drop = Math.max(1, Math.round(0.012 * sy))
  for (let j = 0; j < size; j++)
    for (let i = 0; i < size; i++) {
      const at = j * size + i, over = level[wrap(j + drop) * size + i] - level[at]
      if (over > 0.06) out[4 * at + 2] = Math.max(out[4 * at + 2], Math.round(255 * Math.min(1, 2.2 * over)))
    }
  return out
}
