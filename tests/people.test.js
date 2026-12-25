import * as T from 'three'
import { test, expect } from 'vitest'
import { figures } from '../src/people'

function drawn(person) {
  const scene = new T.Scene(),
    group = figures(scene, 1),
    mat = new T.Matrix4()
  group.begin()
  group.draw(person, 0, 0, 0, 0, 0.7, true)
  group.finish(true)
  const parts = []
  for (const mesh of scene.children)
    for (let i = 0; i < mesh.count; i++) {
      mesh.getMatrixAt(i, mat)
      expect(mat.elements.every(Number.isFinite)).toBe(true)
      const position = new T.Vector3(),
        scale = new T.Vector3()
      mat.decompose(position, new T.Quaternion(), scale)
      parts.push({ position, scale })
    }
  const like = (w, h, d) =>
    parts.filter(({ scale }) => scale.distanceTo(new T.Vector3(w, h, d).multiplyScalar(person.size)) < 0.002)
  return {
    top: Math.max(...parts.map((p) => p.position.y)),
    palms: like(0.046, 0.05, 0.07),
    soles: like(0.079, 0.031, 0.147),
  }
}
const student = { id: 2, size: 1, hair: 0, skin: 0, pants: 0, shirt: 0 }

test('a posed student squats over planted shoes with both palms at the barrel', () => {
  const walking = drawn(student)
  expect(walking.palms).toHaveLength(0)
  const idle = drawn({ ...student, pose: { crouch: 0, hold: 0, hands: 0.3 } })
  expect(idle.palms).toHaveLength(0)
  expect(idle.top).toBeGreaterThan(1.6)
  // Standing still, with the feet side by side.
  expect(idle.soles.map((s) => s.position.z)[0]).toBeCloseTo(idle.soles[1].position.z)
  const low = drawn({ ...student, pose: { crouch: 1, hold: 1, hands: 0.31 } })
  expect(low.top).toBeLessThan(idle.top - 0.4)
  expect(low.palms).toHaveLength(2)
  for (const palm of low.palms) {
    expect(Math.abs(palm.position.y - 0.31)).toBeLessThan(0.14)
    expect(palm.position.z).toBeGreaterThan(0.25)
  }
  expect(low.soles).toHaveLength(2)
  for (const sole of low.soles) expect(sole.position.y).toBeLessThan(0.09)
})

test('standing up, the palms follow the barrel as high as the arms reach', () => {
  for (const hands of [0.9, 1.2, 1.7]) {
    const { palms } = drawn({ ...student, pose: { crouch: 0, hold: 1, hands } })
    for (const palm of palms) expect(Math.abs(palm.position.y - hands)).toBeLessThan(0.03)
  }
  // Out of reach, the arms straighten toward the target without stretching.
  const { palms, top } = drawn({ ...student, pose: { crouch: 0, hold: 1, hands: 2.6 } })
  for (const palm of palms) {
    expect(palm.position.y).toBeGreaterThan(1.75)
    expect(palm.position.y).toBeLessThan(1.93)
  }
  expect(top).toBeLessThan(1.95)
  // A taller student reaches higher for the same pose.
  const tall = drawn({ ...student, size: 1.09, pose: { crouch: 0, hold: 1, hands: 2.6 } })
  expect(tall.palms[0].position.y).toBeGreaterThan(palms[0].position.y + 0.1)
})

test('distant walkers keep the same animated parts with fewer triangles and compact uploads', () => {
  const render = distant => {
    const scene = new T.Scene()
    const group = figures(scene, 10, distant)
    group.begin()
    group.draw(student, 2, 0, 1, .4, .7, false)
    group.finish()
    return scene.children.map(mesh => {
      const n = mesh.count * 16
      expect(mesh.instanceMatrix.updateRanges).toEqual([{ start: 0, count: n }])
      return { triangles: mesh.geometry.index.count / 3, pose: mesh.instanceMatrix.array.slice(0, n) }
    })
  }
  const full = render(false)
  render(true).forEach(({triangles, pose}, i) => {
    expect(triangles).toBeLessThanOrEqual(full[i].triangles / 2)
    expect(pose).toEqual(full[i].pose)
  })
})
