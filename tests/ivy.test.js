import { expect, test } from 'vitest'
import campus from '../public/data/princeton/campus.json'
import { growth, ivyPixels } from '../src/ivyPixels'
import { laid, layerCount, masonryPixels } from '../src/masonryPixels'
import { depthOf, onLayer, tileOf } from '../src/masonry'
import { isIvy, isWindow, ivyTones, masonry, reflects } from '../src/glazing'
import { ivied, ivy, ivyPlants } from '../src/ivy'

const seeded = (seed) => () => (seed = (seed * 16807) % 2147483647) / 2147483647

test('the picture of ivy is nearly all leaf, with dark gaps and leaves that overlap', () => {
  const size = 256, data = ivyPixels(size)
  expect(data.length).toBe(size * size * 4)
  expect(ivyPixels(size)).toEqual(data)
  let bare = 0, high = 0, shaded = 0, tone = 0, leaves = 0
  for (let k = 0; k < data.length; k += 4) {
    if (data[k + 3] === 0) {
      bare++
      // Between the leaves it is dark and flat.
      expect(data[k + 2]).toBe(255)
      expect(data[k]).toBeLessThan(128)
      continue
    }
    leaves++
    high += data[k + 3] / 255
    tone += data[k]
    if (data[k + 2] > 40) shaded++
  }
  expect(bare / (size * size)).toBeLessThan(0.1)
  expect(bare).toBeGreaterThan(0)
  // Later leaves lie over earlier ones, so most of what shows stands well out.
  expect(high / leaves).toBeGreaterThan(0.5)
  // Some of every leaf lies in the shade of the one above. Most does not.
  expect(shaded / leaves).toBeGreaterThan(0.03)
  expect(shaded / leaves).toBeLessThan(0.4)
  // On average a leaf is the ivy's own colour, give or take.
  expect(Math.abs(tone / leaves - 128)).toBeLessThan(24)
})

test('the picture repeats without a seam', () => {
  const size = 128, data = ivyPixels(size)
  const bareIn = (cells) => cells.filter(([i, j]) => data[4 * (j * size + i) + 3] === 0).length / cells.length
  const line = (at, upright) => Array.from({ length: size }, (_, n) => (upright ? [at, n] : [n, at]))
  // Leaves cross every edge: no edge is barer than the middle.
  for (const upright of [true, false])
    for (const at of [0, size - 1]) expect(bareIn(line(at, upright))).toBeLessThan(0.25)
  // A caller may hand in the place to write to.
  const room = new Uint8Array(size * size * 4 + 8)
  const out = ivyPixels(size, room.subarray(4, 4 + size * size * 4))
  expect(Array.from(out)).toEqual(Array.from(data))
  expect(Array.from(room.subarray(0, 4))).toEqual([0, 0, 0, 0])
})

test('ivy is one more layer after the stone', () => {
  expect(growth.ivy.layer).toBe(layerCount)
  expect(Object.keys(laid)).not.toContain('ivy')
  const size = 16
  expect(masonryPixels(size).length).toBe(size * size * 4 * layerCount)
  const stack = masonryPixels(size, 1)
  expect(stack.length).toBe(size * size * 4 * (layerCount + 1))
  expect(Array.from(stack.subarray(0, size * size * 4 * layerCount))).toEqual(Array.from(masonryPixels(size)))
  expect(onLayer('ivy', 'st')).toBe('vec3(st/vec2(3.2,3.2),5.)')
  expect(tileOf('ivy')).toBe('vec2(3.2,3.2)')
  expect(Number(depthOf('ivy'))).toBe(0.03)
})

test('ivy has its own finish, which is neither a window nor stone', () => {
  for (const tone of ivyTones) {
    expect(reflects(tone)).toBe(25)
    expect(isIvy(reflects(tone))).toBe(true)
    expect(isWindow(reflects(tone))).toBe(false)
  }
  // The marks of a sheet's corners ride above the code and do not change it.
  expect(isIvy(25 + 32 + 64 + 128)).toBe(true)
  expect(isIvy(reflects(masonry.sandstone[0]))).toBe(false)
  expect(isIvy(23)).toBe(false)
  expect(new Set(ivyTones).size).toBe(ivyTones.length)
})

