// A rolling local sample. Store only durations and renderer counters.
// A non-moving frame breaks the chain, so the next interval never counts
// the time spent in a menu, a loading screen or an inactive tab.
export function frameStats() {
  const size = 180,
    intervals = new Float32Array(size),
    calls = new Uint32Array(size),
    triangles = new Uint32Array(size)
  let count = 0,
    cursor = 0,
    moving = false
  function percentile(values, p) {
    return values.slice(0, count).sort()[Math.ceil(p * count) - 1]
  }
  return {
    record(ms, active, render) {
      if (moving && active && ms > 0 && Number.isFinite(ms)) {
        intervals[cursor] = ms
        calls[cursor] = render.calls
        triangles[cursor] = render.triangles
        cursor = (cursor + 1) % size
        count = Math.min(count + 1, size)
      }
      moving = active
    },
    reset() {
      count = cursor = 0
      moving = false
      intervals.fill(0)
      calls.fill(0)
      triangles.fill(0)
    },
    report() {
      if (!count) return { frames: 0 }
      return {
        frames: count,
        median: percentile(intervals, 0.5),
        p95: percentile(intervals, 0.95),
        stalls: intervals.subarray(0, count).filter((ms) => ms > 50).length,
        calls: percentile(calls, 0.5),
        triangles: percentile(triangles, 0.5),
      }
    },
  }
}

export function transferBytes(entries, scope) {
  let bytes = 0
  for (const e of entries)
    if (e.name.startsWith(scope) && Number.isFinite(e.transferSize) && e.transferSize > 0)
      bytes += e.transferSize
  return bytes
}
