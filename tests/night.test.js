import { test, expect, vi } from 'vitest'
import stars from '../public/data/stars.json'
import { localDateTime, localTime, solar } from '../src/astro.js'
import { altitude, nightWindow, observingNight, observingTime } from '../src/observatory/night.js'

// The reference values below were computed independently for this site.
// The ephemeris itself is the same anywhere, so check it where the
// references exist. tests/place.test.js covers the Princeton site.
vi.mock('../src/place.js', () => ({
  place: { lat: 34.1377, lon: -118.1253, timezone: 'America/Los_Angeles' },
  survey: { datum: 230 },
}))

const hour = 3600000
const target = (key) => ({ key, row: stars.find((row) => row[3] === key) })
const winter = '2026-12-18'
const summer = '2026-06-20'
const night = (key, date = winter) => observingNight(target(key), localTime(date + 'T21:30'))

test.each([
  ['2025-03-08', '2025-03-09', 23],
  ['2025-11-01', '2025-11-02', 25],
  ['2028-02-29', '2028-03-01', 24],
  ['2026-12-31', '2027-01-01', 24],
])('noon on %s through noon on %s stays on the local clock', (day, next, hours) => {
  const start = localTime(day + 'T12:00'),
    end = localTime(next + 'T12:00')
  expect(end - start).toBe(hours * hour)
  for (const ms of [start, start + 8 * hour, end - 1])
    expect(nightWindow(ms)).toEqual({ start, end })
  expect(nightWindow(end).start).toBe(end)
})

test('a chart spanning the date input limits has no selectable dates outside them', () => {
  const a = localTime('1900-01-01T00:00'),
    b = localTime('2100-12-31T23:59')
  for (const [ms, clamped] of [
    [a - hour, a],
    [b + hour, b + 59999],
  ]) {
    expect(observingTime(ms)).toBe(clamped)
    const n = observingNight(target('Moon'), ms)
    expect(n.start).toBeLessThanOrEqual(clamped)
    expect(n.end).toBeGreaterThan(clamped)
    expect(n.peak).toBeGreaterThanOrEqual(n.start)
  }
  expect(nightWindow(a)).toEqual({ start: a, end: a + 12 * hour })
  expect(nightWindow(b)).toEqual({ start: b + 60000 - 12 * hour, end: b + 60000 })
  for (const when of [a, b]) {
    const chart = observingNight(target('Moon'), when)
    for (const ms of [chart.rise, chart.set, chart.best].filter((t) => t !== undefined)) {
      expect(ms).toBeGreaterThanOrEqual(a)
      expect(ms).toBeLessThan(b + 60000)
    }
  }
})

test('a long November night labels repeated events and keeps each jump above the horizon', () => {
  expect(night(36, '2025-11-01').doubleRise).toBe(true)
  expect(night(785, '2025-11-01').doubleSet).toBe(true)
  for (const key of [36, 103, 785, 2491, 'Moon', 'Uranus']) {
    const n = night(key, '2025-11-01')
    for (const t of [n.rise, n.set].filter((t) => t !== undefined)) {
      expect(altitude(target(key), t)).toBeGreaterThan(0)
      expect(altitude(target(key), t + (t === n.rise ? -1000 : 1000))).toBeLessThan(0)
    }
  }
})

// Independent Astropy AltAz at the same site, no atmospheric refraction.
// UTC. The maximum is for the full period, including any daylight hours.
test.each([
  [2491, winter, '2026-12-19T03:34:56', '2026-12-19T08:47:00', '2026-12-19T13:59:01', 39.109],
  ['Moon', winter, '2026-12-18T20:33:02', '2026-12-19T03:11:00', '2026-12-19T09:54:40', 67.359],
  ['Jupiter', winter, '2026-12-19T05:22:02', '2026-12-19T11:58:00', '2026-12-19T18:33:55', 69.216],
  ['Neptune', winter, '2026-12-18T20:12:32', '2026-12-19T02:10:00', '2026-12-19T08:07:12', 55.236],
  [7001, summer, '2026-06-21T00:21:18', '2026-06-21T08:32:00', '2026-06-21T16:42:57', 85.331],
  ['Moon', summer, null, '2026-06-21T01:11:20', '2026-06-21T07:23:36', 58.168],
  ['Uranus', summer, '2026-06-21T10:59:29', '2026-06-21T17:57:40', '2026-06-21T00:59:25', 76.508],
])('%s on %s agrees with Astropy to a minute', (key, date, up, peak, down, high) => {
  const chart = night(key, date)
  for (const [actual, expected] of [
    [chart.rise, up],
    [chart.peak, peak],
    [chart.set, down],
  ]) {
    if (expected === null) expect(actual).toBeUndefined()
    else expect(Math.abs(actual - Date.parse(expected + 'Z'))).toBeLessThan(60000)
  }
  expect(Math.abs(altitude(target(key), chart.peak) - high)).toBeLessThan(0.02)
  expect(chart.dark).toBe(true)
  expect(altitude(target(key), chart.best)).toBeGreaterThan(0)
  expect(solar(chart.best).elevation).toBeLessThanOrEqual(-6)
})

test('a high point in daylight does not eclipse a lower evening opportunity', () => {
  const chart = night(7001)
  expect(chart.set).toBeLessThan(chart.rise)
  expect(solar(chart.peak).elevation).toBeGreaterThan(0)
  expect(solar(chart.best).elevation).toBeLessThanOrEqual(-6)
  expect(localDateTime(chart.best).slice(0, 10)).toBe(winter)
  const dayOnly = night(2491, summer)
  expect(dayOnly.dark).toBe(false)
  expect(dayOnly.best).toBe(dayOnly.peak)
})

test('circumpolar and far southern stars have no false crossing', () => {
  const above = night(424),
    below = night(4730)
  for (const n of [above, below]) {
    expect(n.rise).toBeUndefined()
    expect(n.set).toBeUndefined()
  }
  expect(above.dark).toBe(true)
  expect(above.points.every((p) => p.alt > 0)).toBe(true)
  expect(below.best).toBeUndefined()
  expect(below.points.every((p) => p.alt < 0)).toBe(true)
})

test('HR 3471 barely clears the ideal horizon between half-hour samples', () => {
  const n = night(3471, '2023-12-18')
  expect(n.rise).toBeLessThan(n.peak)
  expect(n.set).toBeGreaterThan(n.peak)
  expect(n.set - n.rise).toBeLessThan(hour / 4)
  expect(n.points.some((p) => p.alt > 0)).toBe(true)
  expect(altitude(target(3471), n.best)).toBeGreaterThan(0)
})
