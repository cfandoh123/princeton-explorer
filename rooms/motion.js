import { advanceBuddy } from './buddies.js'
import { worldHour } from './clock.js'
import {
  ground,
  staticBlock,
  routes,
  cannonBase,
  indoorBlock,
  knownRoom,
  flightBlock,
} from './playfield.js'
import { cannonHeight } from './objects.js'
import { cruise } from '../src/momentum.js'
import { cartHalfLength, cartHalfWidth } from '../src/cartStops.js'
import {
  cartImpact,
  fallenAt,
  studentAt,
  recoveryTime,
  immunity,
} from '../src/together/movement.js'

export function initMotion() {
  return { students: {}, falls: {}, period: 1 }
}

const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)
const sameLevel = (a, b) => a.room === b.room && Math.abs(a.y - b.y) < 1.2
const boarded = (s, id) => s.carts.some((c) => c.driver === id || c.passenger === id)
const running = (s, id) => s.world.activities?.sprint?.id === id

// The route manifest is produced once from the simulator's tested paths.
// Clients already have the same paths, so no walker stream is required.
export function studentPosition(motion, id, now) {
  const person = routes[id]
  if(!person)return
  const record = motion.students[id]
  const period = record?.task?.period ?? motion.period
  const path = person.paths[period]
  return studentAt(person, path, path.moved, period, now, record)
}

function endTask(record, now) {
  const task = record.task
  const end = Math.min(now, task.until)
  if(!record.buddy)record.delay = (record.delay ?? 0) + Math.max(0, end - task.time)
  if (task.kind === 'fall') record.recovered = end
  delete record.task
}

export function advanceMotion(s, now) {
  const m = s.world.motion
  const hour = worldHour(s.world, now)
  const period = hour < 6 || hour >= 20 ? 3 : hour < 12 ? 0 : hour < 16 ? 1 : 2
  let changed = m.period !== period
  m.period = period
  for (const [id, hit] of Object.entries(m.falls)) {
    if (now < hit.time + recoveryTime) continue
    const player = s.players.find((p) => p.id === Number(id))
    if (player) player.recovered = hit.time + recoveryTime
    delete m.falls[id]
    changed = true
  }
  for (const record of Object.values(m.students)) {
    if(record.buddy && advanceBuddy(s,record,now))changed=true
    const task = record.task
    if (!task) continue
    if (task.until > now) {
      if (task.kind !== 'talk') continue
      const p = s.players.find((p) => p.id === task.owner && !p.until)
      if (p?.pose && !p.pose.room && p.pose.mode === 0 && distance(p.pose, task) < 7) continue
    }
    endTask(record, now)
    changed = true
  }
  return changed
}

export function talkTo(s, p, id, now) {
  const m = s.world.motion
  if (id === null) {
    const record = Object.values(m.students).find(
      (r) => r.task?.kind === 'talk' && r.task.owner === p.id,
    )
    if (!record) return false
    endTask(record, now)
    return true
  }
  const a = p.pose
  if (
    !Number.isInteger(id) ||
    !routes[id] ||
    !a ||
    a.mode === 1 ||
    a.room ||
    m.students[id]?.task ||
    Object.values(m.students).some((r) => r.task?.kind === 'talk' && r.task.owner === p.id)
  )
    return false
  const b = studentPosition(m, id, now)
  if (!b || distance(a, b) > 6.6 || Math.abs(a.y - ground(b.x, b.z)) >= 1.2) return false
  const record = (m.students[id] ??= {})
  record.task = {
    kind: 'talk',
    owner: p.id,
    x: b.x,
    z: b.z,
    period: m.period,
    time: now,
    until: now + 20000,
    yaw: Math.atan2(a.x - b.x, a.z - b.z),
  }
  return true
}

function obstructed(a, b) {
  const count = Math.ceil(distance(a, b) / 0.18)
  for (let i = 1; i <= count; i++)
    if (staticBlock(a.x + ((b.x - a.x) * i) / count, a.z + ((b.z - a.z) * i) / count)) return true
  return false
}

