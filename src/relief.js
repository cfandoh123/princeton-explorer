import * as T from 'three'
import { terrainBuffers } from './terrainGrid'
import { sample } from './geo'
import { frame, survey } from './place'

const { lerp, smoothstep } = T.MathUtils

// The near terrain reaches this far beyond the textured frame, where it
// meets the regional surface.
export const apron = 600
// The regional surface sits this far below the near terrain, so the two
// never show through each other where their sources disagree.
const sunk = 25
const beyond = (x, z) => Math.max(Math.abs(x - frame.x), Math.abs(z - frame.z)) - frame.half

// Regional heights at 200 m, lowered around the campus. Every source is
// measured from the survey's datum, the ground at the origin.
export function regional({ far }) {
  const level = survey.datum
  return (x, z) =>
    sample(far, x, z) - level - sunk * (1 - smoothstep(beyond(x, z), apron + 400, apron + 1500))
}

export function terrainSampler({ relief, near, far }) {
  const level = survey.datum
  const distant = regional({ far })
  const { x0, z0, x1, z1, width, datum } = survey
  // One-metre survey, in centimetres above the vertical datum.
  function lidar(x, z) {
    const a = Math.min(Math.max(x - x0, 0), x1 - x0 - .001),
      b = Math.min(Math.max(z - z0, 0), z1 - z0 - .001),
      u = a % 1,
      v = b % 1,
      i = Math.floor(b) * width + Math.floor(a)
    return 0.01 * lerp(
      lerp(relief[i], relief[i + 1], u),
      lerp(relief[i + width], relief[i + width + 1], u),
      v,
    ) - datum
  }
  return function ground(x, z) {
    // Blend the one-metre survey into the 15 m terrain at its perimeter.
    const weight = smoothstep(Math.min(x - x0, x1 - x, z - z0, z1 - z), 0, 48)
    let h = 0
    if (weight < 1) {
      h = sample(near, x, z) - level
      // Past the frame, fall to just under the regional surface.
      const out = beyond(x, z)
      if (out > 150) h = lerp(h, distant(x, z) - 2, smoothstep(out, 150, apron))
    }
    if (weight > 0) h = lerp(h, lidar(x, z), weight)
    return h
  }
}

// Three-metre posts across the main campus, six metres over the rest of the
// survey, then widening rings out to the regional surface.
export function groundMesh(ground, makeGrid = terrainBuffers) {
  function axis(lo, hi, fineLo, fineHi, center) {
    const values = []
    const end = center + frame.half + apron
    let k = center - frame.half - apron
    while (k < end) {
      values.push(k)
      const gap = Math.max(lo - k, k - hi)
      k += k >= fineLo && k < fineHi ? 3 : gap <= 0 ? 6 : gap < 60 ? 12 : gap < 240 ? 30 : 75
      if (k > lo && values.at(-1) < lo) k = lo
    }
    values.push(end)
    return values
  }
  const xs = axis(survey.x0, survey.x1, -720, 820, frame.x),
    zs = axis(survey.z0, survey.z1, -480, 760, frame.z)
  return makeGrid(xs, zs, ground)
}

// Paint the far country by height and slope: woods, fields and water.
export function horizonGeometry({ far }, height) {
  const g = new T.PlaneGeometry(2 * far.n * far.step, 2 * far.n * far.step, far.n * 2, far.n * 2)
  g.rotateX(-Math.PI / 2)
  const p = g.attributes.position,
    colours = new Float32Array(p.count * 3)
  const wood = new T.Color('#4d6a45'),
    field = new T.Color('#7f9560'),
    c = new T.Color()
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      z = p.getZ(i)
    p.setY(i, height(x, z))
    const patch = .5 + .5 * Math.sin(x * .0011 + Math.sin(z * .0007) * 2.3) * Math.cos(z * .0013 + x * .0004)
    c.copy(wood).lerp(field, smoothstep(patch, .35, .8)).toArray(colours, i * 3)
  }
  g.setAttribute('color', new T.BufferAttribute(colours, 3))
  return g
}
