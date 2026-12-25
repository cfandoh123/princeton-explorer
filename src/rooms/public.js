import {
  brass, chair, chandelier, darkOak, iron, oak, orange, pendant, picture, roundTable, steel, table, tree, wainscot, window,
  windowRow, white,
} from './parts'

// A dining hall. The Gothic kind has long tables under a timber roof and a
// high table across the far end. The modern kind has round tables and a
// serving counter.
export function diningHall(k, o = {}) {
  const { box, w, d, h } = k
  const { modern = false, stained = false, columns = 2, glass = 0, servery = modern, great = !modern, timber = oak } = o
  if (!modern) {
    wainscot(k, 2.2, timber)
    // Roof trusses: a pair of rafters, a collar and a hammer beam each side.
    const spring = h * .6, crown = h - .3
    const angle = Math.atan2(crown - spring, w), length = Math.hypot(w, crown - spring)
    for (let z = -d + 2.4; z < d - 1; z += 4.2) {
      for (const s of [-1, 1]) {
        box(s * w / 2, (spring + crown) / 2, z, length, .28, .3, darkOak, 'wood', 0, 0, -s * angle)
        box(s * (w - .9), spring - .1, z, 1.8, .26, .3, darkOak, 'wood')
        box(s * (w - 1.7), spring + .9, z, .22, 1.9, .26, darkOak, 'wood')
        box(s * (w - .5), spring - .75, z, 1.3, .2, .24, darkOak, 'wood', 0, 0, s * .8)
      }
      box(0, spring + (crown - spring) * .62, z, w * .8, .24, .26, darkOak, 'wood')
    }
    box(0, crown + .05, 0, .28, .28, d * 2, darkOak, 'wood')
  }
  // The high table on its dais, with the great window behind it.
  const dais = great ? 3.4 : 0
  if (great) {
    box(0, .14, -d + dais / 2, w * 2, .28, dais, '#5a4a3c')
    table(k, 0, -d + 1.7, Math.min(8, w * 1.3), 1, darkOak, Math.PI / 2, 1.04)
    for (let x = -Math.min(3.4, w * .55); x <= Math.min(3.4, w * .55); x += .9) chair(k, x, -d + 1, Math.PI, timber, .28)
    for (const x of [-2.4, -1.2, 0, 1.2, 2.4]) if (Math.abs(x) < w - 1.4)
      window(k, 0, x, 3.2, Math.min(h * .5, h - 4.6) + (x ? 0 : .9), .95, { pointed: true, colours: true })
  }
  // Tables down the hall.
  const from = -d + dais + 2.4, to = d - (servery ? 6.2 : 3)
  if (modern) {
    let i = 0
    for (let z = from; z <= to; z += 3.1)
      for (let x = -w + 2.2; x <= w - 2.2; x += 3.3) {
        if (Math.abs(x) < 1.1) continue
        roundTable(k, x, z, 1.6, '#cdbfa6')
        for (let j = 0; j < 6; j++) {
          const a = j * Math.PI / 3 + .3
          chair(k, x + Math.sin(a) * 1.15, z + Math.cos(a) * 1.15, a, ['#3a3a40', orange, '#5a6b72'][i % 3], 0, 'matte')
        }
        if (i++ === 0) k.seats.push({ x: x + Math.sin(.3) * 1.15, z: z + Math.cos(.3) * 1.15, y: 1.2, yaw: -.3, pitch: -.2 })
      }
  } else {
    const long = Math.max(3, to - from), gap = (w * 2 - 2) / columns
    for (let i = 0; i < columns; i++) {
      const x = -w + 1 + (i + .5) * gap
      // Keep the aisle from the door clear when the count is odd.
      const at = columns % 2 && i === (columns - 1) / 2 ? x + 1.5 : x
      table(k, at, (from + to) / 2, long, .95, darkOak)
      for (const s of [-1, 1]) {
        // Benches run the length of each table.
        box(at + s * .8, .43, (from + to) / 2, .34, .06, long - .3, timber, 'wood')
        for (let v = -long / 2 + .5; v < long / 2; v += 1.9) box(at + s * .8, .21, (from + to) / 2 + v, .3, .42, .07, timber, 'wood')
      }
      k.solid(at, (from + to) / 2, 2.1, long, false)
      for (let v = -long / 2 + 1.2; v < long / 2; v += 2.6) {
        k.drum(at, .84, (from + to) / 2 + v, .07, .1, .07, brass, 'metal')
        k.drum(at, .93, (from + to) / 2 + v, .03, .1, .03, '#fff0c0', 'light')
      }
      k.seats.push({ x: at + .8 * (at > 0 ? -1 : 1), z: to - .8, y: 1.18, yaw: (at > 0 ? 1 : -1) * Math.PI / 2, pitch: -.15 })
    }
  }
  if (servery) {
    // A serving counter along the near end of one wall.
    const z = d - 3.4
    box(w - 1, .46, z, 1, .92, 4.6, white)
    box(w - 1, .95, z, 1.1, .06, 4.7, steel, 'metal')
    box(w - 1.2, 1.3, z, .5, .5, 4.4, '#cfe0e6', 'glass')
    for (let i = 0; i < 5; i++) box(w - .9, 1, z - 1.8 + i * .9, .5, .08, .6, ['#b5532c', '#c9a13a', '#5e8a3a', '#d8c9a0', '#8a3a2a'][i])
    box(w - .2, 2.3, z, .06, .9, 4.4, '#2a2a2e')
    for (let i = 0; i < 4; i++) box(w - .24, 2.3, z - 1.6 + i * 1.08, .02, .7, .9, '#f4efe0', 'light')
    k.solid(w - 1, z, 1.1, 4.7)
  }
  const sides = glass ? [-glass] : [-1, 1]
  const count = Math.max(2, Math.round(d / (modern ? 2.4 : 2.8)))
  windowRow(k, count, modern ? 1 : 2.8, modern ? Math.min(h - 1.7, 2.6) : Math.min(h * .4, 4.2), modern ? 1.6 : 1.2,
    { pointed: !modern, colours: stained }, -d + 1.2, d - 1.2, sides)
  if (glass) {
    // One whole wall of glass looks onto the garden.
    for (let z = -d + 1; z < d - .8; z += 1.8) {
      box(glass * (w - .02), h / 2, z, .05, h - .5, 1.7, '#dcebf0', 'pane')
      box(glass * (w - .06), h / 2, z + .9, .1, h - .4, .08, '#2a2a2e')
    }
  }
  if (!modern) for (const s of [-1, 1]) for (let z = -d + 4.5; z < d - 2; z += 5.6) picture(k, s, z, 1.3, .8, 1, { portrait: true })
  const lamps = Math.max(2, Math.round(d / 3.6))
  for (let i = 0; i < lamps; i++) {
    const z = -d + (i + .5) * 2 * d / lamps
    if (modern) for (const s of [-1, 1]) pendant(k, s * w * .45, h - 1.2, z, 1, '#d8d8d4', '#fff8e6')
    else chandelier(k, 0, Math.min(h * .58, 5.2), z, 1.9, 10)
  }
  return { blocked: great ? (x, z) => z < -d + dais + .3 : undefined }
}

