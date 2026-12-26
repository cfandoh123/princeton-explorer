import { createContacts } from './contacts'
import { inSurvey } from './place'

// A handrail stops this far short of each end of its flight, so a walk that
// turns off at the top or the foot is not fenced in.
const railInset = .25

// Use the same tread rectangles for rendering and wheel contact. Only
// nearby cells need checking, including for walkers on the far side of campus.
export function stepIndex() {
  const bins = new Map(),
    rails = new Map(),
    landings = []
  function flight(x, z, dx, dz, length, width, rail, { pave = true, centerRail = false } = {}) {
    landings.push({ x, z, dx, dz, length, width, pave })
    if (!rail) return
    const pad = width / 2 + 1
    const X = x + dx * length,
      Z = z + dz * length
    for (
      let i = Math.floor((Math.min(x, X) - pad) / 8);
      i <= Math.floor((Math.max(x, X) + pad) / 8);
      i++
    )
      for (
        let j = Math.floor((Math.min(z, Z) - pad) / 8);
        j <= Math.floor((Math.max(z, Z) + pad) / 8);
        j++
      ) {
        const k = key(i, j)
        if (!rails.has(k)) rails.set(k, [])
        rails.get(k).push({ x, z, dx, dz, length, offset: width / 2 - 0.065 })
        if (centerRail) rails.get(k).push({ x, z, dx, dz, length, offset: 0 })
      }
  }
  function blocked(x, z, pad) {
    const bin = rails.get(key(Math.floor(x / 8), Math.floor(z / 8)))
    if (!bin) return false
    for (const t of bin) {
      const a = x - t.x,
        b = z - t.z,
        along = a * t.dx + b * t.dz
      if (
        along >= railInset - pad &&
        along <= t.length - railInset + pad &&
        Math.abs(Math.abs(b * t.dx - a * t.dz) - t.offset) < pad + 0.03
      )
        return true
    }
    return false
  }
  function pave(c) {
    c.save()
    c.fillStyle = '#e1d1bb'
    for (const { x, z, dx, dz, length, width, pave } of landings) {
      if (!pave) continue
      c.save()
      c.translate(x, z)
      c.rotate(Math.atan2(dz, dx))
      c.fillRect(-1.12, -width / 2 - .12, length + 2.24, width + .24)
      c.restore()
    }
    c.restore()
  }
  const key = (i, j) => (i + 2048) * 4096 + j + 2048
  function add(x, y, z, w, h, d, color, angle = 0, slope = 0) {
    const c = Math.cos(angle),
      s = Math.sin(angle)
    const rx = (Math.abs(c) * w + Math.abs(s) * d) / 2,
      rz = (Math.abs(c) * d + Math.abs(s) * w) / 2
    const tread = { x, z, w: w / 2, d: d / 2, c, s, slope, top: y + h / 2 }
    for (let i = Math.floor((x - rx) / 8); i <= Math.floor((x + rx) / 8); i++)
      for (
        let j = Math.floor((z - rz) / 8);
        j <= Math.floor((z + rz) / 8);
        j++
      ) {
        const k = key(i, j)
        if (!bins.has(k)) bins.set(k, [])
        bins.get(k).push(tread)
      }
  }
  // Adjacent tread edges can differ by a few floating-point ulps.
  const seam = 1e-9
  function height(x, z, y) {
    const bin = bins.get(key(Math.floor(x / 8), Math.floor(z / 8)))
    if (bin)
      for (const t of bin) {
        const u = x - t.x,
          v = z - t.z
        if (
          Math.abs(u * t.c - v * t.s) <= t.w + seam &&
          Math.abs(u * t.s + v * t.c) <= t.d + seam
        )
          y = Math.max(y, t.top + t.slope * (u * t.c - v * t.s))
      }
    return y
  }
  return { add, height, flight, blocked, pave, landings, solids: createContacts(), decks: [] }
}

