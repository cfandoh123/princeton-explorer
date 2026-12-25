import { expect, test } from 'vitest'
import * as T from 'three'
import { finishTable } from '../src/finishTable'
import { cornerBatches, cylinderLOD, packBatch, shareCorners } from '../src/packedGeometry'
import { district, tileBatches, tileMesh } from '../src/distance'
import { assemble, batchCorners } from '../src/loadSlices'

test('a post spanning two work slices stays in one tile, with intact near and far faces', async () => {
  const count = batchCorners + 6
  const g = new T.BufferGeometry()
  const positions = new Float32Array(count * 3)
  const normals = new Int16Array(count * 3)
  for (let i = 0; i < batchCorners * 3; i += 9) {
    positions[i + 3] = positions[i + 7] = 1
  }
  // The post begins on the last face of one slice and crosses x = 10 in
  // the next. Two corners of each new face occur on the preceding face.
  positions.set([0, 1, 0, 1, 0, 0, 11, 1, 0, 11, 1, 0, 1, 0, 0, 12, 1, 0], batchCorners * 3)
  for (let i = 2; i < normals.length; i += 3) normals[i] = 32767
  g.setAttribute('position', new T.BufferAttribute(positions, 3))
  g.setAttribute('normal', new T.BufferAttribute(normals, 3, true))
  g.setAttribute('finish', new T.BufferAttribute(new Uint16Array(count), 1))
  g.setAttribute('glazing', new T.BufferAttribute(new Uint8Array(count), 1))

  let time = 0,
    pauses = 0
  const clock = () => (time += 40)
  await assemble(
    cornerBatches(g),
    async () => {
      pauses++
      expect(g.index).toBeNull()
      expect(g.attributes.position.array).toBe(positions)
    },
    clock,
  )
  expect(pauses).toBeGreaterThan(0)
  expect(g.attributes.position.count).toBe(5)
  expect(g.index.array).toBeInstanceOf(Uint16Array)
  const post = [0, 1, 2, 2, 1, 3, 3, 1, 4]
  expect([...g.index.array.slice(-9)]).toEqual(post)

  const scene = new T.Scene()
  const lod = { count: 9, simplified: [6, 7, 8] }
  pauses = 0
  await assemble(
    tileBatches(scene, new T.Mesh(g), 10, [count - 9], lod),
    async () => {
      pauses++
    },
    clock,
  )
  expect(pauses).toBeGreaterThan(0)
  expect(scene.children).toHaveLength(1)
  const { geometry, userData } = scene.children[0]
  expect(geometry.boundingBox.max.x).toBe(12)
  userData.range(new T.Vector3(0, 0, 280), false, false, 'high')
  expect(geometry.drawRange).toEqual({ start: 0, count: count - 6 })
  expect([...geometry.index.array.slice(0, 3)]).toEqual([3, 1, 4])
  userData.range(new T.Vector3(), false, false, 'high')
  expect(geometry.drawRange).toEqual({ start: 3, count })
  expect([...geometry.index.array.slice(-9)]).toEqual(post)
})

test('a long triangle strip copies every packed attribute beyond the second work slice', () => {
  const count = batchCorners * 2 + 3
  const g = new T.BufferGeometry()
  const p = new Float32Array(count * 3), n = new Int16Array(count * 3)
  const f = new Uint16Array(count), w = new Uint8Array(count)
  for (let i = 0; i < count; i++) {
    const vertex = Math.floor(i / 3) + i % 3
    p[3 * i] = vertex
    n[3 * i + 1] = 32767 - (vertex % 7)
    f[i] = vertex % 4096
    w[i] = vertex % 5
  }
  g.setAttribute('position', new T.BufferAttribute(p, 3))
  g.setAttribute('normal', new T.BufferAttribute(n, 3, true))
  g.setAttribute('finish', new T.BufferAttribute(f, 1))
  g.setAttribute('glazing', new T.BufferAttribute(w, 1))
  shareCorners(g)
  expect(g.index.array).toBeInstanceOf(Uint32Array)
  expect(g.attributes.position.count).toBe(count / 3 + 2)
  for (let i = count - 6; i < count; i++) {
    const k = g.index.getX(i)
    expect(k).toBe(Math.floor(i / 3) + i % 3)
    expect(g.attributes.position.getX(k)).toBe(p[3 * i])
    expect(g.attributes.normal.array[3 * k + 1]).toBe(n[3 * i + 1])
    expect(g.attributes.finish.getX(k)).toBe(f[i])
    expect(g.attributes.glazing.getX(k)).toBe(w[i])
  }
})