// An atrium: one wall of glass the full height, galleries along the other,
// and whatever a building keeps in its lobby.
export function atrium(k, o = {}) {
  const { box, w, d, h } = k
  const { glass = -1, trees = 2, cafe = true, louvers = false, bridge = false, stair = true, banner = orange, frame = '#3a3f45', desk = true, pod = false } = o
  // The glass wall, in bays between steel mullions.
  for (let z = -d + .1; z < d; z += 2.2) {
    for (let y = .1; y < h - .2; y += 3.1) box(glass * (w - .02), y + 1.5, z + 1.05, .05, 3, 2.1, '#dcebf2', 'pane')
    box(glass * (w - .07), h / 2, z, .12, h, .12, frame, 'metal')
  }
  for (let y = 3.1; y < h; y += 3.1) box(glass * (w - .07), y, 0, .12, .1, d * 2, frame, 'metal')
  if (louvers) {
    // Tall fins stand inside the glass and turn with the sun.
    for (let z = -d + 1.2; z < d - .6; z += 1.5) box(glass * (w - 1), h / 2, z, 1, h - .6, .09, '#d9d6cc', 'matte', .5)
  }
  // Galleries on the solid side, with a glass rail.
  const far = -glass
  const floors = Math.max(0, Math.floor((h - 1) / 3.4) - 1)
  for (let level = 1; level <= floors; level++) {
    const y = level * 3.4
    box(far * (w - 1.1), y, 0, 2.2, .24, d * 2, '#e2ded4')
    box(far * (w - 2.18), y + .62, 0, .04, 1, d * 2, '#dcebf2', 'glass')
    box(far * (w - 2.18), y + 1.14, 0, .07, .05, d * 2, steel, 'metal')
    for (let z = -d + 2; z < d; z += 4) {
      box(far * (w - 2.05), y - 1.7, z, .26, 3.4, .26, '#cfcac0')
      box(far * (w - .04), y + 1.2, z + 1.2, .03, 2, .95, '#6b4a36', 'wood')
    }
  }
  if (floors) for (let z = -d + 2; z < d; z += 4) k.solid(far * (w - 2.05), z, .26, .26, false)
  if (stair && floors) {
    // A straight flight up to the first gallery.
    const steps = 17, run = .29, x = far * (w - 3.2), start = -d + 2.2
    for (let i = 0; i < steps; i++) box(x, (i + .5) * .2, start + i * run, 1.5, .06, run + .02, '#bdb7aa')
    box(x - far * .76, 2.2, start + steps * run / 2, .05, 1, steps * run * 1.15, '#dcebf2', 'glass', 0, -Math.atan2(.2, run))
    box(x, 1.7, start + steps * run / 2, .12, .2, steps * run * 1.2, steel, 'metal', 0, -Math.atan2(.2, run))
    k.solid(x, start + steps * run / 2, 1.5, steps * run)
  }
  if (bridge && floors) {
    box(0, 3.4, d * .1, w * 2, .24, 1.8, '#e2ded4')
    for (const s of [-1, 1]) box(0, 4, d * .1 + s * .88, w * 2, 1, .04, '#dcebf2', 'glass')
  }
  if (pod) {
    // A meeting room built as a free-standing shape on the atrium floor.
    k.oval(far * (w * .1), 1.9, -d * .45, 4.6, 3.8, 5.4, '#b9bfc4', 'metal')
    k.solid(far * (w * .1), -d * .45, 3.6, 4.4)
  }
  for (let i = 0; i < trees; i++) tree(k, glass * (w - 2.4), -d + (i + .5) * 2 * d / trees + 1, Math.min(5.5, h * .5))
  if (cafe) {
    const z0 = d * .35
    for (let i = 0; i < 4; i++) {
      const x = glass * (w * .25) + (i % 2) * 2.2 - 1.1, z = z0 + Math.floor(i / 2) * 2.4 - 1.2
      if (Math.abs(x) < 1.1) continue
      roundTable(k, x, z, .8, '#e6e1d6')
      for (let j = 0; j < 3; j++) {
        const a = j * 2.1 + i
        chair(k, x + Math.sin(a) * .75, z + Math.cos(a) * .75, a, ['#3a3a40', orange][j % 2], 0, 'matte')
      }
      if (!i) k.seats.push({ x, z: z + .75, y: 1.2, yaw: 0, pitch: -.1 })
    }
  }
  if (desk) {
    const x = far * (w - 4.4), z = d - 3.2
    k.rounded(x, .55, z, 2.6, 1.1, .8, '#d8d2c4')
    box(x, 1.12, z, 2.7, .05, .9, '#3a3a40')
    k.solid(x, z, 2.6, .8)
  }
  // Banners hang in the height of the room.
  if (banner) for (const z of [-d * .5, 0, d * .5]) {
    box(far * (w - 2.5), h - 2.6, z, .03, 3.6, 1, banner)
    box(far * (w - 2.52), h - 2.6, z, .03, 1, .7, '#1c1c20')
  }
  for (let z = -d + 2; z < d; z += 3.2) pendant(k, 0, h - 2.2, z, .9, '#d8d8d4', '#fff8e6')
  return { gloss: .16 }
}

