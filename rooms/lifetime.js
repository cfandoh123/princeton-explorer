// Gameplay timers stop in an empty room. Connection and moderation deadlines
// always use wall time, including while no browser is connected.
export function roomNow(s, wall) {
  return (s.elapsed ?? 0) + (s.since == null ? 0 : Math.max(0, wall - s.since))
}
export function wake(s, wall) {
  delete s.expiresAt
  if (s.since != null) return
  s.since = wall
  const clock = s.world?.clock
  if (clock?.live) Object.assign(clock, { ms: wall, at: roomNow(s, wall) })
}
export function sleep(s, wall) {
  s.elapsed = roomNow(s, wall)
  s.since = null
  s.expiresAt ??= wall + retention
}

export const retention = 30 * 86400000
export const expired = (s, wall) =>
  s?.expiresAt != null && wall >= s.expiresAt && !s.players.some((p) => !p.until)

// Membership, cart and game snapshots advance the same cursor as world deltas.
export function nextRevision(s) {
  return ++s.revision
}
