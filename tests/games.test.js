import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import {
  basket, flight, launch, lines, meter, meterAt, release, releasePoint, roundCount, roundStart, roundSummary, rounds, shoot,
  standFor, stands,
} from '../src/games/hoops'
import {
  bonfireDrop, bonfireStart, course, crewPhase, crewPull, crewStart, crewStep, kick, kicks, posts, split, stroke, swing,
  tiers, trail, trailRead,
} from '../src/games/rules'

test('the shot meter fills while the button is held, and the green is where to let go', () => {
  expect(meterAt(0)).toBe(0)
  expect(meterAt(meter.fill / 2)).toBeCloseTo(.5)
  expect(meterAt(meter.fill * 3)).toBe(1)
  expect(meter.sweet - meter.green).toBeGreaterThan(.5)
  expect(meter.sweet + meter.green).toBeLessThan(.95)
  expect(release(meter.sweet).clean).toBe(true)
  expect(Math.abs(release(meter.sweet).power)).toBeLessThan(.005)
  expect(release(meter.sweet - .2).power).toBeLessThan(0)
  expect(release(meter.sweet + .15).power).toBeGreaterThan(0)
  // The further off the timing, the further the ball may drift to one side.
  expect(Math.abs(release(meter.sweet + .1, 1).side)).toBeGreaterThan(Math.abs(release(meter.sweet, 1).side))
  expect(release(meter.sweet, -1).side).toBeLessThan(0)
})

test('the tiger shoots from behind the free-throw line and from five places round the arc', () => {
  expect(stands.line.length).toBe(1)
  expect(stands.line[0][0]).toBe(0)
  expect(stands.line[0][1]).toBeGreaterThan(lines.line + .15)
  expect(stands.three.length).toBe(5)
  for (const [x, z] of stands.three) {
    expect(Math.hypot(x, z)).toBeGreaterThan(lines.three + .15)
    // On the court, and on the side of the ring away from the board.
    expect(Math.abs(x)).toBeLessThan(lines.half[0])
    expect(z).toBeGreaterThan(0)
  }
  // From one corner round to the other.
  expect(stands.three.map(([x]) => Math.sign(Math.round(x)))).toEqual([-1, -1, 0, 1, 1])
  // The paws let the ball go ahead of the feet, above the head.
  const [x, y, z] = releasePoint(stands.three[0])
  expect(y).toBeGreaterThan(1.8)
  expect(Math.hypot(x, z)).toBeLessThan(Math.hypot(...stands.three[0]))
})

// Whether the ball went down through the ring, as its path shows it.
function through(ball) {
  let before = ball.at(0)
  for (let t = .005; t < ball.time; t += .005) {
    const now = ball.at(t)
    if (before[1] >= basket.height && now[1] < basket.height && Math.hypot(now[0], now[2]) < basket.radius) return true
    before = now
  }
  return false
}

test('a shot let go in the green drops through the ring from every place', () => {
  for (const round of Object.values(rounds))
    for (const stand of round.stands) {
      for (const wobble of [-1, 0, 1]) {
        const ball = shoot(stand, round.loft, meter.sweet, wobble)
        expect(ball.made, round.title + ' ' + stand).toBe(true)
        expect(through(ball)).toBe(true)
        expect(ball.clean).toBe(true)
        expect(ball.settles).toBeGreaterThan(.7)
        expect(ball.settles).toBeLessThan(1.5)
        expect(ball.time).toBeGreaterThan(ball.settles)
      }
      // Anywhere in the green is good, however the release wobbles.
      for (const off of [-meter.green, meter.green])
        for (const wobble of [-1, 1]) expect(shoot(stand, round.loft, meter.sweet + off, wobble).made, round.title + ' ' + off).toBe(true)
      expect(shoot(stand, round.loft, meter.sweet, 0).call).toBe('Swish!')
    }
})

test('let go too soon the shot is short, and held too long it is long', () => {
  for (const round of Object.values(rounds))
    for (const stand of round.stands) {
      for (const level of [.05, .4, .6]) {
        const ball = shoot(stand, round.loft, level, .4)
        expect(ball.made).toBe(false)
        expect(through(ball)).toBe(false)
        expect(ball.call).toMatch(/^Short/)
      }
      const late = shoot(stand, round.loft, 1, -.4)
      expect(late.made).toBe(false)
      expect(late.call).toMatch(/^Long/)
    }
})

