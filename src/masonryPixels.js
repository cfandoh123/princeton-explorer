// Pictures of laid stone, brick, slate and paving, made once when the game
// starts. Each repeats without a seam and is plain pixels, so it can be made
// and tested without a graphics card.
//
// A pixel holds four things about the spot it covers:
//   R  the tone of its stone, 128 being the wall's own colour
//   G  its warmth, from blue-grey (0) through neutral (128) to buff and rust
//   B  how much of it is mortar, or on a roof the shadow under the slate above
//   A  how far it stands out, 255 being the layer's `depth` in metres

// Sizes are in metres. Each wall finish in src/glazing.js reads one layer.
export const laid = {
  // Rock-faced blocks in courses of uneven height: the argillite of the
  // Gothic dormitories. Sizes are estimates from photographs, not measured.
  rubble: { layer: 0, width: 8.4, height: 8.4, depth: 0.03 },
  // Smooth dressed stone with fine joints: limestone trim, marble, granite.
  ashlar: { layer: 1, width: 7.36, height: 6.08, depth: 0.008 },
  // Brick with a course of headers every sixth course.
  brick: { layer: 2, width: 5.064, height: 4.272, depth: 0.008 },
  // Thick roofing slates of random width. Down the picture is down the roof.
  // Drawn larger than life (0.28 m showing, not 0.2) so that the courses
  // still read from across a courtyard.
  slate: { layer: 3, width: 9.6, height: 8.96, depth: 0.016 },
  // Bluestone flags on the walks, in courses of a few widths.
  flags: { layer: 4, width: 9.6, height: 9.6, depth: 0.014 },
}
export const layerCount = Object.keys(laid).length

const clamp = (x, low = 0, high = 1) => Math.max(low, Math.min(high, x))
const smooth = (x) => {
  const t = clamp(x)
  return t * t * (3 - 2 * t)
}

// How much of a pixel `size` wide, centred `at`, lies between `from` and `to`.
// A joint thinner than a pixel then takes its true share of it, so the
// pictures hold the same amount of mortar at any size.
const covered = (at, from, to, size) =>
  clamp((Math.min(at + size / 2, to) - Math.max(at - size / 2, from)) / size)

function seeded(seed) {
  return () => (seed = (seed * 16807) % 2147483647) / 2147483647
}

