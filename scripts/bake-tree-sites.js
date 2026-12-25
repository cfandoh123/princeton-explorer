import { scatterTrees } from '../src/treeInfill'

// Rebuild only when changing the background planting plan. Original desktop
// turf colors are a visual proxy for available lawn, not a tree survey.
export function bakeTreeSites(ctx, buildingAt) {
  if (ctx.canvas.width !== 4096) throw Error('Bake on full-size terrain')
  const green = ctx.getImageData(928, 770, 2370, 2310).data
  const bytes = new Uint8Array(4800 / 8)
  scatterTrees(
    () => {},
    (i, x, z) => {
      if (
        (x > -353 && x < -326 && z > -297 && z < -80) ||
        (x > 158 && x < 285 && z > -272 && z < -252) ||
        (x > 251 && x < 334 && z > -36 && z < -10) ||
        (x > -169 && x < -130 && z > -279 && z < -246) ||
        (z > 186 && z < 219 && x > -18 && x < 31) ||
        (z > -301 && z < -270 && x > 228 && x < 292) ||
        (x > -130 && x < -57 && z > 196 && z < 222) ||
        (x > -124 && x < -78 && z > -28 && z < -8) ||
        (x > 106 && x < 151 && z > 5 && z < 55) ||
        (x > 154 && x < 199 && z > -30 && z < 0) ||
        buildingAt(x, z) ||
        (Math.abs(x + 22) < 20 && z < 0 && z > -195) ||
        (z > 78 && z < 105 && x > -100 && x < 297) ||
        (z > 260 && x > -205 && x < 20)
      )
        return false
      const p = 4 * (Math.floor(1120 + x * 2.048) + 2370 * Math.floor(1278 + z * 2.048))
      if (!(green[p + 1] > green[p] + 9 && green[p + 1] > green[p + 2] + 12)) return false
      bytes[i >> 3] |= 1 << (i & 7)
      return true
    },
  )
  return bytes
}
