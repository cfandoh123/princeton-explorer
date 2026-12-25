import { DataTexture, LinearFilter, RedFormat } from 'three'
import { edgeDistances } from './surfacePixels'

// Planted ground is the only colour on the plan whose green exceeds both
// its red and its blue. Paving, asphalt and water all read as bare.
export function plantingCoverage(ctx) {
  const w = ctx.canvas.width
  const mask = ctx.getImageData(0, 0, w, w).data
  const coverage = new Uint8Array(w * w)
  for (let i = 0; i < mask.length; i += 4) {
    const green = mask[i + 1] - Math.max(mask[i], mask[i + 2]) - 4
    coverage[i >> 2] = Math.round(255 * Math.max(0, Math.min(1, green / 24)))
  }
  return coverage
}

// Signed distance to the nearest lawn edge, a metre either side. The ground
// shader uses it to draw that edge sharper than the painted plan can.
// Sample before the plan gets tree shadows.
export function plantingField(ctx) {
  const width = ctx.canvas.width
  const map = new DataTexture(edgeDistances(plantingCoverage(ctx), width, true, 1), width, width, RedFormat)
  map.flipY = true
  map.minFilter = map.magFilter = LinearFilter
  map.needsUpdate = true
  return map
}
