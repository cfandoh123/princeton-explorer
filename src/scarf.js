import * as T from 'three'

// A folded ribbon anchored at the knot, with a rolled edge and woven bands.
// Duplicate the rows at colour boundaries so the stripes stay crisp in motion.
export function scarfTail(parent, length, width, tint) {
  const positions = [],
    faces = [],
    dye = [],
    yarn = []
  const rows = [0, 0.12, 0.28, 0.46, 0.63, 0.72, 0.76, 0.8, 0.89, 1]
  const columns = [-1, -0.82, -0.27, 0.45, 0.85, 1]
  for (let i = 1; i < rows.length; i++) {
    const cream = i === 6 || i === 8
    const base = dye.length
    for (const t of [rows[i - 1], rows[i]]) {
      for (const u of columns) {
        const lift = -0.11 * t * t + 0.047 * Math.sin(t * 6)
        const crease = 0.06 * Math.cos(4 * u + t * 2) - 0.12 * u * t
        positions.push(
          width * (u * (0.33 + 0.2 * Math.sin(t * 2.5)) + 0.12 * Math.sin(6 * t)),
          length * lift + width * crease,
          length * t - (t === 1 ? width * 0.16 * (1 - Math.abs(u)) : 0),
        )
        dye.push(!cream)
        yarn.push(Math.abs(u) === 1 ? 0.62 : 1)
      }
    }
    const n = columns.length
    for (let j = base; j < base + n - 1; j++) faces.push(j, j + n, j + 1, j + 1, j + n, j + n + 1)
  }
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  geometry.setIndex(faces)
  geometry.computeVertexNormals()
  const colors = new T.BufferAttribute(new Float32Array(dye.length * 3), 3)
  geometry.setAttribute('color', colors)
  const ribbon = new T.Mesh(
    geometry,
    new T.MeshLambertMaterial({ side: T.DoubleSide, vertexColors: true }),
  )
  const cream = new T.Color(0xf58025)
  const original = new T.Color(tint)
  ribbon.userData.tintScarf = (color = original) => {
    for (const [i, dyed] of dye.entries()) {
      const c = dyed ? color : cream
      colors.setXYZ(i, c.r * yarn[i], c.g * yarn[i], c.b * yarn[i])
    }
    colors.needsUpdate = true
  }
  ribbon.userData.tintScarf()
  parent.add(ribbon)
  return ribbon
}
