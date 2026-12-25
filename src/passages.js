import { buildingIndex, nearLine } from './geo'

// Half the clear width of an archway over a path of this width.
export const passageHalf = (width) => Math.max(1.5, width / 2 + .55)

// The part of a line between two distances along it.
function stretch(line, from, to) {
  const out = []
  let walked = 0
  for (let i = 1; i < line.length; i++) {
    const [x, z] = line[i - 1], [X, Z] = line[i], len = Math.hypot(X - x, Z - z)
    const a = Math.max(from, walked), b = Math.min(to, walked + len)
    if (len && a <= b) {
      const at = (s) => [x + (X - x) * (s - walked) / len, z + (Z - z) * (s - walked) / len]
      if (!out.length) out.push(at(a))
      out.push(at(b))
    }
    walked += len
  }
  return out
}

// Give each mapped archway to the buildings it runs through. Collision and
// the walls both read the same passage: the covered part of the path, as
// wide as the archway. An archway on the line between two halls belongs to
// both, so its full width counts, not only its centre. Headroom is measured
// from the highest ground in the passage, so a hall on a slope still lets a
// walker through, and the head stays under the eaves where the wall allows.
export function mapPassages(data, ground, own = () => undefined) {
  const lookup = buildingIndex(data.buildings)
  // The lookup leaves out ground already inside a passage, so find every
  // passage before giving any of them to a building.
  const found = []
  for (const [line, width, , , cover] of data.paths) {
    if (cover !== 'arch') continue
    const half = passageHalf(width), through = new Set()
    let high = -Infinity, first = Infinity, last = -Infinity, walked = 0
    for (let i = 1; i < line.length; i++) {
      const [x, z] = line[i - 1], [X, Z] = line[i], len = Math.hypot(X - x, Z - z)
      if (!len) continue
      const steps = Math.ceil(len / .25), nx = -(Z - z) / len * half * .8, nz = (X - x) / len * half * .8
      for (let k = 0; k <= steps; k++) {
        const px = x + (X - x) * k / steps, pz = z + (Z - z) * k / steps
        const sides = [lookup(px, pz), lookup(px + nx, pz + nz), lookup(px - nx, pz - nz)]
        // Out in the open the path may run beside a wall without opening it.
        if (!sides[0]) continue
        first = Math.min(first, walked + len * k / steps)
        last = Math.max(last, walked + len * k / steps)
        high = Math.max(high, ground(px, pz))
        for (const o of sides) if (o) through.add(o)
      }
      walked += len
    }
    if (!through.size) continue
    // A step past each wall, where the ground is often highest.
    const span = stretch(line, first - .3, last + .3)
    high = Math.max(high, ...[span[0], span.at(-1)].map(([x, z]) => ground(x, z)))
    for (const o of through) {
      const top = Math.max(high + 2.5, Math.min(high + 4.2, o.base + o.fabric.eave - .9))
      // Under a Gothic hall the head is a pointed arch, as high above the
      // springing as the wall over it allows.
      const room = Math.min(half * .62, o.base + o.fabric.eave - .5 - top)
      const crown = o.fabric.family === 'gothic' && room > .25 ? room : 0
      // A landmark gives the measure of its own archway.
      const arch = own(o)
      found.push([o, arch
        ? { line, span, half: arch.half, top: high + arch.rise, crown: arch.crown }
        : { line, span, half, top, crown }])
    }
  }
  for (const [o, passage] of found) (o.passages ??= []).push(passage)
}

// The stretch of one wall that a passage opens, and the height of its head
// above the building's base. The wall starts at x, z and runs len along
// a, c. Whatever part of it stands in the passage is open, so an opening
// can turn a corner onto the next wall, and a wall that two halls share
// along an archway goes altogether.
export function opening(o, x, z, a, c, len) {
  if (!o.passages) return
  const n = Math.max(1, Math.ceil(len / .1))
  for (const { span, half, top, crown } of o.passages) {
    let from, to
    for (let i = 0; i <= n; i++) {
      const u = len * i / n
      if (nearLine(span, x + a * u, z + c * u, half)) {
        from ??= u
        to = u
      } else if (from !== undefined) break
    }
    if (to - from > .5 || (from === 0 && to === len)) return [from, to, top - o.base, crown]
  }
}
