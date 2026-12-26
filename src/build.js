import { finishShader, finishTable } from './finishTable'
import { cornerBatches, cylinderLOD, packBatch, shareCorners } from './packedGeometry'
import { isBulb, windowGlow, lightMap, poolShader } from './lighting'
import { createContacts } from './contacts'
import { terrainGrid, terrainRows, surveyNormals } from './terrainGrid'
import { assemble } from './loadSlices'
import { mappedStairs, stepIndex, walkingSurface } from './stairs'
import { district, clipped, tileBatches, tileMesh } from './distance'
import { glazing, isIvy, isWindow, reflects } from './glazing'
import { terrainSampler, groundMesh, regional, horizonGeometry } from './relief'
import { tree, bark, treeBatches } from './grove'
import { haze, snowbound, soil } from './detail'
import { snowPars, snowUniforms } from './season'
import { fabric, facade, parapet, partFabric } from './walls'
import { chimneys, dormers, gableEnds, gableWall, roof } from './roofs'
import { arch, crownOf, turret } from './gothic'
import { fountains, sculpture, special } from './landmarks'
import { canopySpacing, plantingMask } from './planting'
import { campusLamps, lampPost } from './lamps'
import { ivied, ivy } from './ivy'
import { levelled, mapCourt, outdoorCourt } from './pit'
import { mapBridge, streickerBridge } from './bridge'
import { graded, mapFields, playingFields } from './fields'
import { receiveBikeShadow } from './bikeShadow'
import { grain } from './grain'
import { plantingField } from './surfaceBake'
import { isStreet } from './streets'
import { bounds, buildingIndex, inside, nearLine } from './geo'
import { mapPassages, opening, passageHalf } from './passages'
import { wallFrame } from './wallFrame'
import { shellHeight, shellRoof, wallTops } from './shell'
import { frame, inSurvey } from './place'
import * as T from 'three'
const tau = Math.PI * 2
let seed = 823
function rnd() {
  seed = (seed * 16807) % 2147483647
  return seed / 2147483647
}
const mat = new T.MeshLambertMaterial({
  vertexColors: true,
  side: T.DoubleSide,
})
export const nightLight = { value: 0 }
const poolsMap = { value: null }
mat.onBeforeCompile = haze
const finishes = { value: null }
const architecture = mat.clone()
architecture.onBeforeCompile = (shader) => {
  haze(shader)
  shader.uniforms.lamps = nightLight
  shader.uniforms.poolsMap = poolsMap
  finishShader(shader, finishes)
  shader.fragmentShader =
    poolShader + 'uniform float lamps; varying float glow;\n' +
    shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      // `shaded` keeps the light on the surface before a lit window's own glow.
      'vec3 shaded=outgoingLight;\noutgoingLight+=lamps*max(0.,glow)*vec3(1.,.58,.235);\n#include <opaque_fragment>',
    )
  glazing(shader)
}
// Paint laid on the ground, for the playing fields: a flat colour with the
// grain of a carpet, the shadow of whoever crosses it, and the floodlights'
// pools at night. Each sheet of paint is drawn a step nearer the eye than
// the one under it, so that from any distance it shows and does not flicker.
// A sheet that is not flat takes the same step all over, whatever its slope.
function painted(level, flat = true) {
  const paint = mat.clone()
  paint.polygonOffset = true
  paint.polygonOffsetFactor = flat ? -2 * level : 0
  paint.polygonOffsetUnits = -4 * level
  paint.onBeforeCompile = (shader) => {
    haze(shader)
    receiveBikeShadow(shader, 'paintPoint')
    shader.uniforms.lamps = nightLight
    shader.uniforms.poolsMap = poolsMap
    shader.uniforms.grain = { value: grain() }
    snowUniforms(shader)
    shader.vertexShader = 'varying vec3 paintPoint;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>', '#include <begin_vertex>\npaintPoint=position;')
    shader.fragmentShader = poolShader + snowPars + 'uniform float lamps; uniform sampler2D grain; varying vec3 paintPoint;\n' +
      shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        `vec3 falls=outgoingLight/max(diffuseColor.rgb,vec3(.03))+lamps*poolLight(paintPoint)*poolColor(paintPoint);
        outgoingLight*=1.+(1.-smoothstep(30.,140.,length(vViewPosition)))*
          (.16*(texture2D(grain,paintPoint.xz*.758).r-.5)+.1*(texture2D(grain,paintPoint.xz*.109).a-.5));
        outgoingLight+=lamps*poolLight(paintPoint)*diffuseColor.rgb*poolColor(paintPoint);
        if(snowLying>0.){
          // Snow covers a carpet and its lines as it does a lawn.
          vec4 broad=texture2D(grain,paintPoint.xz*.0207),mottle=texture2D(grain,paintPoint.xz*.139);
          float drift=smoothstep(.28,.72,.6*broad.a+.4*mottle.a);
          outgoingLight=mix(outgoingLight,snowLit(falls*snowColour)*(1.+.06*(mottle.a-.5)+.05*(broad.a-.5)),
            smoothstep(drift-.14,drift+.05,snowLying*1.1));
        }
        #include <opaque_fragment>`)
  }
  return paint
}
const cube = new T.BoxGeometry(),
  round = new T.CylinderGeometry(1, 1, 1, 24),
  postLOD = cylinderLOD(round)