test('the ball keeps to the court: above the floor, in front of the glass and the wall', () => {
  const round = rounds.line, stand = round.stands[0]
  for (let level = 0; level <= 1.0001; level += .05)
    for (const wobble of [-1, 1]) {
      const ball = shoot(stand, round.loft, level, wobble, 4.4)
      for (let t = 0; t <= ball.time; t += .01) {
        const [x, y, z] = ball.at(t)
        expect(y).toBeGreaterThanOrEqual(basket.ball - 1e-4)
        expect(z).toBeGreaterThan(-4.4)
        // Never inside the board.
        const inBoard = Math.abs(x) < basket.board.wide / 2 && y > basket.board.low && y < basket.board.high &&
          Math.abs(z + basket.glass) < basket.ball * .5
        expect(inBoard).toBe(false)
      }
      // What it struck is in order of time, and each a thing on the court.
      const times = ball.knocks.map(([time]) => time)
      expect([...times].sort((one, two) => one - two)).toEqual(times)
      for (const [, what, speed] of ball.knocks) {
        expect(['iron', 'glass', 'floor', 'wall']).toContain(what)
        expect(speed).toBeGreaterThan(0)
      }
    }
  // Held far too long, the ball clears the board and comes back off the wall.
  const over = shoot(stand, round.loft, 1, 0, 4.4)
  expect(over.knocks.some(([, what]) => what === 'wall')).toBe(true)
  // The same shot flies the same way however it is asked for.
  const one = shoot(stand, round.loft, .7, .3), two = shoot(stand, round.loft, .7, .3)
  expect(one.at(.83)).toEqual(two.at(.83))
  // A swish touches nothing on the way down.
  const clean = flight(releasePoint(stand), launch(releasePoint(stand), round.loft))
  expect(clean.swish).toBe(true)
  expect(clean.knocks.filter(([time]) => time < clean.settles)).toEqual([])
})

test('a round is ten shots: free throws count one, threes count three from five places', () => {
  const line = roundStart('line')
  expect(standFor(line)).toEqual(stands.line[0])
  const good = { made: true, swish: true }, bad = { made: false }
  for (const ball of [good, good, bad, good, good, good, bad, bad, good, good]) roundCount(line, ball)
  expect(line.done).toBe(true)
  expect(line.made).toBe(7)
  expect(line.points).toBe(7)
  expect(line.run).toBe(3)
  expect(line.streak).toBe(2)
  expect(line.swishes).toBe(7)
  expect(line.results).toEqual([true, true, false, true, true, true, false, false, true, true])
  expect(roundSummary(line)).toBe('7 of 10. Sharp shooting.')
  // A finished round counts nothing more.
  roundCount(line, good)
  expect(line.shot).toBe(10)

  const three = roundStart('three')
  const places = []
  while (!three.done) {
    places.push(standFor(three))
    roundCount(three, three.shot % 2 ? good : bad)
  }
  expect(places.length).toBe(10)
  // Two shots from each place, one corner round to the other.
  expect(places.map((place) => stands.three.indexOf(place))).toEqual([0, 0, 1, 1, 2, 2, 3, 3, 4, 4])
  expect(three.made).toBe(5)
  expect(three.points).toBe(15)
  expect(roundSummary(three)).toBe('5 of 10 · 15 points. Not bad.')
  const perfect = roundStart('line')
  for (let i = 0; i < 10; i++) roundCount(perfect, good)
  expect(roundSummary(perfect)).toBe('10 of 10. Perfect!')
})

// Row a piece, pulling `late` seconds after every catch.
function row(late, frame = 1 / 60) {
  const r = crewStart()
  let frames = 0
  while (r.finish === undefined && frames++ < 60 * 400) {
    crewStep(r, frame)
    const beat = Math.round(r.time / stroke)
    if (late !== undefined && r.time >= 0 && beat > r.beat && r.time >= beat * stroke + late) crewPull(r)
  }
  return r
}

test('a crew that pulls on the catch finishes the course faster than one that is late', () => {
  const good = row(0), late = row(.3)
  expect(good.distance).toBe(course)
  expect(good.finish).toBeGreaterThan(30)
  expect(good.finish).toBeLessThan(50)
  expect(good.hits).toBe(good.strokes)
  expect(late.hits).toBe(0)
  expect(late.finish).toBeGreaterThan(good.finish + 8)
  // The same piece at a slow frame rate comes in at the same time.
  expect(row(0, 1 / 20).finish).toBeCloseTo(good.finish, 0)
})

