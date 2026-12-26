import { expect, test } from 'vitest'
import {
  clarke, fenceDistance, fieldPlaces, graded, lettering, mapFields, playingFields, plummer, powers, practice, sites, tones,
} from '../src/fields'
import { stepIndex } from '../src/stairs'
import { createContacts } from '../src/contacts'
import { reflects } from '../src/glazing'
import { isBulb } from '../src/lighting'
import campus from '../public/data/princeton/campus.json'

const feet = .3048, yard = .9144
const copy = () => JSON.parse(JSON.stringify(campus))
const area = (name) => campus.areas.find((a) => a[2] === name)[0]
// How far a point is from the edge of a ring.
function toEdge(ring, a, b) {
  let best = Infinity
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [a0, b0] = ring[j], u = ring[i][0] - a0, v = ring[i][1] - b0
    const t = Math.max(0, Math.min(1, ((a - a0) * u + (b - b0) * v) / (u * u + v * v || 1)))
    best = Math.min(best, Math.hypot(a - a0 - t * u, b - b0 - t * v))
  }
  return best
}
function within(ring, a, b) {
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [a0, b0] = ring[i], [a1, b1] = ring[j]
    if ((b0 > b) !== (b1 > b) && a < a0 + (a1 - a0) * (b - b0) / (b1 - b0)) inside = !inside
  }
  return inside
}

// A stand-in for the builder that keeps what is drawn.
function recorder() {
  const drawn = { faces: [], boxes: [], posts: [], seats: [], count: 0, trim: [], contacts: createContacts(), steps: stepIndex() }
  return Object.assign(drawn, {
    fan(points, tone) {
      drawn.faces.push({ points, tone, start: drawn.count })
      drawn.count += (points.length - 2) * 3
    },
    quad(a, b, c, d, tone) {
      drawn.faces.push({ points: [a, b, c, d], tone, start: drawn.count })
      drawn.count += 6
    },
    box(x, y, z, w, h, d, tone, yaw = 0) {
      drawn.boxes.push({ x, y, z, w, h, d, tone, yaw, start: drawn.count })
      drawn.count += 36
    },
    cyl(x, y, z, r, h, tone) {
      drawn.posts.push({ x, y, z, r, h, tone, start: drawn.count })
      drawn.count += 60
    },
    bench(x, z, y, w, d, yaw) {
      drawn.seats.push({ x, z, y, w, d, yaw })
    },
    // Whether something drawn is left out of the campus's distant version.
    fine(item) {
      for (let i = 0; i < drawn.trim.length; i += 2) if (item.start >= drawn.trim[i] && item.start < drawn.trim[i + 1]) return true
      return false
    },
  })
}
// Ground that falls gently to the south-east, with a mound on the diamond.
const fall = (x, z) => -20 - .003 * x - .004 * z
function laid(survey = fall) {
  const ground = graded(survey), sheets = [recorder(), recorder(), recorder(), recorder()], decor = recorder(), lights = []
  playingFields(sheets, decor, lights, ground)
  return { ground, sheets, decor, lights }
}
// The pieces of a sheet that lie on a field, in the field's own coordinates.
const on = (site, sheet, reach = 0) => sheet.faces
  .map((face) => ({ ...face, plan: face.points.map(([x, , z]) => site.coordinates(x, z)) }))
  .filter(({ plan }) => plan.every(([a, b]) => within(site.outline, a, b) || toEdge(site.outline, a, b) < .01 + reach))
const span = (faces, axis) => {
  const values = faces.flatMap(({ plan }) => plan.map((point) => point[axis]))
  return [Math.min(...values), Math.max(...values)]
}

