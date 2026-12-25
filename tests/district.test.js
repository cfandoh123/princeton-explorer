import { test, expect } from 'vitest'
import * as T from 'three'
import { cullCourtyard, district, ranges } from '../src/distance'

test.each([0, 3, 8, 410])(
  'shared district bounds agree with Three for %i corners including trim',
  (count) => {
    const g = new T.BufferGeometry()
    const p = Float32Array.from(
      { length: 3 * count },
      (_, i) => Math.cos(i * 0.013) * Math.sin(i) * 320.9,
    )
    g.setAttribute('position', new T.BufferAttribute(p, 3))
    const reference = g.clone()
    reference.computeBoundingBox()
    reference.computeBoundingSphere()
    const m = district(new T.Mesh(g))
    expect(g.boundingBox.equals(reference.boundingBox)).toBe(true)
    expect(g.boundingSphere.equals(reference.boundingSphere)).toBe(true)
    m.userData.range(new T.Vector3(0, 0, 860), false, false, 'high')
    expect(m.geometry.boundingSphere).toBe(g.boundingSphere)
    expect(m.geometry.boundingBox).toBe(g.boundingBox)
  },
)

test('a courtyard detail cutoff preserves the more distant skyline', () => {
  const scene = new T.Scene()
  const cam = new T.PerspectiveCamera(65, 1, .1, 34000)
  const block = district(new T.Mesh(new T.BoxGeometry(10, 55, 18).translate(0,0,-265)))
  scene.add(block)
  const cull = ranges(scene)
  cullCourtyard(cam, cull, false, false)
  expect(block.visible).toBe(true)
  expect(cam.far).toBe(34000)
  cam.rotation.y = Math.PI
  cullCourtyard(cam, cull, false, false)
  expect(block.visible).toBe(false)
})

test('district visibility follows turns even at rest and keeps offscreen shadow casters', () => {
  const scene = new T.Scene()
  const cam = new T.PerspectiveCamera(55, 1, .1, 1400)
  const block = district(new T.Mesh(new T.BoxGeometry(53, 20, 5).translate(0,0,105)))
  scene.add(block)
  const update = ranges(scene)
  update(cam.position, false, cam)
  expect(block.visible).toBe(false)
  update(cam.position, false, cam, true)
  expect(block.visible).toBe(true)
  cam.rotation.y = Math.PI
  update(cam.position, false, cam)
  expect(block.visible).toBe(true)
  cam.position.z = -600
  update(cam.position, true, cam, true)
  expect(block.visible).toBe(false)
  update(cam.position, false, cam, false, true)
  expect(block.visible).toBe(true)
  cam.rotation.y = 0
  update(cam.position, false, cam, false, true)
  expect(block.visible).toBe(false)
})

test('a district above the camera can still appear in a pool', () => {
  const scene = new T.Scene()
  const cam = new T.PerspectiveCamera(38, 1, .1, 1400)
  const block = district(new T.Mesh(new T.BoxGeometry(8, 2, 2).translate(0,10,-15)))
  const pool = new T.Mesh(new T.PlaneGeometry(6,6))
  pool.isReflector = true
  pool.position.set(0,5,-15)
  scene.add(block,pool)
  const update = ranges(scene)
  update(cam.position, false, cam)
  expect(block.visible).toBe(true)
  update(cam.position, true, cam)
  expect(block.visible).toBe(false)
})
