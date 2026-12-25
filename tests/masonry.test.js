import { test, expect } from 'vitest'
import { laid, layerCount, lay, masonryPixels } from '../src/masonryPixels'
import { depthOf, laidPars, onLayer, tileOf } from '../src/masonry'

// Small pictures keep the tests quick. The layout is the same at any size.
const size = 256
const data = masonryPixels(size)
const names = Object.keys(laid)
const layer = (name, from = data, width = size) =>
  from.subarray(laid[name].layer * width * width * 4, (laid[name].layer + 1) * width * width * 4)
function mean(pixels, channel) {
  let sum = 0
  for (let i = channel; i < pixels.length; i += 4) sum += pixels[i]
  return sum / (pixels.length / 4)
}
const share = (pixels, channel) => mean(pixels, channel) / 255

test('every layer is painted all over', () => {
  expect(data.length).toBe(size * size * 4 * layerCount)
  for (const name of names) {
    const pixels = layer(name)
    let blank = 0
    // A painted pixel always has some tone. Only an untouched one is zero.
    for (let i = 0; i < pixels.length; i += 4) if (!pixels[i]) blank++
    expect(blank, name).toBe(0)
  }
})

test('a wall keeps its own colour when seen from far away', () => {
  // The graphics card averages the picture with distance. That average
  // must be close to "no change", or whole buildings would shift colour.
  for (const name of names) {
    expect(Math.abs(mean(layer(name), 0) - 128), name + ' tone').toBeLessThan(8)
    expect(Math.abs(mean(layer(name), 1) - 128), name + ' warmth').toBeLessThan(20)
  }
})

test('courses fill the picture and every course ends where it began', () => {
  for (const name of names) {
    const rows = lay(name)
    expect(rows[0].y0).toBe(0)
    expect(rows.at(-1).y1).toBeCloseTo(laid[name].height, 9)
    rows.forEach((row, index) => {
      if (index) expect(row.y0).toBeCloseTo(rows[index - 1].y1, 9)
      expect(row.y1 - row.y0).toBeGreaterThan(0.05)
      row.units.forEach((unit, k) => {
        expect(unit.x1 - unit.x0, name + ' unit').toBeGreaterThan(0.09)
        if (k) expect(unit.x0).toBeCloseTo(row.units[k - 1].x1, 9)
      })
      // One picture further on, so the layer repeats without a seam.
      expect(row.units.at(-1).x1).toBeCloseTo(row.units[0].x0 + laid[name].width, 9)
    })
  }
})

test('upright joints do not line up from one course to the next', () => {
  for (const name of ['rubble', 'slate', 'flags']) {
    const rows = lay(name), width = laid[name].width
    let aligned = 0
    for (let r = 1; r < rows.length; r++)
      for (const unit of rows[r].units)
        for (const other of rows[r - 1].units) {
          const gap = Math.abs((((unit.x0 - other.x0) % width) + 1.5 * width) % width - 0.5 * width)
          if (gap < 0.02) aligned++
        }
    expect(aligned, name).toBe(0)
  }
})

test('brick has a course of headers every sixth course', () => {
  const rows = lay('brick')
  expect(rows.length).toBe(48)
  rows.forEach((row, index) => expect(row.units.length, 'course ' + index).toBe(index % 6 === 5 ? 48 : 24))
})

test('stone courses differ in height, and brick courses do not', () => {
  const rises = (name) => new Set(lay(name).map((row) => (row.y1 - row.y0).toFixed(3)))
  expect(rises('rubble').size).toBeGreaterThan(3)
  expect(rises('flags').size).toBeGreaterThan(2)
  expect(rises('brick').size).toBe(1)
  expect(rises('ashlar').size).toBe(1)
})

test('mortar takes a believable share of each surface', () => {
  const limits = { rubble: [0.05, 0.14], ashlar: [0.01, 0.06], brick: [0.12, 0.23], slate: [0.05, 0.14], flags: [0.015, 0.07] }
  for (const name of names) {
    const mortar = share(layer(name), 2)
    expect(mortar, name).toBeGreaterThan(limits[name][0])
    expect(mortar, name).toBeLessThan(limits[name][1])
  }
})