test('each field is where the map has it', () => {
  // Powers Field lies in the opening of the stadium's stands.
  const stadium = campus.buildings.find((b) => b.name === 'Princeton Stadium')
  const opening = stadium.holes[0].map(([x, z]) => powers.coordinates(x, z))
  for (const [a, b] of powers.outline) expect(within(opening, a, b)).toBe(true)
  // The map's outline of the field takes in the white border round it.
  for (const [x, z] of area('Powers Field')) {
    const [a, b] = powers.coordinates(x, z)
    expect(Math.abs(Math.abs(a) - 80 * feet - 2 * yard)).toBeLessThan(2)
    expect(Math.abs(Math.abs(b) - 62 * yard)).toBeLessThan(1.5)
  }
  // Finney is the west half of the practice carpet and Campbell the east.
  for (const [name, side] of [['Finney Field', -1], ['Cambell Field', 1]]) {
    const ring = area(name).map(([x, z]) => practice.coordinates(x, z))
    for (const [a, b] of ring) expect(toEdge(practice.outline, a, b) < 1.5 || within(practice.outline, a, b)).toBe(true)
    expect(Math.sign(ring.reduce((sum, [a]) => sum + a, 0))).toBe(side)
  }
  const [wide, long] = [practice.outline[1][0] - practice.outline[0][0], practice.outline[2][1] - practice.outline[1][1]]
  expect(wide / feet).toBeCloseTo(392, 6)
  expect(long / feet).toBeCloseTo(400, 6)
  // Plummer Field's pitch is as wide as the map has the field, and the
  // carpet is as long.
  const ring = area('Plummer Field').map(([x, z]) => plummer.coordinates(x, z))
  for (const [a, b] of ring) {
    expect(Math.abs(Math.abs(a) - plummer.pitch[0])).toBeLessThan(1)
    expect(Math.abs(Math.abs(b) - plummer.outline[2][1])).toBeLessThan(.6)
  }
  expect(plummer.pitch.map((half) => Math.round(2 * half / yard))).toEqual([70, 120])
  // Clarke Field's fences follow the map's outline of it.
  for (const [x, z] of area('Clarke Field')) expect(toEdge(clarke.outline, ...clarke.coordinates(x, z))).toBeLessThan(3.2)
})

test('the outfield fence is as far from home plate as the published distances', () => {
  expect([45, 22.5, 0, -22.5, -45].map((angle) => Math.round(fenceDistance(angle) / feet))).toEqual([325, 375, 400, 375, 315])
  // Left field is the east side: home plate is at the north, and the
  // batter looks south.
  const [left, right] = clarke.poles
  expect(clarke.point(...left)[0]).toBeGreaterThan(clarke.point(...right)[0] + 120)
  expect(clarke.point(0, 100)[1]).toBeGreaterThan(clarke.z + 99)
  // The fence bulges smoothly: no point of it is nearer than the foul poles
  // or further than centre field.
  for (let angle = -45; angle <= 45; angle += 1.5) {
    expect(fenceDistance(angle)).toBeGreaterThanOrEqual(315 * feet - 1e-9)
    expect(fenceDistance(angle)).toBeLessThanOrEqual(400.5 * feet)
  }
  // The mound is where the survey has a rise, and the pitcher's plate on
  // it is 60 feet 6 inches from home.
  expect(Math.hypot(clarke.point(...clarke.mound)[0] - 671, clarke.point(...clarke.mound)[1] + 101)).toBeLessThan(1.2)
  expect(clarke.mound[1] / feet).toBeCloseTo(59, 6)
  expect(clarke.rubber[1] / feet).toBeCloseTo(60.5, 6)
})

