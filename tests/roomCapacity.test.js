import { expect, test } from 'vitest'
import { admitCreation } from '../rooms/admission.js'
import { MoveFrames } from '../rooms/moveFrames.js'

test('new-world admission uses a bounded burst, gradual refill and a UTC daily ceiling', () => {
  const counters = new Map()
  const storage = { get: (key) => counters.get(key), put: (key, value) => counters.set(key, value) }
  for (let n = 0; n < 100; n++) expect(admitCreation(storage, 0)).toBe(true)
  expect(admitCreation(storage, 9999)).toBe(false)
  for (let n = 1; n <= 400; n++) expect(admitCreation(storage, n * 10000)).toBe(true)
  expect(admitCreation(storage, 86399999)).toBe(false)
  expect(admitCreation(storage, 86400000)).toBe(true)
  expect(counters.size).toBe(1)
})

test('movement frames preserve ordering and legacy peers while isolating recipients', () => {
  const socket = () => ({
    readyState: WebSocket.OPEN,
    events: [],
    send(text) {
      this.events.push(JSON.parse(text))
    },
  })
  const a = socket(),
    b = socket(),
    c = socket()
  const frames = new MoveFrames()
  frames.enabled.add(a)
  frames.enabled.add(c)
  const one = { type: 'move', id: 1 },
    two = { type: 'move', id: 2 },
    state = { type: 'state' }
  frames.collect(() => {
    for (const ws of [a, b, c]) frames.send(ws, one)
    for (const ws of [a, b]) frames.send(ws, two)
    frames.send(a, state)
    frames.send(a, two)
  })
  expect(a.events).toEqual([{ type: 'moves', moves: [one, two] }, state, two])
  expect(b.events).toEqual([one, two])
  expect(c.events).toEqual([one])
  expect(frames.pending.size).toBe(0)
})
