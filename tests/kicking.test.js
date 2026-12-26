import { expect, test } from 'vitest'
import * as T from 'three'
import {
  aiming, ball, flight, hash, kick, kickFor, launch, meter, meterAt, needed, posts, roundCount, roundScore, roundStart, roundSummary, rounds,
  spotFor, strike, sweep, teed, windFor, yard,
} from '../src/games/kicking'
import { avatars } from '../src/avatar'
import { kickFoot } from '../src/bike'
import { goalFrame, gridiron, powers } from '../src/fields'

const feet = .3048
const five = rounds.five.kicks.map(([yards, side]) => spotFor(yards, side))
// The aims, from one side to the other, that send a kick through.
function goodAims(spot, level, wind) {
  const aims = []
  for (let aim = -1; aim <= 1.0001; aim += .005) if (kick(spot, aim, level, { wind, brief: true }).good) aims.push(aim)
  return aims
}
const middle = (aims) => (aims[0] + aims.at(-1)) / 2

test('the aim line runs across the goal and back, and the meter fills while the button is held', () => {
  // From one side to the other in `pace` seconds, and back in as long again.
  expect(sweep(0)).toBe(-1)
  expect(sweep(1.25)).toBeCloseTo(1, 9)
  expect(sweep(2.5)).toBeCloseTo(-1, 9)
  expect(sweep(.625)).toBeCloseTo(0, 9)
  expect(sweep(.5, 1)).toBeCloseTo(0, 9)
  // It may begin anywhere in its run.
  expect(sweep(0, 1.25, .5)).toBeCloseTo(0, 9)
  expect(sweep(0, 1.25, 1.5)).toBeCloseTo(0, 9)
  for (let time = 0; time < 9; time += .013) expect(Math.abs(sweep(time, .87, .3))).toBeLessThanOrEqual(1)
  // The posts take up the middle of what the line covers.
  expect(posts.wide / 2 / aiming.span).toBeGreaterThan(.35)
  expect(posts.wide / 2 / aiming.span).toBeLessThan(.45)
  expect(meterAt(0)).toBe(0)
  expect(meterAt(meter.fill / 2)).toBeCloseTo(.5, 9)
  expect(meterAt(9)).toBe(1)
  expect(meterAt(-1)).toBe(0)
  // Goalposts and hash marks as colleges have them.
  expect(posts.bar / feet).toBeCloseTo(10, 9)
  expect(posts.wide / feet).toBeCloseTo(18.5, 9)
  expect(posts.tall / feet).toBeCloseTo(30, 9)
  expect(hash / feet).toBeCloseTo(20, 9)
  expect(spotFor(30, -1)).toEqual([-hash, 30 * yard])
})

test('a kick straight at the posts with enough leg is good from every mark of the five', () => {
  for (const [i, spot] of five.entries()) {
    const least = needed(spot), [yards] = rounds.five.kicks[i]
    // Every one of them can be made without overhitting.
    expect(least, yards + ' yards').toBeLessThan(meter.hook - .04)
    const good = kick(spot, 0, least + .04)
    expect(good.good, yards + ' yards').toBe(true)
    expect(good.call).toBe('It is good!')
    expect(good.crossed.y).toBeGreaterThan(posts.bar)
    expect(Math.abs(good.crossed.x)).toBeLessThan(.2)
    expect(good.touched).toEqual({ upright: false, bar: false })
    // It is in the air for between one second and three.
    expect(good.settles).toBeGreaterThan(1)
    expect(good.settles).toBeLessThan(3)
    expect(good.time).toBeGreaterThan(good.settles)
    // With less than it needs the ball comes down in front of the bar, or under it.
    const weak = kick(spot, 0, least - .1)
    expect(weak.good).toBe(false)
    expect(weak.call).toBe('Short.')
    expect(weak.crossed === null || weak.crossed.y < posts.bar).toBe(true)
  }
  // The further out, the more leg.
  const least = five.map((spot) => needed(spot))
  for (let i = 1; i < least.length; i++) expect(least[i]).toBeGreaterThan(least[i - 1] + .05)
})

test('aimed outside an upright the ball goes wide on that side', () => {
  for (const spot of five) {
    const level = needed(spot) + .05
    expect(kick(spot, -.8, level).call).toBe('Wide left.')
    expect(kick(spot, .8, level).call).toBe('Wide right.')
    // In still air the good aims lie evenly about the middle, between the uprights.
    const aims = goodAims(spot, level)
    expect(middle(aims)).toBeCloseTo(0, 1)
    expect(aims.at(-1) * aiming.span).toBeLessThan(posts.wide / 2)
    expect(aims.at(-1) * aiming.span).toBeGreaterThan(posts.wide / 2 - .35)
  }
})