// A museum gallery: pictures on the walls and on screens across the floor,
// objects on plinths, a bench to look from.
export function gallery(k, o = {}) {
  const { box, w, d, h, random } = k
  const { partitions = 2, plinths = 4, frame = brass, rail = true, sculpture = true } = o
  for (const s of [-1, 1])
    for (let z = -d + 1.8; z < d - 1.4; z += 2.7) picture(k, s, z, 1.75, 1.1 + random() * .7, .9 + random() * .7, { frame })
  for (let x = -w + 2; x < w - 1; x += 2.9) picture(k, 0, x, 1.8, 1.3 + random(), 1 + random() * .6, { frame })
  // Screens stand across the room with a picture on each face.
  for (let i = 0; i < partitions; i++) {
    const z = -d + (i + 1) * 2 * d / (partitions + 1), x = (i % 2 ? 1 : -1) * w * .42, wide = Math.min(4.2, w * .7)
    box(x, 1.5, z, wide, 3, .3, k.wall)
    for (const s of [-1, 1]) {
      box(x, 1.7, z + s * .17, wide * .5 + .14, 1.34, .05, frame, frame === brass ? 'metal' : 'wood')
      box(x, 1.7, z + s * .2, wide * .5, 1.2, .012, ['#31475e', '#7d3b2e', '#c9a24a', '#4f6b52', '#8c5a7a'][(i * 2 + (s > 0)) % 5])
      box(x + wide * .1, 1.6, z + s * .21, wide * .2, .5, .006, ['#d9cfb8', '#2a2a30', '#c96f3a'][(i + (s > 0)) % 3])
    }
    k.solid(x, z, wide, .3)
  }
  // Plinths, some under glass.
  for (let i = 0; i < plinths; i++) {
    const x = (i % 2 ? -1 : 1) * w * (.25 + .2 * ((i >> 1) % 2)), z = -d + 2.2 + (i + .5) * (2 * d - 4.4) / plinths
    if (Math.abs(x) < 1.2) continue
    box(x, .5, z, .7, 1, .7, '#f0ede6')
    k.solid(x, z, .7, .7)
    if (!sculpture) continue
    if (i % 3 === 0) {
      // A vase.
      k.cone(x, 1.25, z, .3, .5, .3, '#3f6f8f')
      k.drum(x, 1.55, z, .16, .12, .16, '#3f6f8f')
      box(x, 1.45, z, .68, .9, .68, '#dcebf2', 'glass')
    } else if (i % 3 === 1) {
      // A bronze figure reduced to three masses.
      k.oval(x, 1.25, z, .3, .5, .26, '#5a4630', 'metal')
      k.oval(x, 1.62, z, .2, .22, .2, '#5a4630', 'metal')
    } else {
      k.rounded(x, 1.3, z, .4, .6, .3, '#d8d2c4', 'matte', .6, .2)
      box(x, 1.45, z, .68, .9, .68, '#dcebf2', 'glass')
    }
  }
  // Benches down the middle of the widest clear run.
  for (const z of [-d * .25, d * .45]) {
    box(w * .05, .42, z, .55, .08, 1.7, darkOak, 'wood')
    for (const v of [-.7, .7]) box(w * .05, .2, z + v, .5, .4, .08, iron)
    k.solid(w * .05, z, .55, 1.7)
    k.seats.push({ x: w * .05 + .1, z, y: 1.15, yaw: Math.PI / 2, pitch: 0 })
  }
  if (rail) {
    // Spot lamps on a track pick out the pictures.
    for (const s of [-1, 1]) {
      box(s * (w - 1.5), h - .1, 0, .06, .05, d * 2 - 1, '#2a2a2e')
      for (let z = -d + 1.8; z < d - 1; z += 2.7) {
        k.drum(s * (w - 1.5), h - .24, z, .1, .2, .1, '#2a2a2e')
        k.drum(s * (w - 1.5), h - .35, z, .08, .02, .08, '#fff3d6', 'light')
      }
    }
  }
  return { gloss: .18 }
}

