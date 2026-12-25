import * as T from 'three'
import { lightweight } from './quality'
import { batchCorners, complete } from './loadSlices'

const courtyardProjection = new T.Matrix4()

// From enclosed ground-floor rooms the opposite wing fills the horizon.
// Limit the tile and foliage search, but draw the sky and mountain profiles
// at their real distances. Maximum retains the full outdoor detail pass.
export function cullCourtyard(view, cull, shadow, maximum) {
  if (maximum) return cull(view.position, false, view, shadow, true)
  const far = view.far
  try {
    courtyardProjection.copy(view.projectionMatrix)
    view.far = Math.min(far, 184)
    view.updateProjectionMatrix()
    cull(view.position, true, view, shadow, false, courtyardProjection)
  } finally {
    view.far = far
    view.updateProjectionMatrix()
  }
}

// An indoor pass can request compact geometry even on a High display.
function detailRange(level, low) {
  if (low) return level === 'performance' ? 45 : 36
  return level === 'balanced' ? 54 : 84
}

// Static campus positions are packed XYZ triples. A single min/max pass
// gives both distance levels their box and the center for Three's sphere.
function districtBounds(g) {
  const a = g.attributes.position
  if (
    !(a.array instanceof Float32Array) ||
    a.isInterleavedBufferAttribute ||
    a.normalized ||
    a.itemSize !== 3 ||
    g.morphAttributes.position
  ) {
    g.computeBoundingBox()
    g.computeBoundingSphere()
    return
  }
  const p = a.array
  let l = Infinity,
    b = Infinity,
    n = Infinity,
    r = -Infinity,
    t = -Infinity,
    s = -Infinity
  for (let i = 0; i < p.length; i += 3) {
    const x = p[i],
      y = p[i + 1],
      z = p[i + 2]
    l = Math.min(l, x)
    r = Math.max(r, x)
    b = Math.min(b, y)
    t = Math.max(t, y)
    n = Math.min(n, z)
    s = Math.max(s, z)
  }
  const box = new T.Box3(new T.Vector3(l, b, n), new T.Vector3(r, t, s))
  const center = box.getCenter(new T.Vector3())
  let radius = 0
  for (let i = 0; i < p.length; i += 3) {
    const x = center.x - p[i],
      y = center.y - p[i + 1],
      z = center.z - p[i + 2]
    radius = Math.max(radius, x * x + y * y + z * z)
  }
  g.boundingBox = box
  g.boundingSphere = new T.Sphere(center, Math.sqrt(radius))
}