test('the wind carries the ball, and aiming into it brings the kick back', () => {
  const spot = spotFor(50, 0), level = needed(spot) + .05
  // Six metres a second from the left, about thirteen miles an hour.
  const wind = [6, 0]
  expect(kick(spot, 0, level, { wind }).call).toBe('Wide right.')
  expect(kick(spot, 0, level, { wind: [-6, 0] }).call).toBe('Wide left.')
  const aims = goodAims(spot, level, wind)
  expect(aims.length).toBeGreaterThan(40)
  expect(middle(aims)).toBeLessThan(-.4)
  expect(kick(spot, middle(aims), level, { wind }).good).toBe(true)
  // It matters less from close in.
  expect(Math.abs(middle(goodAims(five[0], needed(five[0]) + .06, wind)))).toBeLessThan(.15)
  // A wind in the face takes leg, and one from behind lends it.
  expect(needed(spot, [0, 5])).toBeGreaterThan(needed(spot) + .05)
  expect(needed(spot, [0, -5])).toBeLessThan(needed(spot) - .03)
  // The bar on the screen allows for it: what it says is needed is enough.
  for (const blow of [[0, 5], [0, -5], [4, 3], [-5, -2]]) {
    const least = needed(spot, blow), aimed = goodAims(spot, least + .03, blow)
    expect(aimed.length, String(blow)).toBeGreaterThan(20)
  }
})

test('too much leg pulls the ball left', () => {
  const spot = spotFor(40, 0)
  expect(strike(.85)).toEqual({ speed: expect.any(Number), turn: 0, clean: true })
  expect(strike(1).clean).toBe(false)
  expect(strike(1).turn).toBeLessThan(-.04)
  expect(strike(1).speed).toBeGreaterThan(strike(.85).speed)
  expect(Math.abs(kick(spot, 0, .85).crossed.x)).toBeLessThan(.05)
  expect(kick(spot, 0, 1).crossed.x).toBeLessThan(-1.2)
  // Aimed to the right to allow for it, a full swing is still good.
  expect(kick(spot, .3, 1).good).toBe(true)
  // The luck of the strike is small, and larger the harder the kick.
  const drift = (level) => kick(spot, 0, level, { wobble: 1 }).crossed.x - kick(spot, 0, level, { wobble: -1 }).crossed.x
  expect(drift(.6)).toBeGreaterThan(.5)
  expect(drift(.6)).toBeLessThan(1.5)
  expect(drift(.88)).toBeGreaterThan(drift(.6))
})

test('the tiger has the leg for about sixty yards and no more', () => {
  expect(needed(spotFor(50))).toBeLessThan(meter.hook)
  expect(needed(spotFor(58))).toBeLessThanOrEqual(1)
  expect(needed(spotFor(58))).toBeGreaterThan(meter.hook)
  expect(goodAims(spotFor(58), 1).length).toBeGreaterThan(20)
  expect(needed(spotFor(64))).toBeGreaterThan(1)
  expect(goodAims(spotFor(66), 1)).toEqual([])
  // A wind from behind is worth a few yards.
  expect(goodAims(spotFor(64), 1, [0, -7]).length).toBeGreaterThan(20)
})

test('a ball may strike an upright or the crossbar, and is good only if it then goes through', () => {
  const spot = spotFor(30, 0)
  const struck = { in: 0, out: 0, over: 0, back: 0 }
  for (let aim = .3; aim <= .5; aim += .0005) {
    const one = kick(spot, aim, .5)
    if (!one.touched.upright) continue
    struck[one.good ? 'in' : 'out']++
    expect(one.call).toBe(one.good ? 'Off the upright, and in!' : 'Off the upright. No good.')
    expect(one.knocks.some(([, what]) => what === 'post')).toBe(true)
    // Good means over the end line between the uprights and above the bar.
    expect(one.good).toBe(!!one.crossed && Math.abs(one.crossed.x) < posts.wide / 2 && one.crossed.y > posts.bar)
  }
  for (let level = needed(spot) - .08; level <= needed(spot); level += .0004) {
    const one = kick(spot, 0, level)
    if (!one.touched.bar) continue
    struck[one.good ? 'over' : 'back']++
    expect(one.call).toBe(one.good ? 'Off the crossbar, and over!' : 'Off the crossbar. No good.')
  }
  for (const count of Object.values(struck)) expect(count).toBeGreaterThan(3)
})