// A place to eat or shop: a counter, things on shelves, a few tables.
export function cafe(k, o = {}) {
  const { box, w, d, h, random } = k
  const { store = false, bar = false, counters = 1, tables = !store, panel, booth = false } = o
  if (panel) wainscot(k, 1.3, panel)
  const goods = ['#c0392b', '#e7a500', '#2f7a5a', '#2c4fa3', '#e77500', '#f3f1ea', '#7a3d8f', '#3fa0b8']
  // The counter across the far end, with the menu over it.
  const long = Math.min(w * 2 - 2.4, 9)
  box(0, .5, -d + 1.9, long, 1, .75, bar ? darkOak : '#e9e4d8', bar ? 'wood' : 'matte')
  box(0, 1.03, -d + 1.9, long + .1, .06, .85, bar ? '#2a1c16' : '#3a3a40', bar ? 'wood' : 'matte')
  k.solid(0, -d + 1.9, long, .75)
  if (bar) {
    // Bottles on a lit shelf, and stools along the front.
    for (let row = 0; row < 3; row++) {
      box(0, 1.5 + row * .5, -d + .22, long - .6, .04, .3, darkOak, 'wood')
      for (let x = -long / 2 + .5; x < long / 2 - .4; x += .16 + random() * .12)
        k.drum(x, 1.66 + row * .5, -d + .22, .07, .26 + random() * .08, .07, ['#3f6b3c', '#8a5a2a', '#c9b98a', '#2a3a5a', '#7a2a2a'][Math.floor(random() * 5)], 'glass')
    }
    box(0, 2.2, -d + .08, long - .4, 1.7, .03, '#fff0c8', 'light')
    for (let x = -long / 2 + .6; x < long / 2; x += .85) {
      k.drum(x, .38, -d + 2.75, .06, .76, .06, iron)
      k.drum(x, .78, -d + 2.75, .36, .07, .36, '#5b2c24')
      if (Math.abs(x) > 1) k.solid(x, -d + 2.75, .3, .3, false)
    }
    k.seats.push({ x: long / 2 - .6, z: -d + 2.75, y: 1.3, yaw: 0, pitch: -.1 })
  } else {
    box(-long * .25, 1.35, -d + 1.9, long * .4, .6, .6, '#dcebf2', 'glass')
    for (let i = 0; i < 6; i++) k.drum(-long * .4 + i * long * .06, 1.12, -d + 1.9, .2, .08, .2, goods[i % goods.length])
    box(long * .3, 1.3, -d + 1.85, .5, .5, .45, '#8a8f95', 'metal')
    box(long * .1, 1.2, -d + 1.9, .34, .3, .3, '#2a2a2e')
    for (let i = 0; i < Math.max(2, counters * 2); i++) {
      const x = -long / 2 + (i + .5) * long / Math.max(2, counters * 2)
      box(x, 2.5, -d + .08, long / Math.max(2, counters * 2) - .3, .9, .04, '#26262b')
      for (let row = 0; row < 4; row++) box(x, 2.8 - row * .2, -d + .11, long / Math.max(2, counters * 2) - .7 - (row % 2) * .4, .05, .01, '#f1ead8', 'light')
    }
  }
  if (store) {
    // Shelves down the room, coolers along one wall, and the till by the door.
    for (const x of [-w * .42, w * .12]) {
      const run = d * 2 - 7.4, z = .4
      box(x, .8, z, .7, 1.6, run, '#d8d8d4')
      for (let row = 0; row < 4; row++)
        for (let v = -run / 2 + .15; v < run / 2 - .15; v += .22 + random() * .12)
          for (const s of [-1, 1]) box(x + s * .37, .3 + row * .38, z + v, .05, .26, .18, goods[Math.floor(random() * goods.length)])
      k.solid(x, z, .7, run)
    }
    for (let z = -d + 3.6; z < d - 3; z += 1.05) {
      box(w - .4, 1.1, z, .7, 2.2, 1, '#e9e9e6')
      box(w - .76, 1.15, z, .03, 1.9, .9, '#dcebf2', 'glass')
      box(w - .1, 1.15, z, .02, 1.9, .9, '#f2fbff', 'light')
      for (let row = 0; row < 4; row++) for (let v = -.36; v < .4; v += .14)
        k.drum(w - .45, .42 + row * .46, z + v, .09, .3, .09, goods[Math.floor(random() * goods.length)])
    }
    k.solid(w - .4, .3, .7, d * 2 - 6.6, false)
    box(-w + 1.2, .5, d - 2.4, 1.6, 1, .7, '#e9e4d8')
    box(-w + 1.2, 1.12, d - 2.4, .4, .26, .36, '#2a2a2e')
    k.solid(-w + 1.2, d - 2.4, 1.6, .7)
  }
  if (tables) {
    let i = 0
    for (let z = -d + 4.6; z < d - 2.4; z += 2.5)
      for (const s of [-1, 1]) {
        const x = s * Math.max(1.9, w * .5)
        if (booth) {
          // A booth: two high-backed benches and a table between.
          box(x, .76, z, 1.2, .05, .7, darkOak, 'wood')
          box(x, .37, z, .1, .74, .1, iron)
          for (const v of [-1, 1]) {
            box(x, .44, z + v * .62, 1.2, .1, .42, '#5b2c24')
            box(x, .9, z + v * .84, 1.2, 1, .08, '#5b2c24')
          }
          k.solid(x, z, 1.2, 1.9)
          if (!i) k.seats.push({ x: x - s * .3, z: z + .62, y: 1.15, yaw: 0, pitch: -.1 })
        } else {
          roundTable(k, x, z, .85, bar ? darkOak : '#e6e1d6')
          for (let j = 0; j < 3; j++) {
            const a = j * 2.1 + i
            chair(k, x + Math.sin(a) * .78, z + Math.cos(a) * .78, a, bar ? oak : ['#3a3a40', orange][j % 2], 0, bar ? 'wood' : 'matte')
          }
          if (!i) k.seats.push({ x, z: z + .78, y: 1.2, yaw: 0, pitch: -.1 })
        }
        i++
      }
  }
  if (!store) windowRow(k, Math.max(2, Math.round(d / 2.4)), 1.1, Math.min(h - 1.8, 2.2), 1.4, {}, -d + 3, d - 1, [-1])
  if (store) for (let z = -d + 1.5; z < d; z += 2.2) for (const x of [-w * .5, 0, w * .5]) box(x, h - .02, z, 1.2, .04, .3, '#fbfdff', 'light')
  else for (let z = -d + 3; z < d - 1; z += 2.6) pendant(k, 0, h - 1, z, .6, bar ? brass : '#3a3a40')
  return store ? { gloss: .2 } : {}
}
