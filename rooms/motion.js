import { cruise } from '../src/momentum.js'

// The room checks what it can without a model of the campus. The protocol
// has already kept the position inside the survey. Here ordinary travel
// stays within the speed of its mode. Walls and water are the page's
// business: a room is private and its visitors are invited.
const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)
export const topSpeed = (mode) => (mode === 1 ? 64 : mode === 2 ? 2 * cruise : 14.2)

export function acceptMove(p, pose, now, jump = false) {
  const old = p.pose
  if (pose.sitting && pose.mode !== 0) return { pose: null }
  // A first position, a map jump and a doorway never count as travel.
  if (jump || !old || old.room !== pose.room) {
    p.lastMove = now
    p.credit = 0.15
    return { pose, jump: true }
  }
  const speed = topSpeed(pose.mode)
  const elapsed = Math.max(0, (now - (p.lastMove ?? now)) * 0.001)
  const budget = Math.min(0.6, (p.credit ?? 0.15) + elapsed)
  const d = distance(old, pose)
  const seated = old.sitting !== pose.sitting
  if (d > (seated ? 3 : Math.min(12, budget * speed + 0.03))) return { pose: null }
  p.lastMove = now
  p.credit = Math.min(0.2, Math.max(0, budget - d / speed))
  return { pose, jump: old.mode !== pose.mode || seated }
}
