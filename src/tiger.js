import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

// The Princeton tiger: an orange coat with black stripes, and a white
// muzzle, chest and paws.
export const fur = 0xe07a22,
  paw = 0xf2e6d2
const ink = 0x1d1613, white = 0xf4ecdd
const sides = [-1, 1]
const material = new T.MeshLambertMaterial({ vertexColors: true })

// Each rigid piece is one mesh. Bake the tonal changes into the surface
// so the fur and paddle also work in the low graphics preset.
function sculpt(build) {
  const parts = []
  function surface(g, color, x, y, z, pitch = 0, yaw = 0, roll = 0) {
    const p = g.attributes.position
    const colors = new T.BufferAttribute(new Float32Array(p.count * 3), 3)
    const c = new T.Color()
    for (let i = 0; i < p.count; i++) {
      if (typeof color === 'function') color(c, p.getX(i), p.getY(i), p.getZ(i))
      else c.set(color)
      colors.setXYZ(i, c.r, c.g, c.b)
    }
    g.setAttribute('color', colors)
    g.deleteAttribute('uv')
    g.applyMatrix4(new T.Matrix4().makeRotationFromEuler(new T.Euler(pitch, yaw, roll, 'YXZ')))
    g.translate(x, y, z)
    parts.push(g)
  }
  function oval(color, x, y, z, w, h, d, pitch = 0, yaw = 0, roll = 0) {
    const n = color.fine ? 56 : w > 0.13 ? 28 : 12
    surface(new T.SphereGeometry(1, n, n * 0.75).scale(w, h, d), color, x, y, z, pitch, yaw, roll)
  }
  build(oval, surface)
  const geometry = mergeGeometries(parts)
  for (const g of parts) g.dispose()
  return geometry
}

function coat(dark, light, height) {
  const a = new T.Color(dark),
    b = new T.Color(light)
  return (c, x, y, z) => c.copy(a).lerp(b, T.MathUtils.smoothstep(y, -height, height))
}

// An orange coat, lighter towards the top, with black stripes that run
// round the back and sides and waver as they go. The front stays clear.
function tabby(dark, light, height, bands, front) {
  const a = new T.Color(dark), b = new T.Color(light), black = new T.Color(ink)
  const paint = (c, x, y, z) => {
    c.copy(a).lerp(b, T.MathUtils.smoothstep(y, -height, height))
    const turn = Math.atan2(x, z)
    const wave = Math.sin(y * bands + 2.2 * Math.sin(turn * 2) + 1.1 * Math.sin(turn * 5 + 1))
    if (wave > .52 && z > front) c.copy(black)
  }
  paint.fine = true
  return paint
}

function head(oval) {
  // A broad, round skull with striped brow and crown, white cheeks and
  // muzzle, a pink nose and rounded ears.
  oval(tabby(0xc9631a, 0xf0912f, 0.23, 46, -0.12), 0, 0, 0, 0.275, 0.241, 0.268)
  oval(white, 0, -0.085, -0.168, 0.205, 0.128, 0.158)
  oval(white, 0, -0.153, -0.214, 0.139, 0.07, 0.1)
  for (const s of sides) {
    oval(0xd9741f, s * 0.205, 0.178, 0.03, 0.082, 0.094, 0.043, 0, -s * 0.5, -s * 0.34)
    oval(0xf3dcc6, s * 0.207, 0.176, 0.006, 0.05, 0.06, 0.024, 0, -s * 0.5, -s * 0.34)
    oval(white, s * 0.236, -0.07, -0.04, 0.075, 0.105, 0.09, 0, 0, s * 0.3)
    oval(white, s * 0.12, 0.112, -0.214, 0.05, 0.03, 0.022, 0, -s * 0.5, s * 0.2)
    oval(0xc98a1e, s * 0.168, 0.047, -0.231, 0.043, 0.037, 0.025, 0, -s * 0.75, s * 0.09)
    oval(0x1c1816, s * 0.171, 0.047, -0.243, 0.024, 0.03, 0.019, 0, -s * 0.75)
    oval(0xffeed6, s * 0.176, 0.059, -0.262, 0.007, 0.007, 0.006)
    oval(white, s * 0.074, -0.097, -0.286, 0.104, 0.078, 0.076, -0.15, s * 0.22)
    for (const [x, y] of [
      [0.107, -0.08],
      [0.135, -0.097],
      [0.099, -0.114],
    ])
      oval(ink, s * x, y, -0.358 + (x - 0.099) * 0.33, 0.006, 0.006, 0.005)
    // A stripe out from the corner of each eye and two across each cheek.
    oval(ink, s * 0.246, 0.03, -0.126, 0.012, 0.012, 0.06, 0, s * 0.5)
    oval(ink, s * 0.262, -0.03, -0.062, 0.012, 0.011, 0.062, 0, s * 0.35)
  }
  oval(0xd98d80, 0, -0.038, -0.35, 0.056, 0.036, 0.036)
  oval(ink, 0, -0.084, -0.352, 0.008, 0.03, 0.012)
  for (const s of sides) oval(ink, s * 0.03, -0.116, -0.34, 0.034, 0.007, 0.012, 0, -s * 0.3, s * 0.25)
}

function body(oval, surface) {
  oval(tabby(0xbf5c18, 0xee8d2c, 0.4, 30, -0.05), 0, 0, 0, 0.279, 0.385, 0.254)
  oval(white, 0, -0.015, -0.154, 0.213, 0.282, 0.129)
  // A black neckerchief with an orange edge.
  for (const [y, r, c] of [
    [0.247, 0.061, 0x19191c],
    [0.281, 0.047, 0x26262b],
    [0.315, 0.015, 0xf58025],
  ]) {
    const ring = new T.TorusGeometry(0.218, r, 10, 36).scale(1, 1.077, 0.83)
    surface(ring, c, 0, y, -0.029, Math.PI / 2)
  }
}

// A long tail in orange and black rings that lifts towards a black tip.
function tail(oval) {
  const rings = 13
  for (let i = 0; i < rings; i++) {
    const t = i / (rings - 1), lift = 0.2 * t * t
    const girth = 0.056 - 0.014 * t
    oval(i % 2 || i === rings - 1 ? ink : 0xe5822a, 0, lift, -0.36 + 0.86 * t, girth, girth, 0.05, -0.4 * t)
  }
}

export function tigerParts() {
  const skull = sculpt(head),
    torso = sculpt(body),
    brush = sculpt(tail)
  function piece(parent, name, geometry, x, y, z, pitch, scale = 1) {
    const mesh = new T.Mesh(geometry, material)
    mesh.name = name
    mesh.position.set(x, y, z)
    mesh.rotation.x = pitch
    mesh.scale.setScalar(scale)
    parent.add(mesh)
    return mesh
  }
  return {
    standing(parent, fold) {
      piece(parent, 'tiger coat', torso, 0, 1.256, 0.105, -0.105)
      piece(parent, 'tiger head', skull, 0, 1.691, 0.025, -0.035, 1.14)
      return piece(fold, 'tiger tail', brush, 0, 0.99, 0.58, 0.3)
    },
    gliding(parent) {
      piece(parent, 'tiger coat', torso, 0, 0, 0, -1.14, 1.41)
      piece(parent, 'tiger head', skull, 0, 0.35, -0.416, 0.03, 1.61)
      return piece(parent, 'tiger tail', brush, 0, -0.146, 0.839, 0.168, 1.41)
    },
  }
}
