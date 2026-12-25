import { createWorld, worldCommand } from './world.js'
import { roomNow, wake, sleep, retention } from './lifetime.js'
import { teammateLanding } from './teleport.js'
import { acceptMove } from './motion.js'
import {
  nicknames,
  roomAlias,
  colors,
  nearby,
  phrases,
  reactions,
  packPose,
  validID,
} from '../src/together/protocol.js'

// A room's whole state and every rule for changing it. Nothing here knows
// about sockets or storage, so the same code runs in a test.
export const grace = 45000
const index = (a, i) => Number.isInteger(i) && i >= 0 && i < a.length
export function lobby(key, wall = Date.now()) {
  return {
    key,
    ownerKey: crypto.randomUUID(),
    world: createWorld(wall),
    revision: 0,
    elapsed: 0,
    host: null,
    serial: 0,
    locked: false,
    meeting: null,
    players: [],
  }
}
function member(p) {
  return { id: p.id, slot: p.slot, look: p.look, quiet: p.quiet }
}
// No resume tickets, room key, review queue or private text on the wire.
export function snapshot(s, wall = Date.now()) {
  return {
    type: 'state',
    revision: s.revision,
    now: roomNow(s, wall),
    world: s.world,
    host: s.host,
    locked: s.locked,
    meeting: s.meeting ?? null,
    players: s.players.map((p) => ({
      ...member(p),
      alias: p.alias,
      away: !!p.until,
      pose: p.until ? null : p.pose,
    })),
  }
}
// Save only who belongs and what the room has set. The latest position
// and a bounded review request live in the socket attachment.
export function persist(s, wall = Date.now()) {
  return {
    ...s,
    schema: 1,
    checkpointAt: wall,
    players: s.players.map((p) => ({
      ...member(p),
      alias: p.until ? p.alias : undefined,
      command: p.command,
      until: p.until,
      token: p.token,
      owner: p.owner,
    })),
  }
}
export function attachment(p) {
  const { id, pose, budget, refill, chatAt, reactionAt, pending, seq, lastMove, credit } = p
  return {
    frames: p.frames,
    command: p.command,
    alias: p.alias,
    renameAt: p.renameAt,
    id,
    pose,
    budget,
    refill,
    chatAt,
    reactionAt,
    pending,
    seq,
    lastMove,
    credit,
  }
}
export function restore(s, active, now) {
  if (!s || s.schema !== 1 || !Array.isArray(s.players) || !validID(s.key) || !validID(s.ownerKey))
    return
  const checkpoint = s.checkpointAt ?? now
  s.world ??= createWorld(now)
  s.revision ??= 0
  s.elapsed ??= 0
  if (active.length) wake(s, now)
  else if (s.since != null) sleep(s, Math.min(now, s.checkpointAt ?? now))
  delete s.checkpointAt
  for (const p of s.players) {
    const live = active.find((v) => v?.id === p.id)
    if (live) Object.assign(p, live, { until: 0 })
  }
  for (const p of s.players) if (!p.until && !active.some((v) => v?.id === p.id)) leave(s, p, now)
  prune(s, now)
  if (!s.players.some((p) => !p.until)) s.expiresAt ??= checkpoint + retention
  return s
}
function designate(s) {
  if (s.players.some((p) => p.id === s.host)) return
  s.host = (s.players.find((p) => !p.until) ?? s.players[0])?.id ?? null
}
export function prune(s, now) {
  s.players = s.players.filter((p) => !p.until || p.until > now)
  for (const p of s.players) if (p.pending?.expires <= now) p.pending = null
  designate(s)
}
export function enter(s, key, token, now, owner = false) {
  if (!validID(key) || key !== s.key) return
  prune(s, now)
  if (token) {
    const p = s.players.find((p) => p.token === token)
    if (!p?.until) return
    p.until = 0
    wake(s, now)
    if (p.owner) s.host = p.id
    return p
  }
  if (owner && s.players.some((a) => a.owner && !a.until)) return
  if (owner) s.players = s.players.filter((a) => !a.owner)
  if ((!owner && s.locked) || s.players.length >= nicknames.length) return
  const slot = nicknames.findIndex((_, n) => !s.players.some((p) => p.slot === n))
  const p = { id: ++s.serial, slot, look: slot, token: crypto.randomUUID(), until: 0, quiet: false }
  wake(s, now)
  p.owner = owner
  s.players.push(p)
  if (owner) {
    for (const other of s.players) other.pending = null
    s.host = p.id
  } else s.host ??= p.id
  return p
}
export function leave(s, p, now, explicit = false) {
  // A private draft goes only to the host it was submitted to.
  const withdrawn = []
  if (s.host === p.id)
    for (const other of s.players) {
      if (other.pending) withdrawn.push(other.id)
      other.pending = null
    }
  p.pending = null
  if (explicit) {
    s.players = s.players.filter((x) => x.id !== p.id)
    designate(s)
  } else p.until = now + grace
  if (!s.players.some((a) => !a.until)) sleep(s, now)
  return withdrawn
}

