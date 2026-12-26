import { afterEach, expect, test } from 'vitest'
import * as T from 'three'
import campus from '../public/data/princeton/campus.json'
import { bounds } from '../src/geo'
import { avatars } from '../src/avatar'
import { axle } from '../src/motion'
import { groundCover } from '../src/planting'
import { laySnow, setSeason, snow, winter } from '../src/season'
import { isStreet } from '../src/streets'
import { marks, ring, snowTracks, underfoot } from '../src/tracks'
import { air } from '../src/weather'

const july = Date.UTC(2026, 6, 10, 18)
function snowfall(lying, fresh) {
  laySnow({ lying, fresh })
  setSeason(july)
}
afterEach(() => {
  snowfall(0, 0)
  air.airTime.value = 0
})

test('snow is underfoot on a lawn while it lies, and on a walk until it is cleared', () => {
  expect(underfoot('lawn', 1, 0)).toBe(1)
  expect(underfoot('lawn', 0, 1)).toBe(0)
  expect(underfoot('lawn', .1, 1)).toBe(0)
  expect(underfoot('lawn', .4, 0)).toBeGreaterThan(.3)
  expect(underfoot('lawn', .4, 0)).toBeLessThan(1)
  // A walk is under snow while it falls. A day on it has been cleared.
  expect(underfoot('hard', 1, 1)).toBe(1)
  expect(underfoot('hard', 1, winter.clears[1])).toBe(1)
  expect(underfoot('hard', 1, winter.clears[0])).toBe(0)
  expect(underfoot('hard', 1, 0)).toBe(0)
  // Nothing in water, in a building or indoors.
  for (const kind of ['water', null, undefined]) expect(underfoot(kind, 1, 1)).toBe(0)
})

test('the plan says what is under a foot', () => {
  const square = (x, z, size) => [[x, z], [x + size, z], [x + size, z + size], [x, z + size]]
  const kind = groundCover({
    paths: [
      [[[0, 0], [40, 0]], 3, 'footway'],
      [[[0, 20], [40, 20]], 6, 'residential'],
      [[[0, 40], [40, 40]], 4, 'service'],
      [[[0, 60], [40, 60]], 3, 'footway', , 'span'],
    ],
    areas: [[square(60, 0, 10), 'water'], [square(60, 20, 10), 'lot'], [square(60, 40, 10), 'pitch'], [square(60, 60, 10), 'paved']],
  }, isStreet)
  expect(isStreet('residential')).toBe(true)
  expect(isStreet('footway')).toBe(false)
  // A walk is painted a quarter of a metre wider than it is, each side.
  expect(kind(20, 1.6)).toBe('hard')
  expect(kind(20, 1.9)).toBe('lawn')
  // A street has a pavement either side of it, and a service road has none.
  expect(kind(20, 24.6)).toBe('hard')
  expect(kind(20, 25)).toBe('lawn')
  expect(kind(20, 41.9)).toBe('hard')
  expect(kind(20, 42.2)).toBe('lawn')
  // A walk on a bridge's deck is not on the ground under it.
  expect(kind(20, 60)).toBe('lawn')
  expect(kind(65, 5)).toBe('water')
  expect(kind(65, 25)).toBe('hard')
  // A playing field keeps its snow as a lawn does.
  expect(kind(65, 45)).toBe('lawn')
  expect(kind(65, 65)).toBe('hard')
  expect(kind(200, 200)).toBe('lawn')
})