const obj = new T.Object3D(),
  col = new T.Color()
// Most vertices share one of a few hundred finishes. Converting CSS colours
// to linear RGB once saves millions of repeated conversions on the first load.
const palette = new Map()
function finish(c) {
  if (typeof c !== 'string' && typeof c !== 'number')
    return { color: col.set(c), pane: 0 }
  let f = palette.get(c)
  if (!f) {
    f = { color: new T.Color(c), pane: reflects(c) }
    palette.set(c, f)
  }
  return f
}
export class Batch {
  constructor(steps, fixtures) {
    this.fixtures = fixtures
    this.steps = steps
    this.contacts = steps?.contacts
    this.bench = steps?.bench
  }
  tread(...args) {
    this.steps.add(...args)
    this.box(...args)
  }
  count = 0
  lamps = []
  trim = []
  p = new Float32Array(3072)
  c = new Float32Array(3072)
  panes = new Uint8Array(1024)
  reserve(n) {
    if (this.count + n <= this.panes.length) return
    const size = Math.max(this.count + n, this.panes.length * 2)
    for (const key of ['p', 'c', 'panes']) {
      const next =
        key === 'panes' ? new Uint8Array(size) : new Float32Array(size * 3)
      next.set(this[key])
      this[key] = next
    }
  }
  vertex(x, y, z, c, m = 1) {
    const { color, pane } = finish(c)
    this.reserve(1)
    let j = this.count * 3
    this.panes[this.count++] = pane
    this.p[j] = x
    this.p[j + 1] = y
    this.p[j + 2] = z
    this.c[j] = color.r * m
    this.c[j + 1] = color.g * m
    this.c[j + 2] = color.b * m
  }
  shape(g, x, y, z, w, h, d, c, ry = 0, rz = 0, rx = 0) {
    obj.position.set(x, y, z)
    obj.scale.set(w, h, d)
    obj.rotation.set(rx, ry, rz, 'YXZ')
    obj.updateMatrix()
    const e = obj.matrix.elements,
      a = g.attributes.position.array,
      index = g.index?.array
    const { color, pane } = finish(c)
    const n = index?.length ?? a.length / 3
    // Remove only entire small solids at distance. Irregular roof
    // triangulations, wall sheets and custom meshes always stay intact.
    const diameter = g === round ? 2 * w : w
    const depth = g === round ? diameter : d
    // Beyond the close range, draw thin panels as the original pair of
    // broad faces. Keep their exact UV-free glazing, normals and night masks.
    // BoxGeometry emits ±X, ±Y, ±Z in twelve-vertex pairs.
    const area = Math.max(Math.abs(diameter * h), Math.abs(diameter * depth), Math.abs(h * depth))
    if (g === cube || g === round) {
      const small = area <= (this.posts ? 0.24 : 0.9)
      const short = Math.min(Math.abs(w), Math.abs(h), Math.abs(d))
      if (g === cube && (isWindow(pane) || isBulb(c) || (short <= 0.09 && area >= 0.28))) {
        const start = this.count + (short === Math.abs(w) ? 0 : short === Math.abs(h) ? 12 : 24)
        if (start > this.count) this.trim.push(this.count, start)
        if (start + 12 < this.count + n) this.trim.push(start + 12, this.count + n)
      } else if (small && !(this.posts && g === round)) {
        this.trim.push(this.count, this.count + n)
      }
    }
    if (g === round && Math.abs(w) <= .4) this.posts?.push(this.count)
    if (isBulb(c)) {
      this.fixtures?.push([x,y,z])
      this.lamps.push([this.count,n,2.4])
    } else if (isWindow(pane) && g===cube) {
      const glow=windowGlow(x,y,z,Math.max(w,d),h)
      if(glow) this.lamps.push([this.count,n,glow])
    }
    this.reserve(n)
    this.panes.fill(pane, this.count, this.count + n)
    // The three spare high bits carry a rectangular glass corner. Reuse
    // the cube's vertex UVs so rotated walls need no second UV buffer.
    if (g === cube && isWindow(pane) && pane !== 6 && h > .42 && Math.max(w,d) > .34) {
      const uv = g.attributes.uv.array
      for (let i = 0; i < n; i++) {
        const k = index[i] * 2
        this.panes[this.count + i] |= 32 + 64 * uv[k] + 128 * uv[k+1]
      }
    }
    const pos = this.p,
      rgb = this.c
    for (let i = 0, j = this.count * 3; i < n; i++, j += 3) {
      const k = 3 * (index ? index[i] : i),
        u = a[k],
        v = a[k + 1],
        r = a[k + 2]
      pos[j] = e[0] * u + e[4] * v + e[8] * r + x
      pos[j + 1] = e[1] * u + e[5] * v + e[9] * r + y
      pos[j + 2] = e[2] * u + e[6] * v + e[10] * r + z
      rgb[j] = color.r
      rgb[j + 1] = color.g
      rgb[j + 2] = color.b
    }
    this.count += n
  }
  box(...a) {
    this.shape(cube, ...a)
  }
  cyl(x, y, z, r, h, c) {
    this.shape(round, x, y, z, r, h, r, c)
  }
  quad(a, b, c, d, t, m = 1, room) {
    const pane=reflects(t)
    if(isWindow(pane)){
      const glow=room ?? windowGlow(...a,Math.hypot(b[0]-a[0],b[2]-a[2]),Math.abs(d[1]-a[1]))
      if(glow) this.lamps.push([this.count,6,glow])
    }
    for (const p of [a, b, c, a, c, d])
      this.vertex(...p, t, p === a || p === b ? m : 1)
    // Ivy is left off the distant version of its building.
    if (isIvy(pane)) this.trim.push(this.count - 6, this.count)
    // Arch fans and triangular lights must not get a border on each facet.
    if ((isWindow(pane) || isIvy(pane)) && pane !== 6 && a[1]===b[1] && c[1]===d[1] &&
        d[1]-a[1]>.42 && Math.hypot(b[0]-a[0],b[2]-a[2])>.34 &&
        a[0]===d[0] && a[2]===d[2] && b[0]===c[0] && b[2]===c[2]) {
      this.panes.set([pane+32,pane+96,pane+224,pane+32,pane+224,pane+160], this.count-6)
    }
  }
  // A flat shape that can be seen whole from its first corner, as a fan.
  fan(points, t, m = 1) {
    const pane = reflects(t), count = (points.length - 2) * 3
    if (isWindow(pane) && count > 0) {
      const xs = points.map((p) => p[0]), ys = points.map((p) => p[1]), zs = points.map((p) => p[2])
      const span = Math.hypot(Math.max(...xs) - Math.min(...xs), Math.max(...zs) - Math.min(...zs))
      const glow = windowGlow(...points[0], span, Math.max(...ys) - Math.min(...ys))
      if (glow) this.lamps.push([this.count, count, glow])
    }
    for (let k = 2; k < points.length; k++)
      for (const p of [points[0], points[k - 1], points[k]]) this.vertex(...p, t, m)
  }
  // Bake falloff on a small range of masonry vertices. Reuse the dusk
  // uniform and preserve any bulbs already authored in that range.
  uplight(start, intensity) {
    ;(this.uplights ??= []).push([start, this.count, intensity])
  }
  mesh(table, g) {
    if (!g) {
      g = packBatch(this, table)
      if (table) shareCorners(g)
    }
    const m = new T.Mesh(g, table ? architecture : mat)
    m.receiveShadow = m.castShadow = true
    return m
  }
}

