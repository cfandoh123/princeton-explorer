import { expect, test, vi } from 'vitest'
import { Vector3 } from 'three'
import stars from '../public/data/stars.json'
import { diskFrame, paintDisk, ringAt } from '../src/observatory/surface.js'
import {
  makeAtlas,
  frameAxes,
  locate,
  sourceCoordinates,
  matches,
  stepClock,
  chooseTarget,
} from '../src/observatory/atlas'

// The reference values below were computed independently for this site.
// The ephemeris itself is the same anywhere, so check it where the
// references exist. tests/place.test.js covers the Princeton site.
vi.mock('../src/place.js', () => ({
  place: { lat: 34.1377, lon: -118.1253, timezone: 'America/Los_Angeles' },
  survey: { datum: 230 },
}))

// NASA/JPL Horizons. Geodetic site -118.1253 E, 34.1377 N, 0.230 km.
// Observer table 4,9,10,13,14,15,17,20, airless, light time and aberration.
// Numbers rounded here for direct comparison to the local ephemeris.
const night = Date.parse('2026-12-19T05:30Z')
const atlas = makeAtlas(stars)
const at = atlas.sky(night)

test.each([
  ['Moon', 243.279356, 51.585523, 1922.38, 70.01076],
  ['Jupiter', 74.91083, 1.582492, 41.3598, 99.36161],
  ['Saturn', 240.508903, 37.227642, 18.10644, 99.73551],
  ['Mars', 70.256648, -8.160287, 9.188616, 91.23777],
  ['Mercury', 287.291565, -64.536762, 4.739318, 98.00617],
])(
  'line of sight, disk diameter and true illuminated fraction for %s',
  (id, az, el, size, coverage) => {
    const obj = at.get(id)
    const direction = locate(obj.dir)
    expect(Math.abs(direction.az - az)).toBeLessThan(0.006)
    expect(Math.abs(direction.alt - el)).toBeLessThan(0.006)
    expect(Math.abs(obj.diameter - size)).toBeLessThan(size * 0.0006)
    expect(Math.abs(obj.phase * 100 - coverage)).toBeLessThan(0.02)
  },
)

test('the near side and terminator both turn toward the right selenographic coordinates', () => {
  const moon = at.get('Moon')
  const center = sourceCoordinates(moon, moon.dir.clone().negate())
  const sun = sourceCoordinates(moon, moon.light)
  expect(center.lon).toBeCloseTo(-8.32635, 1)
  expect(center.lat).toBeCloseTo(-5.48262, 1)
  expect(sun.lon).toBeCloseTo(58.096719, 1)
  expect(sun.lat).toBeCloseTo(-1.299825, 1)
})

test.each([
  ['Jupiter', 206.654793, 22.2172],
  ['Mars', 81.120169, 14.4661],
  ['Mercury', 236.715311, 10.4413],
])(
  'the central meridian and north pole of %s match the west-positive JPL convention',
  (name, lon, angle) => {
    const body = at.get(name)
    const center = sourceCoordinates(body, body.dir.clone().negate())
    expect(Math.abs(((360 - center.lon) % 360) - lon)).toBeLessThan(0.06)
    const axes = frameAxes(body.dir, true)
    const {
      north: [x, y],
    } = diskFrame(body, axes)
    expect((-Math.atan2(x, y) * 180) / Math.PI).toBeCloseTo(angle, 2)
    expect(Math.abs(axes.right.y)).toBeGreaterThan(0.1)
  },
)

test('a changing lunar phase covers the correct fraction of the disk even without the relief data', () => {
  for (const day of [2, 9, 16, 23]) {
    const moon = atlas.sky(night + day * 86400000).get('Moon')
    const frame = diskFrame(moon, frameAxes(moon.dir))
    const data = paintDisk(frame, 256)
    let lit = 0,
      count = 0
    for (let i = 0; i < data.length; i += 4)
      if (data[i + 3]) {
        count++
        lit += Number(data[i] > 12)
      }
    expect(Math.abs(lit / count - moon.phase)).toBeLessThan(0.004)
    expect(data[3]).toBe(0)
  }
})

test('Saturn leaves the Cassini Division clear and rings occult only the nearer limb', () => {
  for (const km of [73000, 120000, 133590, 139000]) expect(ringAt(km / 60268)).toBe(0)
  for (const km of [78000, 101000, 124000]) expect(ringAt(km / 60268)).toBeGreaterThan(0)
  const saturn = at.get('Saturn')
  const frame = diskFrame(saturn, frameAxes(saturn.dir))
  // A tilted ring passes in front at -y, then behind the globe at +y.
  const size = 465
  const data = paintDisk({ ...frame, light: [0, 0, 1], north: [0, Math.sqrt(0.96), 0.2] }, size)
  const channel = (x, y, c) => data[((232 - y) * size + 232 + x) * 4 + c]
  expect(channel(160, 0, 3)).toBeGreaterThan(140)
  expect(channel(199, 0, 3)).toBe(0)
  expect(channel(0, 32, 3)).toBe(255)
  expect(channel(0, -32, 3)).toBe(255)
  expect(channel(0, 32, 0)).not.toBe(channel(0, -32, 0))
})

test('the four Jovian moon offsets agree with Horizons after accounting for light travel time', () => {
  const planet = atlas.sky(Date.parse('2026-12-19T09:30Z')).get('Jupiter')
  const center = locate(planet.dir)
  for (const [name, az, el] of [
    ['Io', 112.61361, 50.550649],
    ['Europa', 112.611632, 50.548294],
    ['Ganymede', 112.636175, 50.600185],
    ['Callisto', 112.620557, 50.560088],
  ]) {
    const moon = planet.moons.find((m) => m.name === name)
    const dir = locate(moon.dir)
    expect(Math.abs(dir.az - center.az - az + 112.600097) * 3600).toBeLessThan(0.55)
    expect(Math.abs(dir.alt - center.alt - el + 50.520404) * 3600).toBeLessThan(0.55)
  }
})

test('the eyepiece faces north with east at right and stays stable at the zenith', () => {
  const north = new Vector3(0, 0, -1)
  const { right, up } = frameAxes(north)
  expect(right.x).toBeCloseTo(1)
  expect(up.y).toBeCloseTo(1)
  const overhead = frameAxes(up)
  expect(overhead.right.length()).toBeCloseTo(1)
  expect(overhead.up.length()).toBeCloseTo(1)
  expect(overhead.right.dot(overhead.up)).toBeCloseTo(0)
})

test('find faint catalog stars by exact HR identifier or the common name without losing targets below the horizon', () => {
  expect(at.size).toBe(8404 + 8)
  expect(matches(at, 'hr 2491')[0].name).toBe('Sirius')
  expect(matches(at, '2461')[0].key).toBe(2461)
  expect(matches(at, 'VEgA')[0].key).toBe(7001)
  expect(matches(at, 'Jupiter')[0].name).toBe('Jupiter')
  expect(matches(at, '99999')).toEqual([])
  expect(matches(at, '')).toContain(chooseTarget(at))
  expect(chooseTarget(at).dir.y).toBeGreaterThan(0)
  expect(at.get(424).dir.y).toBeCloseTo(0.57, 1)
  expect(stepClock(night, 1)).toBe(night + 3600000)
  expect(stepClock(Date.parse('2101-01-01T07:30Z'), 1)).toBeUndefined()
})
