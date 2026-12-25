import * as T from 'three'
import { frame, frameUV } from './place'

// The batch builder identifies materials by their authored swatches.
const bulbs = new Set([
  '#f9f3da',
  '#f7efd9',
  '#fff3d4',
  '#fff8cf',
  '#fff0bc',
  '#ffe0a4',
  '#ffedc3',
  '#fff6c7',
  '#fff6ca',
  '#f8edce',
  '#aed3ce',
  '#ffebc0',
  '#ffe8ac',
  '#fff4cc',
  '#ffe0a1',
  '#fff2d7',
  '#ffe2a0',
  '#fffae3',
  '#fff1c8',
  '#fff4d5',
  '#ffd696',
  '#ffd698',
  '#fff1cc',
  '#fff6de',
  '#ffedc7',
  '#fff2cd',
  '#ffe4a8',
  '#fff2ca',
  '#fff6da',
  '#fff3cf',
  '#ffdda0',
])
// Non-negative lamp values are amber fixture emission. -1 selects a
// per-room window mask. Lower values light masonry with a neutral fixture
// while keeping its authored material color. No extra vertex attribute.
export const neutralWash = (strength) => -1 - Math.max(0, strength)
export const isBulb = (color) => bulbs.has(color)

// Stable across frames and detail changes. Large curtain walls use a
// per-room mask in the glazing shader instead of one switch per wall.
export function windowGlow(x, y, z, w, h) {
  if (h < 0.38 || w < 0.24) return 0
  if (w > 4.8 || (h > 5 && w > 1)) return -1
  const seed = Math.sin(x * 17.19 + y * 73.21 + z * 41.37) * 43758.545
  const f = seed - Math.floor(seed)
  return f < 0.61 ? 0 : 0.38 + (f - 0.61) * 1.2
}

// Red stores intensity. Green stores the highest receiver below the bulbs,
// in 40 cm increments from 48 m below the origin to 54 m above it. Use nearest height and filtered intensity so an edge
// between two levels doesn't produce a band of phantom heights.
export const poolShader = `
uniform sampler2D poolsMap;
vec3 poolColor(vec3 point) {
  return vec3(1.26,.68,.26);
}
float poolLight(vec3 point) {
  vec2 uv=${frameUV};
  ivec2 pixel=ivec2(uv*vec2(textureSize(poolsMap,0)));
  float y=texelFetch(poolsMap,pixel,0).g*102.-48.;
  return texture2D(poolsMap,uv).r*(1.-smoothstep(.3,.6,abs(point.y-y)));
}
`
const encode = (y) => Math.max(1, Math.min(255, Math.round((y + 48) * 2.5)))

// Project static triangles once at load time. Ignore thin trim and steep
// walls, and keep overhead canopies out of the light footprint.
function receivers({ p, count }, pixels, ceiling, n, scale) {
  const mid = n / 2 - 0.5, centerX = frame.x, centerZ = frame.z
  for (let i = 0; i < count * 3; i += 9) {
    const x = p[i],
      z = p[i + 2],
      dx = p[i + 3] - x,
      dz = p[i + 5] - z,
      ex = p[i + 6] - x,
      ez = p[i + 8] - z,
      area = dx * ez - dz * ex
    if (Math.abs(area) < 0.024) continue
    const y = p[i + 1],
      dy = p[i + 4] - y,
      ey = p[i + 7] - y
    if ((dy * ez - dz * ey) ** 2 + (dx * ey - dy * ex) ** 2 > 3 * area * area)
      continue
    const u = mid + (x - centerX) * scale,
      v = mid - (z - centerZ) * scale
    const left = Math.max(0, Math.ceil(u + scale * Math.min(0, dx, ex))),
      right = Math.min(n - 1, u + scale * Math.max(0, dx, ex)),
      bottom = Math.min(n - 1, v - scale * Math.min(0, dz, ez))
    for (
      let j = Math.max(0, Math.ceil(v - scale * Math.max(0, dz, ez)));
      j <= bottom;
      j++
    ) {
      for (let a = left; a <= right; a++) {
        const k = j * n + a
        if (!ceiling[k]) continue
        const b = ((a - u) * ez - (v - j) * ex) / (area * scale),
          c = ((v - j) * dx - (a - u) * dz) / (area * scale)
        if (b < 0 || c < 0 || b + c > 1) continue
        const h = encode(y + b * dy + c * ey)
        if (h < ceiling[k] && h > pixels[k * 2 + 1]) pixels[k * 2 + 1] = h
      }
    }
  }
}

export function lightMap(fixtures, ground, batches = [], compact = false) {
  // Use the compact terrain's texel density on memory-limited devices.
  const n = compact ? 2048 : 4096,
    pixels = new Uint8Array(2 * n * n),
    ceiling = new Uint8Array(n * n),
    scale = n / frame.size
  for (const [x, y, z, beam, power] of fixtures) {
    const height = y - ground(x, z)
    if (height < 0.05) continue
    const r = (beam ?? Math.min(6.8, 1.55 + height * 1.26)) * scale
    const u = n / 2 + (x - frame.x) * scale - 0.5,
      v = n / 2 - (z - frame.z) * scale - 0.5
    for (let j = Math.ceil(v - r); j <= v + r; j++) {
      for (let i = Math.ceil(u - r); i <= u + r; i++) {
        const t = ((i - u) ** 2 + (j - v) ** 2) / (r * r)
        if (t >= 1) continue
        const k = j * n + i
        if (!ceiling[k])
          pixels[2 * k + 1] = encode(
            ground(x + (i - u) / scale, z - (j - v) / scale),
          )
        ceiling[k] = Math.max(ceiling[k], encode(y - 0.32))
        if (beam) {
          // Floodlights are aimed at distinct points on the grass.
          // Blend the overlapping throws in the same RG light map.
          pixels[2*k]=Math.min(214,pixels[2*k]+Math.round(255*power*(1-t)**2))
          continue
        }
        const strength = (183 * (1 - t) ** 2) / (1 + 3 * t)
        // A cluster of bulbs on one pendant gives a single pool of light.
        pixels[2 * k] = Math.max(pixels[2 * k], Math.round(strength))
      }
    }
  }
  for (const batch of batches) receivers(batch, pixels, ceiling, n, scale)
  const map = new T.DataTexture(pixels, n, n, T.RGFormat)
  map.magFilter = map.minFilter = T.LinearFilter
  map.needsUpdate = true
  return map
}
