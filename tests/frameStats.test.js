import { test, expect } from 'vitest'
import { frameStats, transferBytes } from '../src/frameStats'

test('diagnostics use consecutive real motion, ignoring idle, restore, startup and tab changes', () => {
  const sample = frameStats()
  const stats = { calls: 123, triangles: 456 }
  sample.record(400, true, stats)
  sample.record(17, true, stats)
  sample.record(130, false, stats)
  sample.record(258, true, stats)
  sample.record(40, true, stats)
  sample.record(76, true, stats)
  expect(sample.report()).toEqual({
    frames: 3,
    median: 40,
    p95: 76,
    stalls: 1,
    calls: 123,
    triangles: 456,
  })
  sample.reset()
  sample.record(16, true, stats)
  sample.record(Infinity, true, stats)
  expect(sample.report()).toEqual({ frames: 0 })
})
test('the fixed window evicts old stalls and reports draw medians from the same frames', () => {
  const sample = frameStats()
  for (let i = 0; i < 801; i++)
    sample.record(i > 550 ? 16.7 : 68, true, { calls: i > 550 ? 240 : 300, triangles: 4000 })
  const stats = sample.report()
  expect(stats.frames).toBe(180)
  expect(stats.stalls).toBe(0)
  expect(stats.p95).toBeCloseTo(16.7)
  expect(stats.calls).toBe(240)
})
test('transfer totals count only resources within the app, without preserving URLs', () => {
  const rows = [
    { name: 'https://example.org/app/assets/doc.js', transferSize: 1024 },
    { name: 'https://example.org/app/data/terrain.json?work=1', transferSize: 512 },
    { name: 'https://example.org/app/assets/free.jpg', transferSize: 0 },
    { name: 'https://example.org/app/sw.js', transferSize: NaN },
    { name: 'https://example.org/app-other/', transferSize: 512 },
    { name: 'https://example.org/x', transferSize: 65536 },
    { name: 'https://somewhere.invalid/app/', transferSize: 65536 },
  ]
  expect(transferBytes(rows, 'https://example.org/app/')).toBe(1536)
})