function publish(s, p, text) {
  const to = s.players.filter((v) => !v.until && nearby(p.pose, v.pose)).map((v) => v.id)
  return { event: { type: 'message', id: p.id, text }, to }
}

const changed = { save: true }
export function handle(s, p, msg, now) {
  if (!p || p.until || !s.players.includes(p) || !msg || typeof msg.type !== 'string') return
  if (msg.command !== undefined) {
    if (!Number.isSafeInteger(msg.command) || msg.command <= (p.command ?? 0)) return
    p.command = msg.command
  }
  // Count every command, including the ones rejected below.
  p.budget = Math.min(26, (p.budget ?? 26) + Math.max(0, now - (p.refill ?? now)) * 0.018)
  p.refill = now
  if (p.budget < 1) return
  p.budget--
  const host = s.host === p.id
  const target = s.players.find((v) => v.id === msg.id && v !== p)
  const t = roomNow(s, now)
  switch (msg.type) {
    case 'environment':
      if (worldCommand(s, p, msg, t, now)) return { world: true }
      return
    case 'teleport': {
      if (!Number.isSafeInteger(msg.seq) || msg.seq <= (p.seq ?? -1)) return
      p.seq = msg.seq
      const pose = teammateLanding(p, target)
      if (!pose) return { event: { type: 'teleportError', seq: msg.seq }, to: [p.id] }
      p.pose = pose
      p.lastMove = t
      p.credit = 0.15
      return { event: { type: 'move', id: p.id, pose, jump: true, teleport: msg.seq } }
    }
    case 'move': {
      const pose = packPose(msg.pose)
      if (!pose) return
      const was = p.pose
      const result = acceptMove(p, pose, t, msg.jump === true)
      if (!result.pose)
        return was ? { event: { type: 'correct', seq: msg.seq, pose: was }, to: [p.id] } : undefined
      p.pose = result.pose
      return { event: { type: 'move', id: p.id, pose, jump: !!result.jump }, except: p.id }
    }
    case 'rename': {
      const alias = roomAlias(msg.name)
      if (alias === (p.alias ?? '')) return
      if (
        alias === undefined ||
        (alias && s.players.some((q) => q.alias?.toLowerCase() === alias.toLowerCase() && q !== p))
      )
        return {
          event: {
            type: 'notice',
            text: 'Choose a unique name starting with a letter, up to 14 characters.',
          },
          to: [p.id],
        }
      if (alias && (p.quiet || p.renameAt > now))
        return {
          event: { type: 'notice', text: 'Name changes are limited. Try later.' },
          to: [p.id],
        }
      if (alias) p.renameAt = now + 5000
      p.alias = alias || undefined
      return changed
    }
    case 'look':
      if (!index(colors, msg.index) || p.look === msg.index) return
      p.look = msg.index
      return changed
    case 'meet': {
      if (!host || typeof msg.on !== 'boolean') return
      if (msg.on) {
        if (!p.pose || p.pose.room) return
        s.meeting = { x: p.pose.x, z: p.pose.z, room: '' }
      } else s.meeting = null
      return changed
    }
    case 'lock':
      if (!host || typeof msg.on !== 'boolean') return
      s.locked = msg.on
      return changed
    case 'mute':
      if (!host || !target || typeof msg.on !== 'boolean') return
      target.quiet = msg.on
      target.pending = null
      return changed
    case 'kick':
      if (!host || !target) return
      s.locked = true
      leave(s, target, now, true)
      return { save: true, kick: target.id }
    case 'emote':
    case 'chat': {
      if (p.quiet || !p.pose) return
      if (msg.type === 'emote') {
        if (!index(reactions, msg.index) || p.reactionAt > now) return
        p.reactionAt = now + 1400
        return {
          event: { type: 'emote', id: p.id, index: msg.index },
          to: s.players.filter((v) => !v.until && nearby(p.pose, v.pose)).map((v) => v.id),
        }
      }
      if (p.chatAt > now) return
      p.chatAt = now + 2300
      if (index(phrases, msg.phrase)) return publish(s, p, phrases[msg.phrase])
      if (typeof msg.text !== 'string') return
      const text = msg.text.trim()
      if (
        !text ||
        text.length > 100 ||
        /[\p{Cc}\p{Cf}<>@]|:\/\/|www\.|(?:\d[ .-]*){7}/iu.test(text)
      )
        return
      if (host) return publish(s, p, text)
      if (p.pending?.expires > now || !s.players.some((v) => v.id === s.host && !v.until)) return
      const serial = crypto.randomUUID()
      p.pending = { serial, text, expires: now + 30000, pose: p.pose }
      return {
        event: { type: 'review', id: p.id, serial, text, expires: p.pending.expires, ttl: 30000 },
        to: [s.host],
      }
    }
    case 'judge': {
      if (!host || !target?.pending || target.pending.serial !== msg.serial) return
      const request = target.pending
      target.pending = null
      if (
        msg.yes === true &&
        !target.quiet &&
        !target.until &&
        request.expires > now &&
        nearby(target.pose, request.pose)
      )
        return publish(s, target, request.text)
      return { event: { type: 'notice', text: 'Your message was not shared.' }, to: [target.id] }
    }
  }
}
