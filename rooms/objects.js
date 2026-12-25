import seats from './seatPositions.json' with { type: 'json' }
import { benchSpots, cannonBase, cannonDrop } from './playfield.js'
import { reserveHelper } from './motion.js'
import { libraryFloors, transferAt } from '../src/fairchildPlan.js'
import {
  muzzle,
  grip,
  deckHeight,
  deckReach,
  fallAt,
  fallTime,
  liftAt,
  liftTime,
  releaseAngle,
} from '../src/cannonTip.js'
import {
  cannonX,
  cannonZ,
  cannonAngle,
  tipReach,
  standOffset,
  liftRange,
  helperDelay,
  stageLip,
  studentReach,
  beaverReach,
  atHandoff,
  atRegister,
  brewTime,
  returnTime,
} from '../src/roomRules.js'

export function createObjects() {
  return {
    seats: {},
    orders: [],
    counter: 0,
    projector: false,
    elevator: null,
    cannon: { phase: 'up', start: 0 },
  }
}

const c = Math.cos(cannonAngle),
  s = Math.sin(cannonAngle)
function station(side) {
  return {
    x: cannonX + side * standOffset * c + grip * s,
    z: cannonZ - side * standOffset * s + grip * c,
    face: [-side * c, side * s],
  }
}
export function cannonOnSpine(pose) {
  if (!pose || pose.mode !== 0 || pose.room) return
  const x = pose.x - cannonX,
    z = pose.z - cannonZ
  const v = x * s + z * c
  if (Math.abs(x * c - z * s) <= deckReach(v) + 0.01 && v >= -3 && v <= 3.46) return v
}
export function cannonHeight(room, pose, now) {
  const v = cannonOnSpine(pose)
  if (v === undefined) return
  const { phase, start, reach } = room.world.objects.cannon
  const t = (now - start) / 1000
  const tilt =
    phase === 'down'
      ? cannonDrop
      : phase === 'falling'
        ? fallAt(t, cannonDrop)
        : phase === 'rising'
          ? liftAt(t, cannonDrop, releaseAngle(reach, cannonDrop))
          : 0
  return deckHeight(v, tilt, phase === 'down')
}

function seatAt({ room }, x, z) {
  if (!Number.isFinite(x) || !Number.isFinite(z)) return
  if (!room) {
    const spot = benchSpots.find(([a, b]) => Math.hypot(x - a, z - b) < 0.01)
    if (spot) return { x: spot[0], z: spot[1], y: spot[2], room }
  } else if (Object.hasOwn(seats, room)) {
    const u = Math.round(x * 1000),
      v = Math.round(z * 1000)
    if (seats[room].some(([a, b]) => a === u && b === v)) return { x: u / 1000, z: v / 1000, room }
  }
}
const rolling = (room, id) => room.carts.some((c) => c.driver === id || c.passenger === id)
const onBarrel = (room, player, now) => (cannonHeight(room, player.pose, now) ?? 0) > 0.16

