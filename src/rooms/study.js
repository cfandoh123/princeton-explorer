import {
  armchair, blackboard, bookcase, brass, chair, chandelier, cream, darkOak, iron, leather, limestone, oak, orange, pendant,
  picture, readingLamp, roundTable, sofa, stone, table, wainscot, window, windowRow,
} from './parts'

// A fireplace in the far wall, or in a side wall with side -1 or 1.
function fireplace(k, side = 0, at = 0, color = stone) {
  const { box, w, d } = k
  const place = (along, y, out, sx, sy, sz, tint, finish) =>
    side ? box(side * (w - out), y, at + along, sz, sy, sx, tint, finish) : box(at + along, y, -d + out, sx, sy, sz, tint, finish)
  place(0, .75, .2, 2.1, 1.5, .4, color)
  place(0, 1.56, .25, 2.4, .12, .5, limestone)
  place(0, .55, .41, 1.1, .9, .02, '#161211')
  place(0, .2, .42, .7, .16, .02, '#ff9a3c', 'light')
  place(0, 2.6, .12, 1.6, 1.9, .24, color)
  if (side) k.solid(side * (w - .2), at, .4, 2.1, false)
  else k.solid(at, -d + .2, 2.1, .4, false)
}

// A reading room: tables under lamps, shelves round the walls. An octagon
// cuts the corners off, as in a rotunda. A modern room trades oak for white.
export function readingRoom(k, o = {}) {
  const { box, w, d, h } = k
  const { gothic = false, modern = false, octagon = 0, tiers = 1, lamps = !modern, dome = false, windows = 4, fire = false } = o
  const timber = modern ? '#d8d2c4' : oak, seat = modern ? ['#e77500', '#2f6f8f', '#7a9a3a', '#3a3a40'] : [darkOak]
  // Tables across the room, either side of the aisle.
  const long = Math.min(3.4, w - 2.2), column = .95 + long / 2
  const from = -d + (octagon ? octagon * .6 + 2 : 3), to = d - (octagon ? octagon * .6 + 2.4 : 3.2)
  let n = 0
  for (let z = from; z <= to; z += 2.9) {
    for (const s of [-1, 1]) {
      const x = s * column
      table(k, x, z, long, 1.05, timber, Math.PI / 2)
      if (lamps) for (const u of [-long / 4, long / 4]) readingLamp(k, x + u, z)
      for (let u = -long / 2 + .45; u < long / 2 - .2; u += .8)
        for (const side of [-1, 1]) chair(k, x + u, z + side * .78, side < 0 ? Math.PI : 0, seat[n++ % seat.length], 0, modern ? 'matte' : 'wood')
      k.seats.push({ x: s * (column - long / 2 + .45), z: z + .78, y: 1.2, yaw: 0, pitch: -.3 })
    }
  }
  // Shelves on the walls, with windows between them.
  const sill = tiers > 1 ? 3.1 : 2.5
  const count = Math.max(2, windows)
  const span = 2 * d - (octagon ? 2 * octagon : 0) - 2
  for (let i = 0; i < count; i++) {
    const z = -span / 2 + (i + .5) * span / count
    for (const s of [-1, 1]) {
      if (h - sill > 1.6) window(k, s, z, sill, Math.min(h - sill - .9, 3.4), 1.25, { pointed: gothic, colours: o.stained })
      bookcase(k, s, z, span / count - .5, sill - .35, modern ? '#cfc8ba' : darkOak)
    }
  }
  if (!octagon) for (const x of [-w * .5, w * .5]) bookcase(k, 0, x, w * .7, Math.min(h - 1.2, 3.4), modern ? '#cfc8ba' : darkOak)
  if (tiers > 1 && h > 6.4) {
    // A railed gallery of more shelves runs above the first tier.
    for (const s of [-1, 1]) {
      box(s * (w - .55), 3.05, 0, 1.1, .12, span, timber, 'wood')
      box(s * (w - 1.08), 3.6, 0, .05, .05, span, brass, 'metal')
      for (let z = -span / 2; z <= span / 2; z += 1.2) box(s * (w - 1.08), 3.35, z, .04, .5, .04, iron)
    }
  }
  if (octagon) {
    // Four slanted walls of shelves make the square an octagon.
    const run = octagon * Math.SQRT2 + .4
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const x = sx * (w - octagon / 2), z = sz * (d - octagon / 2), yaw = sx * sz > 0 ? Math.PI / 4 : -Math.PI / 4
      box(x, h / 2, z, run, h, .3, k.wall, 'matte', yaw)
      box(x - sx * .18, 1.5, z - sz * .18, run - .5, 3, .34, darkOak, 'wood', yaw)
      for (let row = 0; row < 7; row++) box(x - sx * .31, .25 + row * .42, z - sz * .31, run - .7, .3, .03,
        ['#6b2d2a', '#2d4a3a', '#283a5c', '#7a5a2c', '#3c2c26'][row % 5], 'matte', yaw)
    }
  }
  if (dome) {
    // A skylight of coloured glass in the middle of the ceiling.
    const across = Math.min(w, d) * 1.1
    k.drum(0, h - .03, 0, across, .05, across, '#e9d9a0', 'pane')
    k.drum(0, h - .06, 0, across * .62, .05, across * .62, '#c9772f', 'pane')
    k.drum(0, h - .09, 0, across * .3, .05, across * .3, '#3f6fa8', 'pane')
    for (let i = 0; i < 8; i++) {
      const a = i * Math.PI / 4
      box(Math.cos(a) * across * .25, h - .1, Math.sin(a) * across * .25, across * .5, .06, .07, iron, 'matte', -a)
    }
  }
  if (fire) fireplace(k, 0, 0)
  const hang = Math.max(2, Math.round(d / 3.5))
  for (let i = 0; i < hang; i++) {
    const z = -d + (i + .5) * 2 * d / hang
    if (modern) for (const s of [-1, 1]) pendant(k, s * column, h - 1.2, z, .9, '#d8d8d4', '#fff8e6')
    else if (!(dome && Math.abs(z) < 3)) chandelier(k, 0, Math.min(h - 1.3, 4.6), z, 1.5)
  }
  return {
    blocked: octagon ? (x, z) => Math.abs(x) + Math.abs(z) > w + d - octagon - .6 : undefined,
    paint(c) {
      if (modern) return
      c.fillStyle = '#5a2a2a'
      c.fillRect(-.8, -d + 1.2, 1.6, 2 * d - 2.4)
    },
  }
}

