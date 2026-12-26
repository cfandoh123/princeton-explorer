import { student, studentCount, schedule } from './students'
import { walkerView } from './walkerView'
import { buildingIndex } from './geo'
import { obstruction } from './navigation'
import { paceRoute, turnout } from './stroll'
import { complete } from './loadSlices'
import { place } from './place'

// Students keep to the central campus, from Nassau Street down to the
// colleges and east to the gymnasium: west, north, east, south.
const core = [-600, -520, 760, 520]
// Where a share of them heads in the morning, at lunch, in the afternoon
// and at night: the lecture halls by the Chapel, Frist, the playing
// fields between the stadium and Jadwin Gymnasium, and the colleges.
const hubs = [[-60, -290], [68, -79], [520, 170], [-150, 150]]

// Use straight stretches of footway so a walker never cuts across a bend.
export function walkingRoutes(data, ground, wet, at) {
  return complete(routeBatches(data, ground, wet, at))
}

export function* routeBatches(
  data,
  ground,
  wet,
  at = buildingIndex(data.buildings),
) {
  const routes = []
  const clear = (x, z) =>
    !obstruction(at, wet, ground, x, z) &&
    !ground.railBlocked?.(x, z, 0.31) &&
    !wet(x, z, 0.55)
  let checked = 0
  for (const [points, , kind, , cover] of data.paths) {
    // Not over a bridge's deck: students keep to the ground.
    if (kind !== 'footway' || cover === 'span') continue
    for (let i = 1; i < points.length; i++) {
      const [x, z] = points[i - 1],
        [X, Z] = points[i]
      const length = Math.hypot(X - x, Z - z)
      if (length < 13 || x < core[0] || x > core[2] || z < core[1] || z > core[3]) continue
      if (++checked % 8 === 0) yield
      const dx = (X - x) / length,
        dz = (Z - z) / length
      let y = ground(x, z),
        ok = true
      for (let t = 0; t <= length; t += 0.5) {
        const a = x + t * dx,
          c = z + t * dz,
          h = ground(a, c)
        if (
          Math.abs(h - y) > 0.17 ||
          !clear(a, c) ||
          !clear(a + dz * 0.45, c - dx * 0.45) ||
          !clear(a - dz * 0.45, c + dx * 0.45)
        ) {
          ok = false
          break
        }
        y = h
      }
      if (ok) routes.push({ x, z, dx, dz, length })
    }
  }
  return routes
}

// A fast bicycle that runs into someone knocks them over. Returns where
// they stood and the way they fall, or nothing when it misses.
export function bikeImpact(player, travel, x, z) {
  if (!travel || Math.abs(travel) <= 6 * player.frameTime) return null
  const a = Math.sin(player.yaw),
    b = Math.cos(player.yaw)
  const side = (x - player.x) * b + (z - player.z) * a
  const along = ((x - player.x) * a - (z - player.z) * b) * Math.sign(travel)
  if (Math.abs(side) > 0.54 || along > 1.16 || along < -1.16 - Math.abs(travel)) return null
  const angle =
    player.yaw + (travel < 0 ? Math.PI : 0) + Math.sign(travel) * (side < 0 ? -0.62 : 0.62)
  return { x, z, dx: Math.sin(angle), dz: -Math.cos(angle) }
}

// Move a small share of the population toward each hub on already
// checked footways. The first walker keeps the crossing by the start.
export function campusShifts(people, routes) {
  return hubs.map(([x, z]) => {
    const assigned = people.slice()
    const distance = (r) => Math.hypot(r.x + (r.dx * r.length) / 2 - x, r.z + (r.dz * r.length) / 2 - z)
    const candidates = routes.filter((r) => distance(r) < 110).sort((a, b) => distance(a) - distance(b))
    const slots = people
      .map((_, i) => i)
      .filter((i) => i && distance(people[i]) > 180)
      .sort((a, b) => distance(people[b]) - distance(people[a]))
    let moved = 0
    for (const route of candidates) {
      if (moved >= Math.floor(people.length / 8) || moved >= slots.length) break
      if (
        assigned.some(
          (r) =>
            Math.hypot(
              r.x - route.x + (r.dx * r.length - route.dx * route.length) / 2,
              r.z - route.z + (r.dz * r.length - route.dz * route.length) / 2,
            ) < 14,
        )
      )
        continue
      assigned[slots[moved++]] = route
    }
    return assigned
  })
}