// Approach the station directly, or walk along the Mall before turning
// across the paving. Keep a deterministic return trip for late joiners.
export function reserveHelper(s, station, now, duration) {
  const m = s.world.motion
  let best
  for (const person of routes) {
    const id = person.id
    if (m.students[id]?.task || m.students[id]?.buddy) continue
    const a = studentPosition(m, id, now)
    if (!a) continue
    const b = typeof station === 'function' ? station(a.x, a.z) : station
    if (distance(a, b) > 60) continue
    for (const via of [b, { x: b.x, z: a.z }, { x: a.x, z: b.z }]) {
      const path = distance(a, via) + distance(via, b)
      if (path >= (best?.path ?? Infinity) || obstructed(a, via) || obstructed(via, b)) continue
      best = { person, via, b, path }
    }
  }
  if (!best) return null
  const {
    person: { id, name, size },
    via,
    b,
    path,
  } = best
  const travel = Math.max(50, Math.round(path * 500))
  const arriveAt = now + travel
  const record = (m.students[id] ??= {})
  record.task = {
    kind: 'help',
    period: m.period,
    x: b.x,
    z: b.z,
    via: { x: via.x, z: via.z },
    yaw: Math.atan2(...b.face),
    time: now,
    arriveAt,
    until: arriveAt + duration + travel,
  }
  return { id, name, size, arriveAt }
}

function impact(hit, bike, now) {
  let run = 0
  for (let d = 0.25; d <= (bike ? 1.8 : 3); d += 0.25) {
    const x = hit.x + hit.dx * d,
      z = hit.z + hit.dz * d
    if (staticBlock(x, z) || Math.abs(ground(x, z) - ground(hit.x, hit.z)) > 0.45) break
    run = d
  }
  return { ...hit, time: now, run: Math.max(0, run - 0.9) }
}

// Shared spawn links must not stack players. A close ring around the
// requested spot preserves doorway, cart and prompt reach. Never relocate
// a seat reservation or a rider standing on the cannon.
function arrival(s, p, pose, deck) {
  if (pose.sitting || pose.mode === 1 || deck != null) return pose
  const occupied = (at) =>
    s.players.some(
      (q) =>
        q !== p &&
        !q.until &&
        q.pose &&
        q.pose.mode !== 1 &&
        sameLevel(q.pose, at) &&
        distance(q.pose, at) < 0.58,
    )
  const blocked = (at) =>
    at.room
      ? indoorBlock(at.room, at.x, at.z)
      : staticBlock(at.x, at.z) || s.carts.some((c) => carDistance(at, c) < 0.22)
  if (!occupied(pose) && !blocked(pose)) return pose
  if (p.pose && !p.exiting && !pose.room && staticBlock(pose.x, pose.z)) return null
  for (const r of [0.65, 1.3, 1.95, 2.6]) {
    for (let n = 0; n < 12; n++) {
      const angle = pose.yaw + (n * Math.PI) / 6
      const at = { ...pose, x: pose.x + r * Math.cos(angle), z: pose.z + r * Math.sin(angle) }
      if (
        !blocked(at) &&
        !occupied(at) &&
        (pose.room || Math.abs(ground(at.x, at.z) - ground(pose.x, pose.z)) < 0.5)
      )
        return at
    }
  }
  return null
}

function carDistance(v, c) {
  const dx = v.x - c.x,
    dz = v.z - c.z
  const a = Math.cos(c.yaw),
    b = Math.sin(c.yaw)
  return Math.hypot(
    Math.max(0, Math.abs(dx * a + dz * b) - cartHalfWidth),
    Math.max(0, Math.abs(dx * b - dz * a) - cartHalfLength),
  )
}

