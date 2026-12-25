import { loopback, serveRoom } from './entry.js'
import { MoveFrames } from './moveFrames.js'
import { advanceWorld } from './world.js'
import { admitJoin } from './admission.js'
import { roomNow, expired, nextRevision } from './lifetime.js'
import { DurableObject } from 'cloudflare:workers'
import {
  protocol,
  validID,
  validCommand,
  frameFits,
  closeMessage,
} from '../src/together/protocol.js'
import {
  lobby,
  enter,
  leave,
  prune,
  handle,
  snapshot,
  persist,
  attachment,
  restore,
} from './state.js'

import paths from '../src/wayfinding/links.bin'
import { loadPaths } from './buddies.js'
loadPaths(paths)

const denied = () => new Response('Open a room from the simulator.', { status: 403 })
export default {
  fetch(request, env) {
    if (!loopback(request)) return denied()
    return serveRoom(request, env)
  },
}

const options = { status: 101, headers: { 'Sec-WebSocket-Protocol': protocol } }
export class CampusRoom extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env)
    const saved = ctx.storage.kv.get('room')
    this.sockets = new Map()
    this.moves = new Map()
    this.frames = new MoveFrames()
    this.joinGate = {}
    const attachments = []
    for (const ws of ctx.getWebSockets()) {
      const ticket = ws.deserializeAttachment()
      if (ticket) {
        this.sockets.set(ticket.id, ws)
        if (ticket.frames) this.frames.enabled.add(ws)
        attachments.push(ticket)
      }
    }
    if (saved) {
      this.state = restore(saved, attachments, Date.now())
      if (!this.state) {
        this.incompatible = true
        for (const ws of this.sockets.values()) ws.close(4008, closeMessage(4008))
        return
      }
      if (this.expireIdle()) return
      // Persist missing connections and arm their deadlines even when a
      // rejected upgrade is the only request that wakes this room.
      this.save()
    }
  }
  fetch(request) {
    if (new URL(request.url).pathname === '/_room/status')
      return Response.json(
        { service: 'campus-rooms', protocol },
        { headers: { 'Cache-Control': 'no-store' } },
      )
    // Credentials travel in the upgrade, never in a request URL. The
    // server acknowledges only the application protocol.
    const [version, action, key, token, extra] =
      request.headers.get('Sec-WebSocket-Protocol')?.split(/,\s*/) || []
    if (
      version !== protocol ||
      !['create', 'join', 'return', 'owner'].includes(action) ||
      !validID(key) ||
      extra !== undefined ||
      (['return', 'owner'].includes(action) ? !validID(token) : token !== undefined)
    )
      return denied()
    const { 0: client, 1: server } = new WebSocketPair()
    const reject = (code) => {
      server.accept()
      server.close(code, closeMessage(code))
      return new Response(null, { ...options, webSocket: client })
    }
    if (this.incompatible) return reject(4008)
    const now = Date.now()
    if (action === 'join' && !admitJoin(this.joinGate, now)) return reject(4009)
    this.expireIdle()
    if (this.state) {
      prune(this.state, now)
      this.expireLegacy()
    }
    const state = this.state
    const fresh = action === 'create'
    const room = fresh ? lobby(key, now) : state
    const owner = action === 'owner'
    if (state && key === state.key) {
      if (action === 'join' && state.locked) return reject(4005)
      if (action === 'return' && state.players.some((p) => !p.until && p.token === token))
        return reject(4013) // The prior connection is still closing. Retry within grace.
      if (owner && token === state.ownerKey && state.players.some((p) => p.owner && !p.until))
        return reject(4012)
    }
    const member =
      room &&
      (!fresh || !state) &&
      (!owner || token === room.ownerKey) &&
      enter(room, key, action === 'return' ? token : null, now, fresh || owner)
    if (!member) {
      if (state && key === state.key) {
        if (action === 'return') return reject(4011)
        if (action === 'join' || (owner && token === state.ownerKey)) return reject(4006)
      }
      return reject(4003)
    }
    this.state = room
    this.ctx.acceptWebSocket(server)
    this.sockets.set(member.id, server)
    this.send(server, {
      type: 'joined',
      moveFrames: true,
      id: member.id,
      token: member.token,
      ownerKey: member.owner ? room.ownerKey : undefined,
    })
    this.save()
    return new Response(null, { ...options, webSocket: client })
  }
  send(ws, event) {
    this.frames.send(ws, event)
  }
  expireIdle() {
    if (!expired(this.state, Date.now()) || this.sockets.size) return false
    this.ctx.storage.kv.delete('room')
    this.ctx.storage.deleteAlarm()
    this.state = undefined
    return true
  }
  expireLegacy() {
    // Before v2, rooms had neither a persistent owner nor a delete control.
    if (this.state.ownerKey || this.state.players.length) return false
    this.ctx.storage.kv.delete('room')
    this.state = undefined
    return true
  }
  save() {
    if (this.expireIdle() || this.expireLegacy()) return
    const s = this.state
    nextRevision(s)
    this.checkpoint()
    this.schedule()
    let next = s.expiresAt ?? Infinity
    const state = snapshot(s)
    for (const p of s.players) {
      if (p.until) {
        next = Math.min(next, p.until)
        continue
      }
      if (p.pending) next = Math.min(next, p.pending.expires)
      const ws = this.sockets.get(p.id)
      if (!ws) continue
      ws.serializeAttachment(attachment(p))
      this.send(ws, state)
    }
    if (Number.isFinite(next)) this.ctx.storage.setAlarm(next)
  }
  checkpoint() {
    this.lastWorld = new Map(
      Object.entries(this.state.world).map(([key, v]) => [key, JSON.stringify(v)]),
    )
    this.lastCheckpoint = Date.now()
    this.ctx.storage.kv.put('room', persist(this.state, this.lastCheckpoint))
  }
  publishWorld() {
    const s = this.state
    const changes = {}
    for (const [key, value] of Object.entries(s.world)) {
      if (JSON.stringify(value) !== this.lastWorld.get(key)) changes[key] = value
    }
    if (!Object.keys(changes).length) return
    if (changes.motion) {
      // A collision can dismount someone who hasn't sent input (for example
      // while their map is open). Update existing observers and the socket
      // attachment together so recovery never brings back the old bicycle.
      const before = JSON.parse(this.lastWorld.get('motion')).falls
      for (const player of s.players) {
        const { id, pose } = player
        const hit = changes.motion.falls[id]
        if (before[id]?.time === hit?.time) continue
        this.sockets.get(id)?.serializeAttachment(attachment(player))
        if (!hit || !pose) continue
        this.moves.delete(id)
        for (const socket of this.sockets.values()) {
          this.distant?.get(socket)?.delete(id)
          this.send(socket, { type: 'move', id, pose })
        }
      }
    }
    nextRevision(s)
    this.checkpoint()
    const event = { type: 'world', revision: s.revision, now: roomNow(s, Date.now()), changes }
    for (const ws of this.sockets.values()) this.send(ws, event)
  }
  schedule() {
    if (this.timer || !this.sockets.size) return
    // Timed actions use absolute room time. No catch-up loop after an idle spell.
    this.timer = setTimeout(() => {
      this.timer = null
      if (!this.state || !this.sockets.size) return
      const wall = Date.now()
      const now = roomNow(this.state, wall)
      if (this.moves.size)
        this.frames.collect(() => {
          for (const id of this.moves.keys()) this.flushMove(id)
        })
      if (advanceWorld(this.state, now)) this.publishWorld()
      // Bound the rollback on a hard process stop. Normal closes save exactly.
      if (wall - this.lastCheckpoint >= 5000) this.checkpoint()
      this.schedule()
    }, 50)
  }
  alarm() {
    if (!this.state) return
    prune(this.state, Date.now())
    this.save()
  }
  member(ws) {
    const id = ws.deserializeAttachment()?.id
    if (this.sockets.get(id) === ws) return this.state?.players.find((p) => p.id === id)
  }
  disconnect(ws, explicit) {
    const p = this.member(ws)
    if (!p) return
    // A link can close between receipt and the scheduled simulation tick.
    this.flushMove(p.id)
    this.sockets.delete(p.id)
    const withdrawn = leave(this.state, p, Date.now(), explicit)
    for (const id of withdrawn)
      this.send(this.sockets.get(id), {
        type: 'notice',
        text: 'Host left. Your message was discarded.',
      })
    this.save()
  }
  webSocketClose(ws, code) {
    this.disconnect(ws, code === 4000)
    // A hibernatable socket is already CLOSING when the client asks to
    // leave. Acknowledge its frame so the browser can start reconnecting.
    if (code === 1000 || (code >= 3000 && code < 5000)) ws.close(code)
    else if (code !== 1006) ws.close()
  }
  webSocketError(ws) {
    this.disconnect(ws, false)
  }
  webSocketMessage(ws, raw) {
    const p = this.member(ws)
    if (!p) return
    if (!frameFits(raw)) return ws.close(1009, 'Short messages only')
    if (raw === 'move-frames') {
      this.frames.enabled.add(ws)
      p.frames = true
      return
    }
    if (raw === 'ping') {
      const now = Date.now()
      if (p.lastPing && now - p.lastPing < 500) return
      p.lastPing = now
      return this.send(ws, {
        type: 'clock',
        revision: this.state.revision,
        now: roomNow(this.state, now),
      })
    }
    let msg
    try {
      msg = JSON.parse(raw)
    } catch {
      return ws.close(1007, 'Expected JSON')
    }
    if (!validCommand(msg)) return
    // Sample ordinary movement once per simulation tick, using its original
    // receive time for speed checks. Never reorder actions before their poses.
    if (msg?.type === 'move') {
      if (!Number.isSafeInteger(msg.seq) || msg.seq <= (p.seq ?? -1)) return
      p.seq = msg.seq
      if (!msg.jump && p.pose && !this.state.world.motion.falls[p.id]) {
        this.moves.set(p.id, { ws, p, msg, at: Date.now() })
        return
      }
    }
    this.flushMove(p.id)
    if (msg?.type === 'teleport') {
      const car = this.state.carts.find((c) => c.passenger === msg.id)
      this.flushMove(car?.driver ?? msg.id)
    }
    if (msg?.type === 'leave') {
      this.disconnect(ws, true)
      return ws.close(4000, 'Left the room')
    }
    if (msg?.type === 'delete' && p.owner) {
      this.ctx.storage.kv.delete('room')
      this.ctx.storage.deleteAlarm()
      clearTimeout(this.timer)
      this.timer = null
      this.state = undefined
      for (const socket of this.sockets.values()) socket.close(4004, 'World deleted')
      this.moves.clear()
      this.sockets.clear()
      return
    }
    if (msg?.type === 'resync') {
      if (!p.resync || Date.now() - p.resync > 500) {
        // Snapshot a complete input boundary. Every peer may have sent a
        // position since the last tick, even when the requesting peer hasn't.
        this.frames.collect(() => {
          for (const id of this.moves.keys()) this.flushMove(id)
        })
        this.send(ws, snapshot(this.state))
        p.resync = Date.now()
      }
      return
    }
    this.apply(ws, p, msg, Date.now())
  }
  flushMove(id) {
    const pending = this.moves.get(id)
    if (!pending) return
    this.moves.delete(id)
    const { ws, p, msg, at } = pending
    if (this.sockets.get(id) === ws) this.apply(ws, p, msg, at)
  }
  apply(ws, p, msg, wall) {
    const result = handle(this.state, p, msg, wall)
    if (!result) {
      if (
        ['environment', 'object', 'activity', 'talk', 'buddy'].includes(msg?.type) &&
        p.budget >= 1
      ) {
        this.send(ws, snapshot(this.state))
        this.send(ws, {
          type: 'notice',
          text:
            msg.type === 'object' && msg.action === 'sit'
              ? 'That seat is unavailable.'
              : 'That action is unavailable. Check your position or try again.',
        })
      }
      if (['board', 'check', 'chat'].includes(msg?.type))
        this.send(ws, {
          type: 'notice',
          text:
            msg.type === 'board'
              ? 'That seat is unavailable.'
              : msg.type === 'check'
                ? 'Approach the checkpoint on foot or by bike from outside the seven-metre circle.'
                : 'Message held back. Wait a moment and keep it short.',
        })
      return
    }
    if (result.kick) {
      this.sockets.get(result.kick)?.close(4007, 'Removed by the host.')
      this.moves.delete(result.kick)
      this.sockets.delete(result.kick)
    }
    if (result.save) this.save()
    else {
      if (ws.readyState === WebSocket.OPEN) ws.serializeAttachment(attachment(p))
      if (result.world) this.publishWorld()
      if (!result.event) return
      if (result.correct) this.send(ws, { type: 'correct', pose: p.pose, seq: msg.seq })
      if (msg.type === 'judge') {
        const sender = this.state.players.find((v) => v.id === msg.id)
        if (sender) this.sockets.get(sender.id)?.serializeAttachment(attachment(sender))
      }
      if (result.event.type === 'review') {
        this.send(ws, { type: 'notice', text: 'Sent for host review.' })
        const deadlines = this.state.players.map((p) => p.until || p.pending?.expires || Infinity)
        this.ctx.storage.setAlarm(Math.min(...deadlines))
      }
      for (const [id, socket] of this.sockets) {
        if (result.except === id || (result.to && !result.to.includes(id))) continue
        if (result.event.type === 'move' && !result.event.jump && !result.correct) {
          const other = this.state.players.find((a) => a.id === id)?.pose
          const far =
            other &&
            (other.room !== p.pose.room || Math.hypot(other.x - p.pose.x, other.z - p.pose.z) > 110)
          if (far && !this.state.carts.some((c) => c.driver === p.id)) {
            this.queueDistant(socket, result.event)
            continue
          }
        }
        if (result.event.type === 'move') this.distant?.get(socket)?.delete(p.id)
        this.send(socket, result.event)
      }
    }
  }
  queueDistant(socket, event) {
    this.distant ??= new Map()
    if (!this.distant.has(socket)) this.distant.set(socket, new Map())
    this.distant.get(socket).set(event.id, event)
    if (!this.flush) {
      this.flush = setTimeout(() => {
        for (const [target, moves] of this.distant)
          for (const move of moves.values()) {
            const player = this.state?.players.find((v) => v.id === move.id)
            if (player && !player.until && player.pose === move.pose) this.send(target, move)
          }
        this.flush = null
        this.distant.clear()
      }, 200)
    }
  }
}
