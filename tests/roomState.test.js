import { expect, test } from 'vitest'
import { lobby, enter, leave, handle, snapshot, persist, restore, attachment, grace } from '../rooms/state.js'
import { allowedOrigin, handshake } from '../rooms/entry.js'
import { topSpeed } from '../rooms/motion.js'
import { roomServer } from '../src/together/availability.js'
import {
  nicknames,
  packPose,
  parseInvite,
  protocol,
  roomAlias,
  validCommand,
  field,
} from '../src/together/protocol.js'

const key = '11111111-1111-4111-8111-111111111111'
const other = '22222222-2222-4222-8222-222222222222'
const at = (x, z, more = {}) => ({ room: '', mode: 0, x, z, y: 0, yaw: 0, pitch: 0, ...more })
function room(guests = 1, wall = 1000) {
  const s = lobby(key, wall)
  const owner = enter(s, key, null, wall, true)
  const rest = Array.from({ length: guests }, () => enter(s, key, null, wall))
  let seq = 0
  const send = (p, msg, now) => handle(s, p, { ...msg, seq: ++seq }, now)
  return { s, owner, rest, send }
}

test('a room seats eight, names them apart and hands the host on', () => {
  const { s, owner, rest } = room(7)
  expect(s.players.map((p) => p.slot)).toEqual([0, 1, 2, 3, 4, 5, 6, 7])
  expect(new Set(s.players.map((p) => p.token)).size).toBe(8)
  expect(enter(s, key, null, 2000)).toBeUndefined()
  expect(enter(s, other, null, 2000)).toBeUndefined()
  expect(s.host).toBe(owner.id)
  leave(s, owner, 3000, true)
  expect(s.host).toBe(rest[0].id)
  expect(enter(s, key, null, 4000).slot).toBe(0)
})

test('a dropped visitor keeps their place for the grace period and no longer', () => {
  const { s, rest } = room(1)
  const [guest] = rest
  leave(s, guest, 5000)
  expect(snapshot(s, 5000).players[1]).toMatchObject({ away: true, pose: null })
  expect(enter(s, key, guest.token, 5000 + grace - 1)).toBe(guest)
  leave(s, guest, 60000)
  expect(enter(s, key, guest.token, 60000 + grace + 1)).toBeUndefined()
  expect(s.players).toHaveLength(1)
})

test('travel is held to the speed of its mode, and a jump is allowed', () => {
  const { s, owner, rest, send } = room(1)
  expect(send(owner, { type: 'move', pose: at(0, 0) }, 1000).event.jump).toBe(true)
  // One tenth of a second on foot covers at most a metre and a half.
  const step = send(owner, { type: 'move', pose: at(0, -1) }, 1100)
  expect(step).toMatchObject({ except: owner.id, event: { type: 'move', id: owner.id, jump: false } })
  const far = send(owner, { type: 'move', pose: at(0, -9) }, 1200)
  expect(far).toMatchObject({ to: [owner.id], event: { type: 'correct', pose: { z: -1 } } })
  expect(owner.pose.z).toBe(-1)
  expect(send(owner, { type: 'move', pose: at(0, -400), jump: true }, 1300).event.jump).toBe(true)
  // Flight is faster than a bicycle, which is faster than walking.
  expect(topSpeed(1)).toBeGreaterThan(topSpeed(2))
  expect(topSpeed(2)).toBeGreaterThan(topSpeed(0))
  // A stale or repeated command changes nothing.
  expect(handle(s, rest[0], { type: 'look', index: 3, command: 2 }, 1400)).toEqual({ save: true })
  expect(handle(s, rest[0], { type: 'look', index: 4, command: 2 }, 1500)).toBeUndefined()
  expect(rest[0].look).toBe(3)
})