// A precept room: one table, a dozen chairs, a blackboard and a window.
export function precept(k, o = {}) {
  const { box, w, d, h } = k
  const { gothic = true, panel = oak, fire = false, round = false, shelves = true } = o
  wainscot(k, 1.35, panel)
  const z0 = -.4
  if (round) {
    roundTable(k, 0, z0, 2.4, darkOak)
    for (let i = 0; i < 8; i++) {
      const a = i * Math.PI / 4 + .39
      chair(k, Math.sin(a) * 1.75, z0 + Math.cos(a) * 1.75, a, panel)
    }
    k.seats.push({ x: Math.sin(.39) * 1.75, z: z0 + Math.cos(.39) * 1.75, y: 1.2, yaw: -.39, pitch: -.2 })
  } else {
    const long = Math.min(5.4, d * 2 - 5.2)
    table(k, 0, z0, long, 1.35, darkOak)
    for (let v = -long / 2 + .5; v < long / 2 - .2; v += .85)
      for (const s of [-1, 1]) chair(k, s * 1.02, z0 + v, s * Math.PI / 2, panel)
    chair(k, 0, z0 - long / 2 - .5, Math.PI, panel)
    k.seats.push({ x: 1.02, z: z0 + long / 2 - .5, y: 1.2, yaw: 0, pitch: -.15 })
  }
  blackboard(k, 0, 0, 1.95, Math.min(3.4, w * 1.3), 1.25)
  const sides = o.sides ?? [-1]
  windowRow(k, Math.max(1, Math.round(d / 1.9)), 1.55, Math.min(h - 2.3, 1.8), 1.05, { pointed: gothic }, -d + 1, d - 1, sides)
  const other = sides.includes(1) ? null : 1
  if (other) {
    if (fire) fireplace(k, other, -.5, o.stone)
    if (shelves) bookcase(k, other, fire ? d - 2.2 : 0, fire ? 2 : Math.min(4, d), 2.1, darkOak)
    picture(k, other, fire ? -.5 : -d + 1.6, fire ? 2.75 : 2.3, .9, 1.1, { portrait: true })
  }
  pendant(k, 0, h - .9, z0 - 1.2, .8)
  pendant(k, 0, h - .9, z0 + 1.2, .8)
  return {}
}