test('the ball keeps out of the turf and the posts, and comes to rest', () => {
  const half = posts.wide / 2, top = posts.bar + posts.tall
  for (const [spot, aim, level, wind] of [[five[0], 0, .4], [five[1], .39, .5], [five[2], -.4, .62], [five[3], 0, .62], [five[4], .1, 1, [3, 2]],
    [spotFor(30, 0), 0, needed(spotFor(30, 0)) - .02]]) {
    const one = kick(spot, aim, level, { wind })
    expect(one.at(0)).toEqual(teed(spot).map((v) => expect.closeTo(v, 5)))
    for (let time = 0; time <= one.time; time += 1 / 120) {
      const [x, y, z] = one.at(time)
      expect(y).toBeGreaterThan(ball.size - 1e-4)
      // Clear of the crossbar and of each upright.
      if (Math.abs(x) < half) expect(Math.hypot(y - posts.bar, z)).toBeGreaterThan(ball.size + posts.thick - .03)
      if (y > posts.bar && y < top) for (const side of [-half, half])
        expect(Math.hypot(x - side, z)).toBeGreaterThan(ball.size + posts.slim - .03)
    }
    // It ends on the turf, hardly moving.
    const [, y] = one.at(one.time), [x0, , z0] = one.at(one.time - .1), [x1, , z1] = one.at(one.time)
    expect(y).toBeLessThan(ball.size + .5)
    expect(Math.hypot(x1 - x0, z1 - z0) / .1).toBeLessThan(6)
    expect(one.time).toBeLessThan(10)
    expect(one.knocks.length).toBeGreaterThan(0)
    for (const [time, what, speed] of one.knocks) {
      expect(['post', 'turf', 'wall']).toContain(what)
      expect(time).toBeGreaterThan(0)
      expect(speed).toBeGreaterThan(.8)
    }
  }
})

test('a ball that clears the bar comes down on the seats behind the goal', () => {
  // A wall 1.2 m high, 3.6 m behind the end line, and steps rising behind it.
  const surface = (x, z) => (z > -3.6 ? 0 : 1.2 + .45 * Math.floor((-z - 3.6) / .9))
  for (const spot of five) {
    const one = kick(spot, 0, needed(spot) + .08, { surface })
    expect(one.good).toBe(true)
    let highest = 0
    for (let time = 0; time <= one.time; time += 1 / 120) {
      const [x, y, z] = one.at(time)
      expect(y, time.toFixed(2)).toBeGreaterThan(surface(x, z) + ball.size - .46)
      highest = Math.max(highest, y)
    }
    // It lands among the seats, above the field, and stays behind the wall
    // or drops back in front of it.
    const [x, y, z] = one.at(one.time)
    expect(y).toBeGreaterThanOrEqual(surface(x, z) + ball.size - 1e-4)
    expect(highest).toBeGreaterThan(posts.bar)
    expect(one.knocks.some(([, what]) => what === 'turf' || what === 'wall')).toBe(true)
    // Where it comes down does not change whether it was good, or when.
    const plain = kick(spot, 0, needed(spot) + .08)
    expect(one.settles).toBeCloseTo(plain.settles, 6)
    expect(one.crossed).toEqual(plain.crossed)
  }
  // A low kick runs into the wall and comes back off it.
  const low = kick(five[0], 0, needed(five[0]) - .1, { surface })
  expect(low.good).toBe(false)
  expect(low.at(low.time)[2]).toBeGreaterThan(-3.6)
})

test('the same kick flies the same way, and is decided the same whether or not it is followed to rest', () => {
  for (const [spot, aim, level, wind, wobble] of [[five[1], .1, .5, [2, -1], .4], [five[3], -.35, .8, [-4, 3], -1], [five[4], .5, .95, [0, 0], 1]]) {
    const one = kick(spot, aim, level, { wind, wobble }), two = kick(spot, aim, level, { wind, wobble })
    const brief = kick(spot, aim, level, { wind, wobble, brief: true })
    expect(two.good).toBe(one.good)
    expect(two.time).toBe(one.time)
    for (const time of [.3, 1.1, 2.4, one.time]) expect(two.at(time)).toEqual(one.at(time))
    expect(brief.good).toBe(one.good)
    expect(brief.call).toBe(one.call)
    expect(brief.settles).toBe(one.settles)
    expect(brief.time).toBeLessThanOrEqual(one.time)
  }
  // The ball leaves towards the place the aim line marks.
  const [vx, vy, vz] = launch(five[1], .2, strike(.6))
  expect(Math.atan2(vx, -vz)).toBeCloseTo(Math.atan2(.2 * aiming.span - five[1][0], five[1][1]), 9)
  expect(Math.hypot(vx, vy, vz)).toBeCloseTo(strike(.6).speed, 9)
  expect(flight(teed(five[0]), [0, 0, 0]).good).toBe(false)
})