function packed(input) {
  const table = finishTable()
  const g = packBatch(input, table)
  const pixels = table.texture().image.data
  const value = (i, channel) =>
    T.DataUtils.fromHalfFloat(pixels[4 * g.attributes.finish.getX(i) + channel])
  return { g, glow: i => value(i, 3), value }
}

function batch() {
  const p = new Float32Array(108)
  p.set([301.125, 0.02, -1, 300.3, 41.2, -0.16, 300, 4.13, -11.52])
  const c = new Float32Array(108)
  c.set([0.0124, 0.0975, 1.185, 0.32, 0.66, 1, 1, 0, 0.55])
  const panes = new Uint8Array(36)
  panes.set([1, 3, 6, 0, 0, 0])
  return {
    p,
    c,
    count: 6,
    panes,
    lamps: [
      [0, 3, 2.4],
      [3, 2, -0.024],
    ],
    trim: [0, 3],
  }
}

test('batch packing preserves survey positions, shading, glass, emissive values and trim offsets', () => {
  const original = batch()
  const expected = new T.BufferGeometry()
  expected.setAttribute('position', new T.BufferAttribute(original.p.slice(0, 18), 3))
  expected.computeVertexNormals()
  const input = batch()
  const { g, glow, value } = packed(input)
  expect(g.attributes.position.array).toEqual(expected.attributes.position.array)
  expect(g.userData.trim).toEqual([0, 3])
  expect(input.p).toBe(g.attributes.position.array)
  const { normal, glazing } = g.attributes
  for (let i = 0; i < 6; i++) {
    expect(glazing.getX(i)).toEqual(original.panes[i])
    expect(glow(i)).toBeCloseTo(i < 3 ? 2.4 : i < 5 ? -0.024 : 0, 2)
    for (const [j, get] of ['getX', 'getY', 'getZ'].entries()) {
      expect(normal[get](i)).toBeCloseTo(expected.attributes.normal.array[3 * i + j], 4)
      expect(value(i, j)).toBeCloseTo(original.c[3 * i + j], 2)
    }
  }
})

test('no spare capacity or unused glass arrays travel to the GPU', () => {
  for (const lit of [true, false]) {
    const g = packBatch(batch(), lit ? finishTable() : null)
    const attrs = Object.values(g.attributes)
    for (const { array, count } of attrs) {
      expect(array.buffer.byteLength).toBe(array.byteLength)
      expect(count).toBe(6)
    }
    expect(attrs.reduce((s, a) => s + a.array.byteLength, 0)).toBeLessThanOrEqual(
      6 * (lit ? 21 : 24),
    )
    expect(!!g.attributes.glazing).toBe(lit)
  }
})

test('a street light crossing a tile seam stays upright at all distances', async () => {
  const { tileMesh, ranges } = await import('../src/distance')
  const scene = new T.Scene()
  const source = new T.CylinderGeometry(1, 1, 1, 24)
  const lod = cylinderLOD(source)
  const post = source.toNonIndexed().scale(0.1, 3, 0.1).translate(9.99, 1.5, 2)
  const g = new T.BufferGeometry()
  const p = [...post.attributes.position.array, 7, 0, 0, 7, 10, 0, 7.01, 10, 0]
  g.setAttribute('position', new T.Float32BufferAttribute(p, 3))
  tileMesh(scene, new T.Mesh(g), 10, [0], lod)
  const update = ranges(scene)
  const eye = new T.Vector3()
  expect(scene.children).toHaveLength(1)
  const tile = scene.children[0].geometry
  update(eye, false)
  expect(tile.drawRange.count).toBe(291)
  expect(tile.drawRange.start).toBe(96)
  update(eye.set(0, 0, 250), false)
  expect(tile.drawRange).toEqual({ start: 0, count: 99 })
  expect([...tile.index.array.slice(96, 99)]).toEqual([288, 289, 290])
  const reduced = new T.BufferGeometry()
  reduced.setAttribute('position', tile.attributes.position)
  reduced.setIndex(Array.from(tile.index.array.slice(0, 96)))
  const points = reduced.toNonIndexed()
  points.computeBoundingBox()
  post.computeBoundingBox()
  expect(points.boundingBox).toEqual(post.boundingBox)
  const expected = new T.CylinderGeometry(1, 1, 1, 8)
    .toNonIndexed()
    .scale(0.1, 3, 0.1)
    .translate(9.99, 1.5, 2)
  expect(points.attributes.position.array).toEqual(expected.attributes.position.array)
  update(eye, false, undefined, false, true)
  expect(tile.drawRange.count).toBe(291)
  update(eye, true)
  expect(tile.drawRange.count).toBe(99)
  update(eye.set(0, 0, 20), true)
  expect(tile.drawRange.count).toBe(291)
})