// Seat each footprint on the terrain. The surveyed height is measured from
// the median ground under the building, which the mean of its corners
// approximates. The walls continue below that to the lowest corner.
function placeBuilding(o, ground) {
  const [l, t, r, d] = (o.bounds = bounds(o.p))
  let sum = 0, low = Infinity, area = 0
  o.p.forEach(([x, z], i) => {
    const level = ground(x, z), [X, Z] = o.p[(i + 1) % o.p.length]
    sum += level
    low = Math.min(low, level)
    area += x * Z - X * z
  })
  for (const ring of o.holes)
    ring.forEach(([x, z], i) => {
      const [X, Z] = ring[(i + 1) % ring.length]
      area += x * Z - X * z
    })
  o.area = Math.abs(area) / 2
  o.base = sum / o.p.length
  o.skirt = Math.max(4, o.base - low + 1.2)
  if (o.shell) {
    // Under a measured roof the walls are level and stop where they meet it.
    o.wallTops = wallTops(o, ground)
    o.h = Math.min(...o.wallTops)
    o.pitch = [0, 0]
    const high = shellHeight(o.shell)
    o.roofY = (x, z) => ground(x, z) + high(x, z) + .3
  }
  const f = (o.fabric = fabric(o))
  o.top = o.base + f.ridge + (f.pitched ? .3 : 1.1)
  // A tower or a higher block stands on whatever lies under it: the roof,
  // or a lower part that holds it.
  const parts = [], hipped = special(o)?.hipped
  for (const [p, top, eaves, peak] of [...(o.parts ?? [])].sort((one, two) => one[1] - two[1])) {
    const cx = p.reduce((sum, q) => sum + q[0], 0) / p.length, cz = p.reduce((sum, q) => sum + q[1], 0) / p.length
    let from = f.eave
    for (const under of parts) if (inside(under.p, cx, cz)) from = Math.max(from, under.fabric.eave)
    if (top - from < 1.5) continue
    let twice = 0
    p.forEach(([x, z], i) => {
      const [X, Z] = p[(i + 1) % p.length]
      twice += x * Z - X * z
    })
    parts.push({
      id: o.id, p, holes: [], base: o.base, skirt: 0, area: Math.abs(twice) / 2, bounds: bounds(p),
      from, peak, fabric: partFabric(f, top, eaves || (hipped ? top - hipped : 0)), top: o.base + Math.max(top, peak) + 1.1,
    })
  }
  if (parts.length) o.towers = parts
  return [(l + r) / 2, (t + d) / 2]
}

