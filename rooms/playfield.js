// Derived by scripts/bake-room-motion.mjs. The room never depends on a
// connected player's geometry detail or on a browser to answer collisions.
import field from './playfield.json' with { type: 'json' }

export const benchSpots = field.benches
export const cannonBase = field.y
export const cannonDrop = field.drop
export const routes = field.routes

function unpack(encoded, size) {
  const input = atob(encoded)
  const out = new Uint8Array(size)
  let pos = 0
  for (let i = 0; i < input.length; ) {
    let run = 0,
      scale = 1,
      n
    do {
      n = input.charCodeAt(i++)
      run += (n & 127) * scale
      scale *= 128
    } while (n > 127)
    out.fill(input.charCodeAt(i++), pos, pos + run)
    pos += run
  }
  if (pos !== size) throw Error('Incomplete collision survey')
  return out
}

const mask = unpack(field.mask, (2000 * 2304) / 8)
const heights = unpack(field.heights, 501 * 577)
export function staticBlock(x, z) {
  if (Math.abs(x) > 495 || z < -575 || z > 561) return true
  const bit = Math.floor((z + 576) * 2) * 2000 + Math.floor((x + 500) * 2)
  return !!(mask[bit >> 3] & (1 << (bit & 7)))
}

export function ground(x, z) {
  const u = Math.min(499.99, Math.max(0, (x + 500) * 0.5))
  const v = Math.min(575.99, Math.max(0, (z + 576) * 0.5))
  const k = Math.floor(v) * 501 + Math.floor(u)
  const a = u % 1,
    b = v % 1
  return (
    ((heights[k] * (1 - a) + heights[k + 1] * a) * (1 - b) +
      (heights[k + 501] * (1 - a) + heights[k + 502] * a) * b -
      128) /
    3
  )
}

// Multiple footprints use the same interior. Decode each layout only once.
const layouts = field.layouts.map((bytes) => unpack(bytes, (256 * 256) / 8))
const interiors = new Map(Object.entries(field.interiors))
export function knownRoom(key) {
  return interiors.has(key)
}
export function indoorBlock(key, x, z) {
  const grid = layouts[interiors.get(key)]
  if (!grid || x < -32 || x >= 32 || z < -32 || z >= 32) return true
  const bit = Math.floor((z + 32) * 4) * 256 + Math.floor((x + 32) * 4)
  return !!(grid[bit >> 3] & (1 << (bit & 7)))
}

// Minimum roof height across one square metre. Leave a margin for the
// smoothed terrain and for roof edges, where the browser has finer detail.
const roofs = unpack(field.roofs, 1000 * 1152)
export function flightBlock({ x, y, z }) {
  const altitude = y - ground(x, z)
  if (altitude < -1 || altitude > 195) return true
  const roof = roofs[Math.floor(z + 576) * 1000 + Math.floor(x + 500)]
  return roof > 2 && altitude < roof - 1
}