test('the campus itself has all three kinds of ground', () => {
  const kind = groundCover(campus, isStreet)
  const middle = ([ring]) => {
    const [left, top, right, bottom] = bounds(ring)
    return [(left + right) / 2, (top + bottom) / 2]
  }
  const largest = (wanted) => campus.areas.filter(([, k]) => k === wanted)
    .sort(([a], [b]) => bounds(b)[2] - bounds(b)[0] - (bounds(a)[2] - bounds(a)[0]))[0]
  // Cannon Green is a lawn, and so is the largest playing field.
  expect(kind(-282, -236)).toBe('lawn')
  expect(kind(...middle(largest('pitch')))).toBe('lawn')
  expect(kind(...middle(largest('lot')))).toBe('hard')
  // The middle of the first leg of a walk, and of a main road.
  for (const wanted of ['footway', 'secondary']) {
    const [[[x, z], [X, Z]]] = campus.paths.find((path) => path[2] === wanted && path[4] !== 'span')
    expect(kind((x + X) / 2, (z + Z) / 2), wanted).toBe('hard')
  }
  // Somewhere on the lake, which is far too large for its middle to be on an island.
  const [lake] = largest('water'), [left, top, right, bottom] = bounds(lake)
  let wet = 0
  for (let i = 1; i < 10; i++) for (let j = 1; j < 10; j++)
    if (kind(left + (right - left) * i / 10, top + (bottom - top) * j / 10) === 'water') wet++
  expect(wet).toBeGreaterThan(5)
})

test('a ring of places is written round and round', () => {
  const places = ring(3)
  expect(places.count).toBe(0)
  expect([places.next(), places.next()]).toEqual([0, 1])
  expect(places.count).toBe(2)
  expect([places.next(), places.next(), places.next()]).toEqual([2, 0, 1])
  expect(places.count).toBe(3)
  places.clear()
  expect(places.count).toBe(0)
  expect(places.next()).toBe(0)
})

function walker() {
  const body = new T.Scene()
  const step = avatars(new T.PerspectiveCamera(), new T.Scene(), body)
  const p = { x: 2, z: 1, yaw: 0, frameTime: 1 / 120 }
  const prints = [], wheel = []
  step.leave({ step: (...print) => prints.push([...print, p.z]), roll: (...at) => wheel.push(at) })
  return {
    p, prints, wheel, step,
    walk(speed, frames, heading = 0, floor = 0) {
      for (let i = 0; i < frames; i++) {
        const travel = speed * p.frameTime
        p.x += Math.sin(heading) * travel
        p.z -= Math.cos(heading) * travel
        step(0, 0, 0, 1, p, () => floor, travel, null, false, null, { floor, heading })
      }
    },
    ride(speed, frames) {
      for (let i = 0; i < frames; i++) {
        const travel = speed * p.frameTime
        p.x += Math.sin(p.yaw) * travel
        p.z -= Math.cos(p.yaw) * travel
        step(2, 0, 0, 1, p, () => 0, travel, null, false, null, null)
      }
    },
  }
}

test('each paw that comes off the ground says where it stood', () => {
  const { prints, walk } = walker()
  // Six metres north at a walk, on a floor three metres up.
  walk(1.2, 600, 0, 3)
  expect(prints.length).toBeGreaterThanOrEqual(6)
  expect(prints.length).toBeLessThanOrEqual(8)
  prints.forEach(([side, x, y, z, heading, bodyZ], i) => {
    expect(Math.abs(side)).toBe(1)
    // Left and right take turns, each on its own side of the line walked.
    if (i) expect(side).toBe(-prints[i - 1][0])
    expect(Math.sign(x - 2)).toBe(side)
    expect(Math.abs(x - 2)).toBeGreaterThan(.1)
    expect(Math.abs(x - 2)).toBeLessThan(.4)
    expect(y).toBe(3)
    expect(heading).toBe(0)
    // The print is behind the body, which has walked on over it.
    expect(z - bodyZ).toBeGreaterThan(.2)
    expect(z - bodyZ).toBeLessThan(.9)
    // Half a stride on from the one before.
    if (i) expect(prints[i - 1][3] - z).toBeCloseTo(.8, 1)
  })
  // Standing still leaves nothing more.
  const made = prints.length
  walk(0, 60)
  expect(prints.length).toBe(made)
})

test('the prints of a run are further apart, and turn with the runner', () => {
  const { prints, walk } = walker()
  walk(7, 240, Math.PI / 2)
  expect(prints.length).toBeGreaterThanOrEqual(4)
  for (let i = 1; i < prints.length; i++) {
    // Running east: each print is further east, more than a walking pace on.
    expect(prints[i][1] - prints[i - 1][1]).toBeGreaterThan(1.2)
    expect(prints[i][4]).toBeCloseTo(Math.PI / 2, 9)
    // To the runner's right is south.
    expect(Math.sign(prints[i][3] - 1)).toBe(prints[i][0])
  }
})

