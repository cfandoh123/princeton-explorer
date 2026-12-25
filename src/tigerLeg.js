import * as T from 'three'
import { fur, paw } from './tiger'

// Distance along the leg (hip 0, knee 1, ankle 2) and radius relative
// to the thigh. The rounded ends tuck into the coat and the paw.
const profile = [
  [-0.20, 0], [-0.18, .51], [-0.12, .83], [-.04, .98],
  [.12, 1.04], [.3, 1.055], [.52, 1], [.7, .92],
  [.82, .87], [.91, .855], [1, .85], [1.09, .84], [1.18, .83],
  [1.32, .84], [1.48, .81], [1.64, .74], [1.8, .65],
  [1.94, .59], [2, .51], [2.05, .32], [2.08, 0],
]
const sides = 24
const circle = Array.from({ length: sides }, (_, i) => {
  const a = i * 2 * Math.PI / sides
  return [Math.cos(a), Math.sin(a)]
})
const material = new T.MeshLambertMaterial({ vertexColors: true })

export function tigerLeg(hip) {
  const geometry = new T.BufferGeometry()
  const positions = new T.BufferAttribute(new Float32Array(profile.length * sides * 3), 3)
  positions.setUsage(T.DynamicDrawUsage)
  const indices = [], colors = []
  const ankle = new T.Color(paw), coat = new T.Color(0xc4621a)
  for (const [i, [t]] of profile.entries()) {
    const shade = new T.Color(fur)
      .lerp(coat, 1 - T.MathUtils.smoothstep(t, 0, .72))
      .lerp(ankle, .87 * T.MathUtils.smoothstep(t, .8, 2))
    // Two black rings above the white paw.
    if (i === 2 || i === 4) shade.set(0x1d1613)
    for (let j = 0; j < sides; j++) {
      colors.push(shade.r, shade.g, shade.b)
      if (!i) continue
      const a = i * sides + j, b = i * sides + (j + 1) % sides
      indices.push(a - sides, b - sides, a, b - sides, b, a)
    }
  }
  geometry.setIndex(indices)
  geometry.setAttribute('position', positions)
  geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  const mesh = new T.Mesh(geometry, material)
  mesh.name = 'tiger leg'
  const start = new T.Vector3(...hip), upper = new T.Vector3(), lower = new T.Vector3()
  const center = new T.Vector3(), tangent = new T.Vector3()
  const lastKnee = new T.Vector3(), lastFoot = new T.Vector3()
  let lastWidth
  function pose(knee, foot, width) {
    if (width === lastWidth && lastKnee.equals(center.fromArray(knee)) &&
        lastFoot.equals(tangent.fromArray(foot))) return
    lastWidth = width
    upper.subVectors(lastKnee.fromArray(knee), start)
    lower.subVectors(lastFoot.fromArray(foot), lastKnee)
    // Round the bend with a quadratic arc tangent to both limbs. Shared
    // vertices give the knee continuous lighting even while pedaling.
    const bend = .36
    for (const [i, [t, radius]] of profile.entries()) {
      const u = T.MathUtils.clamp((t - 1 + bend) / (2 * bend), 0, 1)
      const offset = t > 1 + bend ? t - 1 : bend * u * u
      center.copy(start).addScaledVector(upper, t - offset).addScaledVector(lower, offset)
      tangent.lerpVectors(upper, lower, u)
      const length = Math.hypot(tangent.y, tangent.z) || 1
      const r = radius * width
      for (let j = 0; j < sides; j++) {
        const [x, z] = circle[j]
        positions.setXYZ(i * sides + j, center.x + r * x,
          center.y + r * z * tangent.z / length, center.z - r * z * tangent.y / length)
      }
    }
    positions.needsUpdate = true
    geometry.computeVertexNormals()
    geometry.computeBoundingSphere()
  }
  return { mesh, pose }
}
