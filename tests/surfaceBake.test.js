import { test, expect } from 'vitest'
import { LinearFilter, RedFormat } from 'three'
import { edgeDistances } from '../src/surfacePixels'
import { plantingCoverage, plantingField } from '../src/surfaceBake'

// A square painted plan: lawn on the left half, then paving, asphalt and water.
const w = 24
const tones = { lawn: [145, 187, 96], paving: [214, 204, 185], asphalt: [112, 118, 124], water: [61, 119, 145] }
const pixels = new Uint8ClampedArray(w * w * 4)
for (let j = 0; j < w; j++)
  for (let i = 0; i < w; i++) {
    const tone = i < w / 2 ? tones.lawn : j < 8 ? tones.paving : j < 16 ? tones.asphalt : tones.water
    pixels.set([...tone, 255], (j * w + i) * 4)
  }
const ctx = { canvas: { width: w }, getImageData: () => ({ data: pixels.slice() }) }

test('only planted ground counts as cover', () => {
  const cover = plantingCoverage(ctx)
  expect(cover.length).toBe(w * w)
  for (let j = 0; j < w; j++) {
    expect(cover[j * w + 3]).toBe(255)
    expect(cover[j * w + w - 3]).toBe(0)
  }
})

test('the lawn edge is a signed distance about its middle value', () => {
  const field = plantingField(ctx)
  expect(field.image.width).toBe(w)
  expect(field.format).toBe(RedFormat)
  expect(field.magFilter).toBe(LinearFilter)
  expect(field.flipY).toBe(true)
  expect(field.image.data).toEqual(edgeDistances(plantingCoverage(ctx), w, true, 1))
  const row = 12 * w
  // Planted ground is the low side. Deep in the lawn, deep in the paving,
  // and one step either side of the edge.
  expect(field.image.data[row + 4]).toBe(1)
  expect(field.image.data[row + w - 5]).toBe(255)
  expect(field.image.data[row + w / 2 - 1]).toBeLessThan(128)
  expect(field.image.data[row + w / 2]).toBeGreaterThan(128)
})
