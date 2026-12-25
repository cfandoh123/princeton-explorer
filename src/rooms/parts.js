// Furniture and fittings shared by the rooms. Every piece is drawn with
// the room kit's batched shapes, in the room's own metres: x across,
// z from the far wall (negative) to the door (positive), y up.
export const oak = '#8a5a3a', darkOak = '#55372a', walnut = '#3d2a22', stone = '#cdc4b2', limestone = '#dbd4c4',
  iron = '#26262b', brass = '#b3924f', cream = '#ece4d2', orange = '#e77500', black = '#1c1c20', slate = '#3a4046',
  plaster = '#e6dfd2', green = '#2f5a45', leather = '#5b2c24', steel = '#9ba1a6', white = '#f3f1ea'

const glassTones = ['#dfeaf2', '#d2e3ee', '#e6eef2']
const stained = ['#2c4fa3', '#a3273a', '#d9a531', '#2f7a58', '#6a3d8f', '#3f86c4', '#c45a2a']

// A window in a side wall (side -1 west, 1 east) or, with side 0, in the
// far wall at x. pointed gives it a Gothic head, colours makes the glass
// stained. The stone frame stands a little proud of the wall.
export function window(k, side, at, sill, tall, wide, { pointed = false, colours = false, frame = limestone } = {}) {
  const { box, w, d } = k
  const tone = (i) => (colours ? stained[(Math.round(at * 7) + i * 3 + 70) % stained.length] : glassTones[(Math.round(at) + i + 30) % 3])
  const lights = colours ? Math.max(2, Math.round(wide / .55)) : 1
  for (let i = 0; i < lights; i++) {
    const offset = (i + .5) / lights * wide - wide / 2, span = wide / lights - (colours ? .05 : 0)
    if (side) box(side * (w - .02), sill + tall / 2, at + offset, .05, tall, span, tone(i), 'pane')
    else box(at + offset, sill + tall / 2, -d + .02, span, tall, .05, tone(i), 'pane')
  }
  if (pointed) {
    const s = wide * .7071
    // Set a little behind the lights below, so only the point shows above them.
    if (side) box(side * (w - .012), sill + tall, at, .05, s, s, tone(1), 'pane', 0, Math.PI / 4)
    else box(at, sill + tall, -d + .012, s, s, .05, tone(1), 'pane', 0, 0, Math.PI / 4)
  }
  // Sill and jambs.
  if (side) {
    box(side * (w - .06), sill - .06, at, .14, .12, wide + .24, frame)
    for (const end of [-1, 1]) box(side * (w - .05), sill + tall / 2, at + end * (wide / 2 + .06), .1, tall, .12, frame)
  } else {
    box(at, sill - .06, -d + .06, wide + .24, .12, .14, frame)
    for (const end of [-1, 1]) box(at + end * (wide / 2 + .06), sill + tall / 2, -d + .05, .12, tall, .1, frame)
  }
}

// Windows evenly along both side walls between two distances.
export function windowRow(k, count, sill, tall, wide, options = {}, from = -k.d + 1.5, to = k.d - 1.5, sides = [-1, 1]) {
  for (const side of sides)
    for (let i = 0; i < count; i++) window(k, side, from + (i + .5) * (to - from) / count, sill, tall, wide, options)
}

// A chair facing -z when yaw is 0. base lifts it onto a tier.
export function chair(k, x, z, yaw = 0, color = oak, base = 0, finish = 'wood') {
  const f = k.fixture(x, z, yaw)
  f.box(0, base + .45, 0, .44, .05, .43, color, finish)
  f.box(0, base + .74, .2, .44, .46, .045, color, finish)
  for (const side of [-1, 1]) f.box(side * .19, base + .215, 0, .04, .43, .4, color, finish)
}

// An upholstered seat fixed to the floor of a hall, with a folding-seat look.
export function hallSeat(k, x, z, base, fabric, frame = black) {
  k.box(x, base + .25, z, .1, .5, .28, frame)
  k.box(x, base + .45, z, .52, .12, .45, fabric)
  k.rounded(x, base + .72, z + .2, .54, .58, .1, fabric, 'matte', 0, .11)
}