test('rowing waits for the start, counts one pull a stroke and drifts when the crew stops', () => {
  const r = crewStart()
  expect(crewPull(r)).toBe('early')
  crewStep(r, 3)
  expect(r.time).toBe(0)
  expect(crewPull(r)).toBe('on')
  expect(crewPull(r)).toBe('repeat')
  crewStep(r, stroke)
  // A stroke later the oars are at the catch again.
  expect(Math.min(crewPhase(r.time), 1 - crewPhase(r.time))).toBeCloseTo(0, 5)
  crewStep(r, 30)
  expect(r.speed).toBeLessThan(1.3)
  expect(r.finish).toBeUndefined()
  expect(split(0)).toBe('–:––')
  expect(split(5)).toBe('1:40')
})

test('a hand that is a little late still lights the bonfire, and a very late one does not', () => {
  const build = (late) => {
    const s = bonfireStart()
    let time = 0
    while (!s.done) {
      const height = s.stack.length, target = s.stack.at(-1).x
      // Step to the next moment the swinging tier crosses the middle of the one below.
      let before = swing(time, height) - target
      for (;;) {
        time += .001
        const now = swing(time, height) - target
        if (before * now <= 0) break
        before = now
      }
      bonfireDrop(s, swing(time + late, height))
      time += late + .25
    }
    return s
  }
  // A touch screen adds about 20 ms; a person's own timing adds more.
  expect(build(.02).lit).toBe(true)
  expect(build(.02).perfect).toBe(tiers)
  expect(build(.04).lit).toBe(true)
  expect(build(.12).lit).toBe(false)
})

test('the bonfire is lit by ten tiers and lost by one that misses the stack', () => {
  const s = bonfireStart()
  for (let i = 0; i < tiers - 1; i++) expect(bonfireDrop(s, 0)).toBe('perfect')
  expect(s.done).toBe(false)
  expect(bonfireDrop(s, 0)).toBe('lit')
  expect(s.lit).toBe(true)
  expect(s.stack).toHaveLength(tiers + 1)
  expect(bonfireDrop(s, 0)).toBeUndefined()

  const t = bonfireStart()
  expect(bonfireDrop(t, .4)).toBe('placed')
  expect(t.stack[1].w).toBeCloseTo(.7)
  expect(t.stack[1].x).toBeCloseTo(.2)
  expect(bonfireDrop(t, 1.2)).toBe('miss')
  expect(t.done).toBe(true)
  expect(t.lit).toBe(false)
  for (let time = 0; time < 20; time += .1) expect(Math.abs(swing(time, 4))).toBeLessThanOrEqual(1.35)
})

test('a straight kick with enough leg is good from every mark, and the misses are called', () => {
  for (const yards of kicks) {
    const result = kick(0, .7, yards)
    expect(result.good, yards + ' yards').toBe(true)
    expect(result.call).toBe('Good!')
    const end = result.at(result.time)
    expect(end.height).toBeGreaterThan(posts.bar)
    expect(end.forward).toBeCloseTo(yards * .9144, 3)
  }
  expect(kick(0, 0, 45).call).toBe('Short')
  expect(kick(-1, .7, 35).call).toBe('Wide left')
  expect(kick(1, .7, 35).call).toBe('Wide right')
  // The wind carries a straight ball outside the upright.
  expect(kick(0, .7, 45, 2.4).call).toBe('Wide right')
  // Too much leg hooks it.
  expect(kick(.3, 1, 45).good).toBe(false)
})

test('every clue on the trail leads to a building on the map', () => {
  const campus = JSON.parse(readFileSync('public/data/princeton/campus.json', 'utf8'))
  const named = new Set(campus.buildings.filter((b) => b.campus && b.name).map((b) => b.name))
  expect(trail).toHaveLength(8)
  for (const stop of trail) {
    expect(named.has(stop.at), stop.at).toBe(true)
    expect(stop.clue).not.toContain(stop.at)
  }
  expect(trailRead('3')).toBe(3)
  expect(trailRead('99')).toBe(0)
  expect(trailRead(null)).toBe(0)
})
