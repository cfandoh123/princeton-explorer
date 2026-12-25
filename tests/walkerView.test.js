import { expect, test } from 'vitest'
import { Matrix4, Mesh, PerspectiveCamera, PlaneGeometry, Scene, Vector3 } from 'three'
import { walkers } from '../src/walkers'
import { walkerView } from '../src/walkerView'
import { ranges } from '../src/distance'
import { place } from '../src/place'

const student = {
  X: 0,
  Z: 0,
  id: 0,
  size: 1,
  hair: 0x392322,
  shirt: 0xcb622d,
  skin: 0x99583e,
  pants: 0x304461,
}

test('turning without a simulation tick culls the walker but preserves contact and conversation', () => {
  const scene = new Scene(),
    ground = () => 0
  const tick = walkers(scene, { buildings: [], paths: [] }, ground, () => false)
  const player = { x: place.start.x, z: place.start.z - 9, yaw: 0 }
  const cam = new PerspectiveCamera(70, 1, 0.03, 120)
  cam.position.set(player.x, 1.55, player.z + 6)
  const button = {}
  const { friend } = tick(0, cam.position, false, 9, player, button, 0, 'walk')
  const cull = ranges(scene, tick.draw)
  const mesh = scene.children[0]
  cull(cam.position, false, cam)
  const count = mesh.count
  expect(count).toBeGreaterThan(0)
  const version = mesh.instanceMatrix.version
  cull(cam.position, false, cam)
  expect(mesh.instanceMatrix.version).toBe(version)
  cam.rotation.y = Math.PI
  cull(cam.position, false, cam)
  expect(scene.children.every((m) => !m.count)).toBe(true)
  expect(button.textContent).toContain(friend.name)
  expect(ground.peopleBlocked(friend.X, friend.Z, 0, friend.X + 1, friend.Z)).toBe(true)
  cam.rotation.y = 0
  cull(cam.position, false, cam)
  expect(mesh.count).toBe(count)
  expect(mesh.instanceMatrix.version).toBeGreaterThan(version)
})

test('a walker visible only below the water line survives the mirrored view', () => {
  const scene = new Scene(),
    people = walkerView(scene, 1)
  const pool = new Mesh(new PlaneGeometry(6, 6))
  pool.rotation.x = -Math.PI / 2
  pool.isReflector = true
  scene.add(pool)
  const cull = ranges(scene, people.draw)
  const cam = new PerspectiveCamera(40, 1, 0.1, 90)
  cam.position.set(0, 1, 5)
  cam.lookAt(0, -3, 0)
  people.begin()
  people.queue(student, 2.7, 0, 0, true, 0, 1)
  cull(cam.position, true, cam)
  expect(scene.children[0].count).toBe(0)
  cull(cam.position, false, cam)
  expect(scene.children[0].count).toBeGreaterThan(0)
  // The compact campus pass through a window can still use reflections.
  for (const level of ['balanced', 'high']) {
    scene.userData.graphics = level
    cull(cam.position, true, cam)
    expect(scene.children[0].count).toBeGreaterThan(0)
  }
  scene.userData.graphics = 'performance'
  cull(cam.position, true, cam)
  expect(scene.children[0].count).toBe(0)
  scene.userData.graphics = 'high'
  pool.userData.inView = () => false
  cull(cam.position, false, cam)
  expect(scene.children[0].count).toBe(0)
})

test('hair and clothing clear the lens together, leaving the person beyond in place', () => {
  const scene = new Scene(),
    people = walkerView(scene, 2)
  const tall = { ...student, size: 1.09 }
  const eye = new Vector3(0.58, 1.64, 0)
  people.begin()
  people.queue(tall, 0, 0, 0.5, true, 0, 1)
  people.queue({ ...student, Z: -2, size: 1.09 }, 0, 0, 0.5, true, 0, 1)
  people.draw(null, eye)
  const batches = scene.children.slice(0, 2)
  const counts = batches.map((m) => m.count)
  const bytes = (m) => m.geometry.attributes.visibility.array.subarray(0, m.count)
  for (const m of batches) expect(bytes(m).every((v) => v === 255)).toBe(true)
  eye.x = 0.46
  people.draw(null, eye)
  for (const m of batches) {
    const a = bytes(m),
      opacity = a[0]
    expect(opacity).toBeGreaterThan(0)
    expect(opacity).toBeLessThan(255)
    expect(opacity).toBe(bytes(batches[0])[0])
    expect(a.subarray(0, m.count / 2).every((v) => v === opacity)).toBe(true)
    expect(a.subarray(m.count / 2).every((v) => v === 255)).toBe(true)
  }
  eye.x = 0.1
  people.draw(null, eye)
  for (const [i, m] of batches.entries()) {
    expect(m.count).toBe(counts[i] / 2)
    expect(bytes(m).every((v) => v === 255)).toBe(true)
    expect(m.geometry.attributes.visibility.updateRanges).toEqual([{ start: 0, count: m.count }])
  }
})

test('camera clearance follows the actual head during a crouch, impact and recovery', () => {
  const scene = new Scene(),
    people = walkerView(scene, 1)
  const mesh = scene.children[0],
    mat = new Matrix4()
  for (const p of [
    student,
    { ...student, pose: { crouch: 1 } },
    { ...student, pack: true, size: 0.89 },
  ]) {
    for (const fall of p.pose ? [0] : [0, 0.21, 0.47, 0.79, 1]) {
      for (const yaw of [0, 0.78, Math.PI, 4.4]) {
        people.begin()
        people.queue(p, 1.3, yaw, 1.7, true, fall, 0.88)
        people.draw(null, new Vector3(0, 4.7, 0))
        expect(mesh.count).toBeGreaterThan(6)
        mesh.getMatrixAt(p.pack ? 5 : 4, mat)
        const head = new Vector3().setFromMatrixPosition(mat)
        people.draw(null, head)
        expect(mesh.count).toBe(0)
        // The head rises above standing height at the start of the fall.
        // Follow it before moving the camera clear.
        head.y += 0.9
        people.draw(null, head)
        expect(mesh.count).toBeGreaterThan(0)
        expect(mesh.geometry.attributes.visibility.array[0]).toBe(255)
      }
    }
  }
})