test('a position outside the survey or a made-up room never reaches the room', () => {
  expect(packPose(at(field.east + 1, 0))).toBeUndefined()
  expect(packPose(at(0, field.north - 1))).toBeUndefined()
  expect(packPose(at(0, 0, { y: field.high + 1 }))).toBeUndefined()
  expect(packPose(at(0, 0, { room: 'chapel', mode: 1 }))).toBeUndefined()
  expect(packPose(at(0, 0, { room: 'a room' }))).toBeUndefined()
  expect(packPose(at(-282.123, -236.456, { yaw: 7 }))).toMatchObject({ x: -282.12, z: -236.46, yaw: 0.72 })
  expect(validCommand({ type: 'move', seq: 1, pose: at(0, 0) })).toBe(true)
  expect(validCommand({ type: 'move', seq: 1, pose: at(5000, 0) })).toBe(false)
  expect(validCommand({ type: 'board', seq: 1 })).toBe(false)
})

test('going to a teammate lands a step behind them, on foot', () => {
  const { owner, rest, send } = room(1)
  const [guest] = rest
  send(owner, { type: 'move', pose: at(10, 20, { mode: 1, y: 40 }) }, 1000)
  expect(send(guest, { type: 'teleport', id: owner.id }, 1000).event.type).toBe('teleportError')
  send(guest, { type: 'move', pose: at(-300, -200) }, 1100)
  const trip = send(guest, { type: 'teleport', id: owner.id }, 1200)
  expect(trip.event).toMatchObject({ type: 'move', jump: true, pose: { x: 10, z: 21.6, mode: 0 } })
  expect(trip.event.teleport).toBe(guest.seq)
  expect(send(guest, { type: 'teleport', id: 99 }, 1300).event.type).toBe('teleportError')
})

test('only the host sets the sky, locks the door and removes a visitor', () => {
  const { s, owner, rest, send } = room(2)
  const [guest, second] = rest
  const rain = { type: 'environment', action: 'weather', kind: 'rain', wind: 4 }
  expect(send(guest, rain, 1000)).toBeUndefined()
  expect(send(owner, rain, 1000)).toEqual({ world: true })
  expect(s.world.climate.kind).toBe('rain')
  expect(send(guest, { type: 'lock', on: true }, 1000)).toBeUndefined()
  expect(send(owner, { type: 'kick', id: second.id }, 1000)).toMatchObject({ kick: second.id })
  expect(s.locked).toBe(true)
  expect(enter(s, key, null, 2000)).toBeUndefined()
  expect(enter(s, key, second.token, 2000)).toBeUndefined()
  expect(s.players.map((p) => p.id)).toEqual([owner.id, guest.id])
  expect(send(owner, { type: 'meet', on: true }, 2000)).toBeUndefined()
  send(owner, { type: 'move', pose: at(3, 4) }, 2000)
  send(owner, { type: 'meet', on: true }, 2000)
  expect(s.meeting).toEqual({ x: 3, z: 4, room: '' })
})

test('a guest’s typed message waits for the host, and only reaches those nearby', () => {
  const { s, owner, rest, send } = room(2)
  const [guest, distant] = rest
  send(owner, { type: 'move', pose: at(0, 0) }, 1000)
  send(guest, { type: 'move', pose: at(5, 0) }, 1000)
  send(distant, { type: 'move', pose: at(400, 0) }, 1000)
  expect(send(guest, { type: 'chat', phrase: 0 }, 1000)).toEqual({
    event: { type: 'message', id: guest.id, text: 'Hello!' },
    to: [owner.id, guest.id],
  })
  expect(send(guest, { type: 'chat', text: 'see www.example.org' }, 5000)).toBeUndefined()
  const ask = send(guest, { type: 'chat', text: 'Race you to the lake' }, 9000)
  expect(ask).toMatchObject({ to: [owner.id], event: { type: 'review', id: guest.id } })
  const said = send(owner, { type: 'judge', id: guest.id, serial: ask.event.serial, yes: true }, 9500)
  expect(said.event).toEqual({ type: 'message', id: guest.id, text: 'Race you to the lake' })
  expect(said.to).toEqual([owner.id, guest.id])
  send(owner, { type: 'mute', id: guest.id, on: true }, 10000)
  expect(send(guest, { type: 'chat', phrase: 1 }, 20000)).toBeUndefined()
  // Nothing private is in what the room sends everyone or keeps on disk.
  const wire = JSON.stringify(snapshot(s, 20000))
  for (const secret of [s.key, s.ownerKey, guest.token]) expect(wire).not.toContain(secret)
  expect(JSON.stringify(persist(s, 20000))).not.toContain('Race you')
})