// Mapped stair centrelines have no reliable riser count. Use the survey
// to choose the uphill end, then fit the stonework to the visible triangles.
// A mapped stair may turn, and each straight run of it is a flight.
export function mappedStairs(b, data, survey, terrain) {
  const runs = []
  for (const [line, width, kind] of data.paths) {
    if (kind !== 'steps') continue
    let start = 0
    for (let i = 1; i < line.length; i++) {
      const [x, z] = line[start], [p, q] = line[i], next = line[i + 1]
      const turns = next && Math.abs(Math.atan2(
        (p - x) * (next[1] - q) - (q - z) * (next[0] - p),
        (p - x) * (next[0] - p) + (q - z) * (next[1] - q),
      )) > .2
      if (!next || turns) {
        runs.push({ from: line[start], to: line[i], width })
        start = i
      }
    }
  }
  // Flights that meet at a landing, as in a fan of steps before a door,
  // carry no rails: each would fence off the next.
  const close = ([x, z], [p, q]) => Math.hypot(x - p, z - q) < .4
  const meets = (part) => runs.some((other) => other !== part && [other.from, other.to].some(
    (end) => close(end, part.from) || close(end, part.to)))
  let flights = 0
  for (const part of runs) {
    const width = part.width
    let [x, z] = part.from,
      [X, Z] = part.to
    if (!inSurvey(x, z, 8) || !inSurvey(X, Z, 8)) continue
    const rise = survey(X, Z) - survey(x, z)
    if (Math.abs(rise) < 0.18) continue
    if (rise < 0) {
      ;[x, X] = [X, x]
      ;[z, Z] = [Z, z]
    }
    const length = Math.hypot(X - x, Z - z)
    if (length < .6) continue
    const dx = (X - x) / length,
      dz = (Z - z) / length
    const low = terrain(x, z),
      high = terrain(X, Z)
    if (high - low < 0.14) continue
    flights++
    const span = Math.max(1.6, width)
    const rails = high - low > 0.55 && length > 1.4 && !meets(part)
    const metal = '#2b2d2c'
    b.steps.flight(x, z, dx, dz, length, span, rails)
    const n = Math.max(
      2,
      Math.min(Math.floor(length / 0.32), Math.ceil((high - low) / 0.155)),
    )
    const run = length / n,
      angle = Math.atan2(-dz, dx)
    const at = (v, u = 0) => [x + v * dx - u * dz, z + v * dz + u * dx]
    function slab(start, end) {
      const run = end - start
      const [a, c] = at(start + run / 2)
      const levels = [terrain(...at(start)), terrain(a, c), terrain(...at(end))]
      // On a sharp bank the treads narrow until each riser can be climbed.
      if (run > 0.2 && Math.max(...levels) - Math.min(...levels) > 0.185) {
        slab(start, start + run / 2)
        slab(start + run / 2, end)
        return
      }
      const top = 0.025 + Math.max(...levels)
      const bottom =
        Math.min(
          ...[start, end].flatMap((v) =>
            [-span / 2, 0, span / 2].map((u) => terrain(...at(v, u))),
          ),
        ) - 0.11
      b.tread(a, (top + bottom) / 2, c, run + 0.004, top - bottom, span, '#b7b1a5', angle)
      const [p, q] = at(start + 0.036)
      b.box(p, top + 0.003, q, 0.065, 0.009, span - 0.06, '#8d887d', angle)
    }
    for (let i = 0; i < n; i++) slab(i * run, (i + 1) * run)
    if (rails) {
      for (const side of [-1, 1]) {
        const offset = side * (span / 2 - 0.065),
          railed = length - 2 * railInset,
          count = Math.ceil(railed / 1.55)
        let last
        for (let j = 0; j <= count; j++) {
          const v = railInset + (j * railed) / count,
            [a, c] = at(v, offset),
            y = terrain(a, c)
          const h = terrain(...at(v)) + 0.99
          b.cyl(a, (h + y) / 2 - 0.05, c, 0.026, h - y + 0.1, metal)
          if (last) {
            const [p, q] = at(v - railed / count / 2, offset)
            b.box(
              p,
              (h + last.h) / 2,
              q,
              Math.hypot(railed / count, h - last.h) + 0.03,
              0.056,
              0.056,
              metal,
              angle,
              Math.atan2(h - last.h, railed / count),
            )
          }
          last = { h }
        }
      }
    }
  }
  return flights
}

// A visitor on a deck can reach this far up to the deck around them: enough
// for the slope of it within a camera's length, and less than headroom.
const deckReach = 1
// Treads raise the walking surface above the terrain mesh beneath them. A
// deck, such as a footbridge, is a second surface above the ground, with a
// way through beneath it. It carries only someone who already stands at its
// height, which `level` gives: the height of the visitor's feet. With no
// level set, the surface is the ground under every deck.
export function walkingSurface(ground, steps) {
  const decks = steps.decks ?? []
  const low = (x, z) => steps.height(x, z, ground(x, z))
  const height = (x, z) => {
    let y = low(x, z)
    const level = height.level
    if (level === undefined) return y
    for (const deck of decks) {
      const top = deck.top(x, z)
      if (top !== undefined && top > y && top <= level + deckReach) y = top
    }
    return y
  }
  height.level = undefined
  height.low = low
  height.decks = decks
  height.railBlocked = steps.blocked
  height.solids = steps.solids
  return height
}
