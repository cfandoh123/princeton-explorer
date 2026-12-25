import {
  blackboard, brass, chandelier, darkOak, hallSeat, iron, limestone, oak, pendant, stone, wainscot, window, windowRow,
} from './parts'

// Tiers of seats rising toward the door, in two blocks either side of a
// centre aisle. Returns the height of the floor at a distance z.
function rake(k, { first, count, pitch = .95, step = .17, fabric = '#7a2a2a', tier = '#6f675c', aisle = .85, margin = 1.05, wooden = false }) {
  const { box, w, d } = k
  const rise = (z) => step * Math.max(0, Math.min(count, Math.floor((z - first) / pitch) + 1))
  const columns = Math.max(1, Math.floor((w - margin - aisle) / .6))
  for (let i = 0; i < count; i++) {
    const z = first + (i + .5) * pitch, y = step * (i + 1)
    box(0, y / 2, z, w * 2, y, pitch + .001, tier)
    for (const s of [-1, 1]) {
      for (let j = 0; j < columns; j++) {
        const x = s * (aisle + .3 + j * .6)
        if (wooden) {
          // A plain oak seat with a writing arm, as in an old lecture room.
          box(x, y + .44, z + .08, .5, .05, .42, oak, 'wood')
          box(x, y + .74, z + .3, .5, .5, .05, oak, 'wood')
          box(x, y + .22, z + .08, .06, .44, .36, darkOak, 'wood')
          box(x + s * .2, y + .7, z - .12, .16, .03, .3, darkOak, 'wood')
        } else hallSeat(k, x, z + .1, y, fabric)
        if (j === 0) k.seats.push({ x, z: z + .1, y: y + 1.2, yaw: Math.atan2(-x, z + d), pitch: -.1 })
      }
      k.solid(s * (aisle + columns * .3), z + .1, columns * .6, .5, false)
      box(s * (aisle - .16), y + .012, z - pitch / 2 + .04, .5, .02, .04, '#efcd91', 'light')
    }
  }
  const rest = d - first - count * pitch
  box(0, step * count / 2, d - rest / 2, w * 2, step * count, rest, tier)
  return rise
}

// A gallery of seats over the back rows.
function gallery(k, base, color = oak, fabric = '#7a2a2a') {
  const { box, w, d, h } = k
  const deep = Math.min(4.6, d * .45), y = base + 2.55
  if (y + 1.5 > h) return
  box(0, y, d - deep / 2, w * 2, .24, deep, k.wall)
  box(0, y + .55, d - deep, w * 2, .86, .12, color, 'wood')
  box(0, y + 1, d - deep, w * 2, .06, .2, brass, 'metal')
  for (const x of [-w + .5, 0, w - .5]) if (Math.abs(x) > 1) box(x, y / 2, d - deep + .2, .26, y, .26, color, 'wood')
  for (let row = 0; row < 2; row++)
    for (let x = -w + 1; x <= w - 1; x += .62) hallSeat(k, x, d - deep + 1 + row * 1.1, y + .12 + row * .3, fabric)
}

function ceilingLights(k, rows = 3) {
  const { box, w, d, h } = k
  for (let i = 0; i < rows; i++)
    for (const s of [-1, 1]) box(s * w * .45, h - .015, -d + (i + .5) * 2 * d / rows, Math.min(2.4, w * .5), .03, .34, '#fff3d6', 'light')
}