test('the map is put right before the campus is built from it', () => {
  const data = mapFields(copy())
  expect(data.areas.some((a) => a[2] === 'Cambell Field')).toBe(false)
  expect(data.areas.filter((a) => a[2] === 'Campbell Field').length).toBe(1)
  // The eight light poles the survey took for trees are trees no longer.
  expect(campus.trees.length - data.trees.length).toBe(8)
  for (const site of [practice, plummer]) for (const [a, b] of site.poles) {
    const [x, z] = site.point(a, b)
    expect(data.trees.some(([tx, tz]) => Math.hypot(tx - x, tz - z) < 2.5)).toBe(false)
  }
  // Plummer Field's carpet is wider than the map had it, and clear of
  // the walks on each side.
  const ring = data.areas.find((a) => a[2] === 'Plummer Field')[0].map(([x, z]) => plummer.coordinates(x, z))
  expect(Math.max(...ring.map(([a]) => a)) - Math.min(...ring.map(([a]) => a))).toBeCloseTo(73, 0)
  // Only the short walk that comes to the gate in the east fence.
  for (const [points, , kind] of campus.paths) {
    if (kind !== 'footway' && kind !== 'service') continue
    for (const [x, z] of points) {
      const [a, b] = plummer.coordinates(x, z)
      if (Math.abs(b) < 60 && Math.abs(a) < 40) expect(a > 32 && Math.abs(b + .8) < 1.5).toBe(true)
    }
  }
})

test('the ground under each field is the plane that best fits the survey', () => {
  // A survey with a fall, a rough surface, and a bank beside each field.
  const rough = (x, z) => fall(x, z) + .03 * Math.sin(x * 1.7) * Math.cos(z * 1.3)
  const banked = (x, z) => {
    let h = rough(x, z) + Math.min(6, ...sites.map((site) => {
      const [a, b] = site.coordinates(x, z)
      return within(site.outline, a, b) ? 0 : .4 * toEdge(site.outline, a, b)
    }))
    // A mound on the diamond does not tilt the plane.
    const [mx, mz] = clarke.point(...clarke.mound)
    return h + .27 * Math.max(0, 1 - Math.hypot(x - mx, z - mz) / 2.7)
  }
  const ground = graded(banked)
  const clear = (site, x, z) => {
    const [a, b] = site.coordinates(x, z)
    return within(site.outline, a, b) ? 0 : toEdge(site.outline, a, b)
  }
  for (const site of sites) {
    const as = site.outline.map((p) => p[0]), bs = site.outline.map((p) => p[1])
    let checked = 0
    for (let a = Math.min(...as) - 14; a <= Math.max(...as) + 14; a += 2.3)
      for (let b = Math.min(...bs) - 14; b <= Math.max(...bs) + 14; b += 2.3) {
        const [x, z] = site.point(a, b), out = clear(site, x, z)
        const here = ground(x, z)
        // On the field, and for a grid square's reach round it, the plane.
        if (out < 4.4) {
          expect(Math.abs(here - site.height(a, b))).toBeLessThan(1e-9)
          expect(Math.abs(here - fall(x, z))).toBeLessThan(.02)
          checked++
        } else if (sites.every((other) => clear(other, x, z) > 10.6)) expect(here).toBe(banked(x, z))
        else expect(here).toBeGreaterThanOrEqual(Math.min(...sites.map((other) => other.height(...other.coordinates(x, z)))) - 1e-9)
      }
    expect(checked).toBeGreaterThan(900)
  }
  // No two fields are so close that one's level ground reaches the other's.
  for (const one of sites) for (const two of sites) {
    if (one === two) continue
    for (const [x, z] of one.ring) expect(clear(two, x, z)).toBeGreaterThan(9.5)
  }
  // The ground has no step in it where a field's hold on it lets go.
  const [x0, z0] = clarke.point(0, 400 * feet)
  for (let step = 0, last = ground(x0, z0); step < 400; step++) {
    const here = ground(x0 + .0123 * step, z0 + .05 * step)
    expect(Math.abs(here - last)).toBeLessThan(.03)
    last = here
  }
  // The real fields fall about one part in three hundred, and no more.
  for (const site of sites) expect(Math.hypot(site.plane[1], site.plane[2])).toBeLessThan(.008)
})

