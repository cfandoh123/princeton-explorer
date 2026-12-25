// What a room and its visitors agree on: names, colours, the wire format and
// the limits of a position. The room server and the page both import this.
// Avatars have assigned names. A room never needs a real name or location.
export const nicknames = ['Stripes', 'Ivy', 'Nassau', 'Carnegie', 'Prospect', 'Blair', 'Whig', 'Clio']
export const displayName = (player) => player?.alias || nicknames[player?.slot] || 'A visitor'

export function roomAlias(raw) {
  if (typeof raw !== 'string') return
  const alias = raw.trim().normalize('NFKC').replace(/ +/g, ' ')
  if (!alias) return ''
  if (!/^\p{L}[\p{L}\p{M}\d _-]{0,13}$/u.test(alias) || alias.length > 14) return
  const name = alias.toLowerCase()
  if (
    nicknames.some((n) => n.toLowerCase() === name) ||
    ['host', 'you', 'owner', 'system'].includes(name)
  )
    return
  return alias
}
// Scarf colours, one per place in the room.
export const colors = [
  '#f58025',
  '#6089d9',
  '#2d9678',
  '#b07bd3',
  '#d6a044',
  '#be5868',
  '#298b9b',
  '#997062',
]
export const shades = ['Orange', 'Sky', 'Jade', 'Iris', 'Ochre', 'Rose', 'Lagoon', 'Clay']
export const phrases = [
  'Hello!',
  'Follow me',
  'Wait here',
  'Meet at Nassau Hall',
  'Good game!',
  'Look up!',
]
export const reactions = ['👋', '✨', '🐯', '👏']
export const protocol = 'princeton-room-v1'
export const service = 'princeton-rooms'
export const validID = (value) =>
  typeof value === 'string' &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)
export function parseInvite(text) {
  if (typeof text !== 'string') return
  const parts = text.trim().split('.')
  if (parts.length === 2 && parts.every(validID)) return { room: parts[0], key: parts[1] }
}
// The campus survey runs from x -1445 to 1105 and z -889 to 1111, in metres.
// Heights are above the origin, which is the ground at the campus centre.
export const field = { west: -1600, east: 1300, north: -1050, south: 1300, low: -80, high: 480 }
export function packPose(p) {
  if (
    !p ||
    ![p.x, p.z, p.y, p.yaw, p.pitch].every(Number.isFinite) ||
    ![0, 1, 2].includes(p.mode) ||
    p.x < field.west ||
    p.x > field.east ||
    p.z < field.north ||
    p.z > field.south ||
    p.y < field.low ||
    p.y > field.high ||
    typeof p.room !== 'string' ||
    !/^[\w-]{0,44}$/.test(p.room) ||
    (p.room && (p.mode !== 0 || Math.abs(p.x) > 100 || Math.abs(p.z) > 100 || Math.abs(p.y) > 20))
  )
    return
  const round = (v) => Math.round(v * 100) / 100
  return {
    room: p.room,
    mode: p.mode,
    x: round(p.x),
    z: round(p.z),
    y: round(p.y),
    yaw: round(Math.atan2(Math.sin(p.yaw), Math.cos(p.yaw))),
    pitch: round(Math.max(-1.57, Math.min(1.57, p.pitch))),
    sitting: p.sitting === true,
  }
}
export function nearby(a, b) {
  return !!(a && b && a.room === b.room && Math.hypot(a.x - b.x, a.z - b.z, a.y - b.y) <= 18)
}

export function staleSnapshot(incoming, current) {
  return !!current && incoming.revision < current.revision
}
export function closeMessage(code) {
  return {
    4000: 'You left the room.',
    4003: 'That invitation is closed or unavailable.',
    4004: 'This room was deleted by its owner.',
    4005: 'Room locked. Ask the host to unlock it.',
    4006: 'Room full. All eight places are taken.',
    4007: 'The host removed you and closed the room to new visitors.',
    4008: 'Room version mismatch. Reload the page and try again.',
    4009: 'Room busy. Try again in a moment.',
    4011: 'Your place expired. Use the invitation to rejoin.',
    4012: 'This room is already open in another window.',
    1009: 'Message too large. Rejoin the room.',
    1007: 'Invalid room message. Reload to reconnect.',
  }[code]
}

const encoder = new TextEncoder()
export function frameFits(raw) {
  return typeof raw === 'string' && raw.length <= 1024 && encoder.encode(raw).length <= 1024
}

const commands = new Set([
  'move',
  'teleport',
  'environment',
  'chat',
  'emote',
  'judge',
  'rename',
  'look',
  'lock',
  'meet',
  'mute',
  'kick',
  'leave',
  'resync',
  'delete',
])
const positive = (n) => Number.isSafeInteger(n) && n > 0
// Check the envelope here. The room separately checks ranges, permissions
// and distances against its own state.
export function validCommand(m) {
  if (!m || !commands.has(m.type) || (m.command !== undefined && !positive(m.command))) return false
  for (const key of ['jump', 'yes', 'on', 'live'])
    if (key in m && typeof m[key] !== 'boolean') return false
  if (m.type === 'move') return positive(m.seq) && !!packPose(m.pose)
  if (m.type === 'teleport') return positive(m.seq) && positive(m.id)
  if (m.type === 'meet') return typeof m.on === 'boolean'
  if (m.type === 'judge') return validID(m.serial) && typeof m.yes === 'boolean'
  if (m.type === 'environment') return typeof m.action === 'string'
  return true
}