// The walls of one block: a building from the ground to its eaves, or a
// part of it from the roof it stands on.
function block(b, o, f, lift, slopes, gables) {
  const y = o.base + lift, height = f.eave - lift
  const skirt = lift ? 0 : o.skirt
  ;[o.p, ...o.holes].forEach((ring, k) =>
    ring.forEach(([x, z], i) => {
      const [X, Z] = ring[(i + 1) % ring.length],
        len = Math.hypot(X - x, Z - z)
      if (!len) return
      const a = (X - x) / len,
        c = (Z - z) / len
      // Outer rings run clockwise in the projected x,z plane.
      const d = wallFrame(b, x, y, z, a, c), pos = d.at
      const end = !k && gables?.has(i)
      // How far the roof stands above the eaves just inside the wall.
      const rise = slopes && ((u) => slopes(...pos(u, 0, -.04).filter((_, axis) => axis !== 1)))
      // A wall left open for a porch keeps only its gable.
      if (!k && !lift && o.open?.has(i)) {
        if (end) gableWall(f, { len, height }, d, rise)
        return
      }
      const w = {
        len, height: !k && !lift && o.wallTops ? o.wallTops[i] : height, lift, skirt, index: i, tower: o.tower,
        gable: end ? rise : null,
        opening: lift ? undefined : opening(o, x, z, a, c, len),
      }
      facade(o, f, w, d)
      if (!k && ivied[o.id]) ivy(o, w, d, a)
      if (o.shell) return
      if (!f.pitched) parapet(f, w, d)
      else if (end) gableWall(f, w, d, rise)
      else if (!k && slopes) {
        dormers(b, f, w, d, slopes)
        chimneys(f, w, d)
      }
    }))
}

function structure(b, o, ground) {
  const f = o.fabric, own = special(o)
  if (own?.whole?.(b, o, ground)) return
  let gables = f.pitched && (f.family === 'gothic' || f.family === 'house' || f.family === 'georgian' || f.family === 'classical')
    ? gableEnds(o, f.family === 'house' ? 11 : 15) : null
  const front = own?.plan?.(o)
  if (front !== undefined && f.pitched) gables = new Set([...(gables ?? []), front])
  block(b, o, f, 0, o.shell ? null : roof(b, o, f, gables), gables)
  if (o.shell) shellRoof(b, o, f, ground)
  own?.extra?.(b, o, f, ground)
  for (const part of o.towers ?? []) {
    if (own?.tower?.(b, o, part)) continue
    const pf = part.fabric
    // A small flat part of a Gothic hall is a tower, with turrets where the
    // survey found something standing above its deck.
    part.tower = f.family === 'gothic' && !pf.pitched && part.area < 420
    const ends = pf.pitched ? gableEnds(part, 18) : null
    block(b, part, pf, part.from, roof(b, part, pf, ends), ends)
    if (own?.crown?.(b, o, part)) continue
    if (part.tower && part.peak - pf.eave > 2.5 && part.p.length <= 8) {
      const radius = Math.min(1.5, Math.max(.6, Math.sqrt(part.area) * .1))
      for (const [x, z] of part.p)
        turret(b, x, o.base + pf.eave - 3, z, radius, part.peak - pf.eave + 3, pf)
    }
  }
  if (o.passages) lining(b, o, f)
  if ((f.family === 'ribbon' || f.family === 'brick' || f.family === 'glass') && !f.pitched && o.area > 500 && !o.shell) plant(b, o, f)
}

