import * as T from 'three'
import { figures, bodyPose } from './people'

// Project into the person's vertical plane. Measure the distance to
// separate lower and upper axes so the fade follows a bent or fallen body.
const body = {}
function axisDistance(y, z, pitch, lo, hi) {
  const c = Math.cos(pitch),
    s = Math.sin(pitch)
  const t = T.MathUtils.clamp(y * c + z * s, lo, hi)
  return (y - c * t) ** 2 + (z - s * t) ** 2
}

function eyeClearance(eye, { p, y, yaw, phase, fall, gait }) {
  const { size, X, Z } = p
  const x = (eye.x - X) / size,
    z = (eye.z - Z) / size
  const span = fall || p.pose || p.lean ? 2 : 0.52
  if (Math.abs(x) >= span || Math.abs(z) >= span || !Number.isFinite(eye.y)) return 1
  const { hip, lift, pitch, lean } = bodyPose(p, phase, fall, gait, body)
  const c = Math.cos(yaw),
    s = Math.sin(yaw)
  const side = x * c - z * s,
    forward = x * s + z * c
  const h = (eye.y - y) / size - hip - lift
  const legs = axisDistance(h, forward, pitch, -hip, 0)
  const torso = axisDistance(h, forward, pitch + lean, 0, 0.89)
  // At the normal .58 m walking separation the tallest person is fully
  // opaque. Only a closer camera (chase, flight or a fall) sees a fade.
  return T.MathUtils.smoothstep(side * side + Math.min(legs, torso), 0.31 ** 2, 0.52 ** 2)
}

export function walkerView(scene, capacity) {
  const crowd = figures(scene, capacity, false, true)
  const distant = figures(scene, capacity, true)
  const poses = Array.from({ length: capacity }, () => ({ bounds: new T.Box3() }))
  let count = 0,
    dirty = true
  function begin() {
    dirty = true
    count = 0
  }
  function queue(p, y, yaw, phase, close, fall, gait) {
    const pose = poses[count++]
    pose.p = p
    pose.y = y
    pose.yaw = yaw
    pose.phase = phase
    pose.close = close
    pose.fall = fall
    pose.gait = gait
    // Conservative even for a swaying pack, raised palms and a fall.
    const moving = fall || p.pose
    const w = (moving ? 2.2 : 0.73) * p.size
    const top = Math.max((moving ? 2.6 : 2.05) * p.size, (p.pose?.hands ?? 0) + 0.24)
    pose.bounds.min.set(p.X - w, y - 0.3, p.Z - w)
    pose.bounds.max.set(p.X + w, y + top, p.Z + w)
  }
  // Resolve the final camera here, including a mirror or an indoor view.
  // The simulation owns all routes and contacts even when nobody is drawn.
  function draw(view, eye) {
    for (let i = 0; i < count; i++) {
      const pose = poses[i]
      const opacity = view && !view.intersectsBox(pose.bounds) ? 0 : eyeClearance(eye, pose)
      if (pose.opacity !== opacity) dirty = true
      pose.opacity = opacity
    }
    if (!dirty) return
    dirty = false
    crowd.begin()
    distant.begin()
    for (let i = 0; i < count; i++) {
      const pose = poses[i]
      if (!pose.opacity) continue
      const { p, y, yaw, phase, close, fall, gait, opacity } = pose
      // A map jump can move the eye before the next simulation tick.
      const group = p.distant && opacity === 1 ? distant : crowd
      group.draw(p, p.X, y, p.Z, yaw, phase, close, fall, gait, opacity)
    }
    crowd.finish()
    distant.finish()
  }
  return { begin, queue, draw }
}