test('carpets, lines and lettering lie in the ground, face the sky and keep to their own places', () => {
  const { sheets } = laid()
  let faces = 0
  for (const sheet of sheets) for (const face of sheet.faces) {
    // Paint keeps within a hand's breadth of its field's edge, well inside
    // the ground that is held to the plane.
    const site = sites.find((s) => face.points.every(([x, , z]) => {
      const [a, b] = s.coordinates(x, z)
      return within(s.outline, a, b) || toEdge(s.outline, a, b) < .15
    }))
    expect(site).toBeDefined()
    for (const [x, y, z] of face.points) {
      const lift = y - site.height(...site.coordinates(x, z))
      // Only the pitcher's mound stands up from the ground, by ten inches,
      // and it has a sheet to itself.
      expect(lift).toBeGreaterThan(-1e-9)
      expect(lift).toBeLessThan(sheet === sheets[3] ? .265 : 1e-9)
    }
    const [a, b, c] = face.points
    expect((b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2])).toBeGreaterThanOrEqual(0)
    faces++
  }
  expect(faces).toBeGreaterThan(2000)
  // No colour is one the builder treats as glass, ivy or a lamp.
  for (const tone of Object.values(tones)) {
    expect(reflects(tone)).toBe(0)
    expect(isBulb(tone)).toBe(false)
  }
  // Within one sheet no two colours cover the same spot, which would
  // flicker: try points all over each field.
  let seed = 7
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  for (const site of sites) {
    const as = site.outline.map((p) => p[0]), bs = site.outline.map((p) => p[1])
    for (const sheet of sheets) {
      const triangles = on(site, sheet).filter(({ points }) => points.every(([x, y, z]) => y - site.height(...site.coordinates(x, z)) < 1e-6))
        .flatMap(({ plan, tone }) => plan.slice(2).map((point, i) => [plan[0], plan[i + 1], point, tone]))
      for (let k = 0; k < 2500; k++) {
        const a = Math.min(...as) + random() * (Math.max(...as) - Math.min(...as)), b = Math.min(...bs) + random() * (Math.max(...bs) - Math.min(...bs))
        const found = new Set()
        for (const [p, q, r, tone] of triangles) {
          const one = (q[0] - p[0]) * (b - p[1]) - (q[1] - p[1]) * (a - p[0])
          const two = (r[0] - q[0]) * (b - q[1]) - (r[1] - q[1]) * (a - q[0])
          const three = (p[0] - r[0]) * (b - r[1]) - (p[1] - r[1]) * (a - r[0])
          const edge = 1e-7
          if ((one > edge && two > edge && three > edge) || (one < -edge && two < -edge && three < -edge)) found.add(tone)
        }
        expect([...found].length, `${site.name} at ${a.toFixed(2)}, ${b.toFixed(2)}: ${[...found]}`).toBeLessThan(2)
      }
    }
  }
})

