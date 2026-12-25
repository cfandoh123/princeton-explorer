import { validID } from './protocol.js'

// Only this browser profile knows which rooms it created. Invitation links
// are guest links, even when opened in a second tab of the same profile.
const prefix = 'princeton.privateWorld.'
export function remember({ room, key }, ownerKey) {
  try {
    localStorage.setItem(prefix + room, JSON.stringify({ room, key, ownerKey, opened: Date.now() }))
    return true
  } catch {
    return false
  }
}
export function forget(room) {
  try {
    localStorage.removeItem(prefix + room)
  } catch {
    /* Browser storage blocked */
  }
}
export function savedWorlds() {
  const records = []
  try {
    for (const k of Object.keys(localStorage)) {
      if (!k.startsWith(prefix)) continue
      try {
        const v = JSON.parse(localStorage.getItem(k))
        if (
          k === prefix + v.room &&
          [v.key, v.room, v.ownerKey].every(validID) &&
          Number.isFinite(v.opened)
        )
          records.push(v)
      } catch {
        /* Ignore a single broken local record */
      }
    }
  } catch {
    /* This browser has no persistent storage. */
  }
  return records.sort((a, b) => b.opened - a.opened)
}
