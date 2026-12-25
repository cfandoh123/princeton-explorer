import {
  bodyPosition,
  localDateTime,
  localTime,
  skyRotation,
  solar,
  starVector,
  toHorizon,
} from '../astro.js'

const hour = 3600000
const first = localTime('1900-01-01T00:00')
const limit = localTime('2101-01-01T00:00')
// Fast-forwarding the outdoor clock can cross the date input limits.
export const observingTime = (ms) => Math.min(limit - 1, Math.max(first, ms))
const noon = (ms) => localTime(localDateTime(ms).slice(0, 10) + 'T12:00')

// Keep the evening and following morning together even across a clock
// change. The last minute before end is selectable, end opens a new night.
export function nightWindow(ms) {
  ms = observingTime(ms)
  const today = noon(ms)
  const start = ms < today ? noon(today - 24 * hour) : today
  const end = ms < today ? today : noon(today + 24 * hour)
  return {
    start: Math.max(start, first),
    end: Math.min(end, limit),
  }
}

// Same geometric center and topocentric frame as the finder. No refracted
// horizon or upper limb correction, even for the Moon.
export function altitude({ row, key }, ms) {
  const eq = row ? starVector(row, ms) : bodyPosition(key, ms).eq
  const y = toHorizon(skyRotation(ms), eq)[1]
  return (Math.asin(Math.max(-1, Math.min(1, y))) * 180) / Math.PI
}

function crossing(f, left, right) {
  const rising = f(left) <= 0
  while (right - left > 500) {
    const mid = (left + right) / 2
    const above = f(mid) > 0
    if (above === rising) right = mid
    else left = mid
  }
  // Return the bracket on the positive side. A rise just after a minute
  // boundary must not send the camera to the minute still below it.
  return rising ? right : left
}

function extremum(f, left, right, sign) {
  while (right - left > 4000) {
    const step = (right - left) / 3
    if (sign * f(left + step) < sign * f(right - step)) left += step
    else right -= step
  }
  return (left + right) / 2
}

export function observingNight(target, ms) {
  const { start, end } = nightWindow(ms)
  const f = (t) => altitude(target, t)
  const points = []
  const step = hour / 2
  // Pad at noon, and find both upper and lower turns before testing sign.
  // A near-polar object can cross twice in a single grid interval.
  for (let t = start - step; t <= end + step; t += step) points.push({ t, alt: f(t) })
  const turns = []
  for (let i = 1; i < points.length - 1; i++) {
    const a = points[i - 1],
      b = points[i],
      c = points[i + 1]
    const sign = b.alt >= a.alt ? 1 : -1
    if (sign * (b.alt - c.alt) < 0) continue
    const t = extremum(f, a.t, c.t, sign)
    if (t > start && t < end) turns.push({ t, alt: f(t) })
  }
  points.pop()
  points.shift()
  const twilight = (t) => solar(t).elevation + 6
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1].t,
      b = points[i].t
    const daylight = twilight(a) > 0
    if (daylight === twilight(b) > 0) continue
    const t = crossing(twilight, a, b)
    // Sample just inside the dark interval so a jump there also satisfies
    // the daylight rule in the observing note.
    const inside = t + (daylight ? 1000 : -1000)
    if (inside > start && inside < end) turns.push({ t: inside, alt: f(inside) })
  }
  points.push(...turns)
  points.sort((a, b) => a.t - b.t)
  const rises = [],
    sets = []
  let highest, afterDusk
  for (let i = 0; i < points.length; i++) {
    const p = points[i],
      prev = points[i - 1]
    if (prev && prev.alt <= 0 && p.alt > 0) rises.push(crossing(f, prev.t, p.t))
    if (prev && prev.alt > 0 && p.alt <= 0) sets.push(crossing(f, prev.t, p.t))
    const sample = p.t === end ? { t: end - 1000, alt: f(end - 1000) } : p
    if (!highest || sample.alt > highest.alt) highest = sample
    if (sample.alt > 0 && twilight(sample.t) <= 0 && (!afterDusk || sample.alt > afterDusk.alt))
      afterDusk = sample
  }
  const best = afterDusk ?? (highest.alt > 0 ? highest : undefined)
  return {
    start,
    end,
    points,
    rise: rises[0],
    set: sets[0],
    doubleRise: rises.length > 1,
    doubleSet: sets.length > 1,
    peak: highest.t,
    best: best?.t,
    dark: !!afterDusk,
  }
}
