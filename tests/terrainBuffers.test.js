import { describe, test, expect } from 'vitest'
import { PlaneGeometry } from 'three'
import { surveyNormals, terrainBuffers, terrainGrid } from '../src/terrainGrid'
import { lightMap } from '../src/lighting'
import { frame } from '../src/place'

describe('terrain rendering uses the same triangles as movement', () => {
  test.each([3, 257])('keeps Three.js winding and the exact plane diagonal at %i columns', n => {
    const xs = Array.from({ length: n }, (_, i) => i * 0.82 - 40)
    const zs = Array.from({ length: n }, (_, i) => i * 0.34 + 8)
    const floor = (x,z) => Math.sin(x + z) / 4
    const mesh = terrainBuffers(xs, zs, floor)
    const plane = new PlaneGeometry(2000, 2000, n - 1, n - 1)
    for (const [j, z] of zs.entries()) for (const [i, x] of xs.entries()) {
      plane.attributes.position.setXYZ(j*n+i, x, floor(x,z), z)
      plane.attributes.uv.setXY(j*n+i, .5 + (x - frame.x)/frame.size, .5 - (z - frame.z)/frame.size)
    }
    plane.computeVertexNormals()
    const same = (a,b) => expect(Buffer.from(a.buffer).equals(Buffer.from(b.buffer))).toBe(true)
    same(mesh.index.array, plane.index.array)
    for (const key of ['position','normal','uv']) same(mesh.attributes[key].array, plane.attributes[key].array)
    const { elevation } = terrainGrid(mesh)
    expect(elevation(xs[1], zs[1])).toBeCloseTo(floor(xs[1], zs[1]), 5)
  })
  test('rebuild normals for the displaced mountain plane in the original buffers', () => {
    const relief = new PlaneGeometry(60000, 60000, 300, 300).rotateX(-Math.PI / 2)
    const { position, normal } = relief.attributes
    for (let i = 0; i < position.count; ++i) {
      const x = position.getX(i),
        z = position.getZ(i)
      position.setY(
        i,
        Math.hypot(x, z) < 1100 ? -32 : Math.sin(x * 0.002) * 460 + Math.cos(z * 0.0002) * 125,
      )
    }
    const expected = relief.clone()
    expected.computeVertexNormals()
    surveyNormals(relief)
    expect(relief.attributes.normal).toBe(normal)
    expect(
      Buffer.from(normal.array.buffer).equals(Buffer.from(expected.attributes.normal.array.buffer)),
    ).toBe(true)
  })

  test('a compact light field still samples the same world extent and receiver height', () => {
    const image = lightMap([[frame.x + 125, 4, frame.z - 125]], () => 1, [], true).image
    expect(image.width).toBe(2048)
    const center = Math.round(image.width * (.5 + 125/frame.size))
    const pixel = (center * image.width + center) * 2
    expect(image.data[pixel]).toBeGreaterThan(0)
    // Receiver height in 40 cm steps from 48 m below the origin.
    expect(image.data[pixel+1]).toBe(Math.round((1 + 48) * 2.5))
  })
})
