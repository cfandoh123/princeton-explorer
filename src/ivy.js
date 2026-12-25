import { ivyTones } from './glazing'

// Where ivy grows, by the building's id in the map. Only where it is known
// to grow today: round the foot of Nassau Hall, where each graduating class
// planted its own, and up the north wall of Stanhope Hall. How high and how
// wide it climbs is an estimate, not a survey.
//   reach   how high a plant climbs, from and to, in metres
//   share   how much of a wall's length has a plant at its foot
//   faces   'north' for the north wall alone
export const ivied = {
  w27341267: { reach: [2.4, 7], share: 0.6 },
  w141233382: { reach: [5, 9.5], share: 0.9, faces: 'north' },
}

// A plant is one sheet against the wall, a finger's width out from it:
// behind the stone round each window and behind the glass, so that windows
// and doors show through it. The wall shader gives each sheet the outline of
// a climbing plant, widest at its foot, and frays it.
const out = 0.022
// The sheet starts this far below the wall's foot, where the ground may fall away.
const below = 0.4

function seeded(seed) {
  return () => (seed = (seed * 16807) % 2147483647) / 2147483647
}
function start(id, index) {
  let seed = 11 + index * 7919
  for (const ch of String(id)) seed = (seed * 131 + ch.charCodeAt(0)) % 2147483647
  return seeded(seed || 1)
}

// The plants on one wall, each as [middle, height, half-width] in metres:
// where its stem stands along the wall, how high it climbs and how far it
// spreads to each side.
export function ivyPlants(len, height, spec, rand) {
  const plants = []
  for (let u = 0.8 + rand() * 1.5; u < len - 0.8; u += 1.5 + rand() * 2.4) {
    // Draw all three numbers for every place, so that leaving one plant
    // out does not move the rest.
    const grows = rand() <= spec.share
    const [low, high] = spec.reach
    const tall = Math.min(height - 0.5, low + (high - low) * rand() ** 1.4)
    const spread = Math.min(u, len - u, 1.2 + rand() * 1.8)
    if (grows && tall > 1.2 && spread > 0.7) plants.push([u, tall, spread])
  }
  return plants
}

// Grow ivy on one wall of a building, if it is one of those that have it.
//   o   the building
//   w   the wall: its length, height and number, and whether it is cut by an archway
//   d   the wall's frame, to draw on
//   a   the east-west part of the direction the wall runs in
export function ivy(o, w, d, a) {
  const spec = ivied[o.id]
  if (!spec || w.opening || w.lift) return 0
  // A wall that runs west looks north: outer walls run clockwise, and north is -z.
  if (spec.faces === 'north' && a > -0.7) return 0
  const rand = start(o.id, w.index)
  const plants = ivyPlants(w.len, w.height, spec, rand)
  // One green to a wall: where two plants overlap they must look alike.
  const green = ivyTones[Math.floor(rand() * ivyTones.length)]
  for (const [u, tall, spread] of plants) d.plane(u - spread, -below, 2 * spread, tall + below, out, green, 1)
  return plants.length
}