test('names are short, start with a letter and stay unique', () => {
  const { owner, rest, send } = room(1)
  expect(roomAlias('  Ada   L ')).toBe('Ada L')
  for (const bad of ['7up', 'x'.repeat(15), 'Host', nicknames[2].toUpperCase(), 'a<b', 42])
    expect(roomAlias(bad)).toBeUndefined()
  expect(send(owner, { type: 'rename', name: 'Ada' }, 1000)).toEqual({ save: true })
  expect(send(rest[0], { type: 'rename', name: 'ada' }, 1000).event.type).toBe('notice')
  expect(send(owner, { type: 'rename', name: '' }, 9000)).toEqual({ save: true })
  expect(owner.alias).toBeUndefined()
})

test('a saved room comes back with its members and waits for them', () => {
  const { s, owner, rest, send } = room(1, 1000)
  send(owner, { type: 'move', pose: at(1, 2) }, 2000)
  const saved = structuredClone(persist(s, 3000))
  expect(restore(structuredClone(saved), [], 9000).players.every((p) => p.until)).toBe(true)
  const back = restore(structuredClone(saved), [attachment(owner)], 9000)
  expect(back.players.find((p) => p.id === owner.id)).toMatchObject({ until: 0, pose: { x: 1, z: 2 } })
  expect(back.players.find((p) => p.id === rest[0].id).until).toBe(9000 + grace)
  expect(restore({ ...saved, schema: 7 }, [], 9000)).toBeUndefined()
})

test('the front door reads the upgrade and the allowed sites exactly', () => {
  expect(handshake([protocol, 'create', key].join(', '))).toEqual({ action: 'create', key, token: undefined })
  expect(handshake([protocol, 'return', key, other].join(','))).toMatchObject({ action: 'return', token: other })
  for (const bad of [
    undefined,
    ['old-room-v0', 'join', key],
    [protocol, 'join', 'not-a-key'],
    [protocol, 'join', key, other],
    [protocol, 'return', key],
    [protocol, 'peek', key],
    [protocol, 'join', key, other, key],
  ])
    expect(handshake(bad?.join(','))).toBeUndefined()
  const list = 'https://example.org, https://play.example.org'
  expect(allowedOrigin('https://play.example.org', list)).toBe(true)
  expect(allowedOrigin('https://example.org.evil.test', list)).toBe(false)
  expect(allowedOrigin('https://example.org', undefined)).toBe(false)
  expect(allowedOrigin(null, list)).toBe(false)
  expect(parseInvite(key + '.' + other)).toEqual({ room: key, key: other })
  expect(parseInvite(key)).toBeUndefined()
})

test('a build finds its room server, or stays solo', () => {
  const page = (hostname) => ({ hostname, origin: 'http://' + hostname + ':4201' })
  expect(roomServer(page('127.0.0.1'), 'rooms')).toBe('http://127.0.0.1:4201')
  expect(roomServer(page('example.org'), 'rooms')).toBeUndefined()
  expect(roomServer(page('example.org'), 'production')).toBeUndefined()
  expect(roomServer(page('example.org'), 'production', 'https://rooms.example.org')).toBe('https://rooms.example.org')
  for (const bad of ['http://rooms.example.org', 'https://rooms.example.org/path', 'rooms', 'https://a.b/?x=1'])
    expect(roomServer(page('example.org'), 'production', bad)).toBeUndefined()
})