test('a bicycle says where its rear wheel is, as long as it rolls', () => {
  const { p, wheel, ride, prints } = walker()
  ride(5, 30)
  expect(wheel.length).toBe(30)
  const [x, y, z] = wheel.at(-1)
  // Heading north, the rear wheel is an axle's length to the south.
  expect(x).toBeCloseTo(p.x, 9)
  expect(y).toBe(0)
  expect(z).toBeCloseTo(p.z + axle, 9)
  ride(0, 10)
  expect(wheel.length).toBe(30)
  expect(prints).toEqual([])
})

const flat = () => 0
const sheet = (tracks, i) => {
  const matrix = new T.Matrix4().fromArray(tracks.mesh.instanceMatrix.array, i * 16)
  const across = new T.Vector3(), up = new T.Vector3(), back = new T.Vector3()
  matrix.extractBasis(across, up, back)
  return {
    at: new T.Vector3().setFromMatrixPosition(matrix).toArray(),
    across, up, back,
    mark: [...tracks.mesh.geometry.attributes.mark.array.slice(i * 4, i * 4 + 4)],
  }
}

test('a print is laid where the paw stood, facing the way it went', () => {
  const scene = new T.Scene()
  const tracks = snowTracks(scene, flat, () => 'lawn')
  expect(scene.getObjectByName('Tracks in the snow')).toBe(tracks.mesh)
  const feet = tracks.source()
  // No snow, no prints.
  feet.step(1, 5, 0, 7, 0)
  expect(tracks.count).toBe(0)
  snowfall(1, 0)
  air.airTime.value = 12
  feet.step(1, 5, 2, 7, Math.PI / 2)
  expect(tracks.count).toBe(1)
  expect(tracks.mesh.count).toBe(1)
  const print = sheet(tracks, 0)
  expect(print.at[0]).toBeCloseTo(5, 6)
  expect(print.at[1]).toBeGreaterThan(2)
  expect(print.at[1]).toBeLessThan(2.03)
  expect(print.at[2]).toBeCloseTo(7, 6)
  expect(print.across.length()).toBeCloseTo(marks.paw[0], 6)
  expect(print.back.length()).toBeCloseTo(marks.paw[1], 6)
  expect(print.up.y).toBe(1)
  // Heading east: the back of the sheet points west, and its right south.
  expect(print.back.clone().normalize().x).toBeCloseTo(-1, 6)
  expect(print.across.clone().normalize().z).toBeCloseTo(1, 6)
  // The right paw, made now, on ground that keeps its snow.
  expect(print.mark).toEqual([1, 12, 0, 0])
  feet.step(-1, 5, 2, 8, 0)
  expect(sheet(tracks, 1).mark[0]).toBe(-1)
})

test('a print lies on a slope as the slope does, and flat on a kerb', () => {
  snowfall(1, 0)
  const slope = snowTracks(new T.Scene(), (x) => .1 * x, () => 'lawn')
  slope.source().step(1, 0, 0, 0, 0)
  const up = sheet(slope, 0).up
  expect(up.x).toBeCloseTo(-.1 / Math.hypot(.1, 1), 6)
  expect(up.y).toBeCloseTo(1 / Math.hypot(.1, 1), 6)
  const kerb = snowTracks(new T.Scene(), (x) => (x > .1 ? .4 : 0), () => 'lawn')
  kerb.source().step(1, 0, 0, 0, 0)
  expect(sheet(kerb, 0).up.y).toBe(1)
})