test('Powers Field is a football field with its name in the end zones', () => {
  const { sheets: [turf, lines, inks], decor } = laid()
  const carpet = on(powers, turf)
  // The carpet fills the opening of the stands.
  const total = carpet.reduce((sum, { plan }) => sum + Math.abs(plan.reduce((s, [a, b], i) => {
    const [c, d] = plan[(i + 1) % plan.length]
    return s + a * d - c * b
  }, 0)) / 2, 0)
  const opening = Math.abs(powers.outline.reduce((s, [a, b], i) => {
    const [c, d] = powers.outline[(i + 1) % powers.outline.length]
    return s + a * d - c * b
  }, 0)) / 2
  expect(total).toBeCloseTo(opening, 3)
  // Black end zones ten yards deep, the full width of the field.
  const zones = carpet.filter(({ tone }) => tone === tones.black)
  expect(span(zones, 0).map((v) => +(v / feet).toFixed(3))).toEqual([-80, 80])
  expect(span(zones, 1).map((v) => +(v / yard).toFixed(3))).toEqual([-60, 60])
  expect(zones.every(({ plan }) => plan.every(([, b]) => Math.abs(b) >= 50 * yard - 1e-9))).toBe(true)
  // Twenty bands of five yards between the goal lines, alike from each end.
  const bands = carpet.filter(({ tone }) => tone === tones.bright || tone === tones.deep)
  expect(bands.length).toBe(20)
  const tone = (b) => bands.find(({ plan }) => span([{ plan }], 1)[0] < b && span([{ plan }], 1)[1] > b).tone
  for (let b = 2; b < 45; b += 4.572) expect(tone(b)).toBe(tone(-b))
  expect(tone(.5 * yard - 50 * yard)).toBe(tones.bright)
  // Orange lettering in each end zone, and nowhere else but the middle.
  const orange = on(powers, lines).filter((f) => f.tone === tones.orange)
  expect(orange.length).toBeGreaterThan(60)
  expect(orange.every(({ plan }) => plan.every(([a, b]) => Math.abs(b) > 50 * yard + .5 && Math.abs(b) < 60 * yard - .5 && Math.abs(a) < 80 * feet - 2))).toBe(true)
  const logo = on(powers, inks)
  expect(logo.length).toBeGreaterThan(12)
  expect(logo.every(({ tone: t, plan }) => t === tones.orange && plan.every(([a, b]) => Math.hypot(a, b) < 6))).toBe(true)
  // A yard line every five yards, right across; the middle one stops short
  // of the letter. Lines and numbers show from any distance, hash marks
  // only from near.
  const white = on(powers, lines).filter((f) => f.tone === tones.white)
  for (let line = -45; line <= 45; line += 5) {
    const here = white.filter(({ plan }) => plan.every(([, b]) => Math.abs(b - line * yard) < .06) && !lines.fine({ start: 0 }))
    expect(here.length).toBe(line ? 1 : 2)
    expect(span(here, 0).map((v) => +(v / feet).toFixed(3))).toEqual([-80, 80])
  }
  const marks = white.filter((f) => lines.fine(f))
  expect(marks.length).toBe(80 * 4)
  expect(marks.every(({ plan }) => span([{ plan }], 0)[1] - span([{ plan }], 0)[0] < .62)).toBe(true)
  // Yellow goals: the crossbar ten feet up, the uprights 18 feet 6 apart.
  const yellow = decor.faces.filter((f) => f.tone === tones.yellow)
  for (const end of [-1, 1]) {
    const goal = yellow.filter(({ points }) => Math.sign(powers.coordinates(points[0][0], points[0][2])[1]) === end)
    const high = goal.flatMap(({ points }) => points).filter(([x, y, z]) => y - powers.height(...powers.coordinates(x, z)) > 6)
    const across = high.map(([x, , z]) => powers.coordinates(x, z)[0])
    expect(Math.abs((Math.max(...across) - Math.min(...across) - .13) / feet - 18.5)).toBeLessThan(.02)
    const posts = high.map(([x, , z]) => powers.coordinates(x, z)[1])
    expect(Math.abs(posts[0])).toBeCloseTo(60 * yard, 0)
    const tops = high.map(([x, y, z]) => y - powers.height(...powers.coordinates(x, z)))
    expect(Math.max(...tops) / feet).toBeCloseTo(40, 2)
  }
})