// A table on two trestles, long along z unless turned.
export function table(k, x, z, long, wide = .95, color = oak, yaw = 0, top = .76) {
  const f = k.fixture(x, z, yaw)
  f.box(0, top - .03, 0, wide, .06, long, color, 'wood')
  for (const end of [-1, 1]) f.box(0, (top - .06) / 2, end * (long / 2 - .35), wide * .7, top - .06, .08, color, 'wood')
  f.box(0, .22, 0, .08, .08, long - .7, color, 'wood')
  f.solid(0, 0, wide, long)
}

// A round table on one leg.
export function roundTable(k, x, z, across = 1.1, color = oak, top = .75) {
  k.drum(x, top - .02, z, across, .04, across, color, 'wood')
  k.drum(x, top / 2, z, .1, top, .1, iron)
  k.drum(x, .02, z, across * .5, .04, across * .5, iron)
  k.solid(x, z, across * .8, across * .8)
}

// A reading lamp with a green glass shade, as on a library table.
export function readingLamp(k, x, z, top = .76, shade = '#2f7a5a') {
  k.drum(x, top + .02, z, .16, .03, .16, brass, 'metal')
  k.drum(x, top + .2, z, .03, .36, .03, brass, 'metal')
  k.box(x, top + .4, z, .42, .1, .17, shade)
  k.box(x, top + .345, z, .36, .012, .12, '#fff3c4', 'light')
}

// A lamp hung from the ceiling on a rod: a ring of light at a height.
export function pendant(k, x, y, z, across = .7, color = iron, glow = '#ffe9b8') {
  k.drum(x, (y + k.h) / 2 + .1, z, .03, k.h - y - .2, .03, color)
  k.drum(x, y + .1, z, across, .06, across, color)
  k.drum(x, y + .05, z, across * .82, .05, across * .82, glow, 'light')
}

// A chandelier: an iron ring with a candle lamp at each of its points.
export function chandelier(k, x, y, z, across = 1.6, lamps = 8) {
  k.drum(x, (y + k.h) / 2 + .2, z, .04, k.h - y - .4, .04, iron)
  k.drum(x, y, z, across, .07, across, iron)
  k.drum(x, y, z, across - .16, .09, across - .16, '#17171a')
  for (let i = 0; i < lamps; i++) {
    const a = (i / lamps) * 2 * Math.PI
    k.drum(x + Math.cos(a) * across / 2, y + .13, z + Math.sin(a) * across / 2, .07, .2, .07, '#fff0c2', 'light')
  }
}

// A bookcase against a side wall (side -1 west, 1 east) or, with side 0,
// against the far wall. The spines are bunches of books in a few bindings.
const bindings = ['#6b2d2a', '#2d4a3a', '#283a5c', '#7a5a2c', '#3c2c26', '#8a7b5c', '#4a2c4c', '#1f3d4a']
export function bookcase(k, side, at, wide, tall, color = darkOak, base = 0) {
  const { box, w, d, random } = k
  const deep = .36, shelves = Math.max(2, Math.round(tall / .4))
  const place = (along, y, out, sx, sy, sz, tint, finish) =>
    side ? box(side * (w - out), base + y, at + along, sz, sy, sx, tint, finish) : box(at + along, base + y, -d + out, sx, sy, sz, tint, finish)
  place(0, tall / 2, deep / 2, wide, tall, deep, color, 'wood')
  for (let row = 0; row < shelves; row++) {
    const y = (row + .5) * tall / shelves
    place(0, y, deep + .005, wide - .1, tall / shelves - .07, .02, '#241a15')
    for (let u = -wide / 2 + .1; u < wide / 2 - .12; ) {
      const span = .12 + random() * .22
      place(u + span / 2, y - .03 + random() * .02, deep + .02, span - .015, tall / shelves - .12 - random() * .06, .03, bindings[Math.floor(random() * bindings.length)])
      u += span
    }
  }
  if (side) k.solid(side * (w - deep / 2), at, deep, wide, false)
  else k.solid(at, -d + deep / 2, wide, deep, false)
}

// Oak panelling to a height along the side walls and the far wall.
export function wainscot(k, tall = 1.5, color = oak, cap = darkOak) {
  const { box, w, d } = k
  for (const side of [-1, 1]) {
    box(side * (w - .025), tall / 2, 0, .05, tall, d * 2, color, 'wood')
    box(side * (w - .04), tall + .03, 0, .09, .06, d * 2, cap, 'wood')
  }
  box(0, tall / 2, -d + .025, w * 2, tall, .05, color, 'wood')
  box(0, tall + .03, -d + .04, w * 2, .06, .09, cap, 'wood')
}

