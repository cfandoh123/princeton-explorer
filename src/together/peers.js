import * as T from 'three'
import { avatars } from '../avatar'
import { batchParts } from '../bike'
import { colors, displayName } from './protocol.js'

// The tail of the scarf is what tells one tiger from another. Each model
// keeps a function that dyes its own ribbon.
export function scarf(avatar) {
  const dye = []
  for (const model of avatar.models)
    model.traverse((o) => {
      if (o.userData.tintScarf) dye.push(o.userData.tintScarf)
    })
  let previous
  return (look) => {
    if (look === previous) return
    previous = look
    const color = colors[look] ? new T.Color(colors[look]) : undefined
    for (const paint of dye) paint(color)
  }
}

// How far away another visitor is still drawn. Past it the map shows them.
const reach = 170

function peer(tracks) {
  const root = new T.Group()
  const pivot = new T.Object3D()
  const animate = avatars(pivot, root, new T.Group())
  // Another visitor leaves tracks in the snow, as this one does.
  const trail = tracks?.source()
  animate.leave(trail)
  batchParts(animate.models[0], new Set())
  const paint = scarf(animate)
  const tag = document.createElement('span')
  tag.className = 'visitor-name'
  tag.hidden = true
  document.querySelector('#hud').append(tag)
  const point = new T.Vector3()
  function draw(player, v, now, travel, dt, scene, outdoors) {
    if (trail) trail.active = outdoors
    paint(player.look)
    if (root.parent !== scene) scene.add(root)
    root.visible = true
    v.frameTime = dt
    v.seat = v.sitting ? { ...v, yaw: Math.PI - v.yaw } : null
    pivot.position.set(v.x, v.y, v.z)
    pivot.rotation.set(v.pitch, -v.yaw, 0, 'YXZ')
    animate(v.mode, now, 0, 1, v, () => v.y, travel, null, false, null, {
      floor: v.y,
      heading: v.yaw,
    })
    point.set(v.x, v.y + (v.mode === 1 ? 0.85 : v.sitting ? 1.4 : 2.18), v.z)
  }
  function label(player, cam, blocked, reaction) {
    tag.hidden = true
    if (!root.visible) return
    const r = cam.position.distanceTo(point)
    if (r > 60 || r < 0.6) return
    const screen = point.clone().project(cam)
    if (Math.abs(screen.x) > 0.94 || Math.abs(screen.y) > 0.91 || Math.abs(screen.z) > 1) return
    // No name through a wall. Test the line of sight only in view and in range.
    if (blocked)
      for (let i = 1; i < r - 0.6; i += 0.85) {
        const v = cam.position.clone().lerp(point, i / r)
        if (blocked(v.x, v.z, v.y)) return
      }
    const caption = (reaction ? reaction + ' ' : '') + displayName(player)
    if (caption !== tag.textContent) tag.textContent = caption
    tag.style.setProperty('--visitor', colors[player.look])
    tag.style.left = 50 + screen.x * 50 + '%'
    tag.style.top = 50 - screen.y * 50 + '%'
    tag.hidden = false
  }
  // A room throws away its scene when the visitor leaves it. The model
  // belongs to this session, so it never stays behind in one.
  function hide() {
    root.visible = false
    root.removeFromParent()
    tag.hidden = true
  }
  function dispose() {
    tag.remove()
    root.removeFromParent()
    const resources = new Set()
    root.traverse((o) => {
      if (!o.isMesh) return
      resources.add(o.geometry)
      resources.add(o.material)
      if (o.isInstancedMesh) resources.add(o)
    })
    for (const item of resources) item.dispose()
  }
  return { root, draw, label, hide, dispose }
}

// Play each update over roughly one packet interval. Never slide between
// rooms or across a map jump.
export function interpolate(old, next, dt) {
  if (
    !old ||
    old.room !== next.room ||
    old.mode !== next.mode ||
    old.sitting !== next.sitting ||
    Math.hypot(old.x - next.x, old.z - next.z, old.y - next.y) > 8
  )
    return { ...next }
  const v = { ...next }
  const weight = Math.min(1, dt * 19)
  for (const k of ['x', 'y', 'z', 'yaw', 'pitch']) {
    const d = next[k] - old[k]
    const diff = k === 'yaw' ? Math.atan2(Math.sin(d), Math.cos(d)) : d
    if (Math.abs(diff) > 0.002) v[k] = old[k] + diff * weight
  }
  return v
}

export function visitors({ scene, cam, rooms, sight, tracks }) {
  const peers = new Map()
  const reactions = new Map()
  let previousRoom
  function sync(state, id) {
    for (const [key, p] of peers)
      if (!state?.players.some((a) => a.id === key && !a.away)) {
        p.actor?.dispose()
        peers.delete(key)
        reactions.delete(key)
      }
    if (!state) {
      previousRoom = undefined
      return
    }
    for (const a of state.players)
      if (!a.away && a.id !== id && !peers.has(a.id)) peers.set(a.id, {})
  }
  // Move every visitor toward their latest reported position.
  function advance(state, dt) {
    let changed = false
    for (const player of state.players) {
      const entry = peers.get(player.id)
      if (!entry || !player.pose) continue
      const before = entry.pose
      const v = (entry.pose = interpolate(before, player.pose, dt))
      const lastTravel = entry.travel
      entry.travel =
        before && before.room === v.room ? Math.hypot(v.x - before.x, v.z - before.z) : 0
      if (entry.travel > 5) entry.travel = 0
      // The last still sample after a walk plants the feet and centres the wheels.
      entry.moving =
        !before ||
        ['x', 'y', 'z', 'yaw', 'pitch', 'room', 'mode', 'sitting'].some((k) => before[k] !== v[k]) ||
        (lastTravel > 0 && !entry.travel)
      if (entry.moving && entry.actor?.root.visible) changed = true
    }
    return changed
  }
  // me is this visitor's own position: which room, and where in it.
  function draw(state, me, now, dt) {
    const room = rooms.current
    let changed = previousRoom !== room
    previousRoom = room
    for (const player of state.players) {
      const entry = peers.get(player.id)
      if (!entry) continue
      const v = entry.pose
      const distance = v ? Math.hypot(v.x - me.x, v.z - me.z, v.y - me.y) : Infinity
      if (!v || v.room !== me.room || distance > reach || (room && distance < 0.58)) {
        if (entry.actor?.root.visible) changed = true
        entry.actor?.hide()
        continue
      }
      const actor = (entry.actor ??= peer(tracks))
      if (!actor.root.visible) changed = true
      actor.draw(player, v, now, entry.travel, dt, room?.scene ?? scene, !room)
    }
    return changed
  }
  function labels(state) {
    const room = rooms.current
    const eye = room?.cam ?? cam
    eye.updateMatrixWorld()
    for (const player of state.players) {
      const actor = peers.get(player.id)?.actor
      if (!actor) continue
      const reaction = reactions.get(player.id)
      actor.label(
        player,
        eye,
        room ? (x, z) => room.blocked(x, z) : sight,
        reaction?.until > performance.now() ? reaction.text : null,
      )
    }
  }
  return {
    sync,
    advance,
    draw,
    labels,
    position: (id) => peers.get(id)?.pose,
    emote(id, text) {
      reactions.set(id, { text, until: performance.now() + 3500 })
    },
  }
}
