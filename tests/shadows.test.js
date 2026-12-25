import { test, expect } from 'vitest'
import * as T from 'three'
import { nearReach, onGrain, shadowChunks, sunShadows, wideReach } from '../src/shadows'
import { district, ranges } from '../src/distance'

const toSun = new T.Vector3(-0.62, 0.52, -0.59).normalize()

test('the wide shadow picture reaches well past the sharp one at every height', () => {
  expect(nearReach(1.7)).toBe(77)
  expect(nearReach(400)).toBe(288)
  expect(wideReach(1.7)).toBe(600)
  expect(wideReach(400)).toBe(1500)
  for (let height = 0; height <= 400; height += 10) expect(wideReach(height)).toBeGreaterThan(3 * nearReach(height))
})

test('a shadow picture moves by whole dots, so its edges do not crawl', () => {
  const right = new T.Vector3().crossVectors(new T.Vector3(0, 1, 0), toSun).normalize()
  const over = new T.Vector3().crossVectors(toSun, right).normalize()
  const dot = 0.586
  for (const [x, z] of [[-282.4, -236.1], [119.94, 330.38], [0, 0], [1104.9, -888.2]]) {
    const start = new T.Vector3(x, 0, z)
    const snapped = onGrain(start.clone(), toSun, dot)
    for (const axis of [right, over]) {
      const steps = snapped.dot(axis) / dot
      expect(Math.abs(steps - Math.round(steps))).toBeLessThan(1e-6)
    }
    expect(snapped.distanceTo(start)).toBeLessThan(dot)
  }
  // Straight overhead there is no east or west to take from the sun.
  const noon = onGrain(new T.Vector3(10.3, 0, -4.7), new T.Vector3(0, 1, 0), dot)
  expect(noon.toArray().every(Number.isFinite)).toBe(true)
})