// Static blocks share position and colour buffers across distance levels.
// Only the compact list of indices changes. A narrow triangle can span a
// whole roof, so omit only authored trim or thin edge faces.
export function district(mesh, farMaterial) {
  const g = mesh.geometry
  districtBounds(g)
  const trim = g.userData.trim ?? [], source = g.index?.array
  const total = source?.length ?? g.attributes.position.count
  let kept = total
  for (let i = 0; i < trim.length; i += 2) kept -= trim[i+1] - trim[i]
  const far = new T.BufferGeometry()
  for (const [name, attribute] of Object.entries(g.attributes))
    far.setAttribute(name, attribute)
  if (!trim.length) far.setIndex(g.index)
  else {
    const Index = g.attributes.position.count > 65535 ? Uint32Array : Uint16Array
    const index = new Index(kept)
    let start = 0, next = 0
    for (let i = 0; i <= trim.length; i += 2) {
      const end = trim[i] ?? total
      for (let k = start; k < end; k++) index[next++] = source ? source[k] : k
      start = trim[i+1]
    }
    far.setIndex(new T.BufferAttribute(index, 1))
  }
  far.boundingSphere = g.boundingSphere
  far.boundingBox = g.boundingBox
  mesh.userData.districtInRange = true
  const nearMat = mesh.material
  mesh.userData.range = (eye, low, maximum, level) => {
    const dist = g.boundingBox.distanceToPoint(eye)
    const limit = maximum ? 345 : detailRange(level, low)
    const near = dist < limit + (mesh.geometry === g ? 6 : -6)
    mesh.geometry = near ? g : far
    mesh.material = near ? nearMat : farMaterial
    mesh.visible = mesh.userData.districtInRange = dist < (low ? 435 : maximum ? 1020 : 735)
    mesh.userData.away = dist
    mesh.castShadow = dist < castRange(low)
  }
  return mesh
}
// Buildings this near the visitor cast into the sharp shadow picture.
const castRange = (low) => (low ? 85 : 330)
export function clipped(mesh, max, lowMax = max * 0.72) {
  // Batched instances and world-space detail meshes have separate bounds.
  const source = mesh.isInstancedMesh ? mesh : mesh.geometry
  source.computeBoundingSphere()
  const { center, radius } = source.boundingSphere
  mesh.userData.range = (eye, low, maximum) => {
    mesh.visible = eye.distanceTo(center) - radius < (low ? lowMax : maximum ? max * 1.4 : max)
  }
  return mesh
}
// Foliage tiles can straddle both sides of the camera. Keep one immutable
// source per attribute, including trees whose crowns share trunk transforms.
function visibleInstances(meshes) {
  const first = meshes[0],
    count = first.count
  const attributes = new Map(),
    local = new T.Box3(),
    matrix = new T.Matrix4()
  for (const m of meshes) {
    if (!m.geometry.boundingBox) m.geometry.computeBoundingBox()
    local.union(m.geometry.boundingBox)
    for (const attr of [m.instanceMatrix, m.instanceColor]) {
      if (!attr || attributes.has(attr)) continue
      attributes.set(attr, attr.array.slice())
      attr.setUsage(T.DynamicDrawUsage)
    }
  }
  const slots = new Int32Array(count)
  const bounds = Array.from({ length: count }, (_, i) => {
    slots[i] = i
    first.getMatrixAt(i, matrix)
    return local.clone().applyMatrix4(matrix)
  })
  const tile = new T.Box3()
  for (const box of bounds) tile.union(box)
  return (frustum, shadow) => {
    if (!meshes.some((m) => m.visible)) return
    // Retain even off-screen casters when rebuilding the shadow map.
    const all = shadow && meshes.some((m) => m.castShadow)
    let n = 0,
      start = count, end = 0
    if (all || frustum.intersectsBox(tile)) {
      for (let i = 0; i < count; i++) {
        if (!all && !frustum.intersectsBox(bounds[i])) continue
        if (slots[n] !== i) {
          slots[n] = i
          for (const [attr, source] of attributes) {
            const stride = attr.itemSize
            for (let k = 0; k < stride; k++)
              attr.array[n * stride + k] = source[i * stride + k]
          }
          start = Math.min(start, n)
          end = n + 1
        }
        n++
      }
    }
    // An off-camera batch can accumulate pending edits before its next
    // GPU upload. Coalesce those edits with this frame's changed slots.
    if (end > start) for (const attr of attributes.keys()) {
      const pending = attr.updateRanges[0]
      const from = Math.min(start * attr.itemSize, pending?.start ?? Infinity)
      const to = Math.max(end * attr.itemSize, pending ? pending.start + pending.count : 0)
      attr.clearUpdateRanges()
      attr.addUpdateRange(from, to - from)
      attr.needsUpdate = true
    }
    for (const mesh of meshes) mesh.count = n
  }
}

export function ranges(scene, drawWalkers) {
  const changes = [],
    groups = new Map(),
    districts = [],
    tiles = []
  for (const m of scene.children) {
    if (m.userData.districtInRange !== undefined) districts.push(m)
    if (m.userData.range) changes.push(m.userData.range)
    if (m.isInstancedMesh && m.userData.range) {
      if (!groups.has(m.instanceMatrix)) groups.set(m.instanceMatrix, [])
      groups.get(m.instanceMatrix).push(m)
    }
    if (m.userData.staticTile) tiles.push(m)
  }
  const batches = Array.from(groups.values(), visibleInstances)
  const mirrors = scene.children.filter((o) => o.isReflector)
  const reflection = new T.Box3()
  let lowPlane, highPlane
  // A tree behind the visible shoreline may still appear in a pool.
  // Include the union of mirrored bounds for all in-view water heights.
  const view = {
    intersectsBox(box) {
      if (frustum.intersectsBox(box)) return true
      if (lowPlane > highPlane) return false
      reflection.copy(box)
      reflection.min.y = 2 * lowPlane - box.max.y
      reflection.max.y = 2 * highPlane - box.min.y
      return frustum.intersectsBox(reflection)
    },
  }
  const frustum = new T.Frustum(),
    projection = new T.Matrix4()
  let current = null, maxDetail = false, profile
  const last = new T.Vector3()
  return (eye, low, cam, shadow = false, maximum = false, skyline) => {
    const level = scene.userData.graphics
    if (profile !== level || current !== low || maxDetail !== maximum || eye.distanceToSquared(last) >= 9) {
      profile = level
      current = low
      maxDetail = maximum
      last.copy(eye)
      for (const change of changes) change(eye, low, maximum, level)
    }
    if (!cam) {
      drawWalkers?.(null, eye)
      for (const m of districts) m.visible = m.userData.districtInRange
      return
    }
    cam.updateMatrixWorld()
    frustum.setFromProjectionMatrix(
      projection.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse),
    )
    lowPlane = Infinity
    highPlane = -Infinity
    // A courtyard can use compact geometry through a window even while
    // the active renderer still draws reflections in the water.
    const reflections = level ? !lightweight(level) : !low
    if (reflections) for (const m of mirrors) {
      m.updateMatrixWorld()
      if (!frustum.intersectsObject(m) || (m.userData.inView && !m.userData.inView(eye, frustum))) continue
      lowPlane = Math.min(lowPlane, m.position.y)
      highPlane = Math.max(highPlane, m.position.y)
    }
    drawWalkers?.(view, eye)
    for (const update of batches) update(view, shadow)
    for (const m of tiles)
      m.visible =
        (shadow && m.castShadow) || view.intersectsBox(m.geometry.boundingBox)
    if (skyline) frustum.setFromProjectionMatrix(projection.multiplyMatrices(skyline, cam.matrixWorldInverse))
    // The architecture batches are in campus coordinates. A tall hall or
    // narrow wing has a very loose sphere. Recheck its exact bounds on
    // turns, including reflected views and offscreen shadow casters.
    // A number for shadow is the reach of the wide shadow picture, which
    // takes in every building that far out instead of the near ones only.
    for (const m of districts) {
      if (shadow) m.castShadow = m.userData.away < (shadow === true ? castRange(low) : shadow)
      m.visible = m.userData.districtInRange &&
        ((shadow && m.castShadow) || view.intersectsBox(m.geometry.boundingBox))
    }
  }
}

