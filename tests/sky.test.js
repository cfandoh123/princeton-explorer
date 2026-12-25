import { test, expect, vi } from 'vitest'
import stars from '../public/data/stars.json'
import {
  afternoon, bodyPosition, localDateTime, lunar, localTime,
  skyRotation, starVector, toHorizon,
} from '../src/astro'
import { starNames, figures } from '../src/skyGuide'

// The reference values below were computed independently for this site.
// The ephemeris itself is the same anywhere, so check it where the
// references exist. tests/place.test.js covers the Princeton site.
vi.mock('../src/place.js', () => ({
  place: { lat: 34.1377, lon: -118.1253, timezone: 'America/Los_Angeles' },
  survey: { datum: 230 },
}))

test('Pacific civil time handles both DST boundaries and a midnight', () => {
  expect(localTime('2025-03-09T02:30')).toBeUndefined()
  expect(localTime('2025-03-09T03:30')).toBe(Date.parse('2025-03-09T10:30Z'))
  expect(localTime('2025-11-02T01:30')).toBe(Date.parse('2025-11-02T08:30Z'))
  expect(localDateTime(Date.parse('2025-11-02T09:30Z'))).toBe('2025-11-02T01:30')
  expect(localDateTime(afternoon(Date.parse('2025-06-21T07:10Z')))).toBe('2025-06-21T14:30')
  expect(localDateTime(afternoon(Date.parse('2025-01-02T07:10Z')))).toBe('2025-01-01T14:30')
})

const catalog = new Map(stars.map(s => [s[3], s]))
test('catalog and stick figures use unique HR identifiers through magnitude 6.5', () => {
  expect(catalog.size).toBe(8404)
  expect(stars.length).toBe(catalog.size)
  expect(Math.max(...stars.map(s => s[2]))).toBe(6.5)
  expect(catalog.get(2491)).toEqual([101.287083, -16.716111, -1.46, 2491, 0, -553, -1205])
  for (const id of [...Object.values(figures).flat(2), ...Object.keys(starNames).map(Number)])
    expect(catalog.has(id)).toBe(true)
})

// Independent unrefracted Astropy AltAz, 34.1377 N, 118.1253 W, 230 m.
// See scripts/check_sky.py for four seasons of full-catalog comparisons.
test.each([
  [2491, 164.775, 37.741], [424, 359.484, 34.596], [1713, 194.649, 46.618],
  ['Mars', 99.072, 57.303], ['Jupiter', 235.417, 70.391],
  ['Venus', 274.280, -29.802], ['Saturn', 270.375, -14.693],
  ['Mercury', 33.242, -76.101], ['Moon', 275.744, -48.219],
])('winter sky position at the reference site for %s', (id, azimuth, altitude) => {
  const ms = Date.parse('2025-01-02T07:00Z')
  const eq = catalog.has(id) ? starVector(catalog.get(id), ms) : bodyPosition(id, ms).eq
  const [x,y,z] = toHorizon(skyRotation(ms), eq)
  const deg = 180 / Math.PI
  expect(Math.abs((Math.atan2(x, -z) * deg + 360) % 360 - azimuth)).toBeLessThan(.1)
  expect(Math.abs(Math.asin(y) * deg - altitude)).toBeLessThan(.1)
})

test('full Moon diameter and illumination have physical scale', () => {
  const moon = lunar(Date.parse('2025-01-13T22:27Z'))
  expect(moon.phase).toBeGreaterThan(.99)
  const diameter = moon.radius * 360 / Math.PI
  expect(diameter).toBeGreaterThan(.48)
  expect(diameter).toBeLessThan(.58)
})