// A lecture hall: boards or a screen on the far wall, a lectern, and seats
// that climb to the door.
export function lectureHall(k, o = {}) {
  const { box, w, d, h } = k
  const { fabric = '#7a2a2a', boards = 'black', balcony = false, panel, gothic = false, windows = 0, bench = false, wooden = false, tier } = o
  const first = -d + (o.stage ?? 3.7), pitch = wooden ? .9 : .95
  const count = Math.max(3, Math.floor((d - 2.3 - first) / pitch))
  const step = Math.max(.1, Math.min(.19, (h - 3) / count))
  const rise = rake(k, { first, count, pitch, step, fabric, tier, wooden })
  if (boards === 'screen') {
    const wide = Math.min(6, w * 1.25), tall = Math.min(3.2, h - 2.2)
    box(0, 1.25 + tall / 2, -d + .05, wide + .16, tall + .16, .05, '#1e1e22')
    box(0, 1.25 + tall / 2, -d + .08, wide, tall, .02, '#f1f1ec')
    blackboard(k, 0, -wide / 2 - 1.4, 1.75, 1.8, 1.15, '#f3f3ef')
  } else {
    const each = Math.min(2.7, (w * 2 - 1.6) / 3)
    for (const i of [-1, 0, 1]) blackboard(k, 0, i * (each + .1), 1.95, each, 1.3)
    // A second tier of boards slides up behind the first in a tall hall.
    if (h > 5.4) for (const i of [-1, 0, 1]) blackboard(k, 0, i * (each + .1), 3.4, each, 1.3)
  }
  // Lectern.
  box(-w * .5, .56, -d + 1.9, .62, 1.12, .5, darkOak, 'wood')
  box(-w * .5, 1.14, -d + 1.9, .7, .05, .56, oak, 'wood', 0, .2)
  k.solid(-w * .5, -d + 1.9, .62, .5)
  if (bench) {
    // A demonstration bench with a sink and a few pieces of apparatus.
    const wide = Math.min(4.2, w)
    box(.8, .45, -d + 2, wide, .9, .82, '#d9d2c2')
    box(.8, .92, -d + 2, wide + .08, .05, .9, '#24242a')
    box(.8 + wide * .32, .98, -d + 2, .34, .08, .3, '#9ba1a6', 'metal')
    k.drum(.8 - wide * .3, 1.12, -d + 2, .1, .34, .1, '#8fc4d8', 'glass')
    k.cone(.8 - wide * .1, 1.08, -d + 2.05, .16, .26, .16, '#d98f4a', 'glass')
    box(.8 + wide * .05, 1.2, -d + 1.9, .05, .5, .05, iron)
    k.solid(.8, -d + 2, wide, .82)
  }
  if (panel) wainscot(k, 1.5, panel)
  if (windows && h > 5) windowRow(k, windows, 2.6, h - 3.6, 1.2, { pointed: gothic })
  if (o.chandeliers) for (let i = 0; i < o.chandeliers; i++) chandelier(k, 0, h - 1.5, -d + (i + .5) * 2 * d / o.chandeliers, 1.5)
  else ceilingLights(k, Math.max(2, Math.round(d / 3)))
  if (balcony) gallery(k, step * count, panel || oak, fabric)
  return { rise: (z) => rise(z) }
}

