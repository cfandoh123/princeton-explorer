import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { chimneys, dormers, gableEnds, gableWall, roof } from '../src/roofs'
import { fabric } from '../src/walls'
import { wallFrame } from '../src/wallFrame'

const campus = JSON.parse(readFileSync(new URL('../public/data/princeton/campus.json', import.meta.url)))

// The highest point of each piece of a pitched building, drawn as the game draws it.
function drawn(source) {
  const o = structuredClone(source)
  let twice = 0
  o.p.forEach(([x, z], i) => {
    const [X, Z] = o.p[(i + 1) % o.p.length]
    twice += x * Z - X * z
  })
  const xs = o.p.map((p) => p[0]), zs = o.p.map((p) => p[1])
  Object.assign(o, { area: Math.abs(twice) / 2, base: 0, skirt: 0, bounds: [Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs)] })
  const f = fabric(o)
  if (!f.pitched) return
  const seen = { roof: -Infinity, gable: -Infinity, dormer: -Infinity, chimney: -Infinity }
  let piece = 'roof'
  const note = (y) => {
    if (!(y <= seen[piece])) seen[piece] = y
  }
  const b = {
    vertex: (x, y) => note(y),
    quad: (...corners) => corners.slice(0, 4).forEach((p) => note(p[1])),
    fan: (points) => points.forEach((p) => note(p[1])),
    box: (x, y, z, w, h) => note(y + h / 2),
  }
  const gables = ['gothic', 'house', 'georgian', 'classical'].includes(f.family) ? gableEnds(o, f.family === 'house' ? 11 : 15) : null
  const slopes = roof(b, o, f, gables)
  o.p.forEach(([x, z], i) => {
    const [X, Z] = o.p[(i + 1) % o.p.length], len = Math.hypot(X - x, Z - z)
    if (!len) return
    const d = wallFrame(b, x, 0, z, (X - x) / len, (Z - z) / len), w = { len, height: f.eave, index: i }
    const rise = (u) => slopes(...d.at(u, 0, -.04).filter((_, axis) => axis !== 1))
    if (gables?.has(i)) {
      piece = 'gable'
      gableWall(f, w, d, rise)
    } else {
      piece = 'dormer'
      dormers(b, f, w, d, slopes)
      piece = 'chimney'
      chimneys(f, w, d)
    }
  })
  return { f, seen }
}

test('no pitched building is drawn far above its measured ridge', () => {
  const high = []
  for (const o of campus.buildings) {
    if (o.shell || o.rim) continue
    const result = drawn(o)
    if (!result) continue
    const { f, seen } = result, most = Math.max(...Object.values(seen))
    if (!(most <= Math.max(f.ridge, o.roof?.[1] ?? o.h) + 7.5)) high.push([o.id, o.name, f.eave, f.ridge, f.cap, f.slope, seen])
  }
  expect(high).toEqual([])
}, 30000)