export function walkers(
  scene,
  data,
  ground,
  wet,
  at = buildingIndex(data.buildings),
  routes = walkingRoutes(data, ground, wet, at),
) {
  let seed = 3621
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const people = [],
    pick = (a) => a[Math.floor(random() * a.length)]
  // The map lists paths in no useful order. Shuffle them, so the first
  // routes taken are spread over the whole campus.
  routes = routes.slice()
  for (let i = routes.length - 1; i > 0; i--) {
    const k = Math.floor(random() * (i + 1))
    ;[routes[i], routes[k]] = [routes[k], routes[i]]
  }
  // A short crossing in front of the landing spot gives new visitors
  // someone to meet.
  const { x: startX, z: startZ } = place.start
  routes.unshift({ x: startX - 3, z: startZ - 9, dx: 1, dz: 0, length: 6 })
  // More of them walk near the middle of the campus than at its edges.
  const [midX, midZ] = [-80, -190]
  for (const r of routes) {
    const a = r.x + (r.dx * r.length) / 2,
      c = r.z + (r.dz * r.length) / 2
    const apart = people.length && Math.hypot(a - midX, c - midZ) > 380 ? 70 : 35
    if (people.some((p) => Math.hypot(p.a - a, p.c - c) < apart)) continue
    people.push({
      ...student(people.length),
      ...r,
      a,
      c,
      phase: random() * 2,
      stride: {},
      speed: 1.04 + random() * 0.45,
      size: 0.89 + random() * 0.2,
      skin: pick([0x633928, 0x99583e, 0xbc7951, 0xe3a675, 0xf4c5a2]),
      hair: pick([0x261b18, 0x453125, 0xc79352, 0x161619, 0x948883]),
      shirt: pick([0xe77500, 0x447e89, 0x873858, 0xe4bb54, 0x5063a3, 0xeee5d1, 0x2b2b2e]),
      pants: pick([0x304461, 0x3e393c, 0x706653]),
      long: random() < 0.36,
      pack: random() < 0.65,
    })
    if (people.length === studentCount) break
  }
  const peopleView = walkerView(scene, people.length)
  const shifts = campusShifts(people, routes)
  let nearby = []
  const probes = new Set()
  // Students are on the ground, whatever deck the visitor may stand on.
  const below = ground.low ?? ground
  const walk = (time, eye, low, hour, player, button, travel = 0, vehicle = 'walk', floor = ground(player.x, player.z)) => {
    const shift = schedule(hour)
    const bike = vehicle === 'bike'
    const sameLevel = (x, z) => Math.abs(below(x, z) - floor) < 1.2
    ground.peopleBlocked = (x, z, mode, oldX = player.x, oldZ = player.z) => {
      if (mode === 2 && Math.abs(player.pedalSpeed) > 6) return false
      return nearby.some((p) => {
        const d = (x - p.X) ** 2 + (z - p.Z) ** 2
        const hit =
          !p.fall &&
          d < (mode === 2 ? 0.68 : 0.58) ** 2 &&
          d < (oldX - p.X) ** 2 + (oldZ - p.Z) ** 2 &&
          sameLevel(p.X, p.Z)
        if (hit) probes.add(p)
        return hit
      })
    }
    nearby = []
    const occupied = []
    let closest = 6.5,
      friend = null,
      active = false
    peopleView.begin()
    function render(p, X, Z, yaw, step, fall, gait) {
      const horizontal = Math.hypot(eye.x - X, eye.z - Z)
      if (horizontal > (low ? 48 : 98)) return
      const distance = Math.hypot(X - player.x, Z - player.z)
      if (distance < 16) nearby.push(p)
      if (distance < closest && sameLevel(X, Z)) {
        closest = distance
        p.hour = hour
        friend = p
      }
      if (distance < 22) active = true
      // Keep the same poses and colors. Only simplify the curves once
      // they are small on screen, including directly below a flight.
      const y = ground(X, Z)
      const range = Math.hypot(horizontal, (eye.y ?? y) - y - 1)
      p.distant = scene.userData.graphics !== 'maximum' && range > (p.distant ? 20 : 24)
      peopleView.queue(p, y, yaw, step * 4.6, range < 20, fall, gait)
    }
    for (const p of people) {
      let period = shift
      if (p.period !== undefined && p.period !== shift) {
        const next = shifts[shift][p.id]
        // Recover in place. Wait until both routes are out of sight
        // before changing destinations.
        if (
          p.fall ||
          (!p.offstage && Math.hypot(eye.x - p.X, eye.z - p.Z) < 100) ||
          Math.hypot(eye.x - next.x, eye.z - next.z) < 100 + next.length
        )
          period = p.period
      }
      const route = shifts[period][p.id]
      p.offstage = !turnout(p.id, period, route !== p)
      if (p.offstage) {
        p.period = period
        continue
      }
      const { x, z, dx, dz, length } = route
      if (p.fall && time >= p.fall.time + 4000) {
        p.delay = (p.delay || 0) + 4000
        p.fall = undefined
        p.recovered = time
      }
      const step = ((p.fall?.time ?? time) - (p.delay || 0)) * 0.001 * p.speed
      const { u, reverse, rotation, pace } = paceRoute(p, step, length, p.stride)
      let X = x + dx * u,
        Z = z + dz * u
      // Leave the path temporarily to pass a stationary or approaching
      // visitor, including one catching up from behind. Keep the same side.
      if (p.period !== period) p.offset = 0
      const pass = vehicle === 'walk' || (bike && Math.abs(player.pedalSpeed || 0) <= 6)
      const gap = bike ? 1.31 : 0.74
      if (!p.fall && pass && p.period === period) {
        const along = (player.x - X) * dx + (player.z - Z) * dz
        const side = (player.x - X) * dz - (player.z - Z) * dx
        const approaching = along * (reverse ? -1 : 1) > 0
        let goal = 0
        if (Math.abs(along) < 2 && Math.abs(side) < gap && (approaching || p.offset || probes.has(p)) && sameLevel(X, Z))
          goal = Math.sign(p.offset || -side || 1) * gap
        const stride = Math.min(0.12, (time - p.time) * 0.0016)
        const offset = p.offset + Math.max(-stride, Math.min(stride, goal - p.offset))
        if (offset || p.offset) {
          const a = X + dz * offset,
            c = Z - dx * offset
          if (
            !obstruction(at, wet, ground, a, c) &&
            !ground.railBlocked?.(a, c, 0.31) &&
            Math.abs(ground(a, c) - ground(X, Z)) < 0.18
          ) {
            p.offset = offset
            X = a
            Z = c
          } else p.offset = 0
        }
      } else if (!p.fall) p.offset = 0
      if (!p.fall && travel && bike && time - (p.recovered ?? -Infinity) > 1500) {
        const hit = bikeImpact(player, travel, X, Z)
        if (hit && sameLevel(X, Z) && !obstruction(at, wet, ground, (X + player.x) / 2, (Z + player.z) / 2)) {
          let run = 0
          for (let d = 0.25; d <= 1.8; d += 0.25) {
            const a = X + hit.dx * d,
              c = Z + hit.dz * d
            if (wet(a, c, 0.4) || obstruction(at, wet, ground, a, c) || Math.abs(ground(a, c) - ground(X, Z)) > 0.45)
              break
            run = d
          }
          p.fall = { ...hit, time, run: Math.max(0, run - 0.9) }
        }
      }
      let yaw = Math.atan2(dx, dz) + rotation
      let fall = 0
      let gait = pace
      if (p.fall) {
        const f = p.fall
        const age = time - f.time
        fall = Math.min(1, age / 680, Math.max(0, (3150 - age) / 600))
        const progress = Math.min(1, age / 680)
        const d = f.run * progress * (2 - progress) * Math.min(1, (4000 - age) / 850)
        X = f.x + f.dx * d
        Z = f.z + f.dz * d
        yaw = Math.atan2(-f.dx, -f.dz)
        if (fall < 1) active = true
      } else {
        // Pause route progress at a crossing instead of snapping past the
        // obstruction when it clears. Keep the encounter on the same floor.
        const distance = Math.hypot(X - player.x, Z - player.z)
        const yieldToPlayer =
          pass &&
          distance < (bike ? 1.24 : 0.65) &&
          distance < Math.hypot(p.X - player.x, p.Z - player.z) &&
          sameLevel(X, Z)
        if (p.period === period && (yieldToPlayer || occupied.some((q) => (q.X - X) ** 2 + (q.Z - Z) ** 2 < 0.6 ** 2))) {
          p.delay = (p.delay || 0) + time - p.time
          gait = 0
          X = p.X
          Z = p.Z
        } else if (p.period === period && time > p.time) {
          // A person can sidestep to let a visitor pass while waiting at
          // the end of a route. Animate feet even when forward pace is zero.
          const lateral = Math.abs((X - p.X) * dz - (Z - p.Z) * dx)
          gait = Math.min(1, Math.max(pace, (lateral * 1000) / ((time - p.time) * p.speed)))
        }
      }
      p.period = period
      p.time = time
      p.X = X
      p.Z = Z
      occupied.push(p)
      render(p, X, Z, yaw, step, fall, gait)
    }
    if (button.hidden === !!friend) button.hidden = !friend
    if (friend && button.textContent !== 'Talk to ' + friend.name + ' · T')
      button.textContent = 'Talk to ' + friend.name + ' · T'
    probes.clear()
    return { friend, active }
  }
  // While the students move, the ground is the ground under every deck.
  const tick = (...step) => {
    const level = ground.level
    ground.level = undefined
    try {
      return walk(...step)
    } finally {
      ground.level = level
    }
  }
  // Where a student is on campus now.
  tick.where = (id) => {
    const p = people[id]
    if (p && !p.offstage && p.X !== undefined) return { x: p.X, z: p.Z }
  }
  tick.count = people.length
  tick.draw = peopleView.draw
  return tick
}
