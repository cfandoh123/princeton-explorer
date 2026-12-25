import * as T from 'three'
import { painted } from '../roomKit'
import { blackboard, cream, iron, oak, steel, white, windowRow } from './parts'

// A wall chart of the elements: coloured squares in the familiar outline.
function elements() {
  return painted(512, 300, (c) => {
    c.fillStyle = '#f4f1e8'
    c.fillRect(0, 0, 512, 300)
    const tones = ['#e8a23a', '#d9d24a', '#7fb7d9', '#e58f8f', '#9fd39a', '#c9a6dd', '#f0c97a']
    const cell = (column, row, tone) => {
      c.fillStyle = tones[tone]
      c.fillRect(14 + column * 27, 16 + row * 27, 24, 24)
    }
    for (let row = 0; row < 7; row++)
      for (let column = 0; column < 18; column++) {
        if (row === 0 && column > 0 && column < 17) continue
        if (row < 3 && column > 1 && column < 12) continue
        cell(column, row, column < 2 ? 0 : column < 12 ? 1 : column < 17 ? 2 + (column + row) % 3 : 5)
      }
    for (let row = 7.6; row < 9.6; row++) for (let column = 3; column < 17; column++) cell(column, row, 6)
  })
}

// A teaching laboratory: benches either side of the aisle, with glassware,
// optics or computers on them, and fume hoods on one wall.
export function lab(k, o = {}) {
  const { box, drum, w, d, h, random } = k
  const { physics = false, computers = false, hoods = !physics && !computers, biology = false, chart = hoods, top = '#26262b' } = o
  const long = Math.min(3.6, w - 2 - (hoods ? .8 : 0)), column = 1 + long / 2
  const glass = ['#8fc4d8', '#d98f4a', '#9fd39a', '#d9d24a', '#c9a6dd']
  let n = 0
  for (let z = -d + 3.6; z < d - 2.6; z += 2.7) {
    for (const s of [-1, 1]) {
      const x = s * column
      box(x, .45, z, long, .9, .78, physics ? '#3a3f45' : cream)
      box(x, .92, z, long + .06, .05, .86, top)
      k.solid(x, z, long, .78)
      for (let u = -long / 2 + .5; u < long / 2 - .2; u += .95) {
        // A stool on each side of the bench.
        for (const side of [-1, 1]) {
          drum(x + u, .32, z + side * .72, .05, .64, .05, iron)
          drum(x + u, .66, z + side * .72, .34, .05, .34, physics ? '#2a2a2e' : oak, physics ? 'matte' : 'wood')
        }
        if (computers) {
          box(x + u, 1.22, z, .5, .32, .03, '#1c1c20')
          box(x + u, 1.22, z + .017, .46, .28, .004, ['#9fd0ff', '#b6f0c2', '#f4f1e8'][n++ % 3], 'light')
          box(x + u, 1, z, .06, .14, .06, '#1c1c20')
          box(x + u, .96, z + .25, .38, .02, .13, '#2a2a2e')
        } else if (physics) {
          // An optical rail with a lamp, a lens and a screen.
          box(x + u, .97, z, .7, .04, .08, steel, 'metal')
          for (const [a, tint] of [[-.28, '#2a2a2e'], [0, '#8fc4d8'], [.28, '#f3f1ea']]) {
            drum(x + u + a, 1.08, z, .025, .2, .025, steel, 'metal')
            box(x + u + a, 1.24, z, .02, .16, .14, tint, tint === '#8fc4d8' ? 'glass' : 'matte')
          }
          box(x + u, 1.24, z, .54, .008, .008, '#ff4a3a', 'light')
        } else {
          drum(x + u - .2, 1.06, z, .09, .22, .09, glass[n++ % 5])
          k.cone(x + u + .1, 1.05, z + .12, .14, .2, .14, glass[n++ % 5])
          drum(x + u + .1, 1.19, z + .12, .04, .1, .04, '#dcebf2', 'glass')
          if (biology && n % 3 === 0) {
            // A microscope.
            box(x + u + .28, 1, z - .15, .16, .04, .2, '#2a2a2e')
            box(x + u + .28, 1.14, z - .22, .05, .28, .05, '#2a2a2e')
            drum(x + u + .28, 1.22, z - .13, .05, .2, .05, '#d8d8d4', 'metal', 0, .5)
          }
        }
      }
      if (!physics && !computers) {
        // A sink at the aisle end, and a shelf of reagent bottles down the middle.
        box(x - s * (long / 2 - .3), .96, z, .4, .04, .5, steel, 'metal')
        drum(x - s * (long / 2 - .3), 1.12, z - .2, .03, .3, .03, steel, 'metal')
        box(x, 1.32, z, long - .8, .03, .16, top)
        for (let u = -long / 2 + .6; u < long / 2 - .7; u += .13 + random() * .1)
          drum(x + u, 1.42, z, .06, .16, .06, ['#7a4a2a', '#dcebf2', '#3f6b3c', '#e9e2d0'][Math.floor(random() * 4)])
      }
      if (!n || z === -d + 3.6) k.seats.push({ x: x - s * (long / 2 - .5), z: z + .72, y: 1.3, yaw: 0, pitch: -.3 })
    }
  }
  if (hoods) {
    // Fume hoods: a lit cupboard behind a glass sash.
    for (let z = -d + 2.4; z < d - 2.4; z += 1.9) {
      box(w - .45, 1.2, z, .8, 2.4, 1.7, white)
      box(w - .5, 1.6, z, .7, 1, 1.5, '#3a3f45')
      box(w - .86, 1.75, z, .02, .7, 1.5, '#dcebf2', 'glass')
      box(w - .5, 2.08, z, .6, .02, 1.3, '#fbfdff', 'light')
      drum(w - .5, 1.24, z - .3, .1, .26, .1, glass[(n += 1) % 5])
    }
    k.solid(w - .45, 0, .8, d * 2 - 4.4, false)
  }
  blackboard(k, 0, 0, 1.95, Math.min(4, w * 1.2), 1.25)
  if (chart) k.panel(-w + .06, 2.2, d * .1, 2.6, 1.52, elements(), Math.PI / 2)
  windowRow(k, Math.max(2, Math.round(d / 2.2)), 1.5, Math.min(h - 2.2, 1.6), 1.3, {}, -d + 1.5, d - 1.5, hoods ? [-1] : [-1, 1])
  for (let z = -d + 2; z < d; z += 2.7) for (const s of [-1, 1]) box(s * column, h - .02, z, long * .8, .04, .32, '#fbfdff', 'light')
  return { gloss: .14 }
}

