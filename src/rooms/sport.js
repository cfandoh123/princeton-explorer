import { darkOak, iron, orange, steel, white } from './parts'

// Bleachers against a side wall: rows of benches stepping up from the floor.
function stands(k, side, from, to, rows = 5, seat = orange) {
  const { box, w } = k
  const long = to - from, mid = (from + to) / 2
  for (let i = 0; i < rows; i++) {
    const x = side * (w - (rows - i) * .8 + .4), y = (i + 1) * .36
    box(x, y / 2, mid, .8, y, long, '#5e5a55')
    box(x, y + .05, mid, .42, .07, long - .2, i % 2 ? '#1c1c20' : seat)
  }
  k.solid(side * (w - rows * .4), mid, rows * .8, long, false)
  k.seats.push({ x: side * (w - rows * .8 + .3), z: mid, y: 1.5, yaw: -side * Math.PI / 2, pitch: -.12 })
}

// Roof trusses across a hall: a bottom chord, a top chord and web bars.
function trusses(k, color = '#8a8f95', every = 5) {
  const { box, w, d, h } = k
  for (let z = -d + every / 2; z < d; z += every) {
    box(0, h - 1.5, z, w * 2, .14, .14, color, 'metal')
    box(0, h - .3, z, w * 2, .14, .14, color, 'metal')
    for (let x = -w + 1; x < w; x += 2) box(x, h - .9, z, .08, 1.5, .08, color, 'metal', 0, 0, x % 4 ? .6 : -.6)
  }
}

function banners(k, colors = [orange, '#1c1c20']) {
  const { box, w, d, h } = k
  for (let x = -w + 2, i = 0; x < w - 1.5; x += 2.4, i++) {
    box(x, h - 3, -d + .06, 1.5, 2.2, .03, colors[i % colors.length])
    box(x, h - 2.6, -d + .08, 1.1, .16, .01, colors[(i + 1) % colors.length])
    box(x, h - 3.1, -d + .08, .8, .5, .01, '#f3f1ea')
  }
}

function hoop(k, z, facing) {
  const { box, drum } = k
  // facing is the direction the basket hangs out from its board: 1 or -1.
  // The board hangs from the roof, so no post stands in the way of someone
  // who comes in through the door behind it.
  const top = k.h - .6
  for (const s of [-1, 1]) box(s * .62, (4 + top) / 2, z - facing * .14, .07, top - 4, .07, steel, 'metal')
  box(0, 4.03, z - facing * .14, 1.4, .07, .07, steel, 'metal')
  box(0, 3.5, z - facing * .08, .08, 1, .1, steel, 'metal')
  box(0, 3.5, z, 1.83, 1.07, .04, '#eef4f6', 'glass')
  box(0, 3.5, z + facing * .025, 1.83, .05, .01, white)
  box(0, 3.28, z + facing * .03, .59, .45, .01, orange)
  box(0, 3.28, z + facing * .035, .5, .36, .012, '#eef4f6')
  drum(0, 3.05, z + facing * .39, .5, .03, .5, '#e0521a', 'metal')
  drum(0, 2.85, z + facing * .39, .4, .36, .4, '#f3f1ea', 'glass')
}

