import * as T from 'three'
import { isWindow } from './glazing'
import { batchCorners, complete } from './loadSlices'

// Non-indexed, flat-shaded triangles. Compute one face normal and write it
// three times without allocating a campus-sized floating point scratch buffer.
function faceNormals(p, curved) {
  const out = new Int16Array(p.length)
  for (let i = 0; i < p.length; i += 9) {
    const ux = p[i + 3] - p[i],
      uy = p[i + 4] - p[i + 1],
      uz = p[i + 5] - p[i + 2]
    const vx = p[i + 6] - p[i],
      vy = p[i + 7] - p[i + 1],
      vz = p[i + 8] - p[i + 2]
    const x = uy * vz - uz * vy,
      y = uz * vx - ux * vz,
      z = ux * vy - uy * vx
    const scale = 32767 / (Math.sqrt(x * x + y * y + z * z) || 1)
    out[i] = out[i + 3] = out[i + 6] = Math.round(scale * x)
    out[i + 1] = out[i + 4] = out[i + 7] = Math.round(scale * y)
    out[i + 2] = out[i + 5] = out[i + 8] = Math.round(scale * z)
  }
  // Only weld positions within an explicitly curved part. In particular
  // do not share a statue's normals with the plinth or the rest of its tile.
  for (const [start, end] of curved ?? []) {
    const normals = new Map(),
      refs = []
    for (let i = 3 * start; i < 3 * end; i += 3) {
      // 17 bits per axis, relative to the part. Close the seam of a
      // spherical primitive without welding separate edges together.
      const key =
        (Math.round((p[i] - p[start * 3]) * 4096) * 131072 +
          Math.round((p[i + 1] - p[start * 3 + 1]) * 4096)) *
          131072 +
        Math.round((p[i + 2] - p[start * 3 + 2]) * 4096)
      let n = normals.get(key)
      if (!n) normals.set(key, (n = new T.Vector3()))
      n.x += out[i]
      n.y += out[i + 1]
      n.z += out[i + 2]
      refs.push(n)
    }
    for (const n of normals.values()) n.normalize().multiplyScalar(32767)
    for (let i = 0; i < refs.length; i++) {
      const s = 3 * (start + i),
        n = refs[i]
      out[s] = Math.round(n.x)
      out[s + 1] = Math.round(n.y)
      out[s + 2] = Math.round(n.z)
    }
  }
  return new T.BufferAttribute(out, 3, true)
}

// Finish a static batch once. The night light rasterizer still reads p and
// count. Preserve full position precision and drop spare builder capacity.
export function packBatch(batch, table) {
  const g = new T.BufferGeometry()
  const { count, c, lamps, trim, panes } = batch
  const n = count * 3
  const p = (batch.p = batch.p.slice(0, n))
  g.setAttribute('position', new T.BufferAttribute(p, 3))
  g.setAttribute('normal', faceNormals(p, batch.curved))
  if (table) {
    g.userData.trim = trim
    const lamp = new T.Float16BufferAttribute(count, 1)
    // Fill the final buffer directly. Authored bulbs and window values
    // take precedence even when they are surrounded by lit masonry.
    for (const [start, end, intensity] of batch.uplights ?? [])
      for (let i = start; i < end; i++) {
        const j = i * 3
        // Dark panes have no later lamp override. Don't turn the neutral
        // wash on their surround into the per-room lighting sentinel.
        const wash = intensity(p[j], p[j + 1], p[j + 2], c[j])
        if (wash <= -1 && isWindow(panes[i])) continue
        lamp.setX(i, wash)
      }
    for (const [i, length, glow] of lamps)
      lamp.array.fill(T.DataUtils.toHalfFloat(glow), i, i + length)
    g.setAttribute('finish', table.attribute(c, lamp.array))
    g.setAttribute('glazing', new T.BufferAttribute(panes.slice(0, count), 1))
  } else {
    // Half precision keeps highlights above white and the subtle gradients
    // in the dark storefronts that an 8-bit linear palette would lose.
    const color = new T.Float16BufferAttribute(n, 3)
    for (let i = 0; i < n; i++)
      color.array[i] =
        i >= 3 && c[i] === c[i - 3] ? color.array[i - 3] : T.DataUtils.toHalfFloat(c[i])
    g.setAttribute('color', color)
  }
  batch.c = batch.panes = batch.lamps = batch.uplights = null
  return g
}

