import { readFileSync } from 'node:fs'
import { test, expect } from 'vitest'
import campus from '../public/data/princeton/campus.json'
import terrain from '../public/data/princeton/terrain.json'
import relief from '../public/data/princeton/relief.json'
import { frame, survey } from '../src/place'
import { apron } from '../src/relief'
import { isStreet } from '../src/streets'
import { waterEdges } from '../src/water'
import { bounds, buildingIndex, occupied } from '../src/geo'
import { mapPassages } from '../src/passages'
import { packHeights, unpackHeights } from '../src/heights'

const signed = (ring) => ring.reduce((sum, [x, z], i) => {
  const [X, Z] = ring[(i + 1) % ring.length]
  return sum + x * Z - X * z
}, 0) / 2

test('every footprint winds the way the wall and roof builders expect', () => {
  expect(campus.buildings.length).toBeGreaterThan(1500)
  for (const b of campus.buildings) {
    expect(signed(b.p)).toBeLessThan(0)
    for (const hole of b.holes) expect(signed(hole)).toBeGreaterThan(0)
    expect(b.h).toBeGreaterThan(1.5)
    expect(b.h).toBeLessThan(70)
    expect(['lidar', 'estimate', 'building:levels']).toContain(b.source)
    if (b.roof) expect(b.roof[1] - b.roof[0]).toBeGreaterThanOrEqual(2)
    if (b.pitch) {
      expect(b.pitch[0]).toBeGreaterThanOrEqual(0)
      expect(b.pitch[0]).toBeLessThanOrEqual(1)
    }
  }
})

test('the survey measures the landmarks it should, and tells slate from flat', () => {
  const named = (name) => campus.buildings.find((b) => b.name === name)
  for (const name of ['Nassau Hall', 'Princeton University Chapel', 'Blair Hall', 'Holder Hall', 'McCosh Hall'])
    expect(named(name).pitch[0], name).toBeGreaterThan(.5)
  for (const name of ['Jadwin Hall', 'Fine Hall', 'Carl Icahn Laboratory', 'Friend Center', 'Firestone Library'])
    expect(named(name).pitch[0], name).toBeLessThan(.3)
  for (const name of ['Nassau Hall', 'Princeton University Chapel', 'Firestone Library'])
    expect(named(name).source).toBe('lidar')
  // The Chapel's nave is the tallest roof on the old campus.
  expect(named('Princeton University Chapel').h).toBeGreaterThan(24)
  expect(named('Nassau Hall').h).toBeGreaterThan(9)
  expect(named('Nassau Hall').h).toBeLessThan(15)
})

test('paths, ground and water are the kinds the engine draws', () => {
  const kinds = new Set(campus.paths.map((p) => p[2]))
  for (const kind of ['footway', 'steps', 'residential', 'service']) expect(kinds.has(kind)).toBe(true)
  expect(isStreet('residential')).toBe(true)
  expect(isStreet('primary')).toBe(true)
  expect(isStreet('footway')).toBe(false)
  expect(isStreet('steps')).toBe(false)
  for (const [, , kind] of campus.areas.map((a) => [a[0], a[2], a[1]]))
    expect(['grass', 'water', 'lot', 'pitch', 'wood', 'paved']).toContain(kind)
  expect(campus.areas.some((a) => a[1] === 'water' && a[2] === 'Lake Carnegie')).toBe(true)
  for (const cover of new Set(campus.paths.map((p) => p[4]).filter(Boolean)))
    expect(['bridge', 'tunnel', 'arch']).toContain(cover)
})