// A basketball court with stands down both sides.
export function court(k, o = {}) {
  const { box, w, d, h } = k
  const { rows = 5, wood = '#c18c50', line = '#f6f1e6', key = orange, flags = true, courts = 1 } = o
  const half = Math.min(14, d - 2.4), across = Math.min(7.6, w - (rows ? rows * .8 + 1.2 : 1))
  hoop(k, -half + 1.2, 1)
  hoop(k, half - 1.2, -1)
  if (rows) for (const s of [-1, 1]) stands(k, s, -half, half, rows, s > 0 ? orange : '#3a3a40')
  if (flags) banners(k)
  trusses(k)
  // A scoreboard hangs over the centre circle.
  box(0, h - 2.5, 0, 2.6, 1.3, 2.6, '#1c1c20')
  for (const s of [-1, 1]) {
    box(s * 1.31, h - 2.3, 0, .02, .5, 1.6, '#ff9a2a', 'light')
    box(0, h - 2.3, s * 1.31, 1.6, .5, .02, '#ff9a2a', 'light')
  }
  for (let z = -d + 3; z < d; z += 5) for (const x of [-w * .5, w * .5]) box(x, h - 1.7, z, 1.6, .1, .8, '#fbfdff', 'light')
  return {
    gloss: .3,
    paint(c) {
      c.fillStyle = wood
      c.fillRect(-across, -half, across * 2, half * 2)
      // Board joints run the length of the floor.
      c.fillStyle = '#3a240f18'
      for (let x = -across; x < across; x += .09) c.fillRect(x, -half, .008, half * 2)
      c.strokeStyle = line
      c.lineWidth = .06
      c.strokeRect(-across, -half, across * 2, half * 2)
      c.beginPath()
      c.moveTo(-across, 0)
      c.lineTo(across, 0)
      c.stroke()
      c.beginPath()
      c.arc(0, 0, 1.8, 0, 7)
      c.stroke()
      for (const s of [-1, 1]) {
        c.fillStyle = key
        c.fillRect(-1.8, s * half - (s > 0 ? 5.8 : 0), 3.6, 5.8)
        c.strokeRect(-1.8, s * half - (s > 0 ? 5.8 : 0), 3.6, 5.8)
        c.beginPath()
        c.arc(0, s * (half - 5.8), 1.8, 0, 7)
        c.stroke()
        c.beginPath()
        c.arc(0, s * (half - 1.6), Math.min(6.3, across - .5), s > 0 ? Math.PI : 0, s > 0 ? 2 * Math.PI : Math.PI)
        c.stroke()
      }
      if (courts > 1) {
        c.strokeStyle = '#2f5a8a'
        c.lineWidth = .05
        for (const z of [-half / 2, half / 2]) c.strokeRect(-across + .4, z - half / 2 + .5, across * 2 - .8, half - 1)
      }
    },
    // The free-throw line of the far basket.
    activity: { x: 0, z: -half + 5.8, radius: 1.5, title: 'Shoot free throws', game: 'hoops', yaw: 0, pitch: .12 },
  }
}

// A hockey rink: boards and glass round the ice, a goal at each end.
export function rink(k, o = {}) {
  const { box, w, d, h } = k
  const { rows = 4, roof = darkOak } = o
  const half = d - 2, across = w - (rows * .8 + 1.4)
  const mid = -(rows * .8) / 2
  // Boards on all four sides, with a gap by the door.
  for (const s of [-1, 1]) {
    box(mid + s * across, .55, 0, .12, 1.1, half * 2, white)
    box(mid + s * across, .1, 0, .14, .2, half * 2, '#e7c400')
    box(mid + s * across, 1.7, 0, .03, 1.2, half * 2, '#dcebf2', 'glass')
    k.solid(mid + s * across, 0, .12, half * 2, false)
  }
  box(mid, .55, -half, across * 2, 1.1, .12, white)
  box(mid, 1.7, -half, across * 2, 1.2, .03, '#dcebf2', 'glass')
  k.solid(mid, -half, across * 2, .12, false)
  // The gate onto the ice faces the door.
  for (const [from, to] of [[mid - across, -1.3], [1.3, mid + across]]) {
    box((from + to) / 2, .55, half, to - from, 1.1, .12, white)
    k.solid((from + to) / 2, half, to - from, .12, false)
  }
  // Goals.
  for (const s of [-1, 1]) {
    const z = s * (half - 3.4)
    for (const u of [-.92, .92]) k.drum(mid + u, .61, z, .06, 1.22, .06, '#c0392b')
    box(mid, 1.22, z, 1.9, .06, .06, '#c0392b')
    box(mid, .6, z + s * .5, 1.8, 1.15, .03, white, 'glass')
    k.solid(mid, z + s * .3, 1.9, .7, false)
  }
  stands(k, 1, -half + 1, half - 1, rows)
  // Arched timber ribs carry the roof.
  for (let z = -d + 2.5; z < d; z += 4.4) {
    for (const s of [-1, 1]) {
      box(s * w * .72, h * .62, z, w * .7, .3, .34, roof, 'wood', 0, 0, -s * .62)
      box(s * w * .28, h - .55, z, w * .62, .3, .34, roof, 'wood', 0, 0, -s * .16)
    }
  }
  banners(k)
  for (let z = -d + 3; z < d; z += 4.4) for (const x of [-w * .4, w * .3]) box(x, h - 2, z, 1.4, .1, .7, '#fbfdff', 'light')
  return {
    gloss: .42,
    paint(c) {
      c.fillStyle = '#eaf3f8'
      c.fillRect(mid - across, -half, across * 2, half * 2)
      c.fillStyle = '#c0392b'
      c.fillRect(mid - across, -.15, across * 2, .3)
      for (const s of [-1, 1]) {
        c.fillRect(mid - across, s * (half - 3.4) - .03, across * 2, .06)
        c.fillStyle = '#2c4fa3'
        c.fillRect(mid - across, s * half * .3 - .15, across * 2, .3)
        c.fillStyle = '#c0392b'
      }
      c.strokeStyle = '#2c4fa3'
      c.lineWidth = .06
      c.beginPath()
      c.arc(mid, 0, 4.5, 0, 7)
      c.stroke()
      c.strokeStyle = '#c0392b'
      for (const sz of [-1, 1]) for (const sx of [-1, 1]) {
        c.beginPath()
        c.arc(mid + sx * across * .55, sz * (half - 7), Math.min(4.5, across * .4), 0, 7)
        c.stroke()
      }
    },
  }
}

