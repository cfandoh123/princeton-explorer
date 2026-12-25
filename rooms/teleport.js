import { packPose } from '../src/together/protocol.js'

// A map pin is only an identity. Resolve it against the room's latest
// position for that visitor: a step behind them, on foot, facing the same
// way. The arriving page settles onto clear ground and reports where it stands.
export function teammateLanding(p, target) {
  if (!target?.pose || target.until || p === target || !p.pose || p.pose.sitting) return
  const { room, x, y, z, yaw } = target.pose
  const back = room ? 0.8 : 1.6
  return packPose({
    room,
    mode: 0,
    x: x - back * Math.sin(yaw),
    z: z + back * Math.cos(yaw),
    y,
    yaw,
    pitch: -0.12,
  })
}