// Side walls and a soffit for the part of each passage inside the building.
// A side wall stops where another passage crosses or joins this one.
function lining(b, o, f) {
  const floor = o.base - o.skirt
  for (const passage of o.passages) {
    const { span, half, top } = passage
    const others = o.passages.filter((other) => other !== passage)
    for (let i = 1; i < span.length; i++) {
      const [x, z] = span[i - 1], [X, Z] = span[i], len = Math.hypot(X - x, Z - z)
      if (len < .2) continue
      const a = (X - x) / len, c = (Z - z) / len
      const at = (u, side, y) => [x + a * u - c * side * half, y, z + c * u + a * side * half]
      const within = (u) => inside(o.p, x + a * u, z + c * u) &&
        !o.holes.some((ring) => inside(ring, x + a * u, z + c * u))
      const clear = (u, side) => {
        const [px, , pz] = at(u, side, 0)
        return !others.some((other) => nearLine(other.span, px, pz, other.half - .05))
      }
      // Each stretch of the passage that a test holds for, a quarter metre at a time.
      const runs = (holds, draw) => {
        let start
        for (let u = 0; u <= len + .26; u += .25) {
          const here = u <= len && holds(u)
          if (here && start === undefined) start = u
          if (!here && start !== undefined) {
            if (u - .25 - start > .4) draw(start, u - .25)
            start = undefined
          }
        }
      }
      for (const side of [-1, 1])
        runs((u) => within(u) && clear(u, side), (start, end) =>
          b.quad(at(start, side, floor), at(end, side, floor), at(end, side, top), at(start, side, top), f.wall, .6))
      // A pointed vault under a Gothic hall, and a level soffit under any other.
      const vault = passage.crown
        ? arch(2, 1, passage.crown / crownOf(2), 6)
        : [[-1, 0], [1, 0]]
      runs(within, (start, end) => {
        for (let k = 1; k < vault.length; k++) {
          const [s0, y0] = vault[k - 1], [s1, y1] = vault[k]
          b.quad(at(start, s0, top + y0), at(end, s0, top + y0), at(end, s1, top + y1), at(start, s1, top + y1), f.trim, .7)
        }
      })
    }
  }
}

// Air handlers and vents on a flat laboratory roof, clear of the parapet.
function plant(b, o, f) {
  const [l, t, r, d] = o.bounds, y = o.base + f.eave
  const count = Math.min(9, Math.round(o.area / 420))
  for (let i = 0, tries = 0; i < count && tries < 60; tries++) {
    const x = l + f.rnd() * (r - l), z = t + f.rnd() * (d - t)
    const clear = [[0, 0], [-3.4, 0], [3.4, 0], [0, -3.4], [0, 3.4]].every(([u, v]) =>
      inside(o.p, x + u, z + v) && !o.holes.some((ring) => inside(ring, x + u, z + v)))
    if (!clear) continue
    const w = 1.8 + f.rnd() * 2.4, depth = 1.4 + f.rnd() * 1.6, tall = 1 + f.rnd() * 1.3
    b.box(x, y + tall / 2, z, w, tall, depth, '#b7bdb9', f.rnd() < .5 ? 0 : Math.PI / 2)
    i++
  }
}