test('Finney and Campbell are two football fields on one fenced and lighted carpet', () => {
  const { sheets: [turf, lines], decor, lights } = laid()
  expect(on(practice, turf).every((f) => f.tone === tones.worn)).toBe(true)
  const white = on(practice, lines)
  expect(white.every((f) => f.tone === tones.white)).toBe(true)
  for (const side of [-1, 1]) {
    const field = white.filter(({ plan }) => plan.every(([a]) => Math.sign(a) === side))
    expect(span(field, 0).map((v) => +((v - side * 29.1) / feet).toFixed(1))).toEqual([-80.2, 80.2])
    expect(span(field, 1).map((v) => +(v / yard).toFixed(1))).toEqual([-60.1, 60.1])
  }
  // The fence stops a visitor, and each side has a way through.
  const level = (a, b) => practice.height(a, b)
  const stopped = (a, b) => decor.contacts.hits(...practice.point(a, b), .22, level(a, b), level(a, b) + 1.86)
  const [wide, long] = [196 * feet + .8, 200 * feet + .8]
  for (const b of [-50, -20, 20, 50]) for (const a of [-wide, wide]) expect(stopped(a, b)).toBe(true)
  for (const a of [-50, -20, 15, 50]) for (const b of [-long, long]) expect(stopped(a, b)).toBe(true)
  for (const [a, b] of [[-wide, 0], [wide, 0], [0, -long], [26, long]]) expect(stopped(a, b)).toBe(false)
  expect(stopped(0, 0)).toBe(false)
  // Six poles with lamps, three at each end, four of them where the
  // survey has them. The middle pole of each end stands between the fields.
  const masts = decor.posts.filter((p) => p.h > 20 && Math.hypot(...practice.coordinates(p.x, p.z)) < 95)
  expect(masts.length).toBe(6)
  for (const end of [-1, 1]) {
    const row = masts.map((p) => practice.coordinates(p.x, p.z)).filter(([, b]) => Math.sign(b) === end && Math.abs(Math.abs(b) - 62) < 2)
    expect(row.map(([a]) => Math.round(a / 10)).sort((p, q) => p - q)).toEqual([-6, -1, 5])
  }
  // Nets eight metres tall behind the goal lines at the north end.
  const nets = decor.posts.filter((p) => p.h === 8).map((p) => practice.coordinates(p.x, p.z))
  expect(nets.length).toBe(10)
  expect(nets.every(([, b]) => b < -61)).toBe(true)
  const surveyed = masts.filter((p) => campus.trees.some(([x, z, , h]) => Math.hypot(x - p.x, z - p.z) < .2 && Math.abs(h - p.h) < .06))
  expect(surveyed.length).toBe(4)
  expect(lights.filter(([x, , z]) => within(practice.outline, ...practice.coordinates(x, z))).length).toBeGreaterThanOrEqual(12)
})

test('Plummer Field is a soccer pitch as the photograph has it', () => {
  const { sheets: [turf, lines], decor, lights } = laid()
  expect(on(plummer, turf).every((f) => f.tone === tones.pine)).toBe(true)
  const white = on(plummer, lines)
  expect(span(white, 0).map((v) => +(v / yard).toFixed(1))).toEqual([-35.1, 35.1])
  expect(span(white, 1).map((v) => +(v / yard).toFixed(1))).toEqual([-60.1, 60.1])
  // The centre circle and both penalty areas.
  const ring = white.filter(({ plan }) => plan.every(([a, b]) => Math.abs(Math.hypot(a, b) - 9.15) < .2))
  expect(ring.length).toBeGreaterThanOrEqual(48)
  for (const side of [-1, 1]) {
    const front = white.filter(({ plan }) => plan.every(([, b]) => Math.abs(b - side * (60 * yard - 16.5)) < .13))
    expect(span(front, 0).map((v) => +v.toFixed(1))).toEqual([-20.2, 20.2])
  }
  // A goal on each goal line, eight yards wide and eight feet high.
  const posts = decor.posts.filter((p) => p.tone === tones.white && Math.abs(p.h - 8 * feet) < 1e-6)
  expect(posts.length).toBe(4)
  for (const post of posts) {
    const [a, b] = plummer.coordinates(post.x, post.z)
    expect(Math.abs(a)).toBeCloseTo(12 * feet, 6)
    expect(Math.abs(b)).toBeCloseTo(60 * yard, 6)
  }
  // Four poles where the survey has them, a low fence with four gates,
  // and two team shelters on the east side with a bench in each.
  const masts = decor.posts.filter((p) => p.h > 20 && Math.hypot(...plummer.coordinates(p.x, p.z)) < 80)
  expect(masts.map((p) => +p.h.toFixed(1)).sort()).toEqual([26.8, 27.4, 30.1, 31.1])
  for (const mast of masts) expect(campus.trees.some(([x, z, , h]) => Math.hypot(x - mast.x, z - mast.z) < .2 && Math.abs(h - mast.h) < .06)).toBe(true)
  const stopped = (a, b) => decor.contacts.hits(...plummer.point(a, b), .22, plummer.height(a, b), plummer.height(a, b) + 1.86)
  for (const [a, b] of [[37.1, 10], [-37.1, -30], [0, 60.7], [10, -60.7]]) expect(stopped(a, b)).toBe(true)
  for (const [a, b] of [[-27, -60.7], [12, 60.7], [-37.1, 20], [37.1, -.8]]) expect(stopped(a, b)).toBe(false)
  const benches = decor.seats.map((s) => plummer.coordinates(s.x, s.z)).filter(([a, b]) => a > 32 && a < 37 && Math.abs(b) < 30)
  expect(benches.length).toBe(2)
  expect(lights.filter(([x, , z]) => within(plummer.outline, ...plummer.coordinates(x, z))).length).toBeGreaterThanOrEqual(8)
})

