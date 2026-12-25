// Stonework shared by the Gothic, Tudor and Romanesque halls: arches,
// traceried windows, buttresses, battlements and pinnacles. Everything is
// drawn in wall coordinates through the draw tools that src/build.js makes
// for one wall: along it, up it and out from it.
const door = '#54302a'

// Points of an arch across a span, from its left springing over the crown
// to its right. Each side is one arc, struck from the springing line.
// sharp is the arc's radius over the span: .5 gives a round arch, 1 an
// equilateral pointed one and more a lancet. flat squashes the rise, which
// makes the low four-centred arch of a Tudor doorway.
export function arch(span, sharp = 1, flat = 1, steps = 6) {
  const r = Math.max(.5, sharp) * span, cx = r - span / 2
  const crown = Math.acos(Math.min(1, cx / r))
  const points = []
  for (let k = 0; k <= steps; k++) {
    const t = crown * k / steps
    points.push([cx - r * Math.cos(t), flat * r * Math.sin(t)])
  }
  for (let k = steps - 1; k >= 0; k--) points.push([-points[k][0], points[k][1]])
  return points
}
export const crownOf = (span, sharp = 1, flat = 1) => {
  const r = Math.max(.5, sharp) * span, cx = r - span / 2
  return flat * Math.sqrt(r * r - cx * cx)
}

// An arched shape standing on the line v, as a fan-ready outline.
function arched(u, v, w, tall, sharp, flat, grow = 0) {
  const head = arch(w + 2 * grow, sharp, flat)
  return [
    [u - w / 2 - grow, v - grow],
    [u + w / 2 + grow, v - grow],
    ...head.reverse().map(([x, y]) => [u + x, v + tall + y]),
  ]
}

// A window with an arched head in a stone surround. A wide one is divided
// into lights by mullions, with a transom where the arch springs.
export function archedWindow(d, u, v, w, tall, f, sharp = 1, flat = 1) {
  d.poly(arched(u, v, w, tall, sharp, flat, .13), .035, f.trim, .9)
  d.poly(arched(u, v, w, tall, sharp, flat), .07, f.glass)
  const lights = w > 2.7 ? 3 : w > 1.3 ? 2 : 1
  for (let k = 1; k < lights; k++)
    d.box(u - w / 2 + (w * k) / lights, v + tall / 2, .11, tall, .07, .14, f.trim)
  if (lights > 1) d.box(u, v + tall, w, .1, .07, .14, f.trim)
  d.box(u, v - .16, w + .36, .12, .06, .22, f.trim)
}

// Square-headed lights in one stone surround under a label mould, as on
// the dormitories.
export function mullioned(d, u, v, lights, tall, f) {
  const each = .62, w = lights * each + (lights + 1) * .1
  d.plane(u - w / 2 - .08, v - .1, w + .16, tall + .22, .035, f.trim, .9)
  for (let k = 0; k < lights; k++)
    d.plane(u - w / 2 + .1 + k * (each + .1), v, each, tall, .07, f.glass)
  d.box(u, v - .14, w + .22, .1, .06, .2, f.trim)
  d.box(u, v + tall + .17, w + .3, .09, .06, .18, f.trim)
}

// A doorway under a low arch, with a boarded door.
export function doorway(d, u, w, tall, f, sharp = .9, flat = .5) {
  d.poly(arched(u, 0, w, tall, sharp, flat, .22), .04, f.trim, .92)
  d.poly(arched(u, 0, w, tall, sharp, flat), .08, door, .8)
  d.box(u, .08, w + .7, .16, .2, .5, f.trim)
}

// A buttress in two stages, each under a sloping stone cap.
export function buttress(d, u, height, f) {
  const lower = height * .5, upper = height * .3
  d.box(u, lower / 2, .62, lower, .22, .52, f.wall)
  d.box(u, lower + .07, .68, .14, .2, .5, f.trim)
  d.box(u, lower + .14 + upper / 2, .52, upper, .13, .32, f.wall)
  d.box(u, lower + .2 + upper, .58, .12, .12, .3, f.trim)
}

// Battlements along the head of a wall: a parapet, then merlons with a gap
// between each.
export function battlements(d, len, v, f, tall = .62) {
  d.box(len / 2, v + .22, len + .1, .44, 0, .36, f.wall)
  d.box(len / 2, v + .05, len + .16, .1, .04, .44, f.trim)
  const count = Math.max(1, Math.round(len / 1.75)), pitch = len / count
  for (let k = 0; k < count; k++)
    d.box((k + .5) * pitch, v + .44 + tall / 2, pitch * .56, tall, 0, .36, f.wall)
}

// A square pinnacle with a pyramid cap, standing at a point in the scene.
export function pinnacle(b, x, y, z, size, tall, f, yaw = 0) {
  const shaft = tall * .6
  b.box(x, y + shaft / 2, z, size, shaft, size, f.wall, yaw)
  b.box(x, y + shaft, z, size * 1.2, .12, size * 1.2, f.trim, yaw)
  const h = size * .6, c = Math.cos(yaw), s = Math.sin(yaw)
  const corner = (i, j) => [x + (i * c + j * s) * h, y + shaft + .06, z + (j * c - i * s) * h]
  const ring = [corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)], top = [x, y + tall, z]
  for (let k = 0; k < 4; k++)
    for (const p of [ring[k], ring[(k + 1) % 4], top]) b.vertex(...p, f.trim)
}

// A turret: an eight-sided shaft with its own battlements.
export function turret(b, x, y, z, radius, tall, f) {
  b.cyl(x, y + tall / 2, z, radius, tall, f.wall)
  b.cyl(x, y + tall - .9, z, radius + .08, .14, f.trim)
  for (let k = 0; k < 8; k += 2) {
    const a = (k / 8) * Math.PI * 2 + .39
    b.box(x + Math.cos(a) * (radius - .14), y + tall + .28, z + Math.sin(a) * (radius - .14),
      radius * .62, .56, .3, f.wall, Math.PI / 2 - a)
  }
}