// A common room: sofas round a hearth, with whatever the room is known for.
export function lounge(k, o = {}) {
  const { box, w, d, h } = k
  const { boards = false, tea = false, piano = false, fire = true, gothic = false, billiards = false, modern = false, music = false } = o
  const seat = modern ? '#3d5a6c' : leather, timber = modern ? '#cdbfa6' : oak
  if (!modern) wainscot(k, 1.2, timber)
  if (fire) fireplace(k, 0, 0, o.stone)
  // Seats face each other in front of the hearth.
  if (!music) {
    const z = -d + 3.2
    sofa(k, 0, z + 1.9, 0, 2.2, seat)
    sofa(k, -2.2, z + .4, -Math.PI / 2, 1.9, seat)
    sofa(k, 2.2, z + .4, Math.PI / 2, 1.9, seat)
    box(0, .4, z + .5, 1.3, .08, .7, darkOak, 'wood')
    for (const [u, v] of [[-.55, -.25], [.55, -.25], [-.55, .25], [.55, .25]]) box(u, .18, z + .5 + v, .06, .36, .06, darkOak, 'wood')
    k.solid(0, z + .5, 1.3, .7)
    k.seats.push({ x: -.5, z: z + 1.9, y: 1.05, yaw: 0, pitch: -.05 })
  }
  if (boards) {
    // Blackboards along one wall, covered in someone's working.
    for (let z = -d + 2; z < d - 2.4; z += 2.6) blackboard(k, 1, z, 1.85, 2.3, 1.25)
  } else if (!modern) for (let z = -d + 2; z < d - 2; z += 3) picture(k, 1, z, 2.2, 1, 1.25, { portrait: true })
  else for (let z = -d + 2; z < d - 2; z += 3) picture(k, 1, z, 1.9, 1.5, 1.1, { frame: '#2a2a2e' })
  windowRow(k, Math.max(2, Math.round(d / 2.2)), 1.2, Math.min(h - 1.9, 2.2), 1.2, { pointed: gothic }, -d + 1, d - 1, [-1])
  if (tea) {
    // The afternoon tea table: an urn, cups and a plate of biscuits.
    const x = w - 1, z = d - 2.6
    table(k, x, z, 2, .8, darkOak)
    k.drum(x, 1.02, z - .5, .3, .5, .3, '#b9bcc0', 'metal')
    k.cone(x, 1.33, z - .5, .2, .12, .2, '#8c8f93', 'metal')
    for (let i = 0; i < 6; i++) k.drum(x - .15 + (i % 2) * .3, .82, z + .05 + Math.floor(i / 2) * .22, .09, .08, .09, cream)
    k.drum(x, .79, z + .8, .34, .03, .34, '#e9e2d0')
    for (let i = 0; i < 5; i++) k.drum(x - .08 + (i % 3) * .08, .82, z + .76 + (i % 2) * .08, .07, .02, .07, '#b98a4a')
  }
  if (piano || music) {
    const x = music ? 0 : -w + 1.9, z = music ? -d + 2.6 : d - 3
    k.rounded(x, .92, z, 1.5, .3, 2.1, '#141416')
    box(x, 1.5, z + .1, 1.4, .04, 1.9, '#141416', 'matte', 0, 0, .5)
    for (const [u, v] of [[-.6, .8], [.6, .8], [0, -.85]]) k.drum(x + u, .4, z + v, .08, .8, .08, '#141416')
    box(x, .5, z + 1.5, .8, .08, .34, '#141416')
    k.solid(x, z + .2, 1.6, 2.8)
    k.drum(x, .24, z + 2, .34, .48, .34, '#141416')
    k.seats.push({ x, z: z + 2, y: 1.15, yaw: 0, pitch: -.2 })
  }
  if (music) {
    // Chairs and stands set out for a quartet.
    for (let i = 0; i < 4; i++) {
      const a = (i - 1.5) * .5, x = Math.sin(a) * 2.6, z = 1.2 - Math.cos(a) * 1.2 + .6
      chair(k, x, z, Math.atan2(x, z + d - 2.6), '#2a2a2e', 0, 'matte')
      k.drum(x - Math.sin(a) * .7, .6, z - .6, .03, 1.2, .03, iron)
      box(x - Math.sin(a) * .7, 1.2, z - .6, .45, .32, .03, iron, 'matte', a, -.3)
    }
    for (const s of [-1, 1]) for (let z = -d + 1.5; z < d - 1; z += 2) box(s * (w - .06), 2, z, .08, 2.4, 1.2, '#8a6a4a', 'wood')
  }
  if (billiards) {
    // A billiard table under its own long lamp.
    const z = d - 4.2
    box(0, .78, z, 1.6, .14, 2.9, '#2f6b45')
    box(0, .82, z, 1.76, .1, 3.06, darkOak, 'wood')
    box(0, .84, z, 1.5, .08, 2.8, '#2f6b45')
    for (const [u, v] of [[-.7, -1.3], [.7, -1.3], [-.7, 1.3], [.7, 1.3]]) box(u, .36, z + v, .14, .72, .14, darkOak, 'wood')
    for (const [u, v, tint] of [[.1, .4, '#f3f1ea'], [-.2, -.5, '#c0392b'], [.3, -.8, '#e7a500'], [-.1, -.9, '#1c1c20']]) k.oval(u, .91, z + v, .057, .057, .057, tint)
    box(0, 1.9, z, .5, .12, 1.9, '#2f5a45')
    box(0, 1.83, z, .4, .02, 1.7, '#fff2c8', 'light')
    k.solid(0, z, 1.76, 3.06)
  }
  if (!music) {
    armchair(k, -w + 1.3, d - 2.2, -Math.PI / 2 - .4, seat)
    if (!tea) armchair(k, w - 1.3, d - 2.2, Math.PI / 2 + .4, seat)
    bookcase(k, -1, d - 4.2, 1.8, 1.15, darkOak)
  }
  if (modern) for (const z of [-d * .4, d * .4]) pendant(k, 0, h - 1, z, 1, '#d8d8d4', '#fff8e6')
  else chandelier(k, 0, Math.min(h - 1, 3.4), 0, 1.4)
  return {
    paint(c) {
      if (music) return
      // A rug before the hearth.
      c.fillStyle = modern ? '#6f7f86' : '#6a2a2a'
      c.fillRect(-2.4, -d + 2.2, 4.8, 3.8)
      c.fillStyle = modern ? '#8a999f' : '#a8763a'
      c.fillRect(-2.1, -d + 2.5, 4.2, 3.2)
      c.fillStyle = modern ? '#6f7f86' : '#6a2a2a'
      c.fillRect(-1.8, -d + 2.8, 3.6, 2.6)
    },
  }
}

