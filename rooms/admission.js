// Only the site's new-world path uses this aggregate counter. No visitor
// identifiers, room IDs or invite keys are retained here.
export function admitCreation(storage, now) {
  const day = Math.floor(now / 86400000)
  const last = storage.get('creations')
  const count = last?.day === day ? last.count : 0
  const tokens = last ? Math.min(100, last.tokens + Math.max(0, now - last.at) / 10000) : 100
  if (count >= 500 || tokens < 1) return false
  storage.put('creations', { day, count: count + 1, tokens: tokens - 1, at: now })
  return true
}

// Per-room burst. Returns and owner recovery never compete with new guests.
export function admitJoin(bucket, now) {
  bucket.tokens = Math.min(16, (bucket.tokens ?? 16) + Math.max(0, now - (bucket.at ?? now)) / 1000)
  bucket.at = now
  if (bucket.tokens < 1) return false
  bucket.tokens--
  return true
}