async function landscape(scene, data, ground, g, steps, compact, pause, prepare, paved) {
  const buildingAt = buildingIndex(data.buildings)
  const canvas = document.createElement('canvas')
  // Scale the backing store before allocating the planting mask and readbacks.
  canvas.width = canvas.height = compact ? 2048 : 4096
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  const scale = canvas.width / frame.size
  ctx.scale(scale, scale)
  ctx.translate(frame.half - frame.x, frame.half - frame.z)
  const left = frame.x - frame.half, top = frame.z - frame.half
  const meadow = '#a3bd72'
  ctx.fillStyle = meadow
  ctx.fillRect(left, top, frame.size, frame.size)
  function disk(x, z, r, c) {
    ctx.fillStyle = c
    ctx.beginPath()
    ctx.arc(x, z, r, 0, tau)
    ctx.fill()
  }
  function line(p, c, w) {
    ctx.beginPath()
    p.forEach(([x, z]) => ctx.lineTo(x, z))
    ctx.strokeStyle = c
    ctx.lineWidth = w
    ctx.stroke()
  }
  function fill(ring, holes, c) {
    ctx.beginPath()
    for (const p of [ring, ...(holes ?? [])]) {
      p.forEach(([x, z], i) => (i ? ctx.lineTo(x, z) : ctx.moveTo(x, z)))
      ctx.closePath()
    }
    ctx.fillStyle = c
    ctx.fill('evenodd')
  }
  for (let i = 0; i < 80000; i++)
    disk(left + rnd() * frame.size, top + rnd() * frame.size, rnd() * 4, '#507e4220')
  await pause()
  // Later kinds lie on top: a pond in a lawn, a car park in a wood.
  const tones = { wood: '#6d8b50', grass: '#91bb60', pitch: '#86b85c', lot: '#84888a', paved: '#d3c9b6', water: '#3d7791' }
  for (const kind of Object.keys(tones))
    for (const [ring, k, , holes] of data.areas) if (k === kind) fill(ring, holes, tones[kind])
  ctx.lineCap = ctx.lineJoin = 'round'
  // A pavement either side of each street, then walks, then the carriageway.
  for (const [p, w, k] of data.paths) if (isStreet(k) && k !== 'service') line(p, '#c8c2b4', w + 3.6)
  // An archway is paved from wall to wall.
  // A walk that a bridge's deck carries is not on the ground.
  for (const [p, w, k, , cover] of data.paths)
    if (!isStreet(k) && cover !== 'span') line(p, k === 'track' ? '#c3b697' : '#d6ccb9', cover === 'arch' ? passageHalf(w) * 2 + .4 : w + .5)
  for (const [p, w, k] of data.paths) if (isStreet(k)) line(p, k === 'service' ? '#868a8c' : '#70767c', w)
  steps.pave(ctx)
  // Plain ground at the rim, which the terrain beyond the frame repeats.
  ctx.strokeStyle = meadow
  ctx.lineWidth = 12
  ctx.strokeRect(left, top, frame.size, frame.size)
  await pause()
  const planting = plantingField(ctx)
  await pause('Planting the trees…')

  const trees = []
  const crowded = canopySpacing(trees, 3.4)
  function grow(x, z, kind, height, conifer, crown) {
    if (!inSurvey(x, z, 5) || buildingAt(x, z) || paved(x, z, Math.max(.6, Math.min(1.6, height * .09))))
      return
    if (height > 5 && crowded(x, z)) return
    trees.push(conifer ? [x, z, 0, height, 0, 0, 'redwood', crown] : [x, z, kind, height, 0, 0, false, crown])
    const reach = height * (conifer ? .3 : .62)
    const shade = ctx.createRadialGradient(x, z, 0, x, z, reach)
    shade.addColorStop(0, '#1e2015a5')
    shade.addColorStop(0.15, '#1e20154a')
    shade.addColorStop(0.55, '#1e201523')
    shade.addColorStop(1, '#18201100')
    disk(x, z, reach, shade)
  }
  const broadleaf = () => (rnd() < .7 ? 0 : rnd() < .8 ? 3 : 4)
  // The survey gives each tree its height and the radius of its crown.
  for (const [x, z, evergreen, height, crown] of data.trees)
    grow(x, z, broadleaf(), height ?? 9 + rnd() * 8, evergreen, crown)
  // Until a surveyed canopy replaces it, fill in a likely one: dense in
  // mapped woodland, scattered over the University's grounds and lawns,
  // along residential streets and thinly through the town's gardens.
  if (data.trees.length < 2000) {
    function scatter(ring, holes, spacing, chance, low, high, conifers) {
      const [l, t, r, d] = bounds(ring)
      for (let x = l; x < r; x += spacing)
        for (let z = t; z < d; z += spacing) {
          const u = x + rnd() * spacing, v = z + rnd() * spacing, keep = rnd() < chance,
            height = low + rnd() * (high - low), conifer = rnd() < conifers
          if (keep && inside(ring, u, v) && !holes?.some((hole) => inside(hole, u, v)))
            grow(u, v, broadleaf(), height, conifer)
        }
    }
    for (const [ring, kind, , holes] of data.areas) {
      if (kind === 'wood') scatter(ring, holes, 8.5, .85, 11, 23, .12)
    }
    await pause()
    for (const [p, w, k] of data.paths) {
      if (k !== 'residential' && k !== 'tertiary') continue
      for (let i = 1; i < p.length; i++) {
        const [x, z] = p[i - 1], [X, Z] = p[i], len = Math.hypot(X - x, Z - z)
        if (len < 6) continue
        for (let u = 4 + rnd() * 6; u < len; u += 11 + rnd() * 7)
          for (const side of [-1, 1]) {
            const off = side * (w / 2 + 2.9)
            if (rnd() < .68)
              grow(x + (X - x) * u / len - (Z - z) / len * off, z + (Z - z) * u / len + (X - x) / len * off, broadleaf(), 8 + rnd() * 7)
          }
      }
    }
    await pause()
    for (const ring of data.grounds) scatter(ring, null, 15, .5, 9, 20, .1)
    await pause()
    for (const [ring, kind, , holes] of data.areas)
      if (kind === 'grass') scatter(ring, holes, 19, .4, 8, 17, .08)
    await pause()
    for (let x = left; x < left + frame.size; x += 23)
      for (let z = top; z < top + frame.size; z += 23) {
        const u = x + rnd() * 23, v = z + rnd() * 23, keep = rnd() < .42, height = 8 + rnd() * 9
        if (keep) grow(u, v, broadleaf(), height, rnd() < .12)
      }
  }
  await pause()
  const texture = new T.CanvasTexture(canvas)
  texture.colorSpace = T.SRGBColorSpace
  texture.anisotropy = 8
  const m = new T.Mesh(g, soil(texture, planting, poolsMap, nightLight))
  m.receiveShadow = true
  await pause()
  prepare(m)
  await pause()
  tileMesh(scene, m, 225)
  await pause()
  // Only the stem mesh is opaque. Both forks and leaves cast real shadows.
  const trunk = mat.clone()
  trunk.onBeforeCompile = bark
  const species = new T.Color()
  for (const [kind, conifer] of [[0, false], [3, false], [4, false], [0, 'redwood']]) {
    await pause()
    const b = new Batch()
    const canopy = tree(b, kind, rnd, false, conifer)
    const geometry = b.mesh().geometry
    const matches = (x, z, type) => type === kind
    const mine = trees.filter((t) => (t[6] ?? false) === conifer)
    for (const { list } of treeBatches(mine, matches)) {
      const inst = new T.InstancedMesh(geometry, trunk, list.length)
      list.forEach(([x, z, h, , , crown], i) => {
        const base = ground(x, z)
        obj.position.set(x, base - 0.12, z)
        // The model's crown is half as wide as it is scaled. A surveyed
        // crown is drawn a little full, since the peaks of a wide tree are
        // counted as several.
        const radius = conifer ? h * (.9 + rnd() * .2)
          : crown ? Math.min(1.4 * h, Math.max(.7 * h, 2.6 * crown))
          : h * (.88 + rnd() * .45)
        obj.scale.set(radius, h, radius * (0.91 + 0.17 * rnd()))
        obj.rotation.set(0, rnd() * tau, 0, 'ZXY')
        obj.updateMatrix()
        steps.contacts.circle(x, z, radius * (conifer ? .019 : .024), base - .3, base + h * .75)
        inst.setMatrixAt(i, obj.matrix)
        species.setRGB(0.82 + rnd() * 0.35, 0.88 + rnd() * 0.18, 0.86 + rnd() * 0.26)
        inst.setColorAt(i, species.multiplyScalar(0.73 + rnd() * 0.51))
      })
      inst.castShadow = inst.receiveShadow = true
      scene.add(clipped(inst, 760, 330))
      if (canopy) {
        const leaves = new T.InstancedMesh(canopy.geometry, canopy.material, list.length)
        leaves.instanceMatrix = inst.instanceMatrix
        leaves.instanceColor = inst.instanceColor
        leaves.receiveShadow = true
        leaves.castShadow = true
        if (canopy.shadow) leaves.customDepthMaterial = canopy.shadow
        scene.add(clipped(leaves, 760, 330))
      }
    }
  }
  return trees.length
}