test('the lighting code reads both shadow pictures for the sun alone', () => {
  const lights = T.ShaderChunk.lights_fragment_begin
  expect(lights.match(/nearAndWideShadow\(\)/g)).toHaveLength(1)
  expect(T.ShaderChunk.shadowmap_pars_fragment.match(/float nearAndWideShadow\(\)/g)).toHaveLength(1)
  // Three.js repeats this loop once for each light. It must still find it,
  // and every condition opened inside must be closed inside.
  const loop = /#pragma unroll_loop_start\s+for\s*\(\s*int\s+i\s*=\s*(\d+)\s*;\s*i\s*<\s*(\d+)\s*;\s*i\s*\+\+\s*\)\s*{([\s\S]+?)}\s+#pragma unroll_loop_end/g
  const bodies = [...lights.replaceAll('NUM_DIR_LIGHTS', '2').matchAll(loop)].map((found) => found[3])
  const sun = bodies.find((body) => body.includes('nearAndWideShadow'))
  expect(sun).toBeDefined()
  expect(sun.match(/#if/g).length).toBe(sun.match(/#endif/g).length)
  expect(sun).toContain('directionalLights[ i ]')
  // Applying it twice, or to a version of three.js that words the loop
  // differently, stops the start with a reason instead of drawing wrongly.
  expect(() => shadowChunks(T.ShaderChunk)).toThrow('has changed')
  expect(() => shadowChunks({ lights_fragment_begin: 'void main(){}', shadowmap_pars_fragment: '' })).toThrow('has changed')
})

function setUp(level = 'high') {
  const sun = new T.DirectionalLight(0xffffff, 4)
  const renderer = { shadowMap: { needsUpdate: false } }
  const shadows = sunShadows(sun, renderer)
  shadows.refresh(level)
  let freed = 0
  // What the renderer does once it has drawn the pictures that were due.
  const drawn = () => {
    if (renderer.shadowMap.needsUpdate && shadows.light.shadow.needsUpdate)
      shadows.light.shadow.map = { dispose: () => freed++ }
    renderer.shadowMap.needsUpdate = shadows.light.shadow.needsUpdate = false
  }
  return { sun, renderer, shadows, drawn, freed: () => freed }
}

test('the wide picture is drawn at first and then only after a long walk', () => {
  const { sun, renderer, shadows, drawn } = setUp()
  const eye = new T.Vector3(-282, 1.7, -236)
  shadows.follow(eye, toSun, 0)
  expect(renderer.shadowMap.needsUpdate).toBe(true)
  expect(shadows.casting).toBe(600)
  expect(shadows.light.shadow.camera.right).toBe(600)
  expect(sun.shadow.camera.right).toBe(77)
  // Both lights look from the sun's side of the visitor.
  for (const light of [sun, shadows.light]) {
    const from = light.position.clone().sub(light.target.position).normalize()
    expect(from.distanceTo(toSun)).toBeLessThan(1e-6)
    expect(Math.hypot(light.target.position.x - eye.x, light.target.position.z - eye.z)).toBeLessThan(1)
  }
  // Coarser dots need the lookup lifted further off the surface.
  expect(shadows.light.shadow.normalBias).toBeGreaterThan(8 * sun.shadow.normalBias)
  drawn()
  shadows.follow(eye, toSun, 1000)
  expect(renderer.shadowMap.needsUpdate).toBe(false)
  // Twenty-five metres on: the sharp picture follows, the wide one stays.
  eye.x += 25
  shadows.follow(eye, toSun, 2000)
  expect(renderer.shadowMap.needsUpdate).toBe(true)
  expect(shadows.casting).toBe(0)
  drawn()
  eye.x += 80
  shadows.follow(eye, toSun, 3000)
  expect(shadows.casting).toBe(600)
})

test('no wide picture is drawn after sunset or on the lighter graphics levels', () => {
  const night = setUp()
  night.sun.intensity = 0
  night.shadows.follow(new T.Vector3(0, 1.7, 0), new T.Vector3(0.5, -0.4, 0.7).normalize(), 0)
  expect(night.shadows.casting).toBe(0)
  expect(night.shadows.light.shadow.needsUpdate).toBe(false)
  for (const level of ['low', 'performance']) {
    const light = setUp(level)
    expect(light.shadows.light.visible).toBe(false)
    light.shadows.follow(new T.Vector3(0, 1.7, 0), toSun, 0)
    expect(light.shadows.casting).toBe(0)
    // The sharp picture's light is still aimed, for the levels that use it later.
    expect(light.sun.shadow.camera.right).toBe(77)
  }
  const best = setUp('maximum')
  expect(best.shadows.light.visible).toBe(true)
  expect(best.shadows.light.shadow.mapSize.x).toBe(4096)
  expect(setUp('balanced').shadows.light.shadow.mapSize.x).toBe(2048)
  // The wide light gives no light of its own.
  expect(best.shadows.light.intensity).toBe(0)
})

test('a change of graphics level draws both pictures again', () => {
  const { renderer, shadows, drawn, freed } = setUp()
  const eye = new T.Vector3(40, 1.7, -90)
  shadows.follow(eye, toSun, 0)
  drawn()
  // The larger picture replaces the smaller one, which is given back.
  shadows.refresh('maximum')
  expect(shadows.light.shadow.map).toBeNull()
  expect(freed()).toBe(1)
  shadows.follow(eye, toSun, 10)
  expect(renderer.shadowMap.needsUpdate).toBe(true)
  expect(shadows.casting).toBe(600)
})

test('every building within the wide picture casts into it', () => {
  const scene = new T.Scene()
  const cam = new T.PerspectiveCamera(55, 1, 0.1, 1400)
  const near = district(new T.Mesh(new T.BoxGeometry(30, 20, 10).translate(0, 0, 200)))
  const far = district(new T.Mesh(new T.BoxGeometry(30, 20, 10).translate(0, 0, 500)))
  scene.add(near, far)
  const update = ranges(scene)
  // Behind the camera: neither is in view.
  update(cam.position, false, cam)
  expect([near.visible, far.visible]).toEqual([false, false])
  // The sharp picture takes the near one only.
  update(cam.position, false, cam, true)
  expect([near.castShadow, far.castShadow]).toEqual([true, false])
  expect([near.visible, far.visible]).toEqual([true, false])
  // The wide picture takes both, and the next sharp one drops the far one again.
  update(cam.position, false, cam, 600)
  expect([near.castShadow, far.castShadow]).toEqual([true, true])
  expect([near.visible, far.visible]).toEqual([true, true])
  update(cam.position, false, cam, true)
  expect([near.castShadow, far.castShadow]).toEqual([true, false])
})
