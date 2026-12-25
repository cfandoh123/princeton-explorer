import { Equator, Illumination, Observer, Rotation_EQJ_HOR } from 'astronomy-engine'
import { place, survey } from './place.js'

const rad = Math.PI / 180,
  lat = place.lat * rad,
  lon = place.lon
const sin = (a) => Math.sin(a * rad),
  cos = (a) => Math.cos(a * rad)
export const days = (ms) => ms / 86400000 - 10957.5
export function horizontal(ha, dec) {
  const a = cos(dec) * cos(ha),
    b = sin(dec)
  return [
    -cos(dec) * sin(ha),
    Math.cos(lat) * a + Math.sin(lat) * b,
    Math.sin(lat) * a - Math.cos(lat) * b,
  ]
}
// NOAA solar calculator, geometric elevation and conventional apparent refraction
export function solar(ms) {
  const t = days(ms) / 36525,
    L = (280.46646 + t * (36000.76983 + 0.0003032 * t)) % 360
  const M = 357.52911 + t * (35999.05029 - 0.0001537 * t),
    e = 0.016708634 - t * (0.000042037 + 0.0000001267 * t)
  const c =
    sin(M) * (1.914602 - t * (0.004817 + 0.000014 * t)) +
    sin(2 * M) * (0.019993 - 0.000101 * t) +
    0.000289 * sin(3 * M)
  const w = 125.04 - 1934.136 * t,
    lambda = L + c - 0.00569 - 0.00478 * sin(w)
  const ob =
    23 +
    (26 + (21.448 - t * (46.815 + t * (0.00059 - 0.001813 * t))) / 60) / 60 +
    0.00256 * cos(w)
  const dec = Math.asin(sin(ob) * sin(lambda)) / rad,
    y = Math.tan((ob * rad) / 2) ** 2
  const eq =
    (4 / rad) *
    (y * sin(2 * L) -
      2 * e * sin(M) +
      4 * e * y * sin(M) * cos(2 * L) -
      0.5 * y * y * sin(4 * L) -
      1.25 * e * e * sin(2 * M))
  const ha = ((ms % 86400000) / 60000 + eq) / 4 + lon - 180
  const dir = horizontal(ha, dec),
    elevation = Math.asin(dir[1]) / rad,
    azimuth = (360 + Math.atan2(dir[0], -dir[2]) / rad) % 360
  let a = elevation,
    u = Math.tan(a * rad)
  const corr =
    a > 85
      ? 0
      : a > 5
        ? 58.1 / u - 0.07 / u ** 3 + 0.000086 / u ** 5
        : a > -0.575
          ? 1735 + a * (-518.2 + a * (103.4 + a * (-12.79 + a * 0.711)))
          : -20.772 / u
  return { dir, elevation, apparent: a + corr / 3600, azimuth, eq, lambda }
}
export function sunrise(ms) {
  const noon = localTime(localDateTime(ms).slice(0, 10) + 'T12:00')
  let lo = noon - 43200000,
    hi = noon
  for (let i = 0; i < 24; i++) {
    let mid = (lo + hi) / 2
    if (solar(mid).elevation > -0.833) hi = mid
    else lo = mid
  }
  return hi
}
const observer = new Observer(place.lat, lon, survey.datum)

// The library rotates J2000 into north, west, up including precession,
// nutation and sidereal time. Three uses east, up, south, in column order.
export function skyRotation(ms) {
  return Rotation_EQJ_HOR(new Date(ms), observer).rot.flatMap(
    ([north, west, up]) => [-west, up, -north],
  )
}
export function toHorizon(matrix, [x, y, z]) {
  return [0, 1, 2].map(
    (i) => matrix[i] * x + matrix[i + 3] * y + matrix[i + 6] * z,
  )
}

// Apply the two proper-motion components in the tangent plane. This remains
// well-conditioned at both celestial poles, without dividing by cos(dec).
export function starVector([ra, dec, , , , pmRA, pmDec], ms) {
  const years = days(ms) / 365.25
  const east = pmRA * years * rad / 3600000
  const north = pmDec * years * rad / 3600000
  const flat = cos(dec) - north * sin(dec)
  const length = Math.hypot(1, east, north)
  return [
    (flat * cos(ra) - east * sin(ra)) / length,
    (flat * sin(ra) + east * cos(ra)) / length,
    (sin(dec) + north * cos(dec)) / length,
  ]
}

export const planets = ['Mercury', 'Venus', 'Mars', 'Jupiter', 'Saturn']
export function bodyPosition(name, ms) {
  const time = new Date(ms)
  const { vec, dist } = Equator(name, time, observer, false, true)
  const { mag, phase_fraction } = Illumination(name, time)
  return {
    eq: [vec.x / dist, vec.y / dist, vec.z / dist],
    mag,
    phase: phase_fraction,
    distanceKm: dist * 149597870.7,
  }
}

export function lunar(ms) {
  const { eq, phase, distanceKm } = bodyPosition('Moon', ms)
  return {
    dir: toHorizon(skyRotation(ms), eq),
    phase,
    radius: Math.asin(1737.4 / distanceKm),
  }
}

const zone = place.timezone
const fmt = new Intl.DateTimeFormat('en-US', {
  timeZone: zone,
  hour: 'numeric',
  minute: '2-digit',
})
export const clock = (ms) => fmt.format(ms)
const wall = new Intl.DateTimeFormat('sv-SE', {
  timeZone: zone, dateStyle: 'short', timeStyle: 'short', hourCycle: 'h23',
})
export const localDateTime = (ms) => wall.format(ms).replace(' ', 'T')

// The instant a wall clock at the site shows this local date and time.
// Round-trip the zone's offsets either side of the date. A spring gap has
// no valid instant, and the first occurrence of a repeated autumn hour is
// the daylight one.
export function localTime(local) {
  const utc = Date.parse(local + 'Z')
  if (!Number.isFinite(utc)) return undefined
  const offset = (ms) => Date.parse(localDateTime(ms) + 'Z') - ms
  return [utc - offset(utc - 86400000), utc - offset(utc + 86400000)]
    .sort((a, b) => a - b)
    .find((ms) => localDateTime(ms) === local)
}
export const afternoon = (ms) =>
  localTime(localDateTime(ms).slice(0, 10) + 'T14:30')
