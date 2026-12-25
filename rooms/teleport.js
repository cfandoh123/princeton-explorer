import { ground, staticBlock, indoorBlock } from './playfield.js'
import { cannonOnSpine } from './objects.js'
import { acceptMove } from './motion.js'
import { packPose } from '../src/together/protocol.js'

// A map pin is only an identity. Resolve it against the room's latest pose,
// including a passenger whose location follows the driver's seat.
export function teammateLanding(s, p, target, now) {
  if (!target?.pose || target.away || target.until || p === target || !p.pose) return
  if (
    s.world.motion.falls[p.id] ||
    s.world.objects.seats[p.id] ||
    p.pose.sitting ||
    s.carts.some((c) => c.driver === p.id || c.passenger === p.id)
  )
    return
  const { room, x, y, z, mode, yaw } = target.pose
  const blocked = room ? (x, z) => indoorBlock(room, x, z) : staticBlock
  // A flyer may be above a whole building. Search the surrounding public
  // ground instead of synthesizing a position on its roof.
  const radii = mode === 1 ? [0, 1, 2, 3, 5, 8, 12, 16, 22, 30, 40, 52] : [1.6, 1, 2.5, 3.5]
  for (const r of radii) {
    const count = r ? (r > 5 ? 32 : 12) : 1
    for (let i = 0; i < count; i++) {
      const theta = yaw + (Math.PI * 2 * i) / count
      const at = packPose({
        room,
        mode: 0,
        x: x - r * Math.sin(theta),
        z: z + r * Math.cos(theta),
        y: room ? y : 0,
        yaw: theta,
        pitch: -0.12,
      })
      if (!at || blocked(at.x, at.z) || cannonOnSpine(at) != null) continue
      // The server mask is quantized. Leave a little extra clearance so
      // the detailed browser geometry doesn't place a visitor inside a wall.
      if (
        blocked(at.x - 0.28, at.z) ||
        blocked(at.x + 0.28, at.z) ||
        blocked(at.x, at.z - 0.28) ||
        blocked(at.x, at.z + 0.28)
      )
        continue
      if (!room) {
        at.y = ground(at.x, at.z)
        if (mode !== 1 && Math.abs(at.y - ground(x, z)) > 0.55) continue
      }
      if (mode !== 1 && !target.pose.sitting && !clearApproach(blocked, target.pose, at)) continue
      const result = acceptMove(s, p, at, now, true)
      if (result.pose === at) return at
    }
  }
}

function clearApproach(blocked, from, to) {
  const n = Math.ceil(Math.hypot(from.x - to.x, from.z - to.z) / 0.15)
  for (let i = 1; i < n; i++) {
    if (blocked(from.x + ((to.x - from.x) * i) / n, from.z + ((to.z - from.z) * i) / n))
      return false
  }
  return true
}