// A swimming pool: the deck is raised round a tank of water.
export function pool(k, o = {}) {
  const { box, w, d, h } = k
  const { lanes = 8, rows = 4, boards = true } = o
  const deck = .32, across = Math.min(lanes * 1.25, w - (rows * .8 + 2.6)), half = d - 3.4
  const mid = -(rows * .8) / 2
  const tile = '#d9e4e6'
  // The deck in four pieces round the water.
  box(mid, deck / 2, -(half + d) / 2, w * 2, deck, d - half, tile)
  box(mid, deck / 2, (half + d) / 2, w * 2, deck, d - half, tile)
  for (const s of [-1, 1]) {
    const edge = s > 0 ? w : -w, wide = Math.abs(edge - (mid + s * across))
    box(mid + s * (across + wide / 2), deck / 2, 0, wide, deck, half * 2, tile)
  }
  box(mid, deck - .14, 0, across * 2, .04, half * 2, '#2f93bf', 'metal')
  box(mid, .02, 0, across * 2, .04, half * 2, '#1d6f96')
  // Lane ropes and starting blocks.
  for (let i = 0; i <= lanes; i++) {
    const x = mid - across + i * 2 * across / lanes
    if (i > 0 && i < lanes) for (let z = -half + .5; z < half; z += 1) k.drum(x, deck - .1, z, .1, .9, .1, (Math.round(z) & 1) ? orange : white, 'matte', 0, Math.PI / 2)
    if (i < lanes) {
      const at = x + across / lanes
      box(at, deck + .3, half + .45, .55, .6, .6, '#eef2f3')
      box(at, deck + .62, half + .42, .6, .06, .7, '#2c4fa3', 'matte', 0, .16)
      k.solid(at, half + .45, .55, .6, false)
    }
  }
  if (boards) {
    // Diving boards over the deep end.
    for (const u of [-across * .5, across * .5]) {
      box(mid + u, deck + .5, -half - .9, .5, 1, .5, steel, 'metal')
      box(mid + u, deck + 1.02, -half + .5, .5, .06, 3.6, '#bfe3ee')
      k.solid(mid + u, -half - .9, .5, .5, false)
    }
  }
  stands(k, 1, -half, half, rows)
  // A record board and pennants strung over the water.
  box(-w + .06, 3.6, 0, .05, 2.4, 5.4, '#1c1c20')
  for (let i = 0; i < 9; i++) box(-w + .1, 4.5 - i * .24, 0, .02, .12, 4.8 - (i % 3) * .8, '#ffd27a', 'light')
  for (const z of [-half + 5, half - 5]) {
    box(mid, 2.6, z, across * 2 + 1, .02, .02, iron)
    for (let x = mid - across; x < mid + across; x += .5) box(x, 2.48, z, .3, .24, .01, (Math.round(x * 2) & 1) ? orange : '#1c1c20', 'matte', 0, 0, Math.PI / 4)
  }
  trusses(k, '#cfd6d8', 6)
  for (let z = -d + 3; z < d; z += 5) for (const x of [-w * .5, w * .3]) box(x, h - 1.7, z, 1.6, .1, .8, '#fbfdff', 'light')
  const wet = (x, z) => Math.abs(x - mid) < across + .25 && Math.abs(z) < half + .25
  return {
    gloss: .2,
    rise: () => deck,
    blocked: wet,
  }
}

