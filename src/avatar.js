import { tigerParts, fur, paw } from './tiger'
import { bicycle } from './bike'
import { recoverReach, sweptCamera } from './lens'
import * as T from 'three'
import { scarfTail } from './scarf'
export function avatars(cam, scene, bike = new T.Scene()) {
  const tiger = new T.Group()
  scene.add(tiger)
  const arm = new T.Vector3()
  const reach = Math.hypot(5, 1.15)
  const soft = new T.SphereGeometry(1, 18, 12),
    box = new T.BoxGeometry(),
    stick = new T.CylinderGeometry(1, 1, 1, 10)
  function part(parent, g, c, x, y, z, w, h, d, rz = 0, rx = 0) {
    let o = new T.Mesh(g, new T.MeshLambertMaterial({ color: c }))
    o.position.set(x, y, z)
    o.scale.set(w, h, d)
    o.rotation.set(rx, 0, rz)
    parent.add(o)
    return o
  }
  const model = tigerParts()
  const tail = model.gliding(tiger)
  for (const s of [-1, 1]) {
    part(tiger, soft, fur, 0.506*s, 0.026, 0, 0.348, 0.128, 0.159, s*0.144)
    part(tiger, soft, paw, 0.807*s, 0.074, 0, 0.128, 0.096, 0.131, s*0.144)
    part(tiger, soft, paw, 0.275*s, -0.219, 0.357, 0.117, 0.114, 0.213)
  }
  part(tiger, soft, 0x1b1b1e, 0, 0.12, -0.15, 0.495, 0.139, 0.548)
  part(tiger, soft, 0xf58025, 0, 0.137, -0.15, 0.498, 0.025, 0.551)
  part(tiger, soft, 0x1b1b1e, -0.21, 0.13, 0.3, 0.134, 0.095, 0.12)
  const scarf = scarfTail(tiger, 0.78, 0.226, 0x1b1b1e)
  scarf.position.set(-0.21, 0.13, 0.3)
  scarf.rotation.set(0.075, -0.48, -0.13, 'YXZ')
  scene.add(bike)
  const pedal = bicycle(bike, part, soft, box, stick, model)
  const update = (mode, time, bank, aspect, p, ground, travel, blocked, photo, cart, walk) => {
    const riderMode = mode === 0 && !walk ? -1 : mode
    pedal(riderMode, p, ground, travel, bank, cam, blocked, walk?.floor, walk?.heading, cart)
    if (riderMode === 0 && p.knockdown && !p.seat && !cart) {
      // Pivot from the feet about the impact heading. Keep the underside
      // of the torso above the floor even at maximum pitch.
      const t = p.knockdown.tilt
      bike.rotation.set(-1.47*t, -p.knockdown.yaw, 0, 'YXZ')
      bike.position.y += t*.61
    }
    tiger.visible = mode === 1 && !photo
    if (!tiger.visible) {
      p.flightArm = undefined
      return
    }

    // The frame starts at the player's world position. Swing the camera
    // behind that pivot, keeping the tiger low in the frame.
    scarf.rotation.x = 0.04 + Math.sin(time * 0.004) * 0.048
    scarf.rotation.z = -0.13 + bank * 0.55
    tiger.position.copy(cam.position)
    tiger.rotation.set(p.pitch + 0.16, -p.yaw, bank, 'YXZ')
    if (!blocked) {
      // A distant player needs the same pose, without a second camera sweep.
      tiger.scale.setScalar(.65)
      return
    }
    arm.set(0, 1.15, 5).applyQuaternion(cam.quaternion).normalize()
    let distance = reach
    const clear = sweptCamera(blocked,p.yaw,aspect)
    for (let d = 0.25; d < reach + 0.25; d += 0.25) {
      const r = Math.min(d, reach)
      const x = p.x + arm.x * r, z = p.z + arm.z * r
      const y = tiger.position.y + arm.y * r
      if (y < ground(x, z) + 0.35 || clear(x, z, y)) {
        distance = Math.max(0, r - 0.35)
        break
      }
    }
    distance = p.flightArm = recoverReach(p.flightArm,distance,p.frameTime)
    cam.position.addScaledVector(arm, distance)
    tiger.visible = distance > 0.65
    tiger.scale.setScalar(Math.min(0.65, aspect * 0.56) * distance / reach)
    tiger.position.y += Math.sin(time * 0.003) * 0.024
    tail.rotation.x = 0.168 + 0.045 * Math.sin(time * 0.003 - 0.53)
  }
  update.models = [tiger, bike]
  // Tracks are left through a source: its `step` hears of each paw that
  // comes off the ground, and its `roll` of the bicycle's rear wheel.
  update.leave = (source) => {
    pedal.trod = source?.step
    pedal.rolled = source?.roll
  }
  return update
}