// How each layer is laid and what its units look like.
//   rises     course heights to draw from
//   run       length of the next unit in a course
//   start     where the first unit of a course begins
//   shortest  no unit is cut shorter than this
//   joint     half the width of a joint
//   bevel     how far in from the joint the face reaches its full height
//   colour    tone and warmth of one unit, each from -1 to 1
//   stand     how far one unit stands out, and how much it leans
//   rough     how uneven a face is
//   speckle   how much the tone varies within one unit
const craft = {
  rubble: {
    rises: [0.18, 0.21, 0.24, 0.27, 0.3, 0.34],
    run: (row, rise, rand) => rise * (1.15 + 2.3 * rand()),
    start: (row, rand) => rand(),
    shortest: 0.17,
    joint: 0.0075,
    bevel: 0.032,
    colour(rand, spread) {
      const pick = rand()
      // Mostly the wall's own grey-brown, lighter or darker.
      if (pick < 0.56) return { tone: 0.8 * spread(), warmth: 0.3 * spread() }
      if (pick < 0.75) return { tone: 0.1 + 0.5 * spread(), warmth: -0.55 - 0.45 * rand() }
      if (pick < 0.93) return { tone: 0.25 + 0.5 * spread(), warmth: 0.5 + 0.5 * rand() }
      return { tone: -0.35 + 0.3 * spread(), warmth: 1 }
    },
    stand: (rand, spread) => ({ level: 0.45 + 0.3 * rand(), dome: 0.25, lean: 0.34 * spread(), tip: 0.34 * spread() }),
    rough: 0.2,
    speckle: 0.16,
  },
  ashlar: {
    rises: [0.38],
    run: () => 0.92,
    start: (row) => (row % 2) * 0.46,
    shortest: 0.3,
    joint: 0.003,
    bevel: 0.007,
    colour: (rand, spread) => ({ tone: 0.75 * spread(), warmth: 0.6 * spread() }),
    stand: (rand, spread) => ({ level: 0.72 + 0.1 * rand(), dome: 0, lean: 0.05 * spread(), tip: 0.05 * spread() }),
    rough: 0.1,
    speckle: 0.1,
  },
  brick: {
    rises: [0.089],
    run: (row) => (row % 6 === 5 ? 0.1055 : 0.211),
    start: (row) => (row % 6 === 5 ? 0.05275 : (row % 2) * 0.1055),
    shortest: 0.05,
    joint: 0.005,
    bevel: 0.004,
    colour(rand, spread) {
      // A few bricks from the hot end of the kiln are darker and cooler.
      if (rand() < 0.07) return { tone: -0.75 + 0.2 * spread(), warmth: -0.5 }
      return { tone: 0.06 + 0.7 * spread(), warmth: 0.7 * spread() }
    },
    stand: (rand, spread) => ({ level: 0.75 + 0.12 * rand(), dome: 0, lean: 0.06 * spread(), tip: 0.06 * spread() }),
    rough: 0.16,
    speckle: 0.2,
  },
  slate: {
    rises: [0.28],
    run: (row, rise, rand) => 0.26 + 0.26 * rand(),
    start: (row, rand) => rand(),
    shortest: 0.18,
    joint: 0.004,
    bevel: 0.006,
    // The shadow under the lower edge of the course above.
    lap: 0.018,
    colour(rand, spread) {
      // A few purple-brown slates among the grey.
      if (rand() < 0.14) return { tone: -0.1 + 0.5 * spread(), warmth: 0.6 + 0.4 * rand() }
      return { tone: 0.95 * spread(), warmth: -0.1 + 0.4 * spread() }
    },
    stand: (rand) => ({ level: 0.7 + 0.3 * rand(), dome: 0, lean: 0, tip: 0 }),
    rough: 0.07,
    speckle: 0.14,
  },
  flags: {
    rises: [0.45, 0.6, 0.6, 0.75, 0.9],
    run: (row, rise, rand) => 0.6 + 0.95 * rand(),
    start: (row, rand) => rand(),
    shortest: 0.4,
    joint: 0.006,
    bevel: 0.012,
    colour(rand, spread) {
      // Bluestone runs from blue-grey to buff, with the odd rusty flag.
      const pick = rand()
      if (pick < 0.68) return { tone: 0.8 * spread(), warmth: -0.15 - 0.6 * rand() }
      if (pick < 0.92) return { tone: 0.15 + 0.6 * spread(), warmth: 0.3 + 0.5 * rand() }
      return { tone: -0.2 + 0.4 * spread(), warmth: 1 }
    },
    stand: (rand, spread) => ({ level: 0.7 + 0.14 * rand(), dome: 0, lean: 0.1 * spread(), tip: 0.1 * spread() }),
    rough: 0.2,
    speckle: 0.2,
  },
}

// A small square of unevenness that repeats, from -1 to 1. `bands` gives
// the size of each layer of it in pixels, and that layer's share.
const fineSize = 256
function fine(rand, bands) {
  const out = new Float32Array(fineSize * fineSize)
  for (const [cell, weight] of bands) {
    const n = fineSize / cell
    const lattice = Float32Array.from({ length: n * n }, () => 2 * rand() - 1)
    for (let j = 0; j < fineSize; j++) {
      const v = j / cell, v0 = Math.floor(v), b = smooth(v - v0)
      for (let i = 0; i < fineSize; i++) {
        const u = i / cell, u0 = Math.floor(u), a = smooth(u - u0)
        const at = (du, dv) => lattice[((u0 + du) % n) + ((v0 + dv) % n) * n]
        out[i + j * fineSize] += weight *
          ((at(0, 0) * (1 - a) + at(1, 0) * a) * (1 - b) + (at(0, 1) * (1 - a) + at(1, 1) * a) * b)
      }
    }
  }
  return out
}