// A framed picture flat on a side wall or the far wall: a field of colour
// with a band or two across it, so that no real painting is copied.
const fields = ['#31475e', '#7d3b2e', '#c9a24a', '#4f6b52', '#2a2a30', '#b9b2a2', '#8c5a7a', '#c96f3a', '#3f7f8a', '#d9cfb8']
export function picture(k, side, at, y, wide, tall, { frame = brass, portrait = false } = {}) {
  const { box, w, d, random } = k
  const place = (along, up, out, sx, sy, sz, tint, finish) =>
    side ? box(side * (w - out), y + up, at + along, sz, sy, sx, tint, finish) : box(at + along, y + up, -d + out, sx, sy, sz, tint, finish)
  place(0, 0, .04, wide + .14, tall + .14, .06, frame, frame === brass ? 'metal' : 'wood')
  const ground = portrait ? ['#2b2622', '#33302c', '#3a2e28'][Math.floor(random() * 3)] : fields[Math.floor(random() * fields.length)]
  place(0, 0, .075, wide, tall, .012, ground)
  if (portrait) {
    // A figure reduced to a pale oval over a dark coat.
    place(0, tall * .14, .083, wide * .3, tall * .24, .006, ['#c9a184', '#b98b6c', '#d4b196'][Math.floor(random() * 3)])
    place(0, -tall * .22, .083, wide * .62, tall * .46, .006, ['#16161a', '#231a1a', '#1a2230'][Math.floor(random() * 3)])
  } else {
    const count = 1 + Math.floor(random() * 3)
    for (let i = 0; i < count; i++)
      place((random() - .5) * wide * .4, (random() - .5) * tall * .5, .083, wide * (.3 + random() * .6), tall * (.12 + random() * .3), .006,
        fields[Math.floor(random() * fields.length)])
  }
}

// A sofa facing -z when yaw is 0.
export function sofa(k, x, z, yaw = 0, wide = 1.9, color = leather) {
  const f = k.fixture(x, z, yaw)
  f.rounded(0, .3, 0, wide, .36, .85, color)
  f.rounded(0, .62, .34, wide, .5, .2, color)
  for (const side of [-1, 1]) f.rounded(side * (wide / 2 - .1), .48, 0, .2, .34, .85, color)
  f.solid(0, 0, wide, .85)
}
export function armchair(k, x, z, yaw = 0, color = leather) {
  sofa(k, x, z, yaw, .9, color)
}

// A blackboard on a side wall or the far wall, with a chalk rail and a
// few lines of writing.
export function blackboard(k, side, at, y, wide, tall = 1.2, color = '#22302b') {
  const { box, w, d, random } = k
  const place = (along, up, out, sx, sy, sz, tint, finish) =>
    side ? box(side * (w - out), y + up, at + along, sz, sy, sx, tint, finish) : box(at + along, y + up, -d + out, sx, sy, sz, tint, finish)
  place(0, 0, .05, wide + .12, tall + .12, .05, darkOak, 'wood')
  place(0, 0, .08, wide, tall, .012, color)
  place(0, -tall / 2 - .05, .1, wide, .03, .09, darkOak, 'wood')
  for (let row = 0; row < 4; row++)
    for (let u = -wide / 2 + .2; u < wide / 2 - .5; ) {
      const span = .2 + random() * .7
      if (random() < .75) place(u + span / 2, tall * .34 - row * tall * .21, .088, span, .018, .004, '#e8e6dc')
      u += span + .12
    }
}

// A potted tree for an atrium.
export function tree(k, x, z, tall = 3.2) {
  k.drum(x, .3, z, .8, .6, .8, '#8b8479')
  k.drum(x, .6 + (tall - 1.4) / 2, z, .09, tall - 1.4, .09, '#5b4634')
  for (const [dx, dy, dz, s] of [[0, 0, 0, 1.5], [.4, .35, .2, 1.1], [-.35, .25, -.3, 1.15], [.1, .7, -.2, .9]])
    k.oval(x + dx, tall - .7 + dy, z + dz, s, s * .85, s, ['#3f6b3c', '#4c7a44', '#35603a'][Math.round(Math.abs(dx * 5)) % 3])
  k.solid(x, z, .8, .8)
}
