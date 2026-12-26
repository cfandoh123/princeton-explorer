// The rules of the shooting game on the Outdoor Court, kept apart from how
// it is drawn so that a round can be played through in a test.
//
// Lengths are in metres. A basket has its own axes: the origin is on the
// floor under the middle of the ring, y is up, z runs out from the board
// towards the middle of the court, and x runs across it.

const foot = .3048, inch = .0254
const g = 9.81

// A regulation basket and a size 7 ball.
export const basket = {
  height: 10 * foot,
  radius: 9 * inch,
  // Half the thickness of the iron.
  wire: .008,
  ball: .12,
  // From the middle of the ring back to the face of the board.
  glass: 15 * inch,
  board: { wide: 72 * inch, low: 9.5 * foot, high: 13 * foot },
}

// The lines of a court 84 feet by 50, as schools mark it.
export const lines = {
  // From the middle of the court to a sideline and to a baseline.
  half: [25 * foot, 42 * foot],
  // The ring hangs 5 feet 3 inches in from the baseline.
  ring: 5.25 * foot,
  // Half the width of the lane, and the free-throw circle's radius.
  lane: 6 * foot,
  // The free-throw line is 19 feet from the baseline.
  line: 13.75 * foot,
  three: 19.75 * foot,
  width: 2 * inch,
}

// Where the tiger stands, as [x, z] from the basket: at the free-throw line,
// and at five places round the three-point line from one corner to the other.
const behind = .32
const round3 = lines.three + behind
export const stands = {
  line: [[0, lines.line + behind]],
  three: [-78, -45, 0, 45, 78].map((degrees) => {
    const turn = degrees * Math.PI / 180
    return [Math.sin(turn) * round3, Math.cos(turn) * round3]
  }),
}

// Ten shots a round. From the three-point line, two from each place.
export const rounds = {
  line: { title: 'Free-throw line', shots: 10, each: 10, worth: 1, loft: .93, stands: stands.line },
  three: { title: 'Three-point line', shots: 10, each: 2, worth: 3, loft: .86, stands: stands.three },
}

// ---- The shot meter ------------------------------------------------------
// The meter fills while the button is held, in `fill` seconds, and the ball
// goes when it is let go. `sweet` is the place to let go, `green` how far
// either side of it is a clean release, and `fair` how far is still a
// reasonable one. A meter left to fill shoots by itself, too hard.
export const meter = { fill: 1.05, sweet: .8, green: .03, fair: .08 }
export const meterAt = (held) => Math.min(1, Math.max(0, held / meter.fill))

// How a release turns into a shot. `off` is how far from the sweet place the
// meter was let go: a short hold leaves the ball short and a long one sends
// it long. `wobble`, from -1 to 1, is the luck of the release: the further
// off the timing, the further the ball may drift to one side.
export function release(level, wobble = 0) {
  const off = level - meter.sweet
  // The ring forgives a shot that is a little long more than one that is a
  // little short. So that the green is as kind on its early side as on its
  // late one, a release that is a little early loses a third as much.
  const push = (off < 0 ? .3 * off : off) + .008
  return {
    off,
    // Near the sweet place a little off is a little short or long. Let go
    // far too soon and the ball barely leaves the paws. Held well past, it
    // is soon far too strong.
    power: .12 * push + (off < 0 ? -.9 * off * off : 6 * Math.max(0, push - .05) ** 2),
    side: wobble * (.003 + .2 * Math.abs(off)),
    clean: Math.abs(off) <= meter.green,
  }
}

// ---- The flight of the ball ----------------------------------------------
// Where the ball leaves the tiger's paws: a little ahead of where it stands
// and just above its head.
export const hands = { ahead: .36, high: 1.95 }
// The ball leaves this long after the button is let go, as the arms come up.
export const releaseAt = .16
export function releasePoint([x, z]) {
  const far = Math.hypot(x, z)
  return [x - x / far * hands.ahead, hands.high, z - z / far * hands.ahead]
}

// The velocity that carries the ball from `from` through the middle of the
// ring when it leaves at `loft` radians above level. `power` is a share
// added to that speed, and `side` turns the shot, in radians.
const deep = .03
export function launch(from, loft, { power = 0, side = 0 } = {}) {
  // Aim a little past the middle of the ring, as shooters are taught: the
  // back of the iron is kinder than the front.
  const [x, y] = from, z = from[2] + deep
  const far = Math.hypot(x, z), rise = basket.height - y
  const speed = Math.sqrt(g * far * far / (2 * Math.cos(loft) ** 2 * (far * Math.tan(loft) - rise))) * (1 + power)
  const heading = Math.atan2(-x, -z) + side
  const level = speed * Math.cos(loft)
  return [level * Math.sin(heading), speed * Math.sin(loft), level * Math.cos(heading)]
}

const rate = 240
// The ball gives back this share of its speed off the iron, the glass and the floor.
const spring = { iron: .52, glass: .62, floor: .74 }
const reach = basket.ball + basket.wire