// A theatre: a stage behind a proscenium at the far end, or a cinema screen.
export function theatre(k, o = {}) {
  const { box, w, d, h } = k
  const { fabric = '#8c2035', curtain = '#7b1c26', screen = false, balcony = false, trim = k.wall, stage = 5, piano = false, mosaic = false, studio = false } = o
  const top = 1.05, pier = Math.max(.9, w * .13), head = Math.min(h - 1, top + 5.6)
  const front = -d + stage
  box(0, top / 2, -d + stage / 2, w * 2, top, stage, '#3a2a20', 'wood')
  box(0, top + .012, -d + stage / 2, w * 2 - .1, .024, stage - .1, studio ? '#2a2a2e' : '#9a6b42', studio ? 'matte' : 'wood')
  for (const s of [-1, 1]) box(s * (w - pier / 2), h / 2, front - .2, pier, h, .5, trim)
  box(0, (head + h) / 2, front - .2, w * 2, h - head, .5, trim)
  if (!screen && curtain) {
    const dark = '#5d141d'
    for (const s of [-1, 1])
      for (let i = 0; i < 5; i++) box(s * (w - pier - .16 - i * .3), (top + head) / 2, front - .62, .3, head - top, .12, i % 2 ? curtain : dark)
    box(0, head - .42, front - .55, (w - pier) * 2, .84, .14, curtain)
    for (let x = -w + pier + .5; x < w - pier; x += 1.1) box(x, top + .07, front - .12, .22, .1, .14, '#ffe7b0', 'light')
  }
  // The back of the stage.
  const back = screen ? '#f2f2ec' : mosaic ? '#b08a3c' : studio ? '#1d1d22' : '#2a3144'
  box(0, (top + head) / 2, -d + .1, w * 2 - .5, head - top, .06, back)
  if (mosaic) {
    // A gilded mosaic wall behind the players, shown as bands of small tiles.
    for (let i = 0; i < 46; i++) {
      const x = (k.random() - .5) * (w * 2 - 2), y = top + .6 + k.random() * (head - top - 1.2)
      box(x, y, -d + .14, .5 + k.random() * .8, .3 + k.random() * .5, .02, ['#c9a548', '#9b7a2e', '#d9c27a', '#5f7f8c', '#8a5a3a'][i % 5])
    }
  }
  if (piano) {
    // A grand piano, lid raised.
    const x = -w * .2, z = -d + stage * .55
    k.rounded(x, top + .92, z, 1.5, .3, 2.1, '#141416')
    box(x, top + 1.5, z + .1, 1.4, .04, 1.9, '#141416', 'matte', 0, 0, .5)
    for (const [u, v] of [[-.6, .8], [.6, .8], [0, -.85]]) k.drum(x + u, top + .4, z + v, .08, .8, .08, '#141416')
    box(x, top + .5, z + 1.45, .8, .08, .34, '#141416')
  }
  if (studio) {
    // A dance floor: mirrors and a barre along the back wall.
    box(0, top + 1.3, -d + .16, w * 2 - 1.2, 2.2, .02, '#c5d2d8', 'metal')
    box(0, top + 1.02, -d + .32, w * 2 - 1.6, .05, .05, oak, 'wood')
  }
  const first = front + 1.9, pitch = .95
  const count = Math.max(3, Math.floor((d - 2.3 - first) / pitch))
  const step = Math.max(.1, Math.min(.2, (h - 3.2) / count))
  const rise = rake(k, { first, count, pitch, step, fabric, tier: o.tier ?? '#5b5048' })
  if (balcony) gallery(k, step * count, o.rail ?? brass, fabric)
  if (o.chandeliers) for (let i = 0; i < o.chandeliers; i++) chandelier(k, 0, h - 1.6, first + (i + .5) * (d - first) / o.chandeliers, 2, 10)
  else for (let i = 0; i < 3; i++) for (const s of [-1, 1]) pendant(k, s * w * .5, h - 1.1, first + (i + .5) * (d - first) / 3, .6)
  return { rise: (z) => rise(z), blocked: (x, z) => z < front + .35 }
}