test('a footpath that runs through a building is an archway', () => {
  const solid = campus.buildings.map((b) => {
    const xs = b.p.map((q) => q[0]), zs = b.p.map((q) => q[1])
    return { ...b, bounds: [Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs)], top: Infinity }
  })
  const at = buildingIndex(solid)
  const soft = new Set(['footway', 'path', 'cycleway', 'pedestrian', 'track', 'steps'])
  let arches = 0
  for (const [line, , kind, , cover] of campus.paths) {
    if (cover === 'arch') arches++
    if (!soft.has(kind) || cover) continue
    // Walk the path in half-metre steps and measure each stretch indoors.
    let run = 0, entered = false, first = true
    for (let i = 1; i < line.length; i++) {
      const [x, z] = line[i - 1], [X, Z] = line[i], steps = Math.max(1, Math.ceil(Math.hypot(X - x, Z - z) / .5))
      for (let k = i === 1 ? 0 : 1; k <= steps; k++) {
        const indoors = !!at(x + (X - x) * k / steps, z + (Z - z) * k / steps)
        if (indoors) {
          if (!run) entered = !first
          run += Math.hypot(X - x, Z - z) / steps
        } else {
          // Entered and left again: a clipped corner, an atrium or a garage, never a hall.
          if (run && entered) expect(run < 4.5 || run > 29, `${kind} near ${x.toFixed(0)}, ${z.toFixed(0)} runs ${run.toFixed(1)} m indoors`).toBe(true)
          run = 0
        }
        first = false
      }
    }
  }
  // The archways the map tags as passages or as tunnels, and those it leaves untagged.
  expect(arches).toBeGreaterThan(65)
  const through = (name) => campus.paths.filter(([line, , , , cover]) => cover === 'arch' &&
    line.some(([x, z], i) => i && at((x + line[i - 1][0]) / 2, (z + line[i - 1][1]) / 2)?.name === name)).length
  expect(through('East Pyne Hall')).toBe(2)
  expect(through('Holder Hall')).toBe(3)
  expect(through('Pyne Hall')).toBe(3)
  expect(through('1879 Hall')).toBe(1)
  // No footpath is left as a tunnel through a building.
  for (const [line, , kind, , cover] of campus.paths)
    if (cover === 'tunnel' && soft.has(kind))
      expect(line.every(([x, z], i) => !i || !at((x + line[i - 1][0]) / 2, (z + line[i - 1][1]) / 2))).toBe(true)
  // The arch between McCosh and Dickinson halls.
  const mccosh = solid.find((b) => b.name === 'McCosh Hall')
  // An arch starts and ends just outside the walls, so look between its points.
  expect(campus.paths.some(([line, , , , cover]) => cover === 'arch' &&
    line.some(([x, z], i) => i && at((x + line[i - 1][0]) / 2, (z + line[i - 1][1]) / 2) === mccosh))).toBe(true)
})

test('no building stands in the way of a walker in any archway', () => {
  const halls = campus.buildings.map((b) => ({ ...b, bounds: bounds(b.p), base: 0, top: b.h + 1, fabric: { eave: b.h } }))
  mapPassages({ buildings: halls, paths: campus.paths }, () => 0)
  const at = buildingIndex(halls)
  let arches = 0
  for (const [line, , , , cover] of campus.paths) {
    if (cover !== 'arch') continue
    arches++
    for (let i = 1; i < line.length; i++) {
      const [x, z] = line[i - 1], [X, Z] = line[i], steps = Math.max(1, Math.ceil(Math.hypot(X - x, Z - z) / .2))
      for (let k = 0; k <= steps; k++) {
        const px = x + (X - x) * k / steps, pz = z + (Z - z) * k / steps
        // The walker's own probes: the centre and a body's width to each side, at head height.
        for (const [dx, dz] of [[0, 0], [.22, 0], [-.22, 0], [0, .22], [0, -.22]])
          expect(at(px + dx, pz + dz, 1.86)?.name, `archway at ${px.toFixed(1)}, ${pz.toFixed(1)}`).toBeUndefined()
      }
    }
  }
  expect(arches).toBe(73)
})

test('the ground survey and regional terrain cover what the game renders', () => {
  expect(relief.width * relief.height).toBe(survey.width * survey.height)
  const reach = terrain.near.n * terrain.near.step
  // The near grid lies under the whole ground mesh, apron included.
  expect(reach).toBeGreaterThanOrEqual(Math.abs(frame.x) + frame.half + apron)
  expect(reach).toBeGreaterThanOrEqual(Math.abs(frame.z) + frame.half + apron)
  expect(terrain.far.n * terrain.far.step).toBeGreaterThanOrEqual(30000)
  // No spike or pit survives in the regional grid.
  expect(Math.max(...terrain.far.h)).toBeLessThan(320)
  expect(Math.min(...terrain.far.h)).toBeGreaterThan(-40)
})