test('the wind for a kick is never so much in the face that a clean leg cannot make it', () => {
  for (const [i, spot] of five.entries()) {
    const { gust } = kickFor({ kind: 'five', kick: i })
    for (let chance = 0; chance <= 1; chance += .25)
      for (let round = 0; round < 1; round += 1 / 16) {
        const wind = windFor(spot, gust, chance, round)
        expect(wind.speed).toBeLessThanOrEqual(gust + 1e-9)
        expect(wind.speed).toBeGreaterThanOrEqual(gust * .35 - 1e-9)
        expect(Math.hypot(...wind.blow)).toBeCloseTo(wind.speed, 9)
        expect(wind.mph).toBe(Math.round(wind.speed * 2.237))
        expect(wind.turn).toBeGreaterThanOrEqual(0)
        expect(wind.turn).toBeLessThan(2 * Math.PI)
        // Where the arrow points is where the air goes: up the screen is towards the posts.
        expect(wind.blow[0]).toBeCloseTo(wind.speed * Math.sin(wind.turn), 9)
        expect(wind.blow[1]).toBeCloseTo(-wind.speed * Math.cos(wind.turn), 9)
        // There is always some green on the bar, and room in it against the wind.
        expect(needed(spot, wind.blow), i + ' ' + chance + ' ' + round).toBeLessThan(meter.hook - .03)
        if (wind.blow[1] > 0) expect(needed(spot, wind.blow)).toBeLessThanOrEqual(meter.hook - .05)
      }
  }
  // The first kick has hardly any wind, and the last has the most.
  expect(kickFor({ kind: 'five', kick: 0 }).gust * 2.237).toBeLessThan(4)
  expect(kickFor({ kind: 'five', kick: 4 }).gust * 2.237).toBeGreaterThan(12)
  // A wind dead in the face of the longest kick is turned round.
  const turned = windFor(five[4], 6.5, 1, .5)
  expect(turned.blow[1]).toBeLessThan(0)
  expect(windFor(five[0], 1.5, 1, .5).blow[1]).toBeGreaterThan(0)
})

test('a kicker who reads the wind and is a twentieth of a second out makes most of the five', () => {
  const late = .05
  let made = 0, tried = 0
  const each = five.map(() => 0)
  for (const [i, spot] of five.entries()) {
    const { gust, pace } = kickFor({ kind: 'five', kick: i })
    for (const [chance, round] of [[.2, .1], [.9, .3], [.5, .55], [.7, .8], [1, .25], [.4, .7]]) {
      const wind = windFor(spot, gust, chance, round), least = needed(spot, wind.blow)
      // They let go a little past where the green begins, or in the middle of it where it is narrow.
      const level = Math.min(least + .08, (least + meter.hook) / 2), aims = goodAims(spot, level, wind.blow)
      expect(aims.length, i + ' ' + round).toBeGreaterThan(100)
      for (const early of [-1, 1]) for (const soft of [-1, 1]) for (const wobble of [-1, 1]) {
        const result = kick(spot, middle(aims) + early * late * 2 / pace, level + soft * late / meter.fill, { wind: wind.blow, wobble })
        tried++
        if (result.good) {
          made++
          each[i]++
        }
      }
    }
  }
  expect(made / tried).toBeGreaterThan(.85)
  // The short ones are close to certain, and the long one can be missed.
  expect(each[0]).toBe(48)
  expect(each[1]).toBeGreaterThanOrEqual(46)
  expect(each[4]).toBeGreaterThan(24)
  // Someone who takes no account of the wind does much worse from far out.
  let blind = 0
  for (const [chance, round] of [[.9, .25], [1, .75], [.8, .2], [.9, .8]]) {
    const wind = windFor(five[4], 6.5, chance, round)
    const least = needed(five[4], wind.blow)
    if (kick(five[4], 0, Math.min(least + .08, (least + meter.hook) / 2), { wind: wind.blow }).good) blind++
  }
  expect(blind).toBeLessThan(2)
})