// Adjacent triangles in the façade batches often form a single quad.
// Look back just one triangle, so there is no campus-sized hash table.
// Compare the actual packed values, including lighting, before sharing
// a corner. Offsets in trim, posts and the receiver pass stay unchanged.
export function shareCorners(g) {
  return complete(cornerBatches(g))
}

export function* cornerBatches(g) {
  const { position, normal, finish, glazing } = g.attributes
  const p = position.array,
    n = normal.array,
    f = finish.array
  const w = glazing.array,
    count = position.count
  const Index = count > 65535 ? Uint32Array : Uint16Array
  const indices = new Index(count)
  let kept = 0
  for (let first = 0; first < count; first += batchCorners) {
    if (first) yield
    const stop = Math.min(count, first + batchCorners)
    for (let start = first; start < stop; start += 3) {
      // Stop only between whole triangles. Keep the previous face available
      // for a quad that straddles a batch boundary.
      corner: for (let i = start; i < start + 3; i++) {
        const a = i * 3
        for (let j = Math.max(0, start - 3); j < start; j++) {
          const b = j * 3
          if (
            p[a] !== p[b] ||
            p[a + 1] !== p[b + 1] ||
            p[a + 2] !== p[b + 2] ||
            n[a] !== n[b] ||
            n[a + 1] !== n[b + 1] ||
            n[a + 2] !== n[b + 2] ||
            f[i] !== f[j] ||
            w[i] !== w[j]
          )
            continue
          indices[i] = indices[j]
          continue corner
        }
        indices[i] = kept++
      }
    }
  }
  // A batch of rounded furniture may have too few repeated vertices to
  // offset the extra index. Leave its original vertex arrays alone.
  if ((count - kept) * (19 + f.BYTES_PER_ELEMENT) <= indices.byteLength) return
  const remap = kept <= 65535 && count > 65535 ? new Uint16Array(indices) : indices
  // Walk a large district once, keeping the original floating-point
  // survey buffer intact for the light receiver and collision passes.
  const points = new Float32Array(3 * kept),
    normals = new Int16Array(3 * kept)
  const finishes = new f.constructor(kept),
    panes = new Uint8Array(kept)
  let next = 0
  for (let first = 0; first < count; first += 2 * batchCorners) {
    if (first || count >= batchCorners) yield
    const stop = Math.min(count, first + 2 * batchCorners)
    for (let i = first; i < stop; i++) {
      if (indices[i] !== next) continue
      const to = next * 3,
        from = i * 3
      points[to] = p[from]
      points[to + 1] = p[from + 1]
      points[to + 2] = p[from + 2]
      normals[to] = n[from]
      normals[to + 1] = n[from + 1]
      normals[to + 2] = n[from + 2]
      finishes[next] = f[i]
      panes[next++] = w[i]
    }
  }
  g.setIndex(new T.BufferAttribute(remap, 1))
  for (const [attribute, array] of [
    [position, points],
    [normal, normals],
    [finish, finishes],
    [glazing, panes],
  ]) {
    attribute.array = array
    attribute.count = kept
  }
}

// Use the existing cylinder vertices for an octagonal silhouette at range.
// Match the upper and lower caps separately from the vertical faces. This
// does not depend on a particular Three.js triangle or group ordering.
export function cylinderLOD(fine) {
  const coarse = new T.CylinderGeometry(1, 1, 1, 8)
  function key(geometry, index) {
    const { position, normal } = geometry.attributes
    return [
      Math.round(position.getX(index) * 10000),
      position.getY(index),
      Math.round(position.getZ(index) * 10000),
      normal.getY(index),
    ].join(',')
  }
  const corners = new Map()
  fine.index.array.forEach((v, i) => corners.set(key(fine, v), i))
  const simplified = Array.from(coarse.index.array, (v) => corners.get(key(coarse, v)))
  if (simplified.includes(undefined)) throw Error('Incompatible cylinder tessellation')
  return { count: fine.index.count, simplified }
}
