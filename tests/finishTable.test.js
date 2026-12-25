import * as T from 'three'
import { expect, test } from 'vitest'
import { finishTable } from '../src/finishTable'

const half = T.DataUtils.toHalfFloat

function surfaces(table, rows) {
  return table.attribute(
    new Float32Array(rows.flatMap((row) => row.slice(0, 3))),
    new Uint16Array(rows.map((row) => half(row[3]))),
  )
}

test('campus batches reuse exact half-float colours and signed light values', () => {
  const a = [0.001, 0.015, 1.3, -1]
  const b = [0.001, 0.015, 1.3, 0]
  const c = [0.001, 0.015, 1.3, -1.75]
  const d = [0.001, 0.015, 1.3, 2.4]
  const table = finishTable()
  const one = surfaces(table, [a, a, b, c, d, b])
  const two = surfaces(table, [c, d, a, b])
  expect(one.array).toEqual(new Uint16Array([0, 0, 1, 2, 3, 1]))
  expect(two.array).toEqual(new Uint16Array([2, 3, 0, 1]))
  const map = table.texture()
  expect(map.type).toBe(T.HalfFloatType)
  expect(map.generateMipmaps).toBe(false)
  expect(map.magFilter).toBe(T.NearestFilter)
  expect(map.minFilter).toBe(T.NearestFilter)
  const { data, width, height } = map.image
  expect(width * height * 4).toBe(data.length)
  expect(Array.from(data.subarray(0, 16))).toEqual([a, b, c, d].flat().map(half))
})

test('an expanded campus never wraps a late finish onto the first', () => {
  const table = finishTable()
  const count = 65538
  const c = new Float32Array(count * 3)
  for (let i = 0; i < count; i++) {
    c[i * 3] = (i >>> 10) / 64
    c[i * 3 + 1] = 0.25
    c[i * 3 + 2] = (i & 1023) / 1024
  }
  const ids = table.attribute(c, new Uint16Array(count))
  const { data } = table.texture().image
  for (const i of [0, 255, 256, 65535, 65536, 65537]) {
    expect(ids.getX(i)).toBe(i)
    expect(Array.from(data.subarray(i * 4, i * 4 + 4))).toEqual(
      [...c.slice(i * 3, i * 3 + 3), 0].map(half),
    )
  }
})
