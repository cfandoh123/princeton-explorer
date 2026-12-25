import { inSurvey } from './place'
import { plantingRing } from './planting'

// Lamp posts beside the University's walks. Where they stand is worked out
// from the mapped footways, not surveyed: a post every so often along each
// walk, on alternate sides, and never two close together.

// Lanterns hang this far apart along a walk, and no two posts anywhere
// stand closer than `apart`. Both are estimates of how the campus is lit.
export const lampSpacing = 34
export const lampApart = 24
const walks = new Set(['footway', 'path', 'cycleway'])

// Where the posts stand, as [x, z] pairs.
//   paths      the mapped ways: [points, width, kind, name, cover]
//   onGrounds  whether a point lies within the University's grounds
//   blocked    whether a post may not stand at a point: on paving, in
//              water, inside a building
export function lampSites(paths, onGrounds, blocked, spacing = lampSpacing, apart = lampApart) {
  const sites = [], cells = new Map()
  const cell = (v) => Math.floor(v / apart)
  const key = (i, j) => i + ',' + j
  function crowded(x, z) {
    for (let i = cell(x) - 1; i <= cell(x) + 1; i++)
      for (let j = cell(z) - 1; j <= cell(z) + 1; j++)
        for (const [u, v] of cells.get(key(i, j)) ?? [])
          if ((u - x) ** 2 + (v - z) ** 2 < apart * apart) return true
    return false
  }
  for (const [line, width, kind, , cover] of paths) {
    // Not along streets, nor inside an archway or on a bridge.
    if (!walks.has(kind) || cover) continue
    let run = spacing / 2, side = 1
    for (let i = 1; i < line.length; i++) {
      const [x1, z1] = line[i - 1], [x2, z2] = line[i]
      const length = Math.hypot(x2 - x1, z2 - z1)
      if (length < 1e-6) continue
      const ux = (x2 - x1) / length, uz = (z2 - z1) / length
      for (; run <= length; run += spacing) {
        // Clear of the walk's edge, on the side opposite the last post if it is free.
        for (const turn of [side, -side]) {
          const out = turn * (width / 2 + .7)
          const x = x1 + ux * run - uz * out, z = z1 + uz * run + ux * out
          if (!onGrounds(x, z) || blocked(x, z) || crowded(x, z)) continue
          sites.push([x, z])
          const k = key(cell(x), cell(z))
          if (!cells.has(k)) cells.set(k, [])
          cells.get(k).push([x, z])
          side = -turn
          break
        }
      }
      run -= length
    }
  }
  return sites
}

// The posts of this campus. `paved` is the planting mask: it says where
// paving, water, playing fields and buildings are.
export function campusLamps(data, paved) {
  const grounds = data.grounds.map(plantingRing)
  return lampSites(
    data.paths,
    (x, z) => inSurvey(x, z, 5) && grounds.some((within) => within(x, z)),
    (x, z) => paved(x, z, .1),
  )
}

// A black iron post with a lantern on top, a little over head height. The
// lantern's colour marks it as a lamp, so it glows after dark and throws a
// pool of light on the ground around it.
export const lanternHeight = 3.47
const iron = '#23272b', lantern = '#fff3d4'
export function lampPost(b, x, y, z) {
  b.cyl(x, y + .3, z, .1, .6, iron)
  b.cyl(x, y + 1.9, z, .05, 2.6, iron)
  b.box(x, y + 3.23, z, .32, .06, .32, iron)
  b.cyl(x, y + lanternHeight, z, .14, .42, lantern)
  b.box(x, y + 3.71, z, .4, .06, .4, iron)
  b.box(x, y + 3.8, z, .22, .12, .22, iron)
  b.cyl(x, y + 3.93, z, .03, .14, iron)
}