test('no line of mortar runs down the edge where the picture repeats', () => {
  for (const name of ['rubble', 'slate', 'flags']) {
    const pixels = layer(name)
    for (const column of [0, size - 1]) {
      let sum = 0
      for (let row = 0; row < size; row++) sum += pixels[4 * (row * size + column) + 2]
      expect(sum / size / 255, name + ' column ' + column).toBeLessThan(0.3)
    }
  }
})

test('a slate is thickest at its lower edge and shades the course below', () => {
  const pixels = layer('slate')
  const courses = lay('slate').length
  const deep = size / courses // pixels in one course
  let top = 0, bottom = 0, shadeTop = 0, shadeBottom = 0
  for (let course = 0; course < courses; course++)
    for (let x = 0; x < size; x++) {
      const first = 4 * (Math.round(course * deep) * size + x)
      const last = 4 * ((Math.round((course + 1) * deep) - 1) * size + x)
      top += pixels[first + 3]
      bottom += pixels[last + 3]
      shadeTop += pixels[first + 2]
      shadeBottom += pixels[last + 2]
    }
  expect(bottom).toBeGreaterThan(1.5 * top)
  expect(shadeTop).toBeGreaterThan(3 * shadeBottom)
})

test('stone stands out from its joints', () => {
  for (const name of ['rubble', 'ashlar', 'brick', 'flags']) {
    const pixels = layer(name)
    let face = 0, faces = 0, joint = 0, joints = 0
    for (let i = 0; i < pixels.length; i += 4) {
      if (pixels[i + 2] > 230) (joint += pixels[i + 3]), joints++
      else if (!pixels[i + 2]) (face += pixels[i + 3]), faces++
    }
    expect(faces, name).toBeGreaterThan(0)
    // Fine joints are thinner than one pixel of these small test pictures.
    if (joints) expect(joint / joints, name).toBeLessThan(0.25 * (face / faces))
    expect(face / faces, name).toBeGreaterThan(90)
  }
})

test('the pictures come out the same every time, at any size', () => {
  expect(Buffer.from(masonryPixels(size)).equals(Buffer.from(data))).toBe(true)
  const small = masonryPixels(size / 2)
  for (const name of names) {
    const a = share(layer(name), 2), b = share(layer(name, small, size / 2), 2)
    expect(Math.abs(a - b), name).toBeLessThan(0.25 * a)
    expect(Math.abs(mean(layer(name), 0) - mean(layer(name, small, size / 2), 0)), name).toBeLessThan(4)
  }
})

test('the shaders are told where each layer is and how deep', () => {
  expect(onLayer('flags', 'metres')).toBe('vec3(metres/vec2(9.6,9.6),4.)')
  expect(onLayer('brick', 'st')).toBe('vec3(st/vec2(5.064,4.272),2.)')
  expect(tileOf('brick')).toBe('vec2(5.064,4.272)')
  expect(tileOf('slate')).toBe(`vec2(${laid.slate.width},${laid.slate.height})`)
  expect(new Set(names.map((name) => laid[name].layer))).toEqual(new Set([0, 1, 2, 3, 4]))
  for (const name of names) {
    expect(Number(depthOf(name))).toBeGreaterThan(0.004)
    expect(Number(depthOf(name))).toBeLessThan(0.05)
  }
})

test('relief reads its slope from the picture, never from one dot to the next on screen', () => {
  // The slope of a height taken between neighbouring dots on screen steps
  // in blocks of four dots and speckles thin joints. The height picture is
  // read again a pixel further on instead.
  expect(laidPars).toContain('vec2 climb(')
  expect(laidPars).toContain('vec3 tilt(')
  expect(laidPars).toContain('textureSize(masonry,0)')
  expect(laidPars).not.toMatch(/dFd[xy]\(h\)/)
  // Only where a point lies, in space and on the surface, is compared across dots.
  expect([...laidPars.matchAll(/dFd[xy]\((\w+)\)/g)].map((found) => found[1]).sort()).toEqual(['at', 'at', 'p', 'p'])
})