// A Gothic nave: stone piers and arches, stained glass, pews either side of
// the aisle and a raised chancel at the far end.
export function chapel(k, o = {}) {
  const { box, drum, w, d, h } = k
  const { color = stone, bay = 5.2 } = o
  const half = w - 2.3, spring = h * .52, crown = h - .35
  const deep = Math.min(9, d * .3), chancel = -d + deep, raised = .45
  const angle = Math.atan2(crown - spring, half), length = Math.hypot(half, crown - spring) + .3
  const bays = Math.max(3, Math.round((2 * d) / bay))
  for (let i = 0; i <= bays; i++) {
    const z = -d + i * 2 * d / bays
    if (i > 0 && i < bays) {
      for (const s of [-1, 1]) {
        drum(s * half, spring / 2, z, .85, spring, .85, color)
        drum(s * half, .25, z, 1.1, .5, 1.1, limestone)
        drum(s * half, spring - .15, z, 1.05, .3, 1.05, limestone)
        k.solid(s * half, z, .85, .85)
        // The arch across the nave, and a lower one over the side aisle.
        box(s * half / 2, (spring + crown) / 2, z, length, .34, .5, color, 'matte', 0, 0, -s * angle)
        box(s * (half + (w - half) / 2), spring - .9, z, w - half, .4, .5, color)
      }
    }
    if (i < bays) {
      const mid = z + d / bays
      for (const s of [-1, 1]) window(k, s, mid, 2.4, h * .4, Math.min(2, bay * .4), { pointed: true, colours: true })
    }
  }
  box(0, crown + .1, 0, .3, .3, d * 2, color)
  // The great window over the altar.
  for (const x of [-3, -1.5, 0, 1.5, 3]) if (Math.abs(x) < w - 1.5)
    window(k, 0, x, raised + 3.2, h * .42 + (x ? 0 : 1), 1.05, { pointed: true, colours: true })
  // Chancel: three steps, the table, the pulpit and stalls for the choir.
  for (let i = 0; i < 3; i++) box(0, (i + .5) * raised / 3, chancel + .9 - i * .3 - .15, w * 2, raised / 3, .3, limestone)
  box(0, raised / 2, (chancel - d) / 2, w * 2, raised, deep, limestone)
  box(0, raised + .5, -d + 1.6, 2.6, 1, .95, '#efe9dc')
  box(0, raised + 1.02, -d + 1.6, 2.8, .05, 1.1, '#f6f1e4')
  for (const s of [-1, 1]) {
    drum(s * .9, raised + 1.3, -d + 1.6, .06, .5, .06, brass, 'metal')
    drum(s * .9, raised + 1.6, -d + 1.6, .035, .12, .035, '#fff0c0', 'light')
  }
  k.solid(0, -d + 1.6, 2.6, .95)
  drum(-half + 1.4, raised + .75, chancel + 1.8, 1.3, 1.5, 1.3, darkOak, 'wood')
  drum(-half + 1.4, raised + 1.55, chancel + 1.8, 1.45, .1, 1.45, oak, 'wood')
  k.solid(-half + 1.4, chancel + 1.8, 1.3, 1.3)
  for (const s of [-1, 1]) {
    const x = s * (half - .7)
    for (let row = 0; row < 2; row++) {
      box(x - s * row * .9, raised + .3 + row * .1, (chancel - d) / 2 + .6, .5, .6 + row * .2, deep - 4.4, darkOak, 'wood')
      box(x - s * (row * .9 - .28), raised + .85 + row * .1, (chancel - d) / 2 + .6, .07, 1 + row * .2, deep - 4.4, oak, 'wood')
    }
    k.solid(x - s * .45, (chancel - d) / 2 + .6, 1.5, deep - 4.4, false)
    // Organ pipes stand against the chancel walls.
    for (let i = 0; i < 9; i++) drum(s * (w - .35), raised + 2.4 + (i % 5) * .32, -d + 1 + i * .34, .2, 3.2 + (i % 5) * .64, .2, '#c9c2ad', 'metal')
  }
  // Pews.
  const long = half - 1.75
  for (let z = chancel + 2.2; z < d - 3.6; z += 1.08) {
    for (const s of [-1, 1]) {
      const x = s * (.95 + long / 2)
      box(x, .43, z, long, .06, .42, oak, 'wood')
      box(x, .68, z + .24, long, .7, .06, oak, 'wood')
      for (const end of [-1, 1]) box(x + end * long / 2, .5, z + .04, .07, 1, .56, darkOak, 'wood')
      k.solid(x, z + .05, long, .5, false)
      k.seats.push({ x: s * 1.25, z, y: 1.2, yaw: Math.atan2(-s * 1.25, z + d), pitch: .12 })
    }
  }
  for (let i = 0; i < bays; i += 2) chandelier(k, 0, spring + .4, -d + (i + .5) * 2 * d / bays, 1.7)
  return {
    rise: (z) => (z < chancel ? raised : z < chancel + .9 ? raised * Math.ceil((chancel + .9 - z) / .3) / 3 : 0),
    paint(c) {
      c.fillStyle = '#7a1f2a'
      c.fillRect(-.72, chancel + .9, 1.44, d - chancel)
    },
  }
}