function contacts(s, p, old, pose, now, car, travel, seconds) {
  const motion = s.world.motion
  const bike = !car && pose.mode === 2
  const fast = pose.mode === 2 && Math.abs(travel) > 6 * seconds
  const driver = { ...pose, frameTime: seconds }
  const hitList = []
  for (const q of s.players) {
    if (
      p.id === q.id ||
      q.until ||
      !q.pose ||
      q.pose.mode === 1 ||
      q.pose.sitting ||
      !sameLevel(pose, q.pose) ||
      motion.falls[q.id] ||
      boarded(s, q.id) ||
      running(s, q.id)
    )
      continue
    hitList.push({ target: q.pose, player: q })
  }
  if (!pose.room)
    for (const person of routes) {
      const id = person.id
      const data = motion.students[id]
      if (data?.task && data.task.kind !== 'talk') continue
      const target = studentPosition(motion, id, now)
      if (
        !target ||
        distance(target, pose) > 4 + Math.abs(travel) ||
        Math.abs(ground(target.x, target.z) - pose.y) >= 1.2
      )
        continue
      hitList.push({ target, id })
    }
  let changed = false
  for (const { target, id, player } of hitList) {
    const hit = fast && cartImpact(driver, travel, target.x, target.z, bike)
    if (hit) {
      const record = player ?? motion.students[id]
      if (now < (record?.recovered ?? -Infinity) + immunity || obstructed(pose, target)) continue
      const event = impact(hit, bike, now)
      if (player) {
        motion.falls[player.id] = event
        player.pose = { ...player.pose, mode: 0 }
      } else {
        const data = (motion.students[id] ??= {})
        if (data.task) endTask(data, now)
        data.task = { ...event, period: motion.period, kind: 'fall', until: now + recoveryTime }
      }
      changed = true
    } else if (!fast) {
      const radius = bike || target.mode === 2 ? 0.68 : 0.58
      const steps = Math.ceil(distance(old, pose) / 0.18)
      let prev = car ? carDistance(target, old) : distance(old, target)
      for (let i = 1; i <= steps; i++) {
        const v = {
          x: old.x + ((pose.x - old.x) * i) / steps,
          z: old.z + ((pose.z - old.z) * i) / steps,
          yaw: pose.yaw,
        }
        const next = car ? carDistance(target, v) : distance(v, target)
        if (next < (car ? 0.21 : radius) && next < prev) return { blocked: true }
        prev = next
      }
    }
  }
  return { changed }
}

function blocksCar(s, p, from, to, driving) {
  // A cart can be narrower than the travel between two bike samples.
  // Allow disembarking from inside an envelope, but never crossing one.
  const d = distance(from, to)
  const steps = Math.ceil(d / 0.18)
  const clearance = driving ? cartHalfWidth : to.mode === 2 ? 0.52 : 0.22
  return s.carts.some((c) => {
    if (c.driver === p.id || distance(c, to) > 4 + d) return false
    let gap = carDistance(from, c)
    for (let i = 1; i <= steps; i++) {
      const at = {
        x: from.x + ((to.x - from.x) * i) / steps,
        z: from.z + ((to.z - from.z) * i) / steps,
      }
      const next = carDistance(at, c)
      if (next < clearance && next < gap) return true
      gap = next
    }
    return false
  })
}

// Room interiors and flight are local coordinate spaces. Test the entire
// segment so a delayed sample cannot skip over a wall or a counter.
function crossesObstacle(a, b) {
  const flight = b.mode === 1
  const blocked = flight ? flightBlock : (at) => indoorBlock(b.room, at.x, at.z)
  if (blocked(a)) return blocked(b)
  const steps = Math.ceil(
    Math.max(distance(a, b), flight ? Math.abs(b.y - a.y) : 0) / (flight ? 0.35 : 0.12),
  )
  for (let i = 1; i <= steps; i++) {
    const t = i / steps
    if (blocked({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, y: a.y + (b.y - a.y) * t }))
      return true
  }
  return false
}