test('a baked pool of light affects only the supplied vertices and keeps bulbs and windows intact',()=>{
  const input=batch()
  input.uplights=[[2,6,(x,y,z)=>.671+Math.abs(x+y+z)]]
  const {glow}=packed(input)
  expect(glow(2)).toBeCloseTo(2.4)
  expect(glow(4)).toBeCloseTo(-.024)
  expect(glow(5)).toBeCloseTo(.671)
  expect(input.uplights).toBeNull()
})

test('cast curves can share normals without softening adjacent masonry', () => {
  const input = batch()
  input.count = 9
  input.p.set([0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 1, 1, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 1])
  input.curved = [[0, 6]]
  const { normal } = packed(input).g.attributes
  for (const i of [0, 1, 3, 5]) {
    expect(normal.getX(i)).toBeCloseTo(0)
    expect(normal.getY(i)).toBeCloseTo(Math.SQRT1_2, 4)
    expect(normal.getZ(i)).toBeCloseTo(Math.SQRT1_2, 4)
  }
  expect(normal.getZ(2)).toBeCloseTo(1)
  expect(normal.getX(6)).toBeCloseTo(1)
})

test('a cool canopy wash leaves the room mask and unlit panes untouched', async () => {
  const {neutralWash}=await import('../src/lighting')
  const input=batch()
  input.lamps=[[0,1,-1]]
  input.uplights=[[0,6,()=>neutralWash(.43)]]
  const {glow}=packed(input)
  expect(glow(0)).toBe(-1)
  expect(glow(1)).toBeCloseTo(-1.43)
  expect(glow(2)).toBe(0)
  expect(glow(5)).toBeCloseTo(-1.43)
})


function square() {
  const src = batch()
  src.p.set([0,0,0, 1,0,0, 0,1,0, 0,1,0, 1,0,0, 1,1,0])
  src.c.fill(.512)
  src.panes.fill(2)
  src.lamps = []
  src.trim = [3,6]
  return src
}

test.each(['position','normal','color','lamp','glazing','identical'])('shared corners retain independent %s values, trim spans and original survey positions', key => {
  const src = square()
  if (key === 'color') src.c[9] += 0.817
  if (key === 'lamp') src.lamps = [[3,1,-1]]
  if (key === 'glazing') src.panes[3] += 128
  const g = packBatch(src,finishTable())
  if (key === 'position' || key === 'normal') g.attributes[key].setX(3, 0.817 + g.attributes[key].getX(3))
  const attrs = Object.entries(g.attributes).map(([k,a]) => [k, a.array.slice()])
  shareCorners(g)
  expect(g.attributes.position.count).toBe(key === 'identical' ? 4 : 5)
  expect(src.p).toEqual(attrs[0][1])
  expect(g.userData.trim).toEqual([3,6])
  for (const [k, expected] of attrs) {
    const { itemSize:n, array } = g.attributes[k]
    for (let i=0;i<expected.length;i++)
      expect(array[g.index.array[Math.floor(i/n)]*n+i%n]).toBe(expected[i])
  }
  const m = district(new T.Mesh(g))
  m.userData.range(new T.Vector3(0,0,350),false,false,'high')
  expect([...m.geometry.index.array]).toEqual([0,1,2])
  m.userData.range(new T.Vector3(),false,false,'high')
  expect(m.geometry.index.count).toBe(6)
})

test('distant posts reuse compacted corners in the same tile', () => {
  const scene = new T.Scene(), g = packBatch(square(),finishTable())
  shareCorners(g)
  tileMesh(scene, new T.Mesh(g), 10, [0], {count:6,simplified:[3,4,5]})
  const post = scene.children[0]
  post.userData.range(new T.Vector3(0,0,280),false,false,'high')
  expect(post.geometry.drawRange).toEqual({start:0,count:3})
  expect([...post.geometry.index.array.slice(0,3)]).toEqual([2,1,3])
})