// A boat bay: racing shells on racks, oars against the wall, and a row of
// rowing machines by the door.
export function boathouse(k, o = {}) {
  const { box, w, d, h } = k
  const { tiers = 4, blade = orange } = o
  // The far end is a pair of open doors onto the water.
  box(0, 2.1, -d + .03, w * 2 - 1.2, 4.2, .05, '#cfe3ee', 'pane')
  box(0, 4.3, -d + .1, w * 2 - .8, .24, .2, darkOak, 'wood')
  for (const s of [-1, 0, 1]) box(s * (w - .5), 2.1, -d + .1, .24, 4.2, .2, darkOak, 'wood')
  // Racks either side of the aisle.
  const long = Math.min(17.5, d * 2 - 7)
  for (const s of [-1, 1]) {
    const x = s * Math.max(2.2, w * .55), z = -1.6
    for (let v = -long / 2 + 1.2; v <= long / 2 - 1; v += (long - 2.2) / 3) {
      box(x + s * .75, tiers * .45, z + v, .09, tiers * .9, .09, steel, 'metal')
      for (let i = 0; i < tiers; i++) box(x, .5 + i * .85, z + v, 1.6, .06, .07, steel, 'metal')
    }
    for (let i = 0; i < tiers; i++) {
      // A shell upside down on its rack: a long hull, pointed at both ends.
      const y = .68 + i * .85, tint = ['#f3f1ea', '#e9c44a', '#f3f1ea', '#1c1c20'][i % 4]
      k.rounded(x, y, z, .58, .3, long * .62, tint)
      for (const end of [-1, 1]) {
        k.cone(x, y, z + end * long * .4, .46, long * .2, .3, tint, 'matte', 0, end * Math.PI / 2)
        k.cone(x, y, z + end * long * .485, .16, long * .05, .12, tint, 'matte', 0, end * Math.PI / 2)
      }
      box(x, y + .13, z, .12, .05, long * .5, orange)
    }
    k.solid(x, z, 1.7, long, false)
  }
  // Oars stand in a rack on one wall.
  for (let z = -d + 2; z < -d + 2 + 12 * .28; z += .28) {
    k.drum(-w + .2, 1.9, z, .045, 3.6, .045, '#d8cfb8', 'matte', 0, 0, .05)
    box(-w + .24, 3.5, z, .03, .56, .2, blade)
  }
  // Rowing machines.
  const ergs = Math.max(2, Math.min(5, Math.floor((w * 2 - 2.6) / 1.2)))
  for (let i = 0; i < ergs; i++) {
    const x = -((ergs - 1) * 1.2) / 2 + i * 1.2
    if (Math.abs(x) < .7) continue
    const z = d - 3.4
    box(x, .28, z, .1, .06, 2.3, steel, 'metal')
    box(x, .14, z + 1.1, .5, .28, .08, iron)
    box(x, .14, z - 1.1, .5, .28, .08, iron)
    k.drum(x, .5, z - 1, .1, .56, .56, '#2a2a2e', 'matte', 0, 0, Math.PI / 2)
    box(x, .36, z + .3, .3, .06, .28, '#1c1c20')
    box(x, .86, z - .7, .22, .16, .04, '#2a2a2e')
    k.solid(x, z, .5, 2.3, false)
  }
  for (let z = -d + 3; z < d - 1; z += 4.2) {
    box(0, h - .3, z, w * 2, .22, .24, darkOak, 'wood')
    box(0, h - 1, z, 1.2, .08, .3, '#fff6dc', 'light')
  }
  for (const s of [-1, 1]) box(s * (w - .04), 3, d - 5, .03, .9, 1.6, s > 0 ? orange : '#1c1c20')
  return {
    activity: { x: 1.2 * (ergs % 2 ? 1 : .5), z: d - 3.1, radius: 1.5, title: 'Row a sprint', game: 'crew', yaw: 0, pitch: -.1 },
    paint(c) {
      c.fillStyle = '#55585a'
      c.fillRect(-w, -d, 2 * w, 2 * d)
      c.fillStyle = '#e7c400'
      c.fillRect(-1.05, -d, .08, 2 * d - 5)
      c.fillRect(.97, -d, .08, 2 * d - 5)
    },
  }
}
