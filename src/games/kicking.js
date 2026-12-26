// The rules of the field-goal game on Powers Field, kept apart from how it
// is drawn so that a round can be kicked through in a test.
//
// Lengths are in metres. A goal has its own axes: the origin is on the turf
// under the middle of the crossbar, y is up, z runs out into the field
// towards the kicker, and x runs across it, to the kicker's right.

const foot = .3048, inch = .0254
export const yard = .9144
const g = 9.81

// College goalposts: the crossbar ten feet up, the uprights eighteen and a
// half feet apart and thirty feet tall, all on one post behind the end line.
export const posts = {
  bar: 10 * foot,
  wide: 18.5 * foot,
  tall: 30 * foot,
  // Half the thickness of the crossbar, of an upright and of the post.
  thick: .07, slim: .05, stem: .09,
  // The post stands this far behind the end line, with padding round its foot.
  set: 2, pad: .24, padded: 1.8,
}
// The hash marks are forty feet apart, twenty either side of the middle.
export const hash = 20 * foot
// A football is eleven inches long. `size` is its radius where it strikes
// the turf or a post: between half its length and half its width.
export const ball = { long: 5.5 * inch, round: .085, size: .1 }

// ---- Aim and power -------------------------------------------------------
// The aim line runs across the goal and back, as far as `span` metres either
// side of the middle of the posts, in `pace` seconds each way. `start` is
// where in its run it begins, from 0 to 2.
export const aiming = { span: 7 }
export function sweep(time, pace = 1.25, start = 0) {
  const u = (((time / pace + start) % 2) + 2) % 2
  return u < 1 ? 2 * u - 1 : 3 - 2 * u
}
// The meter fills while the button is held, in `fill` seconds, and the ball
// is kicked when it is let go. Past `hook` there is too much leg in it.
export const meter = { fill: 1.2, hook: .9 }
export const meterAt = (held) => Math.min(1, Math.max(0, held / meter.fill))
// The tiger's leg: how fast the ball leaves at the bottom and at the top of
// the meter, and how steeply.
export const leg = { slow: 15, fast: 30.5, loft: .6 }

// How a release turns into a kick. Too much leg pulls the ball left, as it
// does for a right-footed kicker. `wobble`, from -1 to 1, is the luck of
// the strike, and the harder the kick the more of it there is.
export function strike(level, wobble = 0) {
  const over = Math.max(0, level - meter.hook)
  return {
    speed: leg.slow + (leg.fast - leg.slow) * level,
    turn: -.5 * over + wobble * (.005 + .012 * level),
    clean: over === 0,
  }
}

// Where the ball is kicked from, as [x, z] from the goal: so many yards out,
// on the left hash (-1), the middle (0) or the right hash (1).
export const spotFor = (yards, side = 0) => [side * hash, yards * yard]

// The velocity of a ball kicked from a spot towards the place on the goal
// line that the aim line marks. `aim` runs from -1 to 1.
export function launch([x, z], aim, { speed, turn = 0 }) {
  const heading = Math.atan2(aim * aiming.span - x, z) + turn
  const level = speed * Math.cos(leg.loft)
  return [level * Math.sin(heading), speed * Math.sin(leg.loft), -level * Math.cos(heading)]
}

// ---- The flight of the ball ----------------------------------------------
const rate = 240
// How much the air holds a tumbling ball back, for each metre it flies.
const drag = .0085
// What the ball keeps of its speed off the posts, the turf and a wall.
const spring = { post: .5, turf: .5, wall: .35 }
// A ball that meets a post more slowly than this has only brushed it.
const brush = .3
const flat = () => 0