test('Clarke Field is a diamond with a dirt infield, a mound and fences', () => {
  const { sheets: [turf, lines, , raised], decor, lights } = laid()
  const dirt = on(clarke, turf, .01), base = 90 * feet * Math.SQRT1_2
  const tone = (a, b) => dirt.find(({ plan }) => {
    const signs = plan.map(([p, q], i) => {
      const [r, s] = plan[(i + 1) % plan.length]
      return Math.sign((r - p) * (b - q) - (s - q) * (a - p))
    })
    return signs.every((v) => v >= 0) || signs.every((v) => v <= 0)
  })?.tone
  // Bare earth at home plate, on the base paths, round each base and on the
  // mound; grass inside the diamond and in the outfield.
  for (const [a, b] of [[0, 1], [0, -2], [base / 2, base / 2], [-base / 2, base / 2], [base, base + 1], [-base, base + 1], [0, 2 * base - 1], [0, 2 * base + 5]])
    expect(tone(a, b), `${a}, ${b}`).toBe(tones.clay)
  for (const [a, b] of [[0, 9], [5, 22], [-6, 30], [0, 60], [30, 70], [-40, 60], [0, 100]]) expect(tone(a, b), `${a}, ${b}`).toBeUndefined()
  // A cinder track inside the fence all the way round.
  for (const angle of [-40, -20, 0, 20, 40]) {
    const far = fenceDistance(angle) - 2, turn = angle * Math.PI / 180
    expect(tone(far * Math.sin(turn), far * Math.cos(turn))).toBe(tones.cinder)
  }
  expect(tone(0, -13)).toBe(tones.cinder)
  // Foul lines to the poles, three bases, the plate and the pitcher's plate.
  const white = on(clarke, lines, .15).filter((f) => f.tone === tones.white)
  expect(span(white, 0).map((v) => Math.round(v))).toEqual([-68, 70])
  const bags = white.filter(({ plan }) => span([{ plan }], 0)[1] - span([{ plan }], 0)[0] < .6 && span([{ plan }], 1)[0] > 10)
  expect(bags.length).toBe(3)
  // The mound is a heap of earth 18 feet across and ten inches high, with
  // the pitcher's plate on its top, and the visitor can stand there.
  const heap = on(clarke, raised).filter((f) => f.tone === tones.clay), plate = on(clarke, raised).filter((f) => f.tone === tones.white)
  expect(span(heap, 0).map((v) => +(v / feet).toFixed(2))).toEqual([-9, 9])
  expect(span(heap, 1).map((v) => +(v / feet).toFixed(2))).toEqual([50, 68])
  expect(plate.length).toBe(1)
  expect(plate[0].plan.reduce((sum, [, b]) => sum + b / 4, 0) / feet).toBeCloseTo(60.5, 6)
  const top = Math.max(...heap.flatMap(({ points }) => points.map(([x, y, z]) => y - clarke.height(...clarke.coordinates(x, z)))))
  expect(top / .0254).toBeCloseTo(10, 6)
  const [mx, mz] = clarke.point(...clarke.rubber), floor = clarke.height(...clarke.rubber)
  expect(decor.steps.height(mx, mz, floor) - floor).toBeGreaterThan(.2)
  // The outfield fence stops a visitor from pole to pole, and there is a
  // way in beside each dugout.
  const stopped = (a, b) => decor.contacts.hits(...clarke.point(a, b), .22, clarke.height(a, b), clarke.height(a, b) + 1.86)
  for (let angle = -44; angle <= 44; angle += 4) {
    const far = fenceDistance(angle), turn = angle * Math.PI / 180
    expect(stopped(far * Math.sin(turn), far * Math.cos(turn))).toBe(true)
    expect(stopped((far - 3) * Math.sin(turn), (far - 3) * Math.cos(turn))).toBe(false)
  }
  expect(stopped(0, -15.2)).toBe(true)
  const gate = (side) => [side * (26.9 + 20.8 * Math.SQRT1_2), 4.8 + 20.8 * Math.SQRT1_2]
  for (const side of [-1, 1]) expect(stopped(...gate(side)), `gate ${side}`).toBe(false)
  expect(decor.seats.length).toBeGreaterThanOrEqual(2)
  // Baseball is played here by day: the field has no lights.
  expect(lights.filter(([x, , z]) => Math.hypot(...clarke.coordinates(x, z)) < 125 && clarke.coordinates(x, z)[1] > -20).length).toBe(0)
})