export function acceptMove(s, p, pose, now, jump = false) {
  const old = p.pose
  const motion = s.world.motion
  const driving = s.carts.some((c) => c.driver === p.id)
  const reject = () => ({ pose: null })
  const seat = s.world.objects.seats[p.id]
  if (
    pose.sitting &&
    (!seat || seat.room !== pose.room || distance(seat, pose) > 0.05 || pose.mode !== 0)
  )
    return reject()
  if (motion.falls[p.id] && fallenAt(motion.falls[p.id], now)) return reject()
  if (driving && (pose.mode !== 2 || pose.room || jump)) return reject()
  if (!pose.room && (Math.abs(pose.x) > 495 || pose.z > 561 || pose.z < -575)) return reject()
  if (pose.room && (!knownRoom(pose.room) || pose.mode !== 0 || Math.abs(pose.y) > 12))
    return reject()
  if (pose.mode === 1 && flightBlock(pose)) return reject()
  const deck = cannonHeight(s, pose, now)
  const base = ground(pose.x, pose.z)
  if (deck != null) pose = { ...pose, y: cannonBase + deck }
  if (!pose.room && !pose.sitting && pose.mode !== 1 && (pose.y < base - 2 || pose.y > base + 12))
    return reject()
  // Spawn, explicit travel and indoor transitions never sweep through
  // intermediate objects. Reject impossible ordinary travel instead of
  // treating a packet with an excessive delta as a fast vehicle impact.
  const d = old ? distance(old, pose) : 0
  // Both occupants may choose the same door on the same frame. Resolve
  // each exit like a spawn, including the 2.46m front/rear fallback.
  if (p.exiting && !jump && !pose.room && d > 3) return reject()
  const discontinuity = jump || !old || old.room !== pose.room || !!p.exiting
  const transition = discontinuity || old.mode !== pose.mode || old.sitting !== pose.sitting
  if (discontinuity) {
    const target = arrival(s, p, pose, deck)
    if (!target) return reject()
    delete p.exiting
    p.lastMove = now
    p.credit = 0.15
    return { pose: target, correct: target !== pose, jump: true }
  }
  const maxSpeed = pose.mode === 1 ? 64 : pose.mode === 2 ? 2 * cruise : 14.2
  const elapsed = Math.max(0, (now - (p.lastMove ?? now)) * 0.001)
  const budget = Math.min(0.6, (p.credit ?? 0.15) + elapsed)
  const stand = old.sitting && !pose.sitting
  if (d > (stand || pose.sitting ? 1.8 : Math.min(12, budget * maxSpeed + 0.03))) return reject()
  let timeUsed = d / maxSpeed
  if (pose.mode === 1 && old.mode === 1) {
    // Flight follows the ground, so limit changes in altitude, not elevation.
    const delta = Math.abs(pose.y - base - (old.y - ground(old.x, old.z)))
    if (delta > 45 * budget + 2 || crossesObstacle(old, pose)) return reject()
    timeUsed = Math.max(timeUsed, delta / 45)
  }
  if (pose.room && !stand && !pose.sitting && crossesObstacle(old, pose)) return reject()
  if (pose.mode !== 1 && !pose.room && !stand && !pose.sitting) {
    if (deck == null && !staticBlock(old.x, old.z) && obstructed(old, pose)) return reject()
    if (blocksCar(s, p, old, pose, driving)) return reject()
  }
  const travel = (pose.x - old.x) * Math.sin(pose.yaw) - (pose.z - old.z) * Math.cos(pose.yaw)
  if (!transition && pose.mode === 2 && Math.abs(travel) + 0.6 < d) return reject()
  const result =
    !transition && pose.mode !== 1 && d > 0.001
      ? contacts(s, p, old, pose, now, driving, travel, Math.max(0.045, elapsed))
      : {}
  if (result.blocked) return reject()
  p.lastMove = now
  p.credit = Math.min(0.2, Math.max(0, budget - timeUsed))
  return { pose, changed: !!result.changed, jump: transition }
}
