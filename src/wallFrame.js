// The frame of one wall: along it, up from its foot, and out from its face.
// The wall starts at x, y, z and runs along the direction a, c on the ground.
export function wallFrame(b, x, y, z, a, c) {
  const ang = Math.atan2(-c, a)
  const pos = (u, v, s) => [x + u * a - c * s, y + v, z + u * c + a * s]
  return {
    at: pos,
    plane(u, v, w, H, s, color, m = 0.83) {
      b.quad(pos(u, v, s), pos(u + w, v, s), pos(u + w, v + H, s), pos(u, v + H, s), color, m)
    },
    box(u, v, w, H, s, D, color) {
      b.box(...pos(u, v, s), w, H, D, color, ang)
    },
    // A straight length of moulding between two points on the wall.
    beam([u, v], [U, V], thick, depth, color) {
      b.box(...pos((u + U) / 2, (v + V) / 2, 0), Math.hypot(U - u, V - v) + .04, thick, depth, color, ang, Math.atan2(V - v, U - u))
    },
    poly(points, s, color, m = 0.83) {
      b.fan(points.map(([u, v]) => pos(u, v, s)), color, m)
    },
    post(u, v, s, r, H, color) {
      b.cyl(...pos(u, v + H / 2, s), r, H, color)
    },
  }
}