test('the fields can be found by name', () => {
  graded(fall)
  const places = fieldPlaces()
  expect(places.map((p) => p.name)).toEqual(['Powers Field', 'Finney Field', 'Campbell Field', 'Clarke Field', 'Plummer Field'])
  const where = { 'Powers Field': 'Powers Field', 'Finney Field': 'Finney Field', 'Campbell Field': 'Cambell Field', 'Clarke Field': 'Clarke Field', 'Plummer Field': 'Plummer Field' }
  for (const place of places) {
    const ring = area(where[place.name])
    expect(within(ring, place.x, place.z)).toBe(true)
    const [l, t, r, d] = place.b.bounds
    expect(l < place.x && place.x < r && t < place.z && place.z < d).toBe(true)
    expect(place.y).toBeGreaterThan(fall(place.x, place.z))
  }
})

test('lettering is made of strokes of one weight', () => {
  for (const text of ['PRINCETON', 'POWERS', 'FIELD', 'IVY', '1020304050']) {
    const pieces = lettering(text, 6, { weight: 1 })
    expect(pieces.length).toBeGreaterThanOrEqual(text.length)
    const ys = pieces.flat().map(([, y]) => y), xs = pieces.flat().map(([x]) => x)
    expect(Math.min(...ys)).toBeCloseTo(0, 6)
    expect(Math.max(...ys)).toBeCloseTo(6, 6)
    // Set about its middle.
    expect(Math.min(...xs) + Math.max(...xs)).toBeCloseTo(0, 6)
    for (const piece of pieces) expect(piece.length).toBeGreaterThanOrEqual(3)
  }
  // Slanted lettering leans to the right as it rises.
  const upright = lettering('I', 6), leaning = lettering('I', 6, { slant: .2 })
  const top = (pieces) => pieces.flat().filter(([, y]) => y > 5.9).reduce((sum, [x], _, all) => sum + x / all.length, 0)
  const foot = (pieces) => pieces.flat().filter(([, y]) => y < .1).reduce((sum, [x], _, all) => sum + x / all.length, 0)
  expect(top(upright) - foot(upright)).toBeCloseTo(0, 6)
  expect(top(leaning) - foot(leaning)).toBeGreaterThan(1)
})