// Follow the ball from the tee until it has come to rest, or nearly. Small
// fixed steps make the same kick fly the same way at any frame rate.
// `wind` is the air's own speed, as [x, z]. `surface` gives the height of
// whatever the ball may land on, turf or seats, above the field at a place.
// With `brief` the flight is followed only until the kick is decided, and
// with `open` there are no posts in its way.
export function flight(from, velocity, { wind = [0, 0], surface = flat, brief = false, open = false } = {}) {
  const half = posts.wide / 2, top = posts.bar + posts.tall, size = ball.size
  let [x, y, z] = from, [vx, vy, vz] = velocity
  const path = [x, y, z]
  // What the ball struck before it was through, and what it struck and
  // when: [seconds, 'post' | 'turf' | 'wall', how hard].
  const touched = { upright: false, bar: false }
  const knocks = []
  const knock = (step, what, speed) => {
    const last = knocks.at(-1)
    if (speed > (what === 'post' ? brush : .8) && knocks.length < 14 && !(last && last[1] === what && step / rate - last[0] < .08))
      knocks.push([step / rate, what, speed])
  }
  let landed, crossed, step = 0
  // Push the ball off a bar it has run into, and turn its speed round. Says
  // whether it struck the bar, and did not only brush it.
  function bar(ax, ay, az, bx, by, bz, radius) {
    const ux = bx - ax, uy = by - ay, uz = bz - az
    const along = Math.min(1, Math.max(0, ((x - ax) * ux + (y - ay) * uy + (z - az) * uz) / (ux * ux + uy * uy + uz * uz)))
    const dx = x - ax - ux * along, dy = y - ay - uy * along, dz = z - az - uz * along
    const gap = Math.hypot(dx, dy, dz), reach = size + radius
    if (gap >= reach || gap < 1e-9) return false
    const nx = dx / gap, ny = dy / gap, nz = dz / gap
    x += nx * (reach - gap)
    y += ny * (reach - gap)
    z += nz * (reach - gap)
    const into = vx * nx + vy * ny + vz * nz
    if (into < 0) {
      knock(step, 'post', -into)
      vx -= (1 + spring.post) * into * nx
      vy -= (1 + spring.post) * into * ny
      vz -= (1 + spring.post) * into * nz
    }
    return -into > brush
  }
  const limit = rate * 10
  for (; step < limit; step++) {
    const px = x, py = y, pz = z
    // The air holds the ball back, and the air moves with the wind.
    const ax = vx - wind[0], az = vz - wind[1], air = Math.hypot(ax, vy, az)
    vx -= drag * air * ax / rate
    vy -= (g + drag * air * vy) / rate
    vz -= drag * air * az / rate
    x += vx / rate
    y += vy / rate
    z += vz / rate
    // The goal: the crossbar, the two uprights, and the post that carries them.
    const live = crossed === undefined && landed === undefined
    if (!open) {
      if (bar(-half, posts.bar, 0, half, posts.bar, 0, posts.thick) && live) touched.bar = true
      for (const side of [-half, half]) if (bar(side, posts.bar, 0, side, top, 0, posts.slim) && live) touched.upright = true
      bar(0, posts.bar, 0, 0, posts.bar - .5, -posts.set, posts.thick)
      bar(0, 0, -posts.set, 0, posts.padded, -posts.set, posts.pad)
      bar(0, posts.padded, -posts.set, 0, posts.bar - .5, -posts.set, posts.stem)
    }
    // Over the end line: this is where the kick is judged.
    if (crossed === undefined && pz > 0 && z <= 0) {
      const share = pz / (pz - z)
      crossed = { step, x: px + (x - px) * share, y: py + (y - py) * share, live: landed === undefined }
    }
    const height = surface(x, z)
    if (y < height + size) {
      if (height - surface(px, pz) > .3 && py < height + size - .02) {
        // A wall, or the face of a step in the seating: the ball comes back off it.
        knock(step, 'wall', Math.hypot(vx, vz))
        x = px
        z = pz
        vx *= -spring.wall
        vz *= -spring.wall
        if (y < surface(x, z) + size) y = surface(x, z) + size
      } else {
        y = height + size
        landed ??= step
        knock(step, 'turf', -vy)
        vy = vy < -1.2 ? -vy * spring.turf : 0
        vx *= .72
        vz *= .72
      }
    }
    path.push(x, y, z)
    if (brief ? crossed !== undefined || landed !== undefined : landed !== undefined &&
      (step > landed + rate * 2.2 || Math.hypot(vx, vy, vz) < .25)) break
  }
  const points = new Float32Array(path)
  const last = points.length / 3 - 1
  // Good if the ball goes over the end line before it comes down, above
  // the crossbar and between the uprights.
  const through = !!crossed && crossed.live
  const good = through && crossed.y > posts.bar && Math.abs(crossed.x) < half
  return {
    good,
    touched,
    knocks,
    crossed: through ? { x: crossed.x, y: crossed.y } : null,
    time: last / rate,
    // When the kick is decided: over the end line, or down on the turf.
    settles: (through ? crossed.step : landed ?? last) / rate,
    call: good ? (touched.upright ? 'Off the upright, and in!' : touched.bar ? 'Off the crossbar, and over!' : 'It is good!')
      : touched.upright ? 'Off the upright. No good.' : touched.bar ? 'Off the crossbar. No good.'
        : !through || (crossed.y <= posts.bar && Math.abs(crossed.x) < half) ? 'Short.'
          : crossed.x < 0 ? 'Wide left.' : 'Wide right.',
    at(time) {
      const i = Math.min(last, Math.max(0, time * rate))
      const low = Math.min(Math.max(0, last - 1), Math.floor(i)), share = i - low
      const read = (k) => (last ? points[low * 3 + k] * (1 - share) + points[low * 3 + 3 + k] * share : points[k])
      return [read(0), read(1), read(2)]
    },
  }
}

