import { $, modal, dialog } from './ui'
import { move } from './geo'
import { catalogue, doorway, search } from './rooms/sites'

const escape = (text) => text.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])

// The interiors in play: which one the visitor is in, where they stand in
// it, and what the button at the bottom of the screen offers.
export function interiors(data, { p, arrive, entered, left, activity }) {
  const sites = catalogue(data.buildings)
  const rooms = sites.flatMap((site) => site.rooms)
  const button = $('#interact')
  let room, here, origin, action, label, builder, opening = false, previous
  button.onclick = () => action?.()
  $('#exitRoom').onclick = () => leave()
  function show(text, run) {
    if (label !== text) {
      label = text
      button.textContent = text || ''
      button.hidden = !text
    }
    action = text ? run : undefined
  }
  async function open(entry) {
    if (room || opening) return
    opening = true
    show('Opening ' + entry.title.split(' · ').pop() + '…', () => {})
    let built
    try {
      const { buildRoom } = await (builder ??= import('./rooms/shell'))
      built = buildRoom(entry)
    } catch (error) {
      console.warn('Room unavailable', error)
      builder = undefined
      show()
      return
    } finally {
      opening = false
    }
    room = built
    room.entry = entry
    origin = { yaw: p.yaw, pitch: p.pitch }
    here = { x: room.spawn.x, z: room.spawn.z }
    Object.assign(p, { yaw: room.spawn.yaw, pitch: 0 })
    document.body.classList.add('indoors', 'room-view')
    $('#exitRoom span').textContent = 'Exit to campus'
    $('#roomType').textContent = room.title
    previous = null
    label = null
    show()
    entered?.(entry)
  }
  function leave() {
    if (!room) return
    room.seating.stand()
    room.dispose()
    room = undefined
    // Step out with the building behind.
    Object.assign(p, { yaw: origin.yaw + Math.PI, pitch: 0 })
    document.body.classList.remove('indoors', 'room-view')
    label = null
    show()
    left?.()
  }
  // Go to a room from the list or the map: stand at its building first.
  function visit(entry) {
    if (dialog.open) dialog.close()
    if (room) leave()
    arrive(entry.site)
    return open(entry)
  }
  function choose(site) {
    if (site.rooms.length === 1) return open(site.rooms[0])
    modal(site.name, '<p>Which room?</p>' + site.rooms.map((entry, i) =>
      `<button data-room="${i}">${escape(entry.title.split(' · ').pop())}</button>`).join(''), 'pin')
    dialog.querySelectorAll('[data-room]').forEach((el) => {
      el.onclick = () => {
        dialog.close()
        open(site.rooms[+el.dataset.room])
      }
    })
  }
  function browse() {
    modal('Building interiors',
      `<input type="search" id="roomSearch" placeholder="Find a room or a building" autocomplete="off" aria-label="Find a room">
       <p id="roomCount" role="status"></p><div id="roomResults"></div>`, 'pin')
    const input = $('#roomSearch'), results = $('#roomResults'), count = $('#roomCount')
    const list = () => {
      const found = search(rooms, input.value)
      count.textContent = found.length === rooms.length ? rooms.length + ' rooms you can walk into'
        : found.length + ' of ' + rooms.length + ' rooms'
      results.innerHTML = found.map((entry) => {
        const [place, name = place] = entry.title.split(' · ')
        return `<button data-key="${entry.key}"><b>${escape(name)}</b><small>${escape(place)}</small></button>`
      }).join('')
    }
    input.oninput = list
    results.onclick = (event) => {
      const key = event.target.closest('button')?.dataset.key
      const entry = rooms.find((item) => item.key === key)
      if (entry) visit(entry)
    }
    list()
  }
  return {
    sites,
    rooms,
    browse,
    open,
    leave,
    visit,
    // From a building's card: stand at the building, then choose a room.
    enter(site) {
      if (room) leave()
      arrive(site)
      return choose(site)
    },
    get inside() {
      return !!room
    },
    get current() {
      return room
    },
    get here() {
      return here
    },
    interact() {
      action?.()
    },
    // Outdoors: offer the way in when a visitor on foot is by a building.
    // Something else within reach, such as a game, is offered first.
    offer(x, z, onFoot, other) {
      if (room || opening) return
      if (other) return show(...other)
      const site = onFoot ? doorway(sites, x, z) : undefined
      if (!site) return show()
      show(site.rooms.length === 1 ? 'Enter ' + site.rooms[0].title.split(' · ').pop() : 'Go inside ' + site.name, () => choose(site))
      return site
    },
    walk(dx, dz) {
      if (!room) return
      if (dx || dz) room.seating.stand()
      move(here, dx, dz, room.blocked, true, .2)
    },
    // Indoors: leave through the door, or offer a seat or the room's activity.
    update() {
      if (!room) return
      if (here.z > room.exit && Math.abs(here.x) < 1.2) return leave()
      if (room.seating.seat) return show('Stand up', () => room.seating.stand())
      const a = room.activity
      if (a && Math.hypot(here.x - a.x, here.z - a.z) < a.radius)
        return show(a.title, () => activity?.(a, room))
      const option = room.seating.action(here)
      if (option) return show(option[0], () => {
        option[1]()
        const seat = room.seating.seat
        if (seat) Object.assign(p, { yaw: seat.yaw, pitch: seat.pitch ?? -.1 })
      })
      show()
    },
    // Paint the room if the view changed. Returns whether it painted.
    draw(renderer, aspect, expose, low, daylight, sun) {
      if (!room) return false
      const eye = room.seating.seat || here
      const { cam, scene } = room
      const height = eye.y ?? room.eyeHeight(eye.x, eye.z)
      const key = [eye.x, height, eye.z, p.pitch, p.yaw, aspect, low, daylight,
        renderer.domElement.width, renderer.domElement.height, renderer.domElement.dataset.quality].join('/')
      if (previous === key) return false
      previous = key
      cam.aspect = aspect
      cam.fov = room.fieldOfView(aspect)
      cam.updateProjectionMatrix()
      cam.position.set(eye.x, height, eye.z)
      cam.rotation.set(p.pitch, -p.yaw, 0, 'YXZ')
      room.light(daylight, low, sun)
      expose(scene, cam, low)
      return true
    },
    invalidate() {
      previous = null
    },
  }
}