export function objectAction(room, player, msg, now) {
  const o = room.world.objects,
    id = player.id,
    pose = player.pose
  if (msg.action === 'stand') {
    if (!o.seats[id]) return false
    delete o.seats[id]
    return true
  }
  if (
    !pose ||
    pose.mode !== 0 ||
    room.world.motion.falls[id] ||
    player.until ||
    pose.sitting ||
    o.seats[id] ||
    rolling(room, id)
  )
    return false
  const { x, z } = pose
  switch (msg.action) {
    case 'sit': {
      const spot = seatAt(pose, msg.x, msg.z)
      if (
        !spot ||
        !Number.isSafeInteger(msg.serial) ||
        Math.hypot(x - spot.x, z - spot.z) > (pose.room ? 0.98 : 1.66) ||
        (!pose.room && Math.abs(spot.y - pose.y - 0.5) > 0.43) ||
        Object.values(o.seats).some((b) => b.room === spot.room && b.x === spot.x && b.z === spot.z)
      )
        return false
      o.seats[id] = { ...spot, serial: msg.serial, at: now }
      return true
    }
    case 'tip': {
      const v = cannonOnSpine(pose)
      if (
        o.cannon.phase !== 'up' ||
        v === undefined ||
        v < muzzle - 0.025 ||
        v >= muzzle + tipReach + 0.01 ||
        Math.abs(pose.y - cannonBase - deckHeight(Math.max(muzzle, v))) > 0.55
      )
        return false
      o.cannon = { phase: 'falling', owner: id, start: now }
      return true
    }
    case 'lift': {
      if (
        pose.room ||
        Math.abs(pose.y - cannonBase) > 0.7 ||
        o.cannon.phase !== 'down' ||
        o.cannon.helper ||
        ![-1, 1].includes(msg.side) ||
        onBarrel(room, player, now)
      )
        return false
      const spot = station(msg.side)
      if (Math.hypot(x - spot.x, z - spot.z) > liftRange + 0.01) return false
      o.cannon = { phase: 'rising', owner: id, side: msg.side, reach: beaverReach, start: now }
      return true
    }
    case 'order': {
      if (
        pose.room !== '051' ||
        !atRegister(pose) ||
        typeof msg.pastry !== 'boolean' ||
        o.orders.some((q) => q.owner === id && !q.collected)
      )
        return false
      const last = o.orders.at(-1)
      const start = Math.max(now, last ? last.start + brewTime + returnTime : 0)
      o.orders.push({ owner: id, ticket: ++o.counter, start, pastry: msg.pastry, collected: false })
      return true
    }
    case 'collect': {
      const order = o.orders.find((q) => q.ticket === msg.ticket && q.owner === id)
      if (
        !order ||
        order.collected ||
        pose.room !== '051' ||
        !atHandoff(pose) ||
        now < order.start + brewTime
      )
        return false
      order.collected = true
      return true
    }
    case 'project':
      if (
        pose.room !== 'ramo' ||
        z > stageLip(x) + 0.49 ||
        typeof msg.on !== 'boolean' ||
        msg.on === o.projector
      )
        return false
      o.projector = msg.on
      return true
    case 'elevator': {
      const from = libraryFloors.findIndex((f) => f.key === pose.room)
      const to = msg.to
      if (
        from < 0 ||
        !Number.isInteger(to) ||
        !libraryFloors[to] ||
        to === from ||
        transferAt(from, pose) !== 'lift' ||
        o.elevator?.end > now
      )
        return false
      const call = Math.abs(from - (o.elevator?.to ?? 1))
      o.elevator = {
        owner: id,
        from,
        to,
        start: now,
        end: now + 850 + (call + Math.abs(from - to)) * 550,
      }
      return true
    }
    default:
      return false
  }
}

export function tickObjects(room, now) {
  const o = room.world.objects
  let changed = false
  for (const p of room.players) {
    const seat = o.seats[p.id]
    if (
      seat &&
      (!p.pose ||
        seat.room !== p.pose.room ||
        p.pose.mode !== 0 ||
        (!p.pose.sitting && now - seat.at > 1800) ||
        rolling(room, p.id) ||
        room.world.motion.falls[p.id])
    ) {
      delete o.seats[p.id]
      changed = true
    }
  }
  const count = o.orders.length
  o.orders = o.orders.filter((q) => {
    if (!room.players.some((p) => p.id === q.owner)) {
      if (now < q.start) return false
      if (!q.collected) changed = true
      q.collected = true
    }
    return now < q.start + (q.collected ? brewTime + returnTime : 24 * 3600000)
  })
  if (count !== o.orders.length) changed = true
  const gun = o.cannon
  if (gun.phase === 'falling' && now >= gun.start + fallTime * 1000) {
    o.cannon = { phase: 'down', start: gun.start + fallTime * 1000 }
    changed = true
  } else if (
    gun.phase === 'down' &&
    !gun.helper &&
    now >= (gun.next ?? gun.start + helperDelay * 1000)
  ) {
    gun.next = now + 5000
    if (!room.players.some((p) => !p.until && onBarrel(room, p, now))) {
      const helper = reserveHelper(
        room,
        (x, z) => station(c * (x - cannonX) - s * (z - cannonZ) < 0 ? -1 : 1),
        now,
        liftTime * 1000,
      )
      if (helper) {
        gun.helper = helper
        changed = true
      }
    }
  } else if (gun.phase === 'down' && gun.helper && now >= gun.helper.arriveAt) {
    o.cannon = {
      phase: 'rising',
      helper: gun.helper,
      start: gun.helper.arriveAt,
      reach: studentReach * gun.helper.size,
    }
    changed = true
  } else if (gun.phase === 'rising' && now >= gun.start + liftTime * 1000) {
    o.cannon = { phase: 'up', start: now }
    changed = true
  }
  return changed
}

export function releaseObjects(room, player, now, explicit = true) {
  const o = room.world.objects
  delete o.seats[player.id]
  // A dropped connection still owns its ticket throughout the grace period.
  if (!explicit) return true
  // Keep a barista already in motion on the counter until their hands return.
  o.orders = o.orders.filter((q) => {
    if (q.owner !== player.id) return true
    q.collected = true
    return now >= q.start && now < q.start + brewTime + returnTime
  })
  return true
}