export async function build(scene, data, terrain, compact, pause, prepare) {
  mapCourt(data)
  mapBridge(data)
  mapFields(data)
  const survey = graded(levelled(terrainSampler(terrain)))
  const g = await assemble(groundMesh(survey, terrainRows), pause),
    grid = terrainGrid(g),
    steps = stepIndex()
  const contacts = createContacts(), benches = []
  steps.contacts = contacts
  steps.bench = (x, z, y, w, d, yaw) => {
    const seat = { x, z, y, w, d, yaw }
    benches.push(seat)
    contacts.box(x, z, w, d, yaw, y - .65, y + .05, seat)
  }
  const ground = grid.elevation
  const fixtures = []
  await pause('Building the campus…')
  const table = finishTable()
  const chunks = new Map()
  let slice = performance.now()
  const sites = data.buildings.map((o) => placeBuilding(o, ground))
  mapPassages(data, ground, (o) => special(o)?.archway)
  for (const [i, o] of data.buildings.entries()) {
    if (performance.now() - slice > 32) {
      await pause()
      slice = performance.now()
    }
    const [x, z] = sites[i]
    const key = Math.floor(x / 120) + ',' + Math.floor(z / 120)
    if (!chunks.has(key)) chunks.set(key, new Batch(steps, fixtures))
    structure(chunks.get(key), o, ground)
  }
  // One opaque block warms the finish program for the rest.
  let prepared = false
  for (const b of chunks.values()) {
    if (performance.now() - slice > 32) {
      await pause()
      slice = performance.now()
    }
    const block = district(b.mesh(table), architecture)
    if (!prepared) {
      block.userData.prepareShader = true
      prepared = true
    }
    scene.add(block)
  }
  await pause('Laying paths and streets…')
  const decor = new Batch(steps, fixtures)
  decor.posts = []
  const flights = mappedStairs(decor, data, survey, ground)
  // Lamp posts beside the walks on the University's grounds, clear of
  // paving, water and buildings.
  const paved = plantingMask(data)
  const lamps = campusLamps(data, paved)
  for (const [x, z] of lamps) lampPost(decor, x, ground(x, z), z)
  outdoorCourt(decor, fixtures)
  streickerBridge(decor, ground, fixtures)
  // The playing fields' carpets, lines and lettering lie in the ground's own
  // plane, in sheets: carpet, lines, what is painted over lines, and the
  // pitcher's mound, which is heaped up from it.
  const sheets = [new Batch(), new Batch(), new Batch(), new Batch()]
  playingFields(sheets, decor, fixtures, ground)
  for (const [level, sheet] of sheets.entries()) {
    if (!sheet.count) continue
    const laid = packBatch(sheet)
    laid.userData.trim = sheet.trim
    const paint = sheet.mesh(null, laid)
    paint.material = painted(level + 1, level < 3)
    paint.castShadow = false
    tileMesh(scene, paint, 240)
  }
  const pools = new Batch()
  water(pools, data, ground)
  if (pools.count) {
    const sheet = pools.mesh(table)
    sheet.castShadow = false
    scene.add(sheet)
  }
  await pause()
  const trees = await landscape(scene, data, ground, g, steps, compact, pause, prepare, paved)
  await pause('Lighting the campus…')
  if (fixtures.length) poolsMap.value = lightMap(fixtures, ground, [...chunks.values(), decor], compact)
  else {
    poolsMap.value = new T.DataTexture(new Uint8Array(8), 2, 2, T.RGFormat)
    poolsMap.value.needsUpdate = true
  }
  await pause()
  if (decor.count) {
    const fittings = packBatch(decor, table)
    await pause()
    await assemble(cornerBatches(fittings), pause)
    const furniture = decor.mesh(table, fittings)
    await pause()
    await assemble(tileBatches(scene, furniture, 86, decor.posts, postLOD), pause)
  }
  finishes.value = table.texture()
  return Object.assign(walkingSurface(ground, steps), {
    contacts, benches, chairs: [], survey, census: { trees, flights, buildings: data.buildings.length, lamps: lamps.length },
  })
}

