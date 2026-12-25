import { loopback, roomPath, allowedOrigin, handshake } from './entry.js'
import { MoveFrames } from './moveFrames.js'
import { admitCreation, admitJoin } from './admission.js'
import { roomNow, expired, nextRevision } from './lifetime.js'
import { DurableObject } from 'cloudflare:workers'
import { protocol, service, validCommand, frameFits, closeMessage } from '../src/together/protocol.js'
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

// The front door. A page on this computer may open a room here while the
// server runs locally. Elsewhere only the origins named in ALLOWED_ORIGINS
// may, and each new room passes the shared creation limit first.
const denied = () => new Response('Open a room from Princeton Explorer.', { status: 403 })
export default {
  async fetch(request, env) {
    const url = new URL(request.url)
    const local = loopback(request)
    const origin = request.headers.get('Origin')
    const visitor = local || allowedOrigin(origin, env.ALLOWED_ORIGINS)
    if (request.method === 'GET' && url.pathname === '/_room/status' && !url.search) {
      const headers = { 'Cache-Control': 'no-store', Vary: 'Origin' }
      if (visitor && origin) headers['Access-Control-Allow-Origin'] = origin
      return Response.json({ service, protocol }, { headers })
    }
    const room = roomPath(request)
    if (!room) return new Response(null, { status: 404 })
    const shake = handshake(request.headers.get('Sec-WebSocket-Protocol'))
    if (!visitor || !shake) return denied()
    if (shake.action === 'create' && !local) {
      const reserve = await env.ROOMS.getByName('admission').fetch('https://rooms/reserve', {
        method: 'POST',
      })
      if (!reserve.ok) return new Response(null, { status: reserve.status })
    }
    return env.ROOMS.getByName(room).fetch(request)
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
    // One instance, named admission, only counts new rooms. It holds no
    // visitor identifiers, room names or invitation keys.
    if (request.method === 'POST' && new URL(request.url).pathname === '/reserve') {
      const allowed = admitCreation(this.ctx.storage.kv, Date.now())
      return new Response(null, { status: allowed ? 204 : 429 })
    }
    // Credentials travel in the upgrade, never in a request URL. The
    // server acknowledges only the application protocol.
    const shake = handshake(request.headers.get('Sec-WebSocket-Protocol'))
    if (!shake) return denied()
    const { action, key, token } = shake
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
    if (this.state) prune(this.state, now)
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
  save() {
    if (this.expireIdle()) return
    const s = this.state
    nextRevision(s)
    this.checkpoint()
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
    nextRevision(s)
    this.checkpoint()
    const event = { type: 'world', revision: s.revision, now: roomNow(s, Date.now()), changes }
    for (const ws of this.sockets.values()) this.send(ws, event)
  }
  // Positions go out twenty times a second, in one frame per visitor. The
  // timer runs only while there is a position waiting, so a room where
  // everyone stands still does no work and can sleep.
  schedule() {
    if (this.timer || !this.moves.size) return
    this.timer = setTimeout(() => {
      this.timer = null
      if (!this.state) return
      this.frames.collect(() => {
        for (const id of this.moves.keys()) this.flushMove(id)
      })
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
    // A link can close between receipt and the scheduled tick.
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
    // Sample ordinary movement once per tick, using its original receive
    // time for the speed check. Never reorder actions before their positions.
    if (msg.type === 'move') {
      if (!Number.isSafeInteger(msg.seq) || msg.seq <= (p.seq ?? -1)) return
      p.seq = msg.seq
      if (!msg.jump && p.pose) {
        this.moves.set(p.id, { ws, p, msg, at: Date.now() })
        this.schedule()
        return
      }
    }
    this.flushMove(p.id)
    if (msg.type === 'teleport') this.flushMove(msg.id)
    if (msg.type === 'leave') {
      this.disconnect(ws, true)
      return ws.close(4000, 'Left the room')
    }
    if (msg.type === 'delete') {
      if (!p.owner) return
      this.ctx.storage.kv.delete('room')
      this.ctx.storage.deleteAlarm()
      clearTimeout(this.timer)
      this.timer = null
      this.state = undefined
      for (const socket of this.sockets.values()) socket.close(4004, 'Room deleted')
      this.moves.clear()
      this.sockets.clear()
      return
    }
    if (msg.type === 'resync') {
      if (!p.resync || Date.now() - p.resync > 500) {
        // Snapshot a complete input boundary. Every visitor may have sent a
        // position since the last tick, even when this one has not.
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
      if (msg.type === 'environment' && p.budget >= 1) {
        this.send(ws, snapshot(this.state))
        this.send(ws, { type: 'notice', text: 'Only the host sets the time and weather.' })
      }
      if (msg.type === 'chat')
        this.send(ws, { type: 'notice', text: 'Message held back. Wait a moment and keep it short.' })
      return
    }
    if (result.kick) {
      this.sockets.get(result.kick)?.close(4007, 'Removed by the host.')
      this.moves.delete(result.kick)
      this.sockets.delete(result.kick)
    }
    if (result.save) return this.save()
    if (ws.readyState === WebSocket.OPEN) ws.serializeAttachment(attachment(p))
    if (result.world) this.publishWorld()
    if (!result.event) return
    if (msg.type === 'judge') {
      const sender = this.state.players.find((v) => v.id === msg.id)
      if (sender) this.sockets.get(sender.id)?.serializeAttachment(attachment(sender))
    }
    if (result.event.type === 'review') {
      this.send(ws, { type: 'notice', text: 'Sent for host review.' })
      const deadlines = this.state.players.map((v) => v.until || v.pending?.expires || Infinity)
      this.ctx.storage.setAlarm(Math.min(...deadlines))
    }
    for (const [id, socket] of this.sockets) {
      if (result.except === id || (result.to && !result.to.includes(id))) continue
      if (result.event.type === 'move' && !result.event.jump) {
        // Someone far away needs a position only a few times a second.
        const other = this.state.players.find((a) => a.id === id)?.pose
        const far =
          other &&
          (other.room !== p.pose.room || Math.hypot(other.x - p.pose.x, other.z - p.pose.z) > 110)
        if (far) {
          this.queueDistant(socket, result.event)
          continue
        }
      }
      if (result.event.type === 'move') this.distant?.get(socket)?.delete(p.id)
      this.send(socket, result.event)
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