test('a round is five kicks from further and further out', () => {
  const r = roundStart('five')
  const seen = []
  for (let i = 0; i < 5; i++) {
    const next = kickFor(r)
    seen.push([next.yards, next.side])
    expect(r.done).toBe(false)
    roundCount(r, { good: i !== 2 })
  }
  expect(seen).toEqual(rounds.five.kicks)
  expect(seen.map(([yards]) => yards)).toEqual([22, 30, 37, 44, 52])
  // The ball is moved from hash to hash.
  expect(new Set(seen.map(([, side]) => side))).toEqual(new Set([-1, 0, 1]))
  expect(r).toMatchObject({ kick: 5, made: 4, missed: 1, run: 2, streak: 2, longest: 52, done: true, results: [true, true, false, true, true] })
  expect(roundScore(r)).toBe(4)
  expect(roundSummary(r)).toBe('4 of 5. Good kicking.')
  // Nothing more is counted once it is over.
  roundCount(r, { good: true })
  expect(r.kick).toBe(5)
  const all = roundStart('five')
  for (let i = 0; i < 5; i++) roundCount(all, { good: true })
  expect(roundSummary(all)).toBe('5 of 5. Perfect!')
  const none = roundStart('five')
  for (let i = 0; i < 5; i++) roundCount(none, { good: false })
  expect(roundSummary(none)).toBe('0 of 5. The posts are safe today.')
  // The aim line runs faster and the wind may blow harder as the round goes on.
  const paces = [0, 1, 2, 3, 4].map((i) => kickFor({ kind: 'five', kick: i }))
  for (let i = 1; i < 5; i++) {
    expect(paces[i].pace).toBeLessThan(paces[i - 1].pace)
    expect(paces[i].gust).toBeGreaterThan(paces[i - 1].gust)
  }
  expect(paces[4].pace).toBeGreaterThan(.8)
})

test('going long, each good kick moves the ball back five yards and the third miss ends it', () => {
  const r = roundStart('long')
  expect(kickFor(r).yards).toBe(25)
  roundCount(r, { good: true })
  expect(kickFor(r).yards).toBe(30)
  roundCount(r, { good: false })
  // A miss is taken again from the same distance.
  expect(kickFor(r).yards).toBe(30)
  roundCount(r, { good: true })
  roundCount(r, { good: true })
  expect(kickFor(r).yards).toBe(40)
  roundCount(r, { good: false })
  expect(r.done).toBe(false)
  roundCount(r, { good: false })
  expect(r).toMatchObject({ kick: 6, made: 3, missed: 3, longest: 35, run: 2, done: true })
  expect(roundScore(r)).toBe(35)
  expect(roundSummary(r)).toBe('Good from 35 yards.')
  expect(roundSummary(roundStart('long'))).toBe('Nothing through the posts this time.')
  // The marks go on past where the tiger can reach, and stop at seventy yards.
  const far = roundStart('long')
  for (let i = 0; i < 9; i++) roundCount(far, { good: true })
  expect(kickFor(far).yards).toBe(70)
  expect(far.done).toBe(false)
  roundCount(far, { good: true })
  expect(far.done).toBe(true)
  expect(roundSummary(far)).toBe('Good from 70 yards. What a leg!')
  expect(kickFor(far).gust).toBeLessThanOrEqual(7)
  expect(kickFor(far).pace).toBeGreaterThanOrEqual(.85)
})