test('ivy grows only where it is known to grow', () => {
  const names = Object.keys(ivied).map((id) => campus.buildings.find((building) => building.id === id)?.name)
  expect(names).toEqual(['Nassau Hall', 'Stanhope Hall'])
  expect(ivied.w141233382.faces).toBe('north')
})

test('plants stand within their wall and below its eaves', () => {
  const spec = { reach: [2.4, 7], share: 0.6 }
  const plants = ivyPlants(60, 11, spec, seeded(5))
  expect(plants.length).toBeGreaterThan(5)
  expect(ivyPlants(60, 11, spec, seeded(5))).toEqual(plants)
  for (const [u, tall, spread] of plants) {
    expect(u - spread).toBeGreaterThanOrEqual(0)
    expect(u + spread).toBeLessThanOrEqual(60)
    expect(tall).toBeGreaterThan(1.2)
    expect(tall).toBeLessThanOrEqual(10.5)
    expect(spread).toBeGreaterThan(0.7)
  }
  // A low wall keeps its ivy below the eaves.
  for (const [, tall] of ivyPlants(60, 3, spec, seeded(5))) expect(tall).toBeLessThanOrEqual(2.5)
  expect(ivyPlants(60, 11, { ...spec, share: 0 }, seeded(5))).toEqual([])
  expect(ivyPlants(1.2, 11, spec, seeded(5))).toEqual([])
  // Fewer plants where less of the wall has them, and the rest stay put.
  const sparse = ivyPlants(60, 11, { ...spec, share: 0.3 }, seeded(5))
  expect(sparse.length).toBeLessThan(plants.length)
  for (const plant of sparse) expect(plants).toContainEqual(plant)
})

test('a wall of Nassau Hall gets ivy, Stanhope Hall only on its north wall, and no other building any', () => {
  const draw = (o, w, a) => {
    const planes = []
    const d = { plane: (...args) => planes.push(args) }
    return [ivy(o, w, d, a), planes]
  }
  const wall = { len: 40, height: 11, index: 3 }
  const [count, planes] = draw({ id: 'w27341267' }, wall, 1)
  expect(count).toBeGreaterThan(3)
  expect(planes.length).toBe(count)
  for (const [u, v, wide, tall, out, tone, shade] of planes) {
    expect(u).toBeGreaterThanOrEqual(0)
    expect(u + wide).toBeLessThanOrEqual(40)
    // From below the ground, to below the eaves.
    expect(v).toBeLessThan(0)
    expect(v + tall).toBeLessThanOrEqual(10.5)
    // In front of the wall and behind the stone round each window.
    expect(out).toBeGreaterThan(0)
    expect(out).toBeLessThan(0.035)
    // One green to a wall.
    expect(tone).toBe(planes[0][5])
    expect(ivyTones).toContain(tone)
    expect(shade).toBe(1)
  }
  // The same wall grows the same ivy every time, and another wall its own.
  expect(draw({ id: 'w27341267' }, wall, 1)[1]).toEqual(planes)
  expect(draw({ id: 'w27341267' }, { ...wall, index: 4 }, 1)[1]).not.toEqual(planes)
  // A wall cut by an archway, or one that stands on a roof, has none.
  expect(draw({ id: 'w27341267' }, { ...wall, opening: [4, 8, 3] }, 1)[0]).toBe(0)
  expect(draw({ id: 'w27341267' }, { ...wall, lift: 6 }, 1)[0]).toBe(0)
  // North is -z, and an outer wall that runs west looks north.
  expect(draw({ id: 'w141233382' }, wall, -1)[0]).toBeGreaterThan(3)
  for (const a of [1, 0, -0.5]) expect(draw({ id: 'w141233382' }, wall, a)[0]).toBe(0)
  expect(draw({ id: 'w1' }, wall, -1)[0]).toBe(0)
})
