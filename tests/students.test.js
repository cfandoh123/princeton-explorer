import { Scene } from 'three'
import { expect, test } from 'vitest'
import { place } from '../src/place'
import { chat, greeting, student, studentCount } from '../src/students'
import { bikeImpact, walkers } from '../src/walkers'

// The short crossing in front of the landing spot, where the first student walks.
const meet = { x: place.start.x, z: place.start.z - 9 }

test('every student has a name, a subject and work of their own to describe', () => {
  const students = Array.from({ length: studentCount }, (_, i) => student(i))
  expect(students).toHaveLength(144)
  expect(new Set(students.map((s) => s.name)).size).toBe(studentCount)
  expect(new Set(students.map((s) => s.subject)).size).toBe(12)
  // Twelve subjects with three pieces of work each.
  expect(new Set(students.map((s) => s.work)).size).toBe(36)
  for (const s of students) {
    expect(s.name).toMatch(/^[A-Z][a-z]+ [A-E]\.$/)
    expect(s.work.length).toBeGreaterThan(30)
    expect(s.line.length).toBeGreaterThan(20)
  }
})

// A page with just enough of a document for a conversation: the topic
// buttons the dialog would hold, the reply under them and a store.
function page() {
  const stored = new Map(), nodes = new Map()
  const reply = { textContent: '', scrollIntoView() {} }
  globalThis.localStorage = { getItem: (k) => stored.get(k) ?? null, setItem: (k, v) => stored.set(k, v) }
  globalThis.document = {
    querySelector: (q) => (q === '#reply' ? reply : nodes.get(q)),
    querySelectorAll: () => [...nodes.values()],
  }
  const shown = { html: '' }
  const modal = (title, body) => {
    shown.html = body
    nodes.clear()
    for (const [, topic] of body.matchAll(/data-topic="(\w+)"/g))
      nodes.set('[data-topic="' + topic + '"]', { attributes: {}, setAttribute(k, v) { this.attributes[k] = v } })
  }
  const choose = (topic) => {
    const button = nodes.get('[data-topic="' + topic + '"]')
    button.onclick({ currentTarget: button })
    return button
  }
  const close = () => {
    delete globalThis.localStorage
    delete globalThis.document
  }
  return { nodes, reply, shown, modal, choose, close }
}

test('what the students say is about Princeton', () => {
  const { nodes, reply, shown, modal, choose, close } = page()
  const said = []
  try {
    for (let id = 0; id < studentCount; id++) {
      for (let visit = 0; visit < 6; visit++)
        for (const weather of [undefined, 'rain', 'after', 'snow', 'powder']) said.push(greeting(id, visit, weather))
      for (let visit = 0; visit < 3; visit++) {
        const s = { ...student(id), visits: visit, hour: visit ? 9 : 22 }
        chat(s, modal)
        said.push(shown.html)
        for (const query of [...nodes.keys()]) {
          choose(query.match(/"(\w+)"/)[1])
          said.push(reply.textContent)
        }
      }
    }
  } finally {
    close()
  }
  const text = said.join(' ')
  for (const place of ['Firestone', 'Frist', 'Poe Field', 'FitzRandolph Gate', 'Cannon Green', 'Nassau Hall'])
    expect(text).toContain(place)
  expect(text).toMatch(/telescope in the clock menu/)
})

test('a conversation offers five topics and remembers the last one chosen', () => {
  const { nodes, reply, shown, modal, choose, close } = page()
  try {
    const s = { ...student(7), hour: 10 }
    chat(s, modal)
    expect([...nodes.keys()]).toHaveLength(5)
    expect(shown.html).toContain('Hey, I’m ' + s.name)
    const work = choose('work')
    expect(reply.textContent).toBe(s.work)
    expect(work.attributes['aria-pressed']).toBe('true')
    choose('lake')
    expect(reply.textContent).toMatch(/lake|crews|towpath/i)
    expect(work.attributes['aria-pressed']).toBe('false')
    chat(s, modal)
    expect(shown.html).toContain('Did you make it down to the lake?')
  } finally {
    close()
  }
})