// Tile existing triangles, sharing all vertex attributes. The camera and
// shadow frusta can reject whole tiles without simplifying the surface.
export function tileMesh(...args) {
  return complete(tileBatches(...args))
}

export function* tileBatches(scene, mesh, size, posts = [], lod) {
  const g = mesh.geometry,
    p = g.attributes.position.array,
    index = g.index?.array
  const bins = new Map()
  // Keep each post in one bin, even where a tile boundary cuts it.
  const trim = g.userData.trim ?? []
  let cursor = 0, end = -1, cut = 0
  const length = index?.length ?? p.length / 3
  function place(start, stop) {
    for (let i = start; i < stop; i += 3) {
      const a = index ? index[i] : i,
        b = index ? index[i + 1] : i + 1,
        c = index ? index[i + 2] : i + 2
      if (i === end) cursor++
      const first = posts[cursor]
      if (i === first) end = i + lod.count
      while (cut < trim.length && i >= trim[cut + 1]) cut += 2
      const detail = i < end || (cut < trim.length && i >= trim[cut])
      const anchor = i < end ? (index ? index[first] : first) : a
      const key =
        Math.floor(p[3 * anchor] / size) * 1000 + Math.floor(p[3 * anchor + 2] / size)
      let bin = bins.get(key)
      if (!bin) {
        bin = { indices: [], details: [], coarse: [], bounds: new T.Box3() }
        bins.set(key, bin)
      }
      if (i === first) for (const offset of lod.simplified)
        bin.coarse.push(index ? index[i + offset] : i + offset)
      const list = detail ? bin.details : bin.indices
      list.push(a, b, c)
      const { min, max } = bin.bounds
      for (let j = i; j < i + 3; j++) {
        const k = 3 * (index ? index[j] : j)
        min.x = Math.min(min.x, p[k])
        min.y = Math.min(min.y, p[k + 1])
        min.z = Math.min(min.z, p[k + 2])
        max.x = Math.max(max.x, p[k])
        max.y = Math.max(max.y, p[k + 1])
        max.z = Math.max(max.z, p[k + 2])
      }
    }
  }
  for (let start = 0; start < length; start += batchCorners) {
    if (start) yield
    place(start, Math.min(length, start + batchCorners))
  }
  for (const { indices, details, coarse, bounds } of bins.values()) {
    const tile = new T.BufferGeometry()
    for (const [name, attr] of Object.entries(g.attributes))
      tile.setAttribute(name, attr)
    // Slide a single draw range over [coarse posts, unchanged faces, fine
    // posts]. Poles, lamps, bench legs and support structures never vanish.
    const full = indices.length + details.length
    const far = indices.length + coarse.length
    const data = g.attributes.position.count > 65535 ? new Uint32Array(full + coarse.length) : new Uint16Array(full + coarse.length)
    data.set(coarse)
    data.set(indices, coarse.length)
    data.set(details, far)
    tile.setIndex(new T.BufferAttribute(data, 1))
    tile.boundingBox = bounds
    tile.boundingSphere = bounds.getBoundingSphere(new T.Sphere())
    const m = new T.Mesh(tile, mesh.material)
    m.receiveShadow = mesh.receiveShadow
    m.castShadow = mesh.castShadow
    // Distant hills use the renderer's full frustum even when a window
    // temporarily shortens the search radius for campus detail.
    m.userData.staticTile = !mesh.userData.horizon
    if (details.length) {
      let near = true
      tile.setDrawRange(coarse.length, full)
      m.userData.range = (eye, low, maximum, level) => {
        const limit = maximum ? 360 : detailRange(level, low)
        near = bounds.distanceToPoint(eye) < limit + (near ? 9 : -9)
        tile.setDrawRange(near ? coarse.length : 0, near ? full : far)
      }
    }
    m.matrixAutoUpdate = false
    scene.add(m)
  }
}
