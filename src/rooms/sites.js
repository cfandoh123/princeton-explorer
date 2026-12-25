import { roomList } from './plans'

// How close to a wall a visitor on foot is offered the way in.
const reach = 7

// Distance from a point to the outline of a footprint, zero inside it.
export function gap(ring, x, z) {
  let best = Infinity, inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [ax, az] = ring[j], [bx, bz] = ring[i]
    if ((az > z) !== (bz > z) && x < ax + ((bx - ax) * (z - az)) / (bz - az)) inside = !inside
    const dx = bx - ax, dz = bz - az
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)))
    best = Math.min(best, Math.hypot(x - ax - t * dx, z - az - t * dz))
  }
  return inside ? 0 : best
}

// Join the interiors to the map: one site for each building that has any,
// with every footprint that carries the building's name.
export function catalogue(buildings) {
  const sites = new Map()
  for (const room of roomList) {
    let site = sites.get(room.at)
    if (!site) {
      const parts = buildings.filter((b) => b.campus && b.name === room.at)
      if (!parts.length) continue
      let l = Infinity, t = Infinity, r = -Infinity, d = -Infinity
      for (const part of parts) {
        part.p.forEach(([x, z]) => {
          l = Math.min(l, x)
          r = Math.max(r, x)
          t = Math.min(t, z)
          d = Math.max(d, z)
        })
      }
      site = { name: room.at, parts, rooms: [], bounds: [l, t, r, d] }
      sites.set(room.at, site)
    }
    site.rooms.push({ ...room, site })
  }
  return [...sites.values()]
}

// The building with interiors whose wall is nearest, if it is within reach.
export function doorway(sites, x, z, within = reach) {
  let best, distance = within
  for (const site of sites) {
    const [l, t, r, d] = site.bounds
    if (x < l - within || x > r + within || z < t - within || z > d + within) continue
    for (const part of site.parts) {
      const g = gap(part.p, x, z)
      if (g < distance) {
        distance = g
        best = site
      }
    }
  }
  return best
}

// Rooms matching what was typed, by the room's name or its building's.
export function search(rooms, text) {
  const words = text.toLowerCase().split(/\s+/).filter(Boolean)
  return rooms.filter((room) => words.every((word) => (room.title + ' ' + room.at).toLowerCase().includes(word)))
}
