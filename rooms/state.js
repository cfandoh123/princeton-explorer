import { createWorld, releaseWorld, worldCommand } from './world.js'
import { roomNow, wake, sleep, retention } from './lifetime.js'
import { teammateLanding } from './teleport.js'
import { acceptMove } from './motion.js'
import { activityJump, runnerPose } from './activities.js'
import { parkingSpots } from '../src/cartStops.js'
import {
  course,
  nicknames,
  roomAlias,
  colors,
  nearby,
  phrases,
  reactions,
  packPose,
  validID,
} from '../src/together/protocol.js'
import { puzzles, press, solved } from '../src/rules/stack.js'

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
    game: null,
    carts: parkingSpots.map(([x, z, yaw]) => ({ x, z, yaw, driver: null, passenger: null })),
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
    carts: s.carts,
    game: s.game,
    players: s.players.map((p) => ({
      ...member(p),
      alias: p.alias,
      away: !!p.until,
      pose: p.until ? null : p.pose,
    })),
  }
}
// Save only lifecycle changes, parked carts and game progress. Latest
// motion and a bounded review request live in the socket attachment.
export function persist(s, wall = Date.now()) {
  return {
    ...s,
    schema: 2,
    checkpointAt: wall,
    players: s.players.map((p) => ({
      ...member(p),
      alias: p.until ? p.alias : undefined,
      command: p.command,
      until: p.until,
      token: p.token,
      owner: p.owner,
      arrived: p.arrived,
    })),
  }
}
export function attachment(p) {
  const {
    id,
    pose,
    budget,
    refill,
    chatAt,
    reactionAt,
    pending,
    arrived,
    seq,
    lastMove,
    credit,
    recovered,
  } = p
  return {
    frames: p.frames,
    command: p.command,
    exiting: p.exiting,
    alias: p.alias,
    renameAt: p.renameAt,
    id,
    pose,
    budget,
    refill,
    chatAt,
    reactionAt,
    pending,
    arrived,
    seq,
    lastMove,
    credit,
    recovered,
  }
}
export function restore(s, active, now) {
  if (
    !s ||
    (s.schema != null && ![1, 2].includes(s.schema)) ||
    !Array.isArray(s.players) ||
    !Array.isArray(s.carts) ||
    !validID(s.key)
  )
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
    if (live) {
      Object.assign(p, live, { until: 0 })
      const cart = s.carts.find((c) => c.driver === p.id)
      if (cart && p.pose) park(cart, p.pose)
    }
  }
  for (const p of s.players) if (!p.until && !active.some((v) => v?.id === p.id)) leave(s, p, now)
  for (const c of s.carts) if (c.passenger) copyDriver(s, c)
  prune(s, now)
  if (!s.players.some((p) => !p.until)) s.expiresAt ??= checkpoint + retention
  return s
}
function designate(s) {
  if (s.players.some((p) => p.id === s.host)) return
  s.host = (s.players.find((p) => !p.until) ?? s.players[0])?.id ?? null
}
export function prune(s, now) {
  for (const p of s.players)
    if (p.until && p.until <= now) releaseWorld(s, p, roomNow(s, now), true)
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
  if (owner) {
    for (const other of s.players) if (other.owner) releaseWorld(s, other, roomNow(s, now), true)
    s.players = s.players.filter((a) => !a.owner)
  }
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
function park(cart, pose) {
  cart.x = pose.x
  cart.z = pose.z
  cart.yaw = pose.yaw
}
function copyDriver(s, c) {
  const driver = s.players.find((p) => p.id === c.driver)
  const guest = s.players.find((p) => p.id === c.passenger)
  if (driver?.pose && guest) guest.pose = { ...driver.pose }
}
function disembark(s, id) {
  const cart = s.carts.find((c) => c.driver === id || c.passenger === id)
  if (!cart) return false
  for (const p of s.players) if (p.id === id || p.id === cart.passenger) p.exiting = true
  if (cart.driver === id) cart.driver = null
  cart.passenger = null
  return true
}
export function leave(s, p, now, explicit = false) {
  disembark(s, p.id)
  releaseWorld(s, p, roomNow(s, now), explicit)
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
  // A rider can always release a seat. Once empty this operation is a no-op.
  if (msg.type === 'park') return disembark(s, p.id) ? changed : undefined
  // Count other commands, including messages rejected below.
  p.budget = Math.min(26, (p.budget ?? 26) + Math.max(0, now - (p.refill ?? now)) * 0.018)
  p.refill = now
  if (p.budget < 1) return
  p.budget--
  const host = s.host === p.id
  const target = s.players.find((v) => v.id === msg.id && v !== p)
  const t = roomNow(s, now)
  if (
    s.world.motion.falls[p.id] &&
    ['object', 'buddy', 'talk', 'board', 'check', 'activity', 'press', 'next'].includes(msg.type)
  )
    return
  switch (msg.type) {
    case 'buddy':
    case 'talk':
    case 'environment':
    case 'object':
    case 'activity':
      if (msg.type === 'activity' && msg.action === 'stack' && s.game?.name === 'lights') {
        const g = s.game
        // The room panel and Campus Games operate the same bank of switches.
        if (msg.next && (!host || (g.done && g.stage + 1 === puzzles.length))) return
        if (!worldCommand(s, p, msg, t, now)) return
        Object.assign(g, s.world.activities.stack)
        g.done = solved(g.stage, g.values)
        g.last = p.id
        return changed
      }
      if (worldCommand(s, p, msg, t, now)) return { world: true }
      return
    case 'teleport': {
      if (!Number.isSafeInteger(msg.seq) || msg.seq <= (p.seq ?? -1)) return
      p.seq = msg.seq
      const pose = teammateLanding(s, p, target, t)
      if (!pose) return { event: { type: 'teleportError', seq: msg.seq }, to: [p.id] }
      p.pose = pose
      p.arrived = undefined
      return {
        event: { type: 'move', id: p.id, pose, jump: true, teleport: msg.seq },
        world: activityJump(s, p, t),
      }
    }
    case 'move': {
      let pose = packPose(msg.pose)
      if (!pose || s.carts.some((c) => c.passenger === p.id)) return
      const cart = s.carts.find((c) => c.driver === p.id)
      const was = p.pose
      const jump = msg.jump === true
      const race = !jump && runnerPose(s, p, t)
      if (cart) {
        if (
          jump ||
          pose.mode !== 2 ||
          pose.room ||
          Math.hypot(pose.x - cart.x, pose.z - cart.z) > 12
        )
          return { event: { type: 'correct', seq: msg.seq, pose: p.pose }, to: [p.id] }
      }
      const result = race ? { pose: race } : acceptMove(s, p, pose, t, jump)
      if (!result?.pose)
        return was ? { event: { type: 'correct', seq: msg.seq, pose: was }, to: [p.id] } : undefined
      if (result.pose.room && was && !was.room) {
        for (const { buddy } of Object.values(s.world.motion.students))
          if (buddy?.owner === p.id) buddy.goal = { x: was.x, z: was.z }
      }
      pose = p.pose = result.pose
      if (cart) park(cart, pose)
      if (cart?.passenger) copyDriver(s, cart)
      const jumped = jump || result.jump || !was || was.room !== pose.room
      const cancelled = jumped && activityJump(s, p, t)
      if (s.game?.name === 'relay') {
        const stop = course[s.game.stamps.length]
        if (jumped || cart || pose.room || pose.mode === 1) p.arrived = undefined
        if (
          stop &&
          !jumped &&
          !cart &&
          !pose.room &&
          pose.mode !== 1 &&
          Math.hypot(pose.x - stop.x, pose.z - stop.z) > 7
        )
          p.arrived = s.game.stamps.length
      }
      return {
        event: { type: 'move', id: p.id, pose, jump: !!jumped },
        except: p.id,
        correct: result.correct,
        world: result.changed || cancelled,
      }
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
    case 'board': {
      if (
        !index(s.carts, msg.index) ||
        !p.pose ||
        p.pose.room ||
        p.pose.mode === 1 ||
        s.carts.some((c) => c.driver === p.id || c.passenger === p.id)
      )
        return
      if (s.world.objects.seats[p.id]) return
      const c = s.carts[msg.index]
      if (Math.hypot(p.pose.x - c.x, p.pose.z - c.z) > 4.1) return
      if (msg.seat === 'driver' && !c.driver) {
        p.lastMove = undefined
        p.credit = undefined
        c.driver = p.id
        p.pose = { ...p.pose, x: c.x, z: c.z, yaw: c.yaw, mode: 2, sitting: false }
      } else if (msg.seat === 'passenger' && c.driver && !c.passenger) {
        c.passenger = p.id
        copyDriver(s, c)
      } else return
      p.exiting = false
      p.arrived = undefined
      return changed
    }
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
    case 'start': {
      if (!host) return
      if (msg.game === 'relay') {
        s.game = { name: 'relay', stamps: [], done: false }
        for (const a of s.players) a.arrived = undefined
      } else if (msg.game === 'lights') {
        s.world.activities.stack = { stage: 0, values: [...puzzles[0].initial] }
        s.game = { name: 'lights', ...s.world.activities.stack, done: false }
      } else if (msg.game === null) s.game = null
      else return
      return changed
    }
    case 'press': {
      const g = s.game
      if (g?.name !== 'lights' || g.done || !index(g.values, msg.index)) return
      g.values = press(g.stage, g.values, msg.index)
      g.done = solved(g.stage, g.values)
      g.last = p.id
      s.world.activities.stack = { stage: g.stage, values: g.values }
      if (g.done && g.stage + 1 === puzzles.length)
        s.world.activities.results.stack = { id: p.id, message: 'All houses unlocked!' }
      return changed
    }
    case 'next': {
      const g = s.game
      if (!host || g?.name !== 'lights' || !g.done || g.stage + 1 >= puzzles.length) return
      g.values = [...puzzles[++g.stage].initial]
      s.world.activities.stack = { stage: g.stage, values: g.values }
      g.done = false
      return changed
    }
    case 'check': {
      const g = s.game
      if (
        g?.name !== 'relay' ||
        g.done ||
        p.arrived !== g.stamps.length ||
        !p.pose ||
        p.pose.room ||
        p.pose.mode === 1 ||
        s.carts.some((c) => c.driver === p.id || c.passenger === p.id)
      )
        return
      const stop = course[g.stamps.length]
      if (Math.hypot(stop.x - p.pose.x, stop.z - p.pose.z) > 7) return
      g.stamps.push(p.id)
      g.done = g.stamps.length === course.length
      return changed
    }
  }
}