test('a student responds to the collision, recovers, and resumes walking', () => {
  const scene = new Scene()
  const tick = walkers(
    scene,
    { buildings: [], paths: [] },
    () => 0,
    () => false,
  )
  const player = { ...meet, yaw: Math.PI / 2, frameTime: .016 },
    button = {}
  const { friend } = tick(0, player, false, 9, player, button)
  expect(friend.fall).toBeUndefined()
  player.x = friend.X - 1
  tick(0, player, false, 9, player, button, 0.2, 'bike')
  expect(friend.fall).toBeDefined()
  tick(800, player, false, 9, player, button)
  tick.draw(null, player)
  expect(scene.children[0].count).toBeGreaterThan(0)
  const pose = scene.children.map((m) => m.instanceMatrix.array.slice())
  expect(tick(2400, player, false, 9, player, button).friend).toBe(friend)
  tick.draw(null, player)
  expect(scene.children.map((m) => m.instanceMatrix.array)).toEqual(pose)
  let reply
  chat(friend, (_, html) => {
    reply = html
  })
  expect(reply).toBe("<p>Ow, why'd you do that!</p>")
  tick(4100, player, false, 9, player, button)
  tick.draw(null, player)
  expect(scene.children[0].instanceMatrix.array).not.toEqual(pose[0])
  expect(friend.fall).toBeUndefined()
  const before = friend.X
  tick(4400, player, false, 9, player, button)
  expect(friend.X).not.toBe(before)
})

test('a bike knocks someone down only on a fast, direct impact, reverse included', () => {
  const bike = { x: 0, z: 0, yaw: 0, frameTime: .1 }
  expect(bikeImpact(bike, .55, 0, -1)).toBeNull()
  expect(bikeImpact(bike, .9, .8, -1)).toBeNull()
  expect(bikeImpact(bike, .9, 0, -1).dz).toBeLessThan(0)
  expect(bikeImpact(bike, -.9, 0, 1).dz).toBeGreaterThan(0)
  expect(bikeImpact(bike, 0, 0, -1)).toBeNull()
})

test('a visitor following a walker never locks the pair in place', () => {
  const ground = () => 0
  const tick = walkers(new Scene(), {buildings: [], paths: []}, ground, () => false)
  const player = { x: meet.x - 3, z: meet.z, yaw: Math.PI / 2 }
  for (let i=0; i<30; i++) {
    const {friend} = tick(i*50, player, false, 9, player, {}, 0, 'walk')
    if (!ground.peopleBlocked(player.x+.25,player.z,0)) player.x += .25
    expect(Math.hypot(friend.X-player.x,friend.Z-player.z)).toBeGreaterThanOrEqual(.58)
  }
  expect(player.x).toBeGreaterThan(meet.x - 1)
})

test('walkers pass a stationary visitor and return to the path', () => {
  const tick = walkers(new Scene(), {buildings: [], paths: []}, () => 0, () => false)
  const player = { ...meet, yaw: 0 }
  let passed = false
  for (let i=0; i<60; i++) {
    const {friend} = tick(i*50, player, false, 9, player, {}, 0, 'walk')
    expect(Math.hypot(friend.X-player.x,friend.Z-player.z)).toBeGreaterThanOrEqual(.58)
    if (friend.X > player.x && Math.abs(friend.Z-player.z)>.6) passed = true
  }
  expect(passed).toBe(true)
})

test('flight height simplifies a walker without oscillating at the boundary or overriding Maximum', () => {
  const scene = new Scene()
  const tick = walkers(scene, { buildings: [], paths: [] }, () => 0, () => false)
  const player = { ...meet, yaw: 0 }
  let now = 0
  const at = y => {
    const eye = { ...player, y }
    tick(now += 50, eye, false, 9, player, {}, 0, 'none')
    tick.draw(null, eye)
    return scene.children.filter(m => m.count).map(m => m.geometry.index.count)
  }
  const near = at(2)
  expect(near).toHaveLength(2)
  expect(at(23)).toEqual(near)
  const far = at(60)
  expect(far).toHaveLength(2)
  expect(far[0]).toBeLessThan(near[0])
  expect(at(23)).toEqual(far)
  expect(at(19)).toEqual(near)
  scene.userData.graphics = 'maximum'
  expect(at(60)).toEqual(near)
})
