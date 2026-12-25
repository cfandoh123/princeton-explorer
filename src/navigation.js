import { tyreRadius } from './motion'
import { survey } from './place'

// Visitors stay inside the surveyed ground, a few metres from its edge.
const outside = (x, z) =>
  x < survey.x0 + 6 || x > survey.x1 - 6 || z < survey.z0 + 6 || z > survey.z1 - 6

// The flight camera has a metre of clearance below its eye and a short
// margin overhead. Test this entire vertical interval against measured
// solids. The building index also needs the eye itself for thin roofs.
export function flightBlocked(buildingAt, wet, ground, x, z, eye) {
  return obstruction(buildingAt, wet, ground, x, z, eye - 1, false, false, undefined, eye + .37) ||
    buildingAt(x, z, eye) ||
    obstruction(buildingAt, wet, ground, x, z, eye + .25, false)
}

// Grounded queries reserve the rider's full height under covered walks.
// A wheel checks the actual ends of the bike, so don't expand its clearance
// by the full bike length a second time. Camera probes use absolute height.
// ignore names contact shapes to leave out, for a view that may pass
// through open ironwork a walker cannot.
export function obstruction(buildingAt, wet, ground, x, z, y, bike, wheel = false, buildingPad, ceiling, ignore) {
  const floor = ground(x, z)
  const height = y === undefined ? 0 : y - floor
  const bottom = y ?? floor
  const top = y === undefined ? floor + (wheel ? .74 : bike ? 2.1 : 1.86) : (ceiling ?? y + .12)
  const radius = wheel ? tyreRadius : bike ? .52 : .22
  // A walker fits any mapped path. A bicycle keeps a wider margin from walls.
  const clearance = buildingPad ?? (wheel || !bike ? radius : .6)
  return (
    outside(x, z) ||
    ground.solids?.hits(x, z, radius, bottom, top) ||
    ground.contacts?.hits(x, z, radius, bottom, top, ignore) ||
    (y === undefined && wet(x, z, wheel ? radius : bike ? 1.02 : .23)) ||
    (height < 1.05 && ground.railBlocked?.(x, z, radius)) ||
    buildingAt(x, z, y ?? top) ||
    (y === undefined &&
      (buildingAt(x + clearance, z, top) || buildingAt(x - clearance, z, top) ||
       buildingAt(x, z + clearance, top) || buildingAt(x, z - clearance, top)))
  )
}
