// Disk model evaluated only on a change of target or simulation time.
// +x points right, +y up the image, and +z toward the observer.
const colors = {
  Moon: [198, 195, 188],
  Mercury: [176, 168, 159],
  Venus: [250, 241, 215],
  Mars: [223, 137, 91],
  Jupiter: [225, 201, 177],
  Saturn: [230, 207, 158],
  Uranus: [157, 207, 214],
  Neptune: [132, 175, 215],
}
const flattening = {
  Mars: 0.00589,
  Jupiter: 0.06487,
  Saturn: 0.09796,
  Uranus: 0.02293,
  Neptune: 0.01708,
}

export function diskFrame(body, axes) {
  const outward = body.dir.clone().negate()
  const right = axes.up.clone().cross(outward)
  if (right.lengthSq() < 1e-8) right.copy(axes.right)
  right.normalize()
  const up = outward.clone().cross(right)
  const project = (v) => [v.dot(right), v.dot(up), v.dot(outward)]
  return {
    name: body.key,
    light: project(body.light),
    north: project(body.north),
    east: project(body.east),
    prime: project(body.prime),
    span: body.key === 'Saturn' ? 2.32 : 1.004,
  }
}

// C, B and A rings, including the Cassini Division. The major radii
// follow the Cassini mission tables. Fine bands and colors are illustrative.
export function ringAt(r) {
  const km = r * 60268
  if (km >= 74658 && km < 92000) return 0.18 + 0.06 * Math.sin(65 * r)
  if (km >= 92000 && km < 117500) return 0.8 + 0.1 * Math.sin(29 * r) + 0.06 * Math.sin(269 * r)
  if (km >= 122170 && km < 136780 && Math.abs(km - 133590) > 162)
    return 0.55 + 0.08 * Math.sin(53 * r)
  return 0
}

function belt(name, s) {
  if (name === 'Jupiter') {
    const lat = Math.asin(Math.min(1, Math.abs(s)))
    const zone = Math.exp(-(((lat - 0.26) / 0.087) ** 2))
    return (
      0.98 -
      0.22 * zone +
      0.047 * Math.cos(39 * s) +
      0.018 * Math.cos(133 * s) +
      0.046 * Math.sin(16 * s) -
      0.24 * s * s
    )
  }
  if (name === 'Saturn')
    return 1 + 0.04 * Math.cos(28 * s) + 0.016 * Math.sin(94 * s) - 0.19 * s * s
  return 1
}

function sample(data, k, w, dx, dy) {
  const a = data[k] + dx * (data[k + 4] - data[k])
  k += 4 * w
  return a + dy * (data[k] + dx * (data[k + 4] - data[k]) - a)
}

