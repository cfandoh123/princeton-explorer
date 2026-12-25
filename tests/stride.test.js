import { test, expect } from 'vitest'
import * as T from 'three'
import { avatars } from '../src/avatar'
import { receiveBikeShadow, renderBikeShadow } from '../src/bikeShadow'
import { axle } from '../src/motion'

function walk() {
  const body = new T.Scene()
  const step = avatars(new T.PerspectiveCamera(), new T.Scene(), body)
  const p = { x: 2, z: 1, yaw: 0, frameTime: 1 / 120 }
  return {
    body,
    frame(speed) {
      const travel = speed * p.frameTime
      p.z -= travel
      step(0, 0, 0, 1, p, () => 0, travel, null, false, null, { floor: 0, heading: 0 })
      return body.userData.feet.map((foot) => foot.clone())
    },
  }
}

test.each([1.2, 5, 10])('feet stay in reach and cadence remains readable at %s m/s', (speed) => {
  const { frame, body } = walk()
  let lifted = 0,
    midair = 0,
    prev
  for (let i = 0; i < 240; i++) {
    const feet = frame(speed)
    const h = feet.map((v) => v.y + body.position.y - 0.055)
    if (Math.min(...h) > 0.015) midair++
    for (const v of feet) {
      expect(v.distanceTo(new T.Vector3(v.x, 1.049, 0.151))).toBeLessThanOrEqual(0.904)
    }
    expect(Math.min(...h)).toBeGreaterThanOrEqual(-1e-6)
    if (h[0] > 0.1 && prev <= 0.1) lifted++
    prev = h[0]
  }
  expect(lifted).toBeGreaterThanOrEqual(Math.floor(speed / 3) + 1)
  expect(lifted).toBeLessThanOrEqual(5)
  if (speed >= 5) expect(midair).toBeGreaterThan(10)
  else expect(midair).toBe(0)
  for (const v of frame(0)) expect(v.y + body.position.y).toBeCloseTo(0.055)
})

test('Low receives separate moving contacts and switches back to the wheelbase on a bike', () => {
  const { frame, body } = walk()
  const shader = { uniforms: {}, fragmentShader: '#include <lights_fragment_end>' }
  receiveBikeShadow(shader, 'terrainPoint')
  const u = shader.uniforms
  const renderer = { shadowMap: { enabled: false } }
  const points = frame(7)
  renderBikeShadow(renderer, null, body, true)
  expect(u.bikeSun.value).toBe(false)
  for (const [i, key] of ['contactA', 'contactB'].entries()) {
    const point = u[key].value
    expect(point.z).toBeCloseTo(points[i].z)
    expect(point.x).toBeCloseTo(points[i].x)
    expect(point.y).toBeCloseTo(points[i].y - 0.055)
  }
  renderBikeShadow(renderer, null, body)
  expect(u.contactA.value.toArray()).toEqual([0, 0, -axle])
  expect(u.contactB.value.toArray()).toEqual([0, 0, axle])
  renderBikeShadow(renderer, null, null)
  expect(u.bikePresent.value).toBe(false)
})

test.each([1.2, 3, 5, 7, 10])('a planted foot stays put in world space at %s m/s', (speed) => {
  const { frame, body } = walk()
  const prev = [null, null]
  let contacts = 0,
    worst = 0
  for (let i = 0; i < 240; i++) {
    frame(speed).forEach((foot, j) => {
      const sole = foot.y + body.position.y - 0.055
      const z = body.position.z + foot.z
      if (sole < 1e-6 && prev[j] !== null) {
        worst = Math.max(worst, Math.abs(z - prev[j]))
        contacts++
      }
      prev[j] = sole < 1e-6 ? z : null
    })
  }
  expect(contacts).toBeGreaterThan(35)
  expect(worst).toBeLessThan(1e-5)
})
// Each speed gets its own timing budget, including on slower CI runners.
const transitionSpeeds = Array.from({ length: 51 }, (_, i) => 1 + i * 0.2)
test.each(transitionSpeeds)('stride respects leg length and apex continuity at %s m/s', (speed) => {
  let reach = 0,
    peak = 0
  const { frame } = walk()
  let prev = frame(speed)
  for (let j = 0; j < 192; ++j) {
    const feet = frame(speed)
    for (const [k, v] of feet.entries()) {
      peak = Math.max(peak, prev[k].distanceTo(v))
      reach = Math.max(reach, Math.hypot(v.z - 0.151, v.y - 1.049))
    }
    prev = feet
  }
  expect(peak).toBeLessThan(0.16)
  expect(reach).toBeLessThanOrEqual(0.904)
})