test('tracks are left only where there is snow to tread in', () => {
  let kind = 'hard'
  const tracks = snowTracks(new T.Scene(), flat, () => kind)
  const feet = tracks.source()
  // On a walk while it snows, and marked as hard ground.
  snowfall(1, 1)
  feet.step(1, 0, 0, 0, 0)
  expect(tracks.count).toBe(1)
  expect(sheet(tracks, 0).mark[3]).toBe(1)
  // Not once the walk is cleared, though the lawn beside it is still white.
  snowfall(1, .5)
  feet.step(1, 0, 0, 1, 0)
  expect(tracks.count).toBe(1)
  kind = 'lawn'
  feet.step(1, 0, 0, 2, 0)
  expect(tracks.count).toBe(2)
  // Not in a building, and not by someone who is indoors.
  kind = null
  feet.step(1, 0, 0, 3, 0)
  expect(tracks.count).toBe(2)
  kind = 'lawn'
  feet.active = false
  feet.step(1, 0, 0, 4, 0)
  feet.roll(0, 0, 0)
  feet.roll(0, 0, 1)
  expect(tracks.count).toBe(2)
})

test('a tyre leaves its line a piece at a time', () => {
  snowfall(1, 0)
  const tracks = snowTracks(new T.Scene(), flat, () => 'lawn')
  const wheel = tracks.source()
  wheel.roll(0, 0, 0)
  wheel.roll(.3, 0, 0)
  expect(tracks.count).toBe(0)
  wheel.roll(.6, 0, 0)
  expect(tracks.count).toBe(1)
  const piece = sheet(tracks, 0)
  // From where the last piece ended to where the wheel is now, heading east.
  expect(piece.at[0]).toBeCloseTo(.3, 6)
  expect(piece.across.length()).toBeCloseTo(marks.tyre, 6)
  expect(piece.back.length()).toBeCloseTo(.63, 6)
  expect(piece.back.clone().normalize().x).toBeCloseTo(-1, 6)
  // A tyre's line, there at once.
  expect(piece.mark[0]).toBe(0)
  expect(piece.mark[1]).toBeLessThan(-1000)
  wheel.roll(1.2, 0, 0)
  expect(tracks.count).toBe(2)
  // A leap is not a ride: nothing joins the two ends of it.
  wheel.roll(1.2 + marks.leap + 1, 0, 0)
  expect(tracks.count).toBe(2)
  wheel.roll(1.9 + marks.leap + 1, 0, 0)
  expect(tracks.count).toBe(3)
  // Getting off to walk ends the line.
  wheel.step(1, 20, 0, 0, 0)
  wheel.roll(20, 0, 0)
  wheel.roll(20.3, 0, 0)
  expect(tracks.count).toBe(4)
})

test('falling snow fills tracks, time softens them, and a thaw takes them', () => {
  snowfall(1, 1)
  const tracks = snowTracks(new T.Scene(), flat, () => 'lawn')
  const feet = tracks.source()
  // Nothing to do while there are none.
  expect(tracks.update(60, true)).toBe(false)
  expect(tracks.clock).toBe(0)
  air.airTime.value = 30
  feet.step(1, 0, 0, 0, 0)
  // The newest print is still appearing, so the picture must be drawn again.
  expect(tracks.update(0, false)).toBe(true)
  air.airTime.value = 30 + marks.appears + .2
  expect(tracks.update(0, false)).toBe(false)
  // A track is gone when the clock has run a whole turn past its making.
  tracks.update(marks.fills / 2, true)
  expect(tracks.clock).toBeCloseTo(.5, 9)
  tracks.update(marks.softens / 4, false)
  expect(tracks.clock).toBeCloseTo(.75, 9)
  // A print made now remembers when, by that clock.
  feet.step(-1, 0, 0, 1, 0)
  expect(sheet(tracks, 1).mark[2]).toBeCloseTo(.75, 6)
  // Time running backwards ages them all the same.
  tracks.update(-marks.softens / 4, false)
  expect(tracks.clock).toBeCloseTo(1, 9)
  // The oldest go when the ring is full.
  for (let i = 0; i < marks.limit + 5; i++) feet.step(1, i, 0, 0, 0)
  expect(tracks.count).toBe(marks.limit)
  expect(tracks.mesh.count).toBe(marks.limit)
  // When the snow has gone, so have they.
  snowfall(0, 0)
  expect(tracks.update(1, false)).toBe(true)
  expect(tracks.count).toBe(0)
  expect(tracks.mesh.count).toBe(0)
  expect(tracks.update(1, false)).toBe(false)
})