test('the lake stops a walker, and a bridge and dry land do not', () => {
  const wet = waterEdges(campus)
  const lake = campus.areas.find((a) => a[2] === 'Lake Carnegie')[0]
  const middle = lake.reduce((sum, [x, z]) => [sum[0] + x / lake.length, sum[1] + z / lake.length], [0, 0])
  // The lake curves. Find a point of open water near its middle.
  const open = [0, 10, 20, 40, 80].flatMap((r) => [[r, 0], [-r, 0], [0, r], [0, -r]])
    .map(([dx, dz]) => [middle[0] + dx, middle[1] + dz]).find(([x, z]) => wet(x, z))
  expect(open).toBeDefined()
  expect(wet(0, 0)).toBe(false)
  const island = [[40, 40], [60, 40], [60, 60], [40, 60]]
  const pond = waterEdges({
    areas: [[[[0, 0], [100, 0], [100, 100], [0, 100]], 'water', '', [island]]],
    paths: [[[[-5, 20], [105, 20]], 4, 'footway', '', 'bridge']],
  })
  expect(pond(80, 80)).toBe(true)
  expect(pond(50, 50)).toBe(false)
  expect(pond(50, 20)).toBe(false)
  expect(pond(50, 24)).toBe(true)
  expect(pond(-.5, 80, 1)).toBe(true)
  expect(pond(-3, 80, 1)).toBe(false)
})

test('a building blocks its footprint up to its roof, but not its court or archway', () => {
  const hall = {
    p: [[0, 0], [0, 30], [40, 30], [40, 0]], holes: [[[10, 10], [30, 10], [30, 20], [10, 20]]],
    bounds: [0, 0, 40, 30], base: 2, top: 14,
    passages: [{ span: [[20, -2], [20, 12]], half: 2, top: 6 }],
  }
  expect(occupied([hall], 5, 5, 3)).toBe(hall)
  expect(occupied([hall], 5, 5, 15)).toBeUndefined()
  expect(occupied([hall], 20, 15, 3)).toBeUndefined()
  expect(occupied([hall], 20, 5, 3)).toBeUndefined()
  expect(occupied([hall], 20, 5, 7)).toBe(hall)
  expect(occupied([hall], 24, 5, 3)).toBe(hall)
  const at = buildingIndex([hall])
  expect(at(5, 5, 3)).toBe(hall)
  expect(at(-5, 5, 3)).toBeFalsy()
  expect(at(20, 5, 3)).toBeFalsy()
})

test('packed survey heights unpack to the same samples', () => {
  const samples = Int16Array.from({ length: 4000 }, (_, i) => Math.round(2000 * Math.sin(i / 37) + 1500 * Math.cos(i / 5)))
  // The same samples as one row, as a grid, and as a grid with a short last row.
  for (const width of [undefined, 80, 64, 37, 1])
    expect(unpackHeights(packHeights(samples, width), width)).toEqual(samples)
  // The largest steps the survey's sixteen bits can hold, in every direction.
  const steep = Int16Array.from([-32768, 32767, -32768, 32767, 32767, -32768, 0, -1, 1, 32767, -32768, 12])
  for (const width of [undefined, 3, 4]) expect(unpackHeights(packHeights(steep, width), width)).toEqual(steep)
  // A tilted plane is guessed exactly, so everything past its first row and column packs to zeros.
  const plane = Int16Array.from({ length: 60 * 40 }, (_, i) => 500 + 3 * (i % 60) - 7 * Math.floor(i / 60))
  const packed = packHeights(plane, 60)
  expect(unpackHeights(packed, 60)).toEqual(plane)
  expect(packed.filter(Boolean).length).toBeLessThan(2 * (60 + 40))
})

test('the packed survey of this campus unpacks to the survey', () => {
  const file = readFileSync('public/data/princeton/relief.bin')
  const samples = new Int16Array(file.buffer, file.byteOffset, file.length / 2)
  expect(samples.length).toBe(relief.width * relief.height)
  const unpacked = unpackHeights(packHeights(samples, relief.width), relief.width)
  let different = 0
  for (let i = 0; i < samples.length; i++) if (unpacked[i] !== samples[i]) different++
  expect(different).toBe(0)
})
