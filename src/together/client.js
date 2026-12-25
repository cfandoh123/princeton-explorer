import { connect, invitation } from './connection.js'
import { colors, displayName, packPose, reactions, staleSnapshot } from './protocol.js'
import { visitors, scarf } from './peers.js'
import { roomPanel } from './panel.js'
import { stopRolling } from '../momentum'

// One visitor's side of a room. It reports where this visitor is, draws the
// others where the room says they are, and follows the room's clock and sky.
// Everything a visitor does alone keeps working the same way.
export function together(api) {
  const { server, rooms, p, ground, avatar, mode, invalidate } = api
  const peers = visitors(api)
  const tint = scarf(avatar)
  let wire,
    id,
    state,
    active = false
  let lastPose,
    lastSend = -Infinity,
    lastCheck = -Infinity,
    floor
  let ownership = {},
    seq = 0,
    lastJump = 0,
    previous,
    jumpPending,
    anchor,
    stamp,
    delay = 0,
    lastTime = 0,
    changes = 0
  // The room's own clock, in milliseconds since it first opened.
  function now() {
    return (lastTime = Math.max(lastTime, anchor + performance.now() - stamp))
  }
  function action(type, payload) {
    if (!active) return false
    share(true)
    return wire.send({ ...payload, type })
  }
  function sync(msg) {
    anchor = msg.now + delay
    stamp = performance.now()
    api.environment(state.world, now(), state.host === id)
    invalidate()
  }
  function pose() {
    const room = rooms.current
    if (room) {
      const chair = room.seating?.seat
      const { x, z } = chair || rooms.here
      // Heights indoors are above the room's own floor.
      const y = chair ? (chair.y ?? 1.22) - 0.77 : room.eyeHeight(x, z) - 1.66
      return packPose({
        room: room.key,
        x,
        y,
        z,
        mode: 0,
        yaw: chair?.yaw ?? p.yaw,
        pitch: p.pitch,
        sitting: !!chair,
      })
    }
    return packPose({
      room: '',
      x: p.x,
      z: p.z,
      y: (floor ?? ground(p.x, p.z)) + (mode() === 1 ? p.alt : 0),
      yaw: p.yaw,
      pitch: p.pitch,
      mode: mode(),
      sitting: false,
    })
  }
  let pendingTravel
  function finishTravel(error) {
    if (!pendingTravel) return
    clearTimeout(pendingTravel.timer)
    if (error) pendingTravel.report(error)
    pendingTravel = undefined
  }
  // Ask the room for a place beside another visitor. Returns a way to
  // cancel, or nothing after reporting why the trip cannot start.
  function travel(target, report) {
    if (pendingTravel) return report('Waiting for the room…')
    if (!active) return report('Try again in a moment.')
    if (pose()?.sitting) return report('Stand up first.')
    share(true)
    const token = ++seq
    if (!wire.send({ type: 'teleport', id: target, seq: token })) return report('Room unavailable.')
    function cancel(error) {
      if (pendingTravel?.token !== token) return
      finishTravel(error)
      // The room may have moved us already. Report where we really are
      // before a retry, so a late answer never needs another move.
      jumpPending = true
      share(true)
    }
    pendingTravel = {
      token,
      report,
      cancel,
      timer: setTimeout(() => cancel('No response. Try again.'), 4000),
    }
    return cancel
  }
  function share(force = false) {
    if (!active) return
    const time = performance.now()
    if (!force && time - lastCheck < 90) return
    lastCheck = time
    const next = pose()
    if (!next) return
    const distance = previous ? Math.hypot(next.x - previous.x, next.z - previous.z) : Infinity
    const current = JSON.stringify(next)
    if (current === lastPose && time - lastSend < (force ? 100 : 5000) && !jumpPending) return
    const jump =
      jumpPending ||
      !previous ||
      previous.room !== next.room ||
      distance > (next.room ? 6 : next.mode === 1 ? 12 : next.mode === 2 ? 6 : 3)
    if (wire.send({ type: 'move', pose: next, seq: ++seq, jump })) {
      if (jump) lastJump = seq
      jumpPending = false
      previous = next
      lastPose = current
      lastSend = time
    }
  }
  function send(msg) {
    if (!active) return
    if (['chat', 'emote', 'meet'].includes(msg.type)) share(true)
    return wire.send(msg)
  }
  function updatePose(msg) {
    const player = state.players.find((v) => v.id === msg.id)
    if (player) player.pose = msg.pose
  }
  function receive(msg) {
    if (msg.type === 'joined') {
      id = msg.id
      ownership = { owner: msg.owner, saved: msg.saved }
      previous = null
      delay = 0
      lastTime = 0
      lastPose = null
      return
    }
    if (msg.type === 'state') {
      if (staleSnapshot(msg, state)) return
      const first = !active
      state = msg
      active = true
      changes++
      peers.sync(state, id)
      tint(state.players.find((v) => v.id === id)?.look)
      sync(msg)
      panel.update(state, id, first)
      if (first) share(true)
      return
    }
    if (!active) return
    if (msg.type === 'clock' || msg.type === 'world') {
      const patch = msg.type === 'world'
      if (msg.revision !== state.revision + (patch ? 1 : 0)) {
        wire.send({ type: 'resync' })
        return
      }
      if (patch) {
        state.revision = msg.revision
        Object.assign(state.world, msg.changes)
        sync(msg)
      } else {
        if (Number.isFinite(msg.delay)) delay = msg.delay
        anchor = msg.now + delay
        stamp = performance.now()
      }
      return
    }
    if (msg.type === 'teleportError' && msg.seq === pendingTravel?.token) {
      finishTravel('They are out of reach just now. Try again when they move.')
      return
    }
    if (msg.type === 'move' && msg.id === id && msg.teleport) {
      // A delayed answer cannot replace a newer move.
      if (pendingTravel?.token !== msg.teleport) return
      if (msg.teleport !== seq) return pendingTravel.cancel()
      finishTravel()
      lastJump = msg.teleport
      api.teleport(msg.pose)
      floor = undefined
      previous = msg.pose
      lastPose = null
      jumpPending = true
      share(true)
      invalidate()
      return
    }
    if (msg.type === 'move' || msg.type === 'moves') {
      if (msg.type === 'moves') msg.moves.forEach(updatePose)
      else updatePose(msg)
      changes++
      return
    }
    if (msg.type === 'correct') {
      if (msg.seq < lastJump || !msg.pose || msg.pose.room !== pose()?.room || jumpPending) return
      const { x, z } = msg.pose
      if (rooms.inside) Object.assign(rooms.here, { x, z })
      else {
        stopRolling(p)
        Object.assign(p, { x, z })
        if (mode() === 1 && msg.pose.mode === 1) p.alt = msg.pose.y - ground(x, z)
      }
      previous = msg.pose
      lastPose = null
      invalidate()
      return
    }
    if (msg.type === 'emote') {
      peers.emote(msg.id, reactions[msg.index])
      invalidate()
    }
    panel.event(msg)
  }
  function pause() {
    finishTravel()
    if (active) {
      active = false
      api.environment(null)
      jumpPending = false
    }
    state = null
    changes++
    peers.sync(null)
    tint()
    invalidate()
  }
  function begin(invite, create) {
    if (wire) return
    wire = connect(
      server,
      invite,
      create,
      receive,
      (progress) => {
        if (active) pause()
        panel.progress(progress, invite)
      },
      (reason) => {
        pause()
        wire = null
        panel.end(reason)
      },
    )
  }
  const panel = roomPanel({
    ownership: () => ownership,
    begin,
    send,
    leave() {
      wire?.leave()
    },
    pose,
    travel,
    where: (key) => api.place(key)?.title,
  })
  function link() {
    if (!location.hash.startsWith('#invite=')) return false
    const invite = invitation(location.hash)
    history.replaceState(history.state, '', location.pathname + location.search)
    panel.prompt(invite)
    return true
  }
  return {
    link,
    open: panel.open,
    now,
    action,
    // The visitor is about to move by a map jump, a tour stop or a link.
    jump() {
      if (active) jumpPending = true
    },
    get host() {
      return active && state.host === id
    },
    get connected() {
      return active
    },
    // Before the frame moves anything: take the room's time and weather.
    prepare() {
      if (active) api.environment(state.world, now(), state.host === id)
    },
    // After the frame has moved this visitor. y is the ground under them,
    // which the frame has already worked out.
    tick(time, y, dt) {
      floor = y
      if (!active) return
      share()
      let changed = peers.advance(state, dt)
      const me = pose()
      if (me && peers.draw(state, me, time, dt)) changed = true
      peers.labels(state)
      if (changed) invalidate()
    },
    // Counts every change to who is where, so a map knows to redraw.
    get changes() {
      return changes
    },
    // Who is here, where the room last said they were, and where this page
    // is drawing them. For a page test and for looking into a problem.
    get roster() {
      if (!active) return []
      return state.players.map((player) => ({
        id: player.id,
        me: player.id === id,
        name: displayName(player),
        away: player.away,
        pose: player.pose,
        shown: peers.position(player.id),
      }))
    },
    // Draw the others on a map, in campus coordinates. s is pixels per metre.
    marks(ctx, s) {
      if (!active) return
      // A map canvas has more pixels than the screen gives it. Size the
      // marks in screen pixels: u is one of them, in metres.
      const shown = ctx.canvas.clientWidth || ctx.canvas.width
      const u = ctx.canvas.width / shown / s
      const named = shown > 300
      ctx.save()
      ctx.lineJoin = 'round'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      const tag = (text, x, z, size) => {
        ctx.font = `750 ${size * u}px Manrope Variable, sans-serif`
        ctx.lineWidth = 3.5 * u
        ctx.strokeStyle = '#fffdf5'
        ctx.fillStyle = '#1f2a36'
        ctx.strokeText(text, x, z)
        ctx.fillText(text, x, z)
      }
      const pin = state.meeting
      if (pin) {
        ctx.beginPath()
        ctx.arc(pin.x, pin.z, 9 * u, 0, Math.PI * 2)
        ctx.fillStyle = '#fffdf5'
        ctx.fill()
        ctx.lineWidth = 2 * u
        ctx.strokeStyle = '#1f2a36'
        ctx.stroke()
        tag('★', pin.x, pin.z + 0.5 * u, 11)
        if (named) tag('Meet here', pin.x, pin.z - 18 * u, 12)
      }
      for (const player of state.players) {
        if (player.id === id || player.away || !player.pose) continue
        const at = player.pose.room ? api.place(player.pose.room) : player.pose
        if (!at) continue
        ctx.beginPath()
        ctx.arc(at.x, at.z, 6.5 * u, 0, Math.PI * 2)
        ctx.fillStyle = colors[player.look]
        ctx.fill()
        ctx.lineWidth = 2.2 * u
        ctx.strokeStyle = '#fff'
        ctx.stroke()
        if (named) tag(displayName(player), at.x, at.z - 15 * u, 12)
      }
      ctx.restore()
    },
  }
}
