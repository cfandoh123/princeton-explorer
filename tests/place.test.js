import { test, expect } from 'vitest'
import campus from '../public/data/princeton/campus.json'
import stars from '../public/data/stars.json'
import { frame, inFrame, inSurvey, local, place, survey } from '../src/place'
import { afternoon, bodyPosition, clock, localDateTime, localTime, skyRotation, starVector, toHorizon } from '../src/astro'
import { bounds } from '../src/geo'

test('the site is Princeton, on Eastern time', () => {
  expect(place.timezone).toBe('America/New_York')
  expect(place.lat).toBeCloseTo(40.346, 3)
  expect(place.lon).toBeCloseTo(-74.656, 3)
  expect(local(place.lat, place.lon)).toEqual([0, 0])
  // East is positive x and south is positive z.
  expect(local(place.lat, place.lon + .001)[0]).toBeGreaterThan(80)
  expect(local(place.lat - .001, place.lon)[1]).toBeGreaterThan(100)
})

// Nassau Hall stands at 40.3487 N, 74.6593 W.
test('a known landmark projects onto its mapped footprint', () => {
  const hall = campus.buildings.find((b) => b.name === 'Nassau Hall')
  const [l, t, r, d] = bounds(hall.p)
  const [x, z] = local(40.3487, -74.6593)
  expect(x).toBeGreaterThan(l - 10)
  expect(x).toBeLessThan(r + 10)
  expect(z).toBeGreaterThan(t - 10)
  expect(z).toBeLessThan(d + 10)
})

test('one square frame holds the whole surveyed ground', () => {
  expect(frame.size % 64).toBe(0)
  expect(frame.size).toBeGreaterThanOrEqual(Math.max(survey.width, survey.height))
  for (const [x, z] of [[survey.x0, survey.z0], [survey.x1, survey.z1]]) expect(inFrame(x, z, -1)).toBe(true)
  expect(inSurvey(0, 0)).toBe(true)
  expect(inSurvey(survey.x1 + 1, 0)).toBe(false)
  expect(inSurvey(survey.x0 + 3, 0, 5)).toBe(false)
  // The origin is the survey's zero of height.
  expect(survey.datum).toBeGreaterThan(40)
  expect(survey.datum).toBeLessThan(70)
})

test('Eastern civil time handles both daylight-saving boundaries', () => {
  expect(localTime('2025-03-09T02:30')).toBeUndefined()
  expect(localTime('2025-03-09T01:30')).toBe(Date.parse('2025-03-09T06:30Z'))
  expect(localTime('2025-03-09T03:30')).toBe(Date.parse('2025-03-09T07:30Z'))
  // The first of a repeated autumn hour is the daylight one.
  expect(localTime('2025-11-02T01:30')).toBe(Date.parse('2025-11-02T05:30Z'))
  expect(localDateTime(Date.parse('2025-11-02T06:30Z'))).toBe('2025-11-02T01:30')
  expect(localTime('2025-07-04T12:00')).toBe(Date.parse('2025-07-04T16:00Z'))
  expect(localTime('2025-12-25T12:00')).toBe(Date.parse('2025-12-25T17:00Z'))
  expect(localDateTime(afternoon(Date.parse('2025-06-21T07:10Z')))).toBe('2025-06-21T14:30')
  expect(clock(Date.parse('2025-12-25T17:05Z'))).toMatch(/^12:05\sPM$/)
})

// Independent unrefracted Astropy AltAz at 40.346 N, 74.656 W, 54.63 m.
const catalog = new Map(stars.map((s) => [s[3], s]))
test.each([
  [2491, 213.242, 26.061], [424, 359.18, 40.384], [1713, 238.46, 20.848],
  ['Mars', 203.968, 72.083], ['Jupiter', 269.239, 35.851], ['Moon', 352.972, -70.853],
])('winter Princeton sky position for %s', (id, azimuth, altitude) => {
  const ms = Date.parse('2025-01-02T07:00Z')
  const eq = catalog.has(id) ? starVector(catalog.get(id), ms) : bodyPosition(id, ms).eq
  const [x, y, z] = toHorizon(skyRotation(ms), eq)
  const deg = 180 / Math.PI
  const turn = Math.abs((Math.atan2(x, -z) * deg + 360) % 360 - azimuth)
  expect(Math.min(turn, 360 - turn)).toBeLessThan(.1)
  expect(Math.abs(Math.asin(y) * deg - altitude)).toBeLessThan(.1)
})