// An observatory dome: a telescope on its pier under a slit of sky.
export function dome(k) {
  const { box, drum, w, d, h } = k
  const cut = w * .59, radius = w + .15, spring = h - radius
  // The corners are closed off to make the room eight-sided.
  for (const sx of [-1, 1]) for (const sz of [-1, 1])
    box(sx * (w - cut / 2), spring / 2, sz * (d - cut / 2), cut * Math.SQRT2 + .4, spring, .3, k.wall, 'matte', sx * sz > 0 ? Math.PI / 4 : -Math.PI / 4)
  const shell = new T.Mesh(
    new T.SphereGeometry(radius, 28, 12, 0, Math.PI * 2, 0, Math.PI / 2),
    new T.MeshLambertMaterial({ color: '#cfd3d6', side: T.BackSide }),
  )
  shell.position.y = spring
  k.assembly.add(shell)
  drum(0, spring, 0, radius * 2 - .1, .16, radius * 2 - .1, '#8a8f95')
  // The slit: a strip of sky from the horizon to past the top.
  for (let i = 0; i < 7; i++) {
    const a = (12 + i * 14) * Math.PI / 180, r = radius - .06
    box(0, spring + r * Math.sin(a), -r * Math.cos(a), 1.3, .04, r * .27, '#bfd9ee', 'pane', 0, a - Math.PI / 2)
  }
  // The pier and the telescope on its fork.
  drum(0, .6, 0, .7, 1.2, .7, '#8a8f95')
  drum(0, 1.25, 0, .5, .14, .5, '#3a3f45', 'metal')
  for (const s of [-1, 1]) box(s * .34, 1.75, 0, .08, 1, .2, '#3a3f45', 'metal')
  const tilt = -.9
  drum(0, 2.05, -.12, .46, 1.7, .46, white, 'matte', 0, tilt)
  drum(0, 2.05 + .86 * Math.cos(tilt), -.12 + .86 * Math.sin(tilt), .5, .1, .5, '#1c1c20', 'matte', 0, tilt)
  drum(.3, 2.25, -.2, .09, .7, .09, '#1c1c20', 'matte', 0, tilt)
  drum(0, 1.55, .5, .07, .16, .07, '#1c1c20', 'matte', 0, tilt)
  k.solid(0, 0, .9, .9)
  // A stool, a chart table and a red lamp for dark-adapted eyes.
  drum(.9, .3, .9, .05, .6, .05, iron)
  drum(.9, .62, .9, .34, .05, .34, '#2a2a2e')
  box(-w + 1.3, .45, d - 2.2, 1.1, .9, .6, oak, 'wood')
  box(-w + 1.3, .92, d - 2.2, .7, .01, .46, '#1f2a44')
  k.solid(-w + 1.3, d - 2.2, 1.1, .6)
  box(w - .9, 1.7, d - .9, .16, .1, .16, '#ff5a3a', 'light')
  return {
    blocked: (x, z) => Math.abs(x) + Math.abs(z) > w + d - cut - .5,
    activity: { x: .5, z: .9, radius: 1.6, title: 'Look through the telescope', game: 'telescope' },
  }
}