// Follow the ball from the paws until it has dropped through the net, or
// come to the floor and bounced away. Small fixed steps make the same shot
// fly the same way at any frame rate. Returns where the ball is at a time,
// whether it went in, and what it touched on the way. `wall` is how far
// behind the ring a wall stands, where there is one.
export function flight(from, velocity, wall = Infinity) {
  const { height, radius, ball, glass, board } = basket
  let [x, y, z] = from, [vx, vy, vz] = velocity
  const path = [x, y, z]
  const touched = { iron: false, glass: false }
  // What the ball struck and when: [seconds, 'iron' | 'glass' | 'floor', how hard].
  const knocks = []
  const knock = (step, what, speed) => {
    const last = knocks.at(-1)
    if (speed > .5 && knocks.length < 12 && !(last && last[1] === what && step / rate - last[0] < .06)) knocks.push([step / rate, what, speed])
  }
  let made = false, madeAt, landed
  // Push the ball off a point it has run into, and turn its speed round.
  function strike(px, py, pz, give) {
    const dx = x - px, dy = y - py, dz = z - pz
    const gap = Math.hypot(dx, dy, dz)
    if (gap >= reach || gap < 1e-9) return false
    const nx = dx / gap, ny = dy / gap, nz = dz / gap
    x = px + nx * reach
    y = py + ny * reach
    z = pz + nz * reach
    const into = vx * nx + vy * ny + vz * nz
    if (into < 0) {
      vx -= (1 + give) * into * nx
      vy -= (1 + give) * into * ny
      vz -= (1 + give) * into * nz
    }
    return true
  }
  const limit = rate * 6
  let step = 0
  for (; step < limit; step++) {
    const before = y
    x += vx / rate
    y += vy / rate - g / (2 * rate * rate)
    z += vz / rate
    vy -= g / rate
    // The ring: the nearest point of the iron circle.
    const out = Math.hypot(x, z), speed = Math.hypot(vx, vy, vz)
    if (out > 1e-6 && strike(x / out * radius, height, z / out * radius, spring.iron)) {
      touched.iron = true
      knock(step, 'iron', speed)
    }
    // The plate that holds the ring to the board.
    if (strike(0, height, Math.min(-radius, Math.max(-glass, z)), spring.iron)) touched.iron = true
    // The face of the board. A ball that has gone over the top is behind it.
    if (z < -glass + ball && z > -glass - ball && Math.abs(x) < board.wide / 2 + ball / 2 &&
        y > board.low - ball / 2 && y < board.high + ball / 2) {
      z = -glass + ball
      if (vz < 0) {
        knock(step, 'glass', -vz)
        vz = -vz * spring.glass
      }
      touched.glass = true
    }
    // A ball thrown clean over the board comes back off the wall behind it.
    if (z < ball - wall) {
      z = ball - wall
      if (vz < 0) {
        knock(step, 'wall', -vz)
        vz = -vz * spring.glass
      }
    }
    // Down through the ring, and the net holds the ball to a straight drop.
    if (!made && landed === undefined && before >= height && y < height && vy < 0 && Math.hypot(x, z) < radius) {
      made = true
      madeAt = step
    }
    if (made && y > height - .45 && y < height) {
      vx *= .9
      vz *= .9
      vy *= .985
    }
    if (y < ball) {
      y = ball
      landed ??= step
      knock(step, 'floor', -vy)
      vy = Math.abs(vy) > .6 ? -vy * spring.floor : 0
      vx *= .93
      vz *= .93
    }
    path.push(x, y, z)
    if (made ? step > madeAt + rate * 1.1 : landed !== undefined && step > landed + rate * 1.3) break
  }
  const points = new Float32Array(path)
  const last = points.length / 3 - 1
  return {
    made,
    // Nothing but net.
    swish: made && !touched.iron && !touched.glass,
    touched,
    knocks,
    time: last / rate,
    // When the ball drops through the ring, or first comes to the floor.
    settles: (made ? madeAt : landed ?? last) / rate,
    at(time) {
      const i = Math.min(last, Math.max(0, time * rate))
      const low = Math.min(last - 1, Math.floor(i)), share = i - low
      const read = (k) => points[low * 3 + k] * (1 - share) + points[low * 3 + 3 + k] * share
      return [read(0), read(1), read(2)]
    },
  }
}

// One shot: from a place on the floor, with the meter let go at `level`.
export function shoot(stand, loft, level, wobble = 0, wall) {
  const from = releasePoint(stand), let_go = release(level, wobble)
  const ball = flight(from, launch(from, loft, let_go), wall)
  return Object.assign(ball, {
    from,
    clean: let_go.clean,
    off: let_go.off,
    call: ball.swish ? 'Swish!' : ball.made ? (ball.touched.glass && !ball.touched.iron ? 'Off the glass. Good!' : 'It rattles in!')
      : let_go.off < -meter.green ? (ball.touched.iron ? 'Short, off the front of the rim.' : 'Short.')
        : let_go.off > meter.green ? (ball.touched.glass ? 'Long, off the glass.' : 'Long.')
          : 'It rims out.',
  })
}

// ---- A round -------------------------------------------------------------
export function roundStart(kind = 'line') {
  return { kind, shot: 0, made: 0, points: 0, streak: 0, run: 0, swishes: 0, results: [], done: false }
}
// Where the tiger stands for the next shot of a round.
export function standFor(r) {
  const { stands: places, each } = rounds[r.kind]
  return places[Math.min(places.length - 1, Math.floor(r.shot / each))]
}
// Count a shot. Three or more in a row is a streak worth saying so.
export function roundCount(r, ball) {
  if (r.done) return r
  const { shots, worth } = rounds[r.kind]
  r.shot++
  r.results.push(!!ball.made)
  if (ball.made) {
    r.made++
    r.points += worth
    r.streak++
    r.run = Math.max(r.run, r.streak)
    if (ball.swish) r.swishes++
  } else r.streak = 0
  r.done = r.shot >= shots
  return r
}
export function roundSummary(r) {
  const { shots, worth } = rounds[r.kind]
  const tally = r.made + ' of ' + shots + (worth > 1 ? ' · ' + r.points + ' points' : '')
  const word = r.made === shots ? 'Perfect!' : r.made >= shots * .7 ? 'Sharp shooting.' : r.made >= shots * .4 ? 'Not bad.' : 'Keep shooting.'
  return tally + '. ' + word
}