// A student's room: a bed, a desk under the window, and not much floor.
export function dorm(k, o = {}) {
  const { box, w, d, h } = k
  const { beds = 1, gothic = true, fire = false, modern = false } = o
  const timber = modern ? '#c9b38f' : oak
  // The window is in the far wall, over the desk.
  window(k, 0, 0, 1.1, Math.min(1.7, h - 1.9), 1.5, { pointed: gothic })
  box(0, .74, -d + .5, 1.5, .05, .7, timber, 'wood')
  for (const s of [-1, 1]) box(s * .7, .36, -d + .5, .05, .72, .66, timber, 'wood')
  k.solid(0, -d + .5, 1.5, .7)
  chair(k, 0, -d + 1.25, 0, timber)
  readingLamp(k, -.5, -d + .45, .76, modern ? '#2a2a2e' : '#2f7a5a')
  box(.3, .79, -d + .5, .34, .03, .24, '#2a2a30')
  box(.3, .92, -d + .37, .34, .24, .02, '#3a3f4a')
  k.seats.push({ x: 0, z: -d + 1.25, y: 1.18, yaw: 0, pitch: -.05 })
  for (let i = 0; i < beds; i++) {
    const s = i ? 1 : -1, x = s * (w - .55), z = -d + 2.3 + (beds === 1 ? .2 : 0)
    box(x, .28, z, .95, .2, 2.05, timber, 'wood')
    k.rounded(x, .48, z, .92, .22, 2, '#e9e4d8')
    k.rounded(x, .5, z + .35, .96, .22, 1.3, i ? '#3a3a40' : orange)
    k.rounded(x, .64, z - .78, .6, .14, .38, '#f6f3ea')
    box(x, .55, z - 1.04, .95, .9, .06, timber, 'wood')
    k.solid(x, z, .95, 2.05)
    // A pennant over the bed.
    box(s * (w - .03), 1.85, z, .02, .32, .9, i ? '#1c1c20' : orange)
    box(s * (w - .035), 1.85, z - .1, .02, .1, .5, i ? orange : '#1c1c20')
  }
  const free = beds === 1 ? 1 : 0
  if (free) {
    if (fire) fireplace(k, 1, -d + 2.4)
    else bookcase(k, 1, -d + 2.2, 1.5, 1.9, timber)
  }
  // A wardrobe by the door, and a shelf of books over it.
  box(-w + .34, 1, d - 1.5, .6, 2, 1.1, timber, 'wood')
  k.solid(-w + .34, d - 1.5, .6, 1.1)
  bookcase(k, 1, d - 1.7, 1.3, 1.5, timber)
  picture(k, -1, d - 3.2 < -d + 3.6 ? d - 2.7 : d - 3.2, 1.9, .7, .9, { frame: '#2a2a2e' })
  if (modern) box(0, h - .02, 0, 1.2, .04, .34, '#fff6dc', 'light')
  else pendant(k, 0, h - .7, 0, .5)
  return {
    paint(c) {
      c.fillStyle = modern ? '#56646b' : '#5e2b2b'
      c.fillRect(-w + 1.15, -d + 1.9, 2 * w - 2.3, 2 * d - 4.4)
      c.fillStyle = modern ? '#6f7f86' : '#8a5a34'
      c.fillRect(-w + 1.35, -d + 2.1, 2 * w - 2.7, 2 * d - 4.8)
    },
  }
}
