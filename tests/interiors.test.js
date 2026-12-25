import { readFileSync } from 'node:fs'
import { beforeAll, expect, test } from 'vitest'
import { stubRoomCanvas } from './roomCanvas'
import { roomList } from '../src/rooms/plans'
import { kinds } from '../src/rooms/kinds'
import { buildRoom } from '../src/rooms/shell'

const campus = JSON.parse(readFileSync('public/data/princeton/campus.json', 'utf8'))
const named = new Set(campus.buildings.filter((b) => b.campus && b.name).map((b) => b.name))

beforeAll(stubRoomCanvas)

// Every spot a visitor can walk to from the door, on a quarter-metre grid.
function reach(room) {
  const step = .25, seen = new Set(), queue = [[room.spawn.x, room.spawn.z]]
  const key = (x, z) => Math.round(x / step) + ',' + Math.round(z / step)
  seen.add(key(...queue[0]))
  const spots = []
  while (queue.length) {
    const [x, z] = queue.pop()
    spots.push([x, z])
    for (const [dx, dz] of [[step, 0], [-step, 0], [0, step], [0, -step]]) {
      const u = x + dx, v = z + dz
      if (seen.has(key(u, v)) || room.blocked(u, v)) continue
      seen.add(key(u, v))
      queue.push([u, v])
    }
  }
  return spots
}

test('the campus has more than forty interiors, each in a building on the map', () => {
  expect(roomList.length).toBeGreaterThanOrEqual(40)
  expect(new Set(roomList.map((room) => room.key)).size).toBe(roomList.length)
  expect(new Set(roomList.map((room) => room.title)).size).toBe(roomList.length)
  for (const room of roomList) {
    expect(named.has(room.at), room.key + ' is in ' + room.at).toBe(true)
    expect(kinds[room.kind], room.key + ' is a ' + room.kind).toBeTypeOf('function')
  }
})

test('every interior can be built, walked from the door to its far end, and left', () => {
  for (const plan of roomList) {
    const room = buildRoom(plan)
    try {
      expect(room.title).toBe(plan.title)
      expect(room.blocked(room.spawn.x, room.spawn.z), plan.key + ' starts in the clear').toBe(false)
      const spots = reach(room)
      // The way out is the strip just inside the door.
      expect(spots.some(([x, z]) => z > room.exit && Math.abs(x) < 1.2), plan.key + ' can be left').toBe(true)
      // More than the doorway is open: the visitor can cross most of the room.
      const deepest = Math.min(...spots.map(([, z]) => z))
      // A stage or a pool keeps the visitor out of part of the room.
      expect(deepest, plan.key + ' can be crossed').toBeLessThan(-plan.d * .25)
      expect(spots.length * .0625, plan.key + ' has floor to stand on').toBeGreaterThan(Math.min(8, plan.w * plan.d * .5))
      for (const [x, z] of spots) {
        const eye = room.eyeHeight(x, z)
        expect(eye).toBeGreaterThan(1.6)
        expect(eye, plan.key + ' keeps the eye under the ceiling').toBeLessThan(plan.h - .25)
      }
      // Each seat offered can be reached from somewhere the visitor can stand.
      for (const seat of room.seating.seats)
        expect(spots.some(([x, z]) => Math.hypot(x - seat.x, z - seat.z) < .9), plan.key + ' seat at ' + seat.x.toFixed(1) + ',' + seat.z.toFixed(1)).toBe(true)
      if (room.activity)
        expect(spots.some(([x, z]) => Math.hypot(x - room.activity.x, z - room.activity.z) < room.activity.radius), plan.key + ' activity').toBe(true)
      room.light(1, false, [0, 1, 0])
      room.light(0, true, [0, 1, 0])
    } finally {
      room.dispose()
    }
  }
})

test('a seat is offered beside a chair and given up on standing', () => {
  const room = buildRoom(roomList.find((plan) => plan.key === 'mccosh50'))
  const seat = room.seating.seats[0]
  const option = room.seating.action({ x: seat.x * .6, z: seat.z })
  expect(option[0]).toBe('Sit down')
  option[1]()
  expect(room.seating.seat).toBe(seat)
  expect(room.seating.action({ x: 0, z: 0 })[0]).toBe('Stand up')
  room.seating.stand()
  expect(room.seating.seat).toBeUndefined()
  room.dispose()
})

test('a doorway is offered by the nearest wall of a building that has rooms', async () => {
  const { catalogue, doorway, gap, search } = await import('../src/rooms/sites')
  const square = [[0, 0], [10, 0], [10, 10], [0, 10]]
  expect(gap(square, 5, 5)).toBe(0)
  expect(gap(square, 13, 5)).toBeCloseTo(3)
  expect(gap(square, 13, 14)).toBeCloseTo(5)
  const sites = catalogue(campus.buildings)
  expect(sites.reduce((count, site) => count + site.rooms.length, 0)).toBe(roomList.length)
  const mccosh = sites.find((site) => site.name === 'McCosh Hall')
  expect(mccosh.rooms.map((room) => room.key)).toEqual(['mccosh50', 'mccoshPrecept'])
  // Beside the south wall of its west end, and far out on the lawn.
  expect(doorway(sites, -95, -228)).toBe(mccosh)
  expect(doorway(sites, -282, -236)).toBeUndefined()
  const rooms = sites.flatMap((site) => site.rooms)
  expect(search(rooms, 'chapel').map((room) => room.key)).toEqual(['chapel'])
  expect(search(rooms, 'frist').length).toBe(2)
  // Every word has to match, in the room's name or its building's.
  expect(search(rooms, 'lab frick').map((room) => room.key)).toEqual(['frick', 'frickLab'])
  expect(search(rooms, 'teaching frick').map((room) => room.key)).toEqual(['frickLab'])
  expect(search(rooms, '')).toHaveLength(roomList.length)
})