// Courses from the top of the picture to the bottom, each a row of units.
// The last unit of a course ends where its first began, one picture further
// on, so the picture repeats.
export function lay(name, rand = seeded(7 + laid[name].layer)) {
  const spec = laid[name], make = craft[name]
  const spread = () => (rand() + rand() + rand()) / 1.5 - 1
  const least = Math.min(...make.rises)
  const uneven = make.run.length > 1
  const rows = []
  let above = []
  for (let y = 0, index = 0; y < spec.height - 1e-9; index++) {
    let rise = make.rises[Math.floor(rand() * make.rises.length)]
    const left = spec.height - y
    if (left < 1.75 * least) rise = left
    else if (left - rise < 0.75 * least) rise = left / 2
    const start = make.start(index, rand)
    const joints = [start]
    for (let x = start; ; ) {
      let run = make.run(index, rise, rand)
      if (start + spec.width - x - run < make.shortest) break
      joints.push((x += run))
    }
    // Keep upright joints from lining up with those of the course above.
    if (uneven)
      for (let k = 0; k < joints.length; k++)
        for (const other of above) {
          const gap = ((joints[k] - other) % spec.width + 1.5 * spec.width) % spec.width - 0.5 * spec.width
          if (Math.abs(gap) < 0.05) joints[k] += gap < 0 ? -0.07 - gap : 0.07 - gap
        }
    joints.sort((a, b) => a - b)
    const units = joints.map((x0, k) => ({
      x0,
      x1: k + 1 < joints.length ? joints[k + 1] : joints[0] + spec.width,
      ...make.colour(rand, spread),
      ...make.stand(rand, spread),
    }))
    rows.push({ y0: y, y1: y + rise, units })
    above = joints
    y += rise
  }
  return rows
}

function paint(out, size, name, rows, flecks, bumps) {
  const spec = laid[name], make = craft[name]
  const sx = size / spec.width, sy = size / spec.height
  const wide = 1 / sx, tall = 1 / sy
  const wrap = (i) => ((i % size) + size) % size
  const mask = fineSize - 1
  for (const row of rows) {
    const j0 = Math.ceil(row.y0 * sy - 0.5), j1 = Math.ceil(row.y1 * sy - 0.5)
    const rise = row.y1 - row.y0
    for (const unit of row.units) {
      const i0 = Math.ceil(unit.x0 * sx - 0.5), i1 = Math.ceil(unit.x1 * sx - 0.5)
      const run = unit.x1 - unit.x0
      for (let j = j0; j < j1; j++) {
        const y = (j + 0.5) / sy
        const dy = Math.min(y - row.y0, row.y1 - y)
        const v = (y - row.y0) / rise
        const line = wrap(j) * size
        for (let i = i0; i < i1; i++) {
          const x = (i + 0.5) / sx
          const dx = Math.min(x - unit.x0, unit.x1 - x)
          const u = (x - unit.x0) / run
          const bump = bumps[(i & mask) + ((j & mask) << 8)]
          const fleck = flecks[(i & mask) + ((j & mask) << 8)]
          let mortar, height
          if (make.lap) {
            // A slate is thickest at its lower edge and lies on the course below.
            mortar = 1 - (1 - covered(y - row.y0, 0, make.lap, tall)) * (1 - covered(dx, -make.joint, make.joint, wide))
            height = smooth((dx - make.joint) / make.bevel) * (unit.level * (0.3 + 0.7 * v) + make.rough * bump)
          } else {
            const edge = Math.min(dx, dy)
            mortar = 1 - (1 - covered(dy, -make.joint, make.joint, tall)) * (1 - covered(dx, -make.joint, make.joint, wide))
            const a = 2 * u - 1, b = 2 * v - 1
            height = smooth((edge - make.joint) / make.bevel) *
              (unit.level + unit.dome * (1 - a * a - b * b) + unit.lean * a + unit.tip * b + make.rough * bump)
          }
          const k = 4 * (line + wrap(i))
          out[k] = Math.round(128 + 127 * clamp(unit.tone + make.speckle * fleck, -1, 1))
          out[k + 1] = Math.round(128 + 127 * clamp(unit.warmth, -1, 1))
          out[k + 2] = Math.round(255 * mortar)
          out[k + 3] = Math.round(255 * clamp(height))
        }
      }
    }
  }
}

// All the layers, one after another, `size` pixels square each.
// `spare` leaves room after the last layer for that many more pictures.
export function masonryPixels(size = 1024, spare = 0) {
  const data = new Uint8Array(size * size * 4 * (layerCount + spare))
  // Tone may change from one pixel to the next. Height may not: seen from
  // an arm's length each pixel would show as a facet of its own.
  const flecks = fine(seeded(48271), [[2, 0.5], [8, 0.3], [32, 0.2]])
  const bumps = fine(seeded(1597), [[8, 0.55], [32, 0.45]])
  for (const name of Object.keys(laid)) {
    const from = laid[name].layer * size * size * 4
    paint(data.subarray(from, from + size * size * 4), size, name, lay(name), flecks, bumps)
  }
  return data
}