// A debating chamber: benches face each other across the floor, the chair
// sits at the far end, and portraits hang above the panelling.
export function chamber(k, o = {}) {
  const { box, w, d, h } = k
  const { timber = oak, tiers = 2, portraits = true, cloth = '#1f3d2e' } = o
  wainscot(k, 2.1, timber)
  const from = -d + 3.4, to = d - 2.6, long = to - from
  for (const s of [-1, 1]) {
    for (let i = 0; i < tiers; i++) {
      // The row nearest the wall stands highest.
      const x = s * (w - .75 - i * 1.05), up = (tiers - 1 - i) * .22
      box(x, up / 2, (from + to) / 2, 1.05, Math.max(.02, up), long, '#5a4a3c')
      box(x, up + .45, (from + to) / 2, .5, .08, long, cloth)
      box(x + s * .27, up + .78, (from + to) / 2, .08, .7, long, timber, 'wood')
      box(x - s * .3, up + .24, (from + to) / 2, .06, .46, long, timber, 'wood')
    }
    k.solid(s * (w - .25 - tiers * .525), (from + to) / 2, tiers * 1.05, long, false)
    // Sit on the front edge of the front bench, within reach of the floor.
    const edge = s * (w - 1 - (tiers - 1) * 1.05)
    for (let z = from + 1; z < to; z += 2.4) k.seats.push({ x: edge, z, y: 1.22, yaw: -s * Math.PI / 2, pitch: 0 })
    if (portraits) for (let z = from + .6; z < to; z += 3) {
      const tall = Math.min(1.9, h - 3.2)
      if (tall > .8) pictureOn(k, s, z, 2.5 + tall / 2, tall * .78, tall)
    }
  }
  // The chair, on a dais under the largest portrait.
  box(0, .11, -d + 1.5, 4.4, .22, 2.4, '#5a4a3c')
  box(0, .62, -d + 2.1, 2.3, .8, .75, timber, 'wood')
  box(0, 1.04, -d + 2.1, 2.5, .05, .9, darkOak, 'wood')
  box(0, .9, -d + .9, .8, 1.4, .7, cloth)
  box(0, 1.75, -d + .62, .9, .5, .1, timber, 'wood')
  k.solid(0, -d + 1.5, 2.6, 2.1)
  if (portraits) pictureOn(k, 0, 0, Math.min(h - 1.4, 3.6), 1.5, 2.1)
  // A table for the clerks in the middle of the floor.
  box(0, .76, -d + 5.2, 1.3, .06, 2.2, darkOak, 'wood')
  for (const [u, v] of [[-.5, -.9], [.5, -.9], [-.5, .9], [.5, .9]]) box(u, .37, -d + 5.2 + v, .09, .74, .09, darkOak, 'wood')
  k.solid(0, -d + 5.2, 1.3, 2.2)
  if (o.windows) windowRow(k, o.windows, 2.9, h - 4.2, 1.2, {}, from, to)
  const lamps = Math.max(1, Math.round(d / 4))
  for (let i = 0; i < lamps; i++) chandelier(k, 0, h - 1.7, -d + (i + .5) * 2 * d / lamps, 1.7)
  // Beams divide the ceiling into coffers.
  for (let z = -d + 2; z < d; z += 2.6) box(0, h - .12, z, w * 2, .24, .26, timber, 'wood')
  for (const x of [-w * .5, 0, w * .5]) box(x, h - .12, 0, .26, .24, d * 2, timber, 'wood')
  return {
    paint(c) {
      c.fillStyle = '#3c2a2a'
      c.fillRect(-1.6, from - .6, 3.2, long + 1.2)
      c.fillStyle = '#6a2f2f'
      c.fillRect(-1.45, from - .45, 2.9, long + .9)
    },
  }
}

// A portrait in a gilt frame. Kept here so the chamber reads as one piece.
function pictureOn(k, side, at, y, wide, tall) {
  const { box, w, d, random } = k
  const place = (up, out, sx, sy, sz, tint, finish) =>
    side ? box(side * (w - out), y + up, at, sz, sy, sx, tint, finish) : box(at, y + up, -d + out, sx, sy, sz, tint, finish)
  place(0, .08, wide + .2, tall + .2, .07, brass, 'metal')
  place(0, .12, wide, tall, .012, ['#2b2622', '#33302c', '#2a2f38'][Math.floor(random() * 3)])
  place(tall * .16, .13, wide * .3, tall * .2, .006, ['#c9a184', '#b98b6c', '#d4b196', '#8d6248'][Math.floor(random() * 4)])
  place(-tall * .2, .13, wide * .6, tall * .44, .006, ['#16161a', '#231a1a', '#1a2230', '#3a1f1f'][Math.floor(random() * 4)])
}
