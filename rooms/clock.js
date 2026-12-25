import { presets } from '../src/conditions.js'
import record from '../public/data/princeton/place.json' with { type: 'json' }

// A room keeps one clock and one sky for everyone in it. The host sets them.
const local = new Intl.DateTimeFormat('en-US', {
  hourCycle: 'h23',
  hour: 'numeric',
  timeZone: record.timezone,
})
const day = new Intl.DateTimeFormat('sv-SE', { timeZone: record.timezone })
export function environment(wall) {
  // Start at local 2:30 pm, after the daylight-saving change on either transition day.
  const start = Date.parse(day.format(wall) + 'T19:30:00Z')
  const ms = start + (14 - Number(local.format(start))) * 3600000
  return {
    clock: { ms, speed: 1, at: 0, live: false },
    climate: { kind: 'fair', wind: 0, travel: 0, at: 0 },
  }
}
export function worldDate({ clock }, now) {
  return clock.ms + (now - clock.at) * clock.speed
}
export function worldHour(world, now) {
  return Number(local.format(worldDate(world, now)))
}
export function changeEnvironment(world, msg, now, wall = Date.now()) {
  if (msg.action === 'time') {
    const live = msg.live === true
    const ms = live ? wall : msg.ms
    if (
      !Number.isFinite(ms) ||
      ms < Date.UTC(1900, 0, 1) ||
      ms >= Date.UTC(2101, 0, 2) ||
      ![0, 1, 60, 600, 3600].includes(msg.speed)
    )
      return false
    world.clock = { ms, speed: live ? 1 : msg.speed, live, at: now }
  } else if (msg.action === 'weather') {
    if (
      typeof msg.kind !== 'string' ||
      !Object.hasOwn(presets, msg.kind) ||
      !Number.isFinite(msg.wind) ||
      msg.wind < 0 ||
      msg.wind > 9
    )
      return false
    const prev = world.climate
    const travel = prev.travel + (now - prev.at) * 0.001 * prev.wind
    world.climate = { kind: msg.kind, wind: msg.wind, travel, at: now }
  } else return false
  return true
}