// Mapped water: the lake, the canal, ponds and fountain pools. Each lies
// level at the height the survey gives its surface, which the bare-earth
// model already flattens, and reflects the sky as glass does.
function water(b, data, ground) {
  const tone = '#315565'
  for (const [ring, kind, , holes = []] of data.areas) {
    if (kind !== 'water' || ring.length < 3) continue
    const levels = ring.map(([x, z]) => ground(x, z)).sort((one, two) => one - two)
    const y = levels[Math.floor(levels.length * .2)] + .1
    const points = [ring, ...holes].flat()
    const faces = T.ShapeUtils.triangulateShape(
      ring.map(([x, z]) => new T.Vector2(x, z)), holes.map((hole) => hole.map(([x, z]) => new T.Vector2(x, z))))
    for (const face of faces) for (const i of face) b.vertex(points[i][0], y, points[i][1], tone)
    for (const [x, z, tall] of fountains) if (inside(ring, x, z)) sculpture(b, x, y, z, tall)
  }
}

// The country beyond the campus, out to the horizon.
export function horizon(scene, terrain) {
  const g = horizonGeometry(terrain, regional(terrain))
  surveyNormals(g)
  const material = new T.MeshLambertMaterial({ vertexColors: true })
  material.onBeforeCompile = (shader) => {
    haze(shader)
    snowbound(shader)
  }
  const land = new T.Mesh(g, material)
  land.userData.horizon = true
  tileMesh(scene, land, 12000)
}