export function paintDisk({ name, light, north, east, prime, span }, size, map) {
  const pixels = new Uint8ClampedArray(4 * size * size)
  const [lx, ly, lz] = light,
    [nx, ny, nz] = north
  const moon = name === 'Moon',
    saturn = name === 'Saturn'
  const [r, g, b] = colors[name]
  const polar = 1 - (flattening[name] ?? 0)
  const k = 1 / (polar * polar) - 1
  const A = 1 + k * nz * nz
  const unit = (2 * span) / size
  const w = map?.width,
    h = map?.height
  // Central differences span two texels, each πR / h metres at the equator.
  const slope = 12288 / 255 / ((2 * 1737400 * Math.PI) / h)
  const dot = (v) => v[0] * lx + v[1] * ly + v[2] * lz
  const ln = dot(north),
    le = dot(east),
    lp = dot(prime)
  let p = 0
  for (let j = 0; j < size; j++) {
    const y = span - (j + 0.5) * unit
    for (let i = 0; i < size; i++, p += 4) {
      const x = (i + 0.5) * unit - span
      const pre = nx * x + ny * y
      // Intersect the view ray with an oblate ellipsoid in equatorial radii.
      const B = k * nz * pre
      const D = B * B - A * (x * x + y * y + k * pre * pre - 1)
      const z = D > 0 ? (Math.sqrt(D) - B) / A : -Infinity
      if (saturn && Math.abs(nz) > 1e-5) {
        const rz = -pre / nz
        if (rz > z) {
          const rr = x * x + y * y + rz * rz
          const alpha = ringAt(Math.sqrt(rr))
          if (alpha) {
            const dot = x * lx + y * ly + rz * lz
            const shade = dot < 0 && rr - dot * dot < 1 ? 0.29 : 1
            const value = shade * (0.62 + 0.38 * alpha) * (nz * ln < 0 ? 0.56 : 1)
            pixels[p] = 227 * value
            pixels[p + 1] = 211 * value
            pixels[p + 2] = 188 * value
            pixels[p + 3] =
              D > 0 ? 255 : 255 * Math.min(1, Math.max(0.16, alpha + 0.23 - 0.29 * Math.abs(nz)))
            continue
          }
        }
      }
      if (D <= 0) continue
      const lat = pre + z * nz
      let illumination = x * lx + y * ly + z * lz
      const norm = Math.sqrt(1 + k * (1 + k) * lat * lat)
      illumination = (illumination + k * lat * ln) / norm
      if (map) {
        const primeDot = prime[0] * x + prime[1] * y + prime[2] * z
        const eastDot = east[0] * x + east[1] * y + east[2] * z
        const u = (0.5 + Math.atan2(eastDot, primeDot) / (Math.PI * 2)) * w - 0.5
        // OPAL uses planetographic latitude (normal to the ellipsoid).
        // The USGS maps use planetocentric latitude (radial direction).
        const jupiter = name === 'Jupiter'
        const sine = jupiter ? ((1 + k) * lat) / norm : lat / Math.sqrt(1 - k * lat * lat)
        const limit = jupiter ? 0.9848 : 1 // The Hubble map lacks polar coverage beyond ~80°.
        const v = (0.5 - Math.asin(Math.max(-limit, Math.min(limit, sine))) / Math.PI) * h - 0.5
        const a = Math.min(w - 3, Math.max(1, Math.floor(u)))
        const c = Math.min(h - 3, Math.max(1, Math.floor(v)))
        const index = (a + c * w) * 4
        const cosLat = Math.max(0.08, Math.sqrt(Math.max(0, 1 - lat * lat)))
        const { terrain, albedo } = map
        let value
        if (moon) {
          const mx = ((terrain[index + 4] - terrain[index - 4]) * slope) / cosLat
          const my = (terrain[index - w * 4] - terrain[index + w * 4]) * slope
          // Resolve sunlight along the two tangent axes at this pixel.
          const dl = (le * primeDot - lp * eastDot) / cosLat
          const db = ln * cosLat - (lat * (lp * primeDot + le * eastDot)) / cosLat
          const incidence = Math.max(
            0,
            (illumination - mx * dl - my * db) / Math.sqrt(1 + mx * mx + my * my),
          )
          const twilight = Math.min(1, Math.max(0, (illumination + 0.035) * 14))
          const diffuse = (1.68 * incidence) / (incidence + z + 0.014) + 0.16 * incidence
          value = 0.044 + 0.94 * Math.sqrt(diffuse * twilight)
        } else {
          value = 0.032 + (jupiter ? 1.12 : 1.08) * Math.max(0, illumination) ** 0.34
        }
        const dx = Math.min(1, Math.max(0, u - a)),
          dy = Math.min(1, Math.max(0, v - c))
        pixels[p] = sample(albedo, index, w, dx, dy) * value
        pixels[p + 1] = sample(albedo, index + 1, w, dx, dy) * value
        pixels[p + 2] = sample(albedo, index + 2, w, dx, dy) * value
      } else {
        let tint = belt(name, lat / polar)
        if (saturn && Math.abs(ln) > 0.001 && lat * ln < 0) {
          const t = -lat / ln
          tint *= 1 - 0.69 * ringAt(Math.hypot(x + t * lx, y + t * ly, z + t * lz))
        }
        const intensity = 0.026 + Math.max(0, illumination) ** 0.34
        pixels[p] = r * intensity * tint
        pixels[p + 1] = g * intensity * tint
        pixels[p + 2] = b * intensity * tint * (name === 'Jupiter' ? 0.75 + 0.25 * tint : 1)
      }
      pixels[p + 3] = 255 * Math.min(1, D / unit + 0.5)
    }
  }
  return pixels
}