// The ball stands on a low tee.
export const teed = (spot) => [spot[0], ball.long + .03, spot[1]]

// One kick: from a spot, at an aim, with the meter let go at `level`.
export function kick(spot, aim, level, { wind, wobble = 0, surface, brief } = {}) {
  const blow = strike(level, wobble)
  return Object.assign(flight(teed(spot), launch(spot, aim, blow), { wind, surface, brief }), { clean: blow.clean, level, aim })
}

// The least the meter can show for a kick from a spot to clear the crossbar
// in a given wind, with a little to spare, wherever the wind may carry it
// across the field. More than 1 if the tiger has not the leg for it.
export function needed(spot, wind = [0, 0]) {
  const clears = (level) => {
    const { crossed } = flight(teed(spot), launch(spot, 0, { speed: strike(level).speed }), { wind, brief: true, open: true })
    return !!crossed && crossed.y > posts.bar + .6
  }
  if (!clears(1)) return 1.01
  let low = 0, high = 1
  for (let i = 0; i < 18; i++) {
    const middle = (low + high) / 2
    if (clears(middle)) high = middle
    else low = middle
  }
  return high
}

// ---- The wind ------------------------------------------------------------
// A wind of up to `gust` metres a second for a kick from a spot, from two
// chances between 0 and 1. `turn` is where it blows to: 0 is towards the
// posts, a quarter turn is to the kicker's right. A wind so much in the
// kicker's face that it leaves hardly any green on the bar is turned to
// blow from behind.
export function windFor(spot, gust, chance = .5, round = 0) {
  const speed = gust * (.35 + .65 * chance)
  let turn = 2 * Math.PI * round
  const blow = () => [speed * Math.sin(turn), -speed * Math.cos(turn)]
  if (Math.cos(turn) < 0 && needed(spot, blow()) > meter.hook - .05) turn = Math.PI - turn
  turn = ((turn % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)
  return { speed, turn, mph: Math.round(speed * 2.237), blow: blow() }
}

// ---- A round -------------------------------------------------------------
// Five kicks from further and further out, or as far as the tiger can go:
// each good kick moves the ball back five yards, and the third miss ends it.
export const rounds = {
  five: { title: 'Five kicks', blurb: 'From 22 yards out to 52', kicks: [[22, 0], [30, -1], [37, 1], [44, -1], [52, 1]] },
  long: { title: 'Go long', blurb: 'Five yards further after every good kick, until the third miss', from: 25, back: 5, misses: 3, far: 70 },
}
export function roundStart(kind = 'five') {
  return { kind, kick: 0, made: 0, missed: 0, streak: 0, run: 0, longest: 0, results: [], done: false }
}
// The next kick of a round: how far out, on which hash, the strongest wind
// there may be, and how fast the aim line runs.
export function kickFor(r) {
  if (r.kind === 'long') {
    const { from, back, far } = rounds.long
    return { yards: Math.min(far, from + back * r.made), side: [0, -1, 1][r.kick % 3], gust: Math.min(7, 2 + .7 * r.made), pace: Math.max(.85, 1.25 - .05 * r.made) }
  }
  const { kicks } = rounds.five, i = Math.min(kicks.length - 1, r.kick)
  return { yards: kicks[i][0], side: kicks[i][1], gust: 1.5 + 1.25 * i, pace: 1.25 - .08 * i }
}
export function roundCount(r, result) {
  if (r.done) return r
  const { yards } = kickFor(r)
  r.kick++
  r.results.push(!!result.good)
  if (result.good) {
    r.made++
    r.streak++
    r.run = Math.max(r.run, r.streak)
    r.longest = Math.max(r.longest, yards)
  } else {
    r.missed++
    r.streak = 0
  }
  r.done = r.kind === 'long' ? r.missed >= rounds.long.misses || (result.good && yards >= rounds.long.far) : r.kick >= rounds.five.kicks.length
  return r
}
// What a round is remembered by: kicks made of five, or the longest in yards.
export const roundScore = (r) => (r.kind === 'long' ? r.longest : r.made)
export function roundSummary(r) {
  if (r.kind === 'long') return r.longest ? 'Good from ' + r.longest + ' yards.' + (r.longest >= 50 ? ' What a leg!' : '') : 'Nothing through the posts this time.'
  const kicks = rounds.five.kicks.length
  return r.made + ' of ' + kicks + '. ' + (r.made === kicks ? 'Perfect!' : r.made >= 3 ? 'Good kicking.' : r.made ? 'Keep kicking.' : 'The posts are safe today.')
}