test('the game is played at the north goal of Powers Field', () => {
  const goal = goalFrame(powers, -1)
  // Under the middle of the crossbar, on the north end line.
  expect(powers.coordinates(...goal.point(0, 0))[0]).toBeCloseTo(0, 6)
  expect(powers.coordinates(...goal.point(0, 0))[1]).toBeCloseTo(-gridiron.end, 6)
  // z runs out into the field, to the south, and x to the east: the right
  // of a kicker who faces the posts.
  expect(powers.coordinates(...goal.point(0, 30))[0]).toBeCloseTo(0, 6)
  expect(powers.coordinates(...goal.point(0, 30))[1]).toBeCloseTo(30 - gridiron.end, 6)
  expect(powers.coordinates(...goal.point(4, 30))[0]).toBeCloseTo(4, 6)
  const [x, z] = goal.point(0, 0), [X, Z] = goal.point(0, 30)
  expect(Z).toBeGreaterThan(z)
  expect(goal.point(5, 0)[0]).toBeGreaterThan(x)
  expect(Math.hypot(X - x, Z - z)).toBeCloseTo(30, 6)
  for (const [a, b] of [[3, 40], [-7, 12], [0, -4]]) {
    const back = goal.coordinates(...goal.point(a, b))
    expect(back[0]).toBeCloseTo(a, 6)
    expect(back[1]).toBeCloseTo(b, 6)
    expect(goal.at(a, 2, b)[1]).toBeCloseTo(goal.floor(a, b) + 2, 9)
  }
  // The south goal is the same, turned about.
  const south = goalFrame(powers, 1)
  expect(powers.coordinates(...south.point(0, 0))[0]).toBeCloseTo(0, 6)
  expect(powers.coordinates(...south.point(0, 0))[1]).toBeCloseTo(gridiron.end, 6)
  expect(powers.coordinates(...south.point(4, 30))[0]).toBeCloseTo(-4, 6)
  expect(powers.coordinates(...south.point(4, 30))[1]).toBeCloseTo(gridiron.end - 30, 6)
  // Every mark of the five is on the field, between the hashes.
  for (const [across, out] of five) {
    expect(Math.abs(across)).toBeLessThanOrEqual(hash)
    expect(out).toBeGreaterThan(10 * yard)
    expect(out).toBeLessThan(gridiron.end)
  }
})

test('a kick swings the right leg from the hip and leaves the left paw planted', () => {
  const hip = [.169, 1.049, .151], floor = .165
  // Drawn back and bent, then low at the ball, then through to the height of the hip.
  const back = kickFoot(hip, -1, floor), at = kickFoot(hip, 0, floor), through = kickFoot(hip, 1, floor)
  expect(back[2]).toBeGreaterThan(hip[2] + .4)
  expect(back[1]).toBeGreaterThan(floor + .3)
  expect(at[2]).toBeLessThan(hip[2] - .1)
  expect(at[1]).toBeLessThan(floor + .08)
  expect(through[2]).toBeLessThan(hip[2] - .8)
  expect(through[1]).toBeGreaterThan(hip[1] - .12)
  for (let swing = -1; swing <= 1; swing += .05) {
    const paw = kickFoot(hip, swing, floor)
    expect(paw[0]).toBe(hip[0])
    expect(paw[1]).toBeGreaterThanOrEqual(floor)
    // Within the reach of the leg's two links.
    expect(Math.hypot(paw[1] - hip[1], paw[2] - hip[2])).toBeLessThanOrEqual(.904)
    // The paw moves forward all the way through the swing.
    expect(kickFoot(hip, swing + .05, floor)[2]).toBeLessThan(paw[2])
  }
  // On the tiger: the pose moves the right paw only.
  const body = new T.Scene()
  const step = avatars(new T.PerspectiveCamera(), new T.Scene(), body)
  const p = { x: 0, z: 0, yaw: 0, frameTime: 1 / 60 }
  const paws = (lift) => {
    p.lift = lift
    step(0, 0, 0, 1, p, () => 0, 0, null, false, null, { floor: 0, heading: 0 })
    return body.userData.feet.map((paw) => paw.clone())
  }
  const still = { crouch: 0, hands: 1.05, hold: 0, hop: 0, squeeze: 0 }
  const [left, right] = paws(still)
  const [leftBack, rightBack] = paws({ ...still, kick: -1, leg: 1 })
  const [leftOn, rightOn] = paws({ ...still, kick: 1, leg: 1, lean: .1, sway: -.4 })
  expect(leftBack.distanceTo(left)).toBeLessThan(1e-9)
  expect(leftOn.distanceTo(left)).toBeLessThan(1e-9)
  expect(rightBack.z).toBeGreaterThan(right.z + .4)
  expect(rightOn.z).toBeLessThan(right.z - .7)
  expect(rightOn.y).toBeGreaterThan(right.y + .6)
  // Part of the way into the swing the paw is part of the way there.
  const [, half] = paws({ ...still, kick: 1, leg: .5 })
  expect(half.z).toBeCloseTo((right.z + rightOn.z) / 2, 6)
  // The body tips back with the kick, and stands straight without it.
  expect(body.rotation.x).toBe(0)
  paws({ ...still, kick: 1, leg: 1, lean: .1 })
  expect(body.rotation.x).toBeCloseTo(.1, 9)
  paws(undefined)
  expect(body.rotation.x).toBe(0)
})
