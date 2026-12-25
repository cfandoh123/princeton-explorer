// Generate an offline connectivity mask using the real scene’s static
// collisions, including runtime tree, stair, furniture and rail contacts.
// BAKE_WAYS=1 VISUAL_ONLY=1 TIMING_ONLY=1 node scripts/realism.mjs paths
import { writeFile } from 'node:fs/promises'
import { campus, tile, neighbors, offsets } from '../src/wayfinding/grid.js'

// Pack runs of 3–130 identical bytes or verbatim blocks of 1–128.
// This lets older offline browsers read the same graph without streams.
export function compact(grid) {
  const out = []
  let last = 0
  function flush(end) {
    while (last < end) {
      const n = Math.min(128, end - last)
      out.push(n - 1, ...grid.subarray(last, last + n))
      last += n
    }
  }
  for (let i = 0; i < grid.length; ) {
    let j = i + 1
    while (j < grid.length && j - i < 130 && grid[j] === grid[i]) j++
    if (j - i >= 3) {
      flush(i)
      out.push(j - i + 125, grid[i])
      last = j
    }
    i = j
  }
  flush(grid.length)
  return Uint8Array.from(out)
}

export function sampleGrid(rows, { width, height }) {
  const pitch = 4 * (width - 1) + 1
  if (rows.length !== 3 * pitch * (4 * (height - 1) + 1)) throw Error('Incomplete clearance survey')
  const grid = new Uint8Array(width * height)
  const y = (i) => ((rows[i + 1] + (rows[i + 2] << 8)) << 16) >> 16
  function edge(i, stride) {
    let mask = rows[i],
      h = y(i)
    for (let s = 1; s <= 4 && mask; s++) {
      i += stride
      const next = y(i)
      // Require a reversible edge, even for drops allowed in one direction.
      if (Math.abs(next - h) > 240) return 0
      h = next
      mask &= rows[i]
    }
    return (mask & 1) | ((mask & 2) << 3)
  }
  for (let z = 0; z < height; z++)
    for (let x = 0; x < width; x++) {
      const i = 12 * (x + pitch * z)
      if (!rows[i]) continue
      const east = x + 1 < width,
        south = z + 1 < height
      grid[x + z * width] =
        (east ? edge(i, 3) : 0) |
        (east && south ? edge(i, 3 * (1 + pitch)) << 1 : 0) |
        (south ? edge(i, 3 * pitch) << 2 : 0) |
        (south && x ? edge(i, 3 * (pitch - 1)) << 3 : 0)
    }
  return grid
}

// Remove inaccessible basements, walled yards and the private terrace.
export function connect(links, area, origin) {
  const steps = offsets(area),
    queue = new Int32Array(links.length)
  for (const bike of [false, true]) {
    const mask = neighbors(links, area, bike),
      seen = new Uint8Array(links.length)
    queue[0] = origin
    seen[origin] = 1
    let end = 1
    for (let i = 0; i < end; i++) {
      const k = queue[i]
      for (let j = 0; j < 8; j++) {
        const t = k + steps[j]
        if (!seen[t] && mask[k] & (1 << j)) {
          seen[t] = 1
          queue[end++] = t
        }
      }
    }
    for (let i = 0; i < seen.length; i++) if (!seen[i]) links[i] &= bike ? 15 : 240
  }
}

export async function bakeWays(page, dir) {
  const height = 4 * (campus.height - 1) + 1
  const chunks = []
  for (let row = 0; row < height; row += 32) {
    const chunk = await page.evaluate(
      ({ row, area, lines }) => {
        const { ground, obstruction, buildingAt, wet } = window.qa
        const w = 4 * (area.width - 1) + 1
        const bytes = new Uint8Array(w * lines * 3)
        let i = 0
        for (let a = row; a < row + lines; a++)
          for (let c = 0; c < w; c++) {
            const x = c * 0.25 + area.x,
              z = a * 0.25 + area.z
            const y = Math.round(ground(x, z) * 1000)
            if (!Number.isFinite(y) || Math.abs(y) > 32767)
              throw Error('Height outside 16-bit range')
            const walk = !obstruction(buildingAt, wet, ground, x, z)
            const bike = walk && !obstruction(buildingAt, wet, ground, x, z, undefined, true)
            bytes[i++] = walk ? (bike ? 3 : 1) : 0
            bytes[i++] = y
            bytes[i++] = y >> 8
          }
        let s = ''
        for (let k = 0; k < bytes.length; k += 16000)
          s += String.fromCharCode(...bytes.subarray(k, k + 16000))
        return btoa(s)
      },
      { row, area: campus, lines: Math.min(32, height - row) },
    )
    chunks.push(Buffer.from(chunk, 'base64'))
  }
  const links = sampleGrid(Buffer.concat(chunks), campus)
  connect(links, campus, tile(-11, 103))
  if (links.filter(Boolean).length < 700000) throw Error('Incomplete campus network')
  // Leave regeneration in the comparison directory until reviewed.
  await writeFile(dir + '/links.bin', compact(links))
}
