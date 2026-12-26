// The best score at each game, kept in the browser.
export const store = (key, value) => {
  try {
    if (value === undefined) return localStorage.getItem('princeton.game.' + key)
    localStorage.setItem('princeton.game.' + key, value)
  } catch { /* A private tab keeps nothing, and the games still play. */ }
  return null
}

// Keep a score if it beats the one before. `lower` is for times, where less
// is better. Says whether it was better, and what stood before.
export function best(key, value, lower) {
  const before = Number(store(key)) || 0
  const better = !before || (lower ? value < before : value > before)
  if (better) store(key, String(value))
  return { better: better && !!before, before }
}
