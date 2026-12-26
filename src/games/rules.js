// The rules of the campus games, kept apart from how they are drawn so
// that each can be played through in a test.

// ---- Crew: a sprint on Lake Carnegie -------------------------------------
// One stroke every `stroke` seconds. Pull on the catch to build speed.
export const stroke = 1.2
export const course = 200
export function crewStart() {
  return { time: -3, distance: 0, speed: 0, form: 0, beat: -1, last: -Infinity, hits: 0, strokes: 0 }
}
// 0 at the catch, rising to 1 just before the next.
export const crewPhase = (time) => (((time / stroke) % 1) + 1) % 1
export function crewPull(r) {
  if (r.finish !== undefined) return
  if (r.time < -1e-6) return 'early'
  const beat = Math.round(r.time / stroke)
  if (r.beat === beat) return 'repeat'
  const hit = Math.abs(r.time - beat * stroke) <= .17
  // A skipped stroke breaks the rhythm.
  if (beat > r.beat + 1) r.form = Math.max(0, r.form - 1)
  r.beat = beat
  r.last = r.time
  r.strokes++
  r.form = hit ? Math.min(5, r.form + 1) : Math.max(0, r.form - 2)
  if (hit) r.hits++
  return hit ? 'on' : 'off'
}
// Advance the boat. It runs on while the crew keeps pulling and slows when
// they stop. Fixed small steps keep the result the same at any frame rate.
export function crewStep(r, dt, length = course) {
  for (let left = dt; left > 1e-9 && r.finish === undefined; ) {
    const step = Math.min(left, 1 / 120)
    left -= step
    if (r.time < 0) {
      r.time = r.time + step > -1e-9 ? 0 : r.time + step
      continue
    }
    const pulling = r.time - r.last < stroke * 1.6
    const target = pulling ? 3.5 + .44 * r.form : 1.2
    r.speed += (target - r.speed) * (1 - Math.exp(-step / (target > r.speed ? 1.5 : 2.4)))
    const next = r.distance + r.speed * step
    if (next >= length) {
      r.finish = r.time + (length - r.distance) / r.speed
      r.time = r.finish
      r.distance = length
    } else {
      r.distance = next
      r.time += step
    }
  }
}
// Minutes and seconds for a 500 m split at the present speed.
export function split(speed) {
  if (speed < .3) return '–:––'
  const seconds = 500 / speed
  return Math.floor(seconds / 60) + ':' + String(Math.floor(seconds % 60)).padStart(2, '0')
}

// ---- Bonfire: stack the tiers on Cannon Green ----------------------------
export const tiers = 10
export function bonfireStart() {
  return { stack: [{ x: 0, w: 1.1 }], done: false, lit: false, perfect: 0 }
}
// Where the swinging tier is at a time. Higher tiers swing faster. The pace,
// the width of the base and the square-on margin are set so that someone whose
// timing is out by about 60 ms a tier lights the fire about four times in five.
export const swing = (time, height) => Math.sin(time * (1.1 + height * .08) + height) * 1.35
// Set the swinging tier down at x. Whatever overhangs the tier below is lost.
export function bonfireDrop(s, x, goal = tiers) {
  if (s.done) return
  const below = s.stack.at(-1)
  const left = Math.max(x - below.w / 2, below.x - below.w / 2)
  const right = Math.min(x + below.w / 2, below.x + below.w / 2)
  if (right - left < .05) {
    s.done = true
    return 'miss'
  }
  const exact = Math.abs(x - below.x) < .08
  if (exact) s.perfect++
  s.stack.push(exact ? { x: below.x, w: below.w } : { x: (left + right) / 2, w: right - left })
  if (s.stack.length - 1 >= goal) {
    s.done = s.lit = true
    return 'lit'
  }
  return exact ? 'perfect' : 'placed'
}

// ---- Field goal at the stadium -------------------------------------------
// The crossbar is ten feet up and the uprights are eighteen and a half feet apart.
export const posts = { bar: 3.05, wide: 5.64 }
// A marker that runs up a bar and back, once a second each way.
export const backAndForth = (t) => 1 - Math.abs(1 - (t % 2))
export const kicks = [25, 35, 45]
// aim runs from -1 (far left) to 1, power from 0 to 1, wind in metres per
// second squared across the field. Too much leg hooks the ball.
export function kick(aim, power, yards, wind = 0) {
  const distance = yards * .9144, speed = 17 + 12 * power, loft = .63
  const hook = power > .86 ? (power - .86) * 1.5 * (aim >= 0 ? 1 : -1) : 0
  const angle = aim * .17 + hook
  const forward = speed * Math.cos(loft) * Math.cos(angle), up = speed * Math.sin(loft)
  const time = distance / forward
  const at = (t) => ({
    forward: forward * t,
    height: Math.max(0, up * t - 4.905 * t * t),
    across: speed * Math.cos(loft) * Math.sin(angle) * t + .5 * wind * t * t,
  })
  // A ball that lands first never reaches the posts.
  const landed = up / 4.905
  const end = at(Math.min(time, landed))
  const short = time > landed || end.height < posts.bar + .15
  const wide = Math.abs(end.across) > posts.wide / 2 - .1
  return {
    good: !short && !wide,
    call: short ? 'Short' : wide ? (end.across < 0 ? 'Wide left' : 'Wide right') : 'Good!',
    time: Math.min(time, landed),
    at,
  }
}

// ---- Tiger trail: eight clues across the campus --------------------------
// Each clue leads to a building on the map. Arriving on the ground within
// reach of its walls finds it.
export const trail = [
  { at: 'Nassau Hall', clue: 'Begin at the oldest building on campus, where two bronze tigers keep the front steps.' },
  { at: 'Princeton University Chapel', clue: 'Find the great Gothic church that stands between the library and McCosh Hall.' },
  { at: 'Firestone Library', clue: 'Millions of books, and most of the shelves are below the ground you are standing on.' },
  { at: 'Blair Hall', clue: 'A clock tower over a great arch, at the top of a wide flight of steps.' },
  { at: 'Frist Campus Center', clue: 'Where students collect their post, meet their friends and find a late meal.' },
  { at: 'Fine Hall', clue: 'The tall tower where the mathematicians gather for tea.' },
  { at: 'Princeton Stadium', clue: 'A horseshoe of concrete walls around the field where the Tigers play on autumn Saturdays.' },
  { at: 'Class of 1887 Boathouse', clue: 'Last, go down to the lake, to where the crews keep their shells.' },
]
export function trailRead(value) {
  const found = Number.parseInt(value, 10)
  return Number.isInteger(found) && found >= 0 && found <= trail.length ? found : 0
}
