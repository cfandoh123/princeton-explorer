import { companion, follow, wait, dismiss, resumeBuddy } from '../src/buddy.js'
import { expand } from '../src/wayfinding/grid.js'
import { planner } from '../src/wayfinding/search.js'
import { staticBlock, ground } from './playfield.js'

let packed, graph
export function loadPaths(bytes) {
  packed = bytes
}
function routing() {
  if (!graph && packed) {
    const links = expand(new Uint8Array(packed))
    graph = { links, search: planner(links, null) }
  }
  return graph
}

function clear(a, b) {
  // Check every half-metre cell crossed, including short clips of
  // inside corners that evenly spaced samples can miss.
  const cuts = [0, 1]
  for (const axis of ['x', 'z']) {
    const lo = Math.min(a[axis], b[axis]),
      hi = Math.max(a[axis], b[axis])
    for (let edge = (Math.floor(lo * 2) + 1) / 2; edge < hi; edge += 0.5)
      cuts.push((edge - a[axis]) / (b[axis] - a[axis]))
  }
  cuts.sort((x, y) => x - y)
  if (staticBlock(b.x, b.z)) return false
  let y = ground(a.x, a.z)
  for (let i = 1; i < cuts.length; i++) {
    const t = (cuts[i - 1] + cuts[i]) / 2
    const x = a.x + (b.x - a.x) * t,
      z = a.z + (b.z - a.z) * t
    const h = ground(x, z)
    if (staticBlock(x, z) || Math.abs(h - y) > 0.32) return false
    y = h
  }
  return true
}

export function releaseBuddy(motion, owner, now) {
  const record = Object.values(motion.students).find((r) => r.buddy?.owner === owner)
  if (!record) return false
  dismiss(record.buddy, now)
  return true
}

export function recruit(s, p, id, at, now) {
  const m = s.world.motion
  const task = m.students[id]?.task
  if (
    !at ||
    m.students[id]?.buddy?.owner != null ||
    (task && (task.kind !== 'talk' || task.owner !== p.id)) ||
    !p.pose ||
    p.pose.room ||
    p.pose.mode !== 0 ||
    s.carts.some((c) => c.driver === p.id || c.passenger === p.id) ||
    Math.hypot(p.pose.x - at.x, p.pose.z - at.z) > 6.6 ||
    Math.abs(p.pose.y - ground(at.x, at.z)) > 1.2 ||
    !clear(at, p.pose)
  )
    return false
  releaseBuddy(m, p.id, now)
  const record = (m.students[id] ??= {})
  if (record.buddy) resumeBuddy(record.buddy, p.id, now)
  else {
    record.buddy = companion(p.id, at, now)
    if (task) record.buddy.start = task.time
  }
  record.buddy.goal = { x: p.pose.x, z: p.pose.z }
  return true
}

export function advanceBuddy(s, record, now) {
  const b = record.buddy
  if (record.task) return wait(b, now)
  const player = s.players.find((p) => p.id === b.owner)
  if (b.owner != null && (!player?.pose || player.until)) return wait(b, now)
  if (player && !player.pose.room) b.goal = { x: player.pose.x, z: player.pose.z }
  const goal = player ? b.goal : b.home
  if (!goal) return false
  const result = follow(b, goal, now, clear, routing)
  if (result === 'home') {
    record.delay = (record.delay ?? 0) + now - b.start
    delete record.buddy
  }
  return !!result
}
