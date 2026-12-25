import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { lightweight } from './quality'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { Reflector } from 'three/addons/objects/Reflector.js'

// All the room's material maps are owned by the room. A batch may be shared
// by hundreds of individual objects, but it has just one GPU allocation.
export function painted(w, h, paint, options) {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  paint(canvas.getContext('2d', options), w, h)
  const tex = new T.CanvasTexture(canvas)
  tex.colorSpace = T.SRGBColorSpace
  tex.anisotropy = 4
  return tex
}

function oak(random) {
  const texture = painted(512, 512, (c) => {
    c.fillStyle = '#ffe3bd'
    c.fillRect(0, 0, 512, 512)
    for (let i = 0; i < 2300; i++) {
      const x = random() * 512,
        y = random() * 512,
        n = random() * 280
      c.fillStyle = i % 3 ? '#74380f16' : '#fff6df2c'
      for (let j = 0; j < 3; j++) c.fillRect(x, y - j * 512, 0.6 + random() * 2, n)
    }
    for (let i = 0; i < 28; i++) {
      const x = random() * 512
      c.fillStyle = '#7b390b18'
      c.fillRect(x, 0, random() * 10, 512)
    }
  })
  texture.wrapS = texture.wrapT = T.RepeatWrapping
  return texture
}

// At café scale a bottle cap does not need the radial subdivision of a
// table. Keep both outlines in one immutable buffer. Switching levels while
// inside the room or looking in through a window never allocates a new mesh.
function smallGeometry(shape, full) {
  const coarse =
    shape === 'drum' ? new T.CylinderGeometry(0.5, 0.5, 1, 8) : new T.SphereGeometry(0.5, 7, 5)
  const fineCount = full.index.count
  const lowCount = coarse.index.count
  const geometry = mergeGeometries([full, coarse])
  geometry.setDrawRange(0, fineCount)
  return {
    geometry,
    select(renderer) {
      if (lightweight(renderer.domElement.dataset.quality))
        geometry.setDrawRange(fineCount, lowCount)
      else geometry.setDrawRange(0, fineCount)
    },
  }
}

export function roomKit(seed, { smallParts = false, finishes } = {}) {
  const scene = new T.Scene(),
    assembly = new T.Group(),
    parts = new Map()
  const blocks = [],
    contacts = [],
    seats = []
  scene.add(assembly)
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const surface = {
    ...finishes,
    // Cove-lit timber viewed from below. The color on each slat carries
    // the local bounce light, independent of the outdoor solar direction.
    cove: () => new T.MeshBasicMaterial({ map: oak(random) }),
    metal: () => new T.MeshPhongMaterial({ color: 0xffffff, specular: 0x898985, shininess: 36 }),
    light: () => new T.MeshBasicMaterial(),
    glass: () =>
      new T.MeshPhongMaterial({
        transparent: true,
        opacity: 0.135,
        depthWrite: false,
        specular: 0xffffff,
        shininess: 77,
      }),
    granite: () => {
      const map = painted(512, 128, (c) => {
        c.fillStyle = '#453b35'
        c.fillRect(0, 0, 512, 128)
        const colors = ['#a18e71', '#211e1c', '#756b5e', '#c7b7a0', '#8e765b', '#241e1e']
        for (let i = 0; i < 11800; i++) {
          c.fillStyle = colors[i % colors.length]
          c.fillRect(random() * 512, random() * 128, 0.2 + random() * 1.18, 0.2 + random() * 1.29)
        }
      })
      return new T.MeshPhongMaterial({ map, specular: 0x968871, shininess: 69 })
    },
    fabric: () => {
      const map = painted(256, 256, (c) => {
        c.fillStyle = '#ad7250'
        c.fillRect(0, 0, 256, 256)
        const color = ['#a14c39', '#604d44', '#be925b', '#d99c58']
        for (let i = 0; i < 7; i++)
          for (let j = 0; j < 7; j++) {
            c.fillStyle = color[(i * 3 + j * 5) % 4]
            c.fillRect(37 * i + 4, 37 * j + 4, 29, 29)
            c.fillStyle = '#d6b28b'
            c.fillRect(37 * i + 11, 37 * j + 11, 14, 14)
          }
      })
      return new T.MeshLambertMaterial({ map })
    },
    wood: (grain = oak(random)) => {
      return new T.MeshPhongMaterial({
        map: grain,
        bumpMap: grain,
        bumpScale: 0.0021,
        specular: 0x261a10,
        shininess: 17,
      })
    },
  }
  // Angles are in radians. Yaw, then local pitch and roll.
  function put(shape, x, y, z, w, h, d, color, finish = 'matte', yaw = 0, pitch = 0, roll = 0) {
    const small =
      smallParts &&
      finish === 'matte' &&
      ((shape === 'drum' && Math.max(w, d) <= 0.14) ||
        (shape === 'oval' && Math.max(w, h, d) <= 0.26))
    const key = shape + '-' + finish + (small ? '-small' : '')
    if (!parts.has(key)) parts.set(key, { shape, finish, small, items: [] })
    parts.get(key).items.push([x, y, z, w, h, d, color, yaw, pitch, roll])
  }
  // Custom profiles remain in the same disposal and lighting pass as the basic shapes.
  function profile(shape, finish, custom, grain) {
    parts.set(shape + '-' + finish, { shape, finish, items: [], custom, grain })
    return (x, y, z, tint, yaw = 0) => put(shape, x, y, z, 1, 1, 1, tint, finish, yaw)
  }
  const box = (...args) => put('box', ...args)
  const rounded = (...args) => put('rounded', ...args)
  const drum = (...args) => put('drum', ...args)
  const oval = (...args) => put('oval', ...args)
  const cone = (...args) => put('cone', ...args)
  function solid(x, z, w, d, shadow = true, yaw = 0) {
    blocks.push([x, z, w / 2 + 0.23, d / 2 + 0.23, Math.cos(yaw), Math.sin(yaw)])
    if (shadow) contact(x, z, w, d, 0.36, yaw)
  }
  function contact(x, z, w, d, opacity = 0.36, yaw = 0) {
    contacts.push([x, z, w, d, opacity, yaw])
  }
  function blocked(x, z) {
    for (const [a, b, w, d, c, s] of blocks) {
      const dx = x - a,
        dz = z - b
      if (Math.abs(dx * c - dz * s) < w && Math.abs(dx * s + dz * c) < d) return true
    }
    return false
  }
  // Keep a rotated fixture, its signs, footprints and baked floor contacts
  // in the same frame without splitting the room's geometry batches.
  function fixture(x, z, yaw) {
    const c = Math.cos(yaw),
      s = Math.sin(yaw)
    const part =
      (draw) =>
      (u, y, v, w, h, d, color, finish, angle = 0, ...rest) =>
        draw(x + u * c + v * s, y, z - u * s + v * c, w, h, d, color, finish, angle + yaw, ...rest)
    return {
      box: part(box),
      rounded: part(rounded),
      drum: part(drum),
      oval: part(oval),
      cone: part(cone),
      panel: (u, y, v, w, h, tex, angle = 0, pitch = 0) =>
        panel(x + u * c + v * s, y, z - u * s + v * c, w, h, tex, yaw + angle, pitch),
      solid: (u, v, w, d, shadow) => solid(x + u * c + v * s, z - u * s + v * c, w, d, shadow, yaw),
    }
  }
  function panel(x, y, z, w, h, texture, yaw = 0, pitch = 0) {
    const mesh = new T.Mesh(
      new T.PlaneGeometry(w, h),
      new T.MeshBasicMaterial({
        map: texture,
        alphaTest: 0.35,
      }),
    )
    mesh.position.set(x, y, z)
    mesh.rotation.set(pitch, yaw, 0, 'YXZ')
    assembly.add(mesh)
    return mesh
  }
  function finish(target = assembly) {
    const materials = []
    const obj = new T.Object3D(),
      color = new T.Color()
    for (const { shape, finish, small, items, custom, grain } of parts.values()) {
      const geometry =
        custom ??
        (shape === 'rounded'
          ? new RoundedBoxGeometry(1, 1, 1, 1, 0.095)
          : shape === 'oval'
            ? new T.SphereGeometry(0.5, 10, 7)
            : shape === 'drum'
              ? new T.CylinderGeometry(0.5, 0.5, 1, 16)
              : shape === 'cone'
                ? new T.CylinderGeometry(0.39, 0.5, 1, 12)
                : new T.BoxGeometry())
      // Both round and rectangular tables can share a room-specific finish.
      const shared = (custom || finishes?.[finish]) && !grain
      let material = shared && materials.find((m) => m.name === finish)
      if (!material) {
        material = surface[finish]?.(grain) || new T.MeshLambertMaterial()
        material.name = finish
        materials.push(material)
      }
      const detail = small && smallGeometry(shape, geometry)
      const mesh = new T.InstancedMesh(detail ? detail.geometry : geometry, material, items.length)
      if (detail) mesh.onBeforeRender = detail.select
      mesh.name = (small ? 'small ' : '') + shape + ' ' + finish
      items.forEach(([x, y, z, w, h, d, tint, yaw, pitch, roll], i) => {
        obj.position.set(x, y, z)
        obj.rotation.set(pitch, yaw, roll, 'YXZ')
        obj.scale.set(w, h, d)
        obj.updateMatrix()
        mesh.setMatrixAt(i, obj.matrix)
        mesh.setColorAt(i, color.set(tint))
      })
      target.add(mesh)
    }
    parts.clear()
    return materials
  }
  function dispose() {
    const resources = new Set()
    scene.traverse((o) => {
      if (!o.isMesh) return
      resources.add(o.geometry)
      if (o.isInstancedMesh || o.isReflector) resources.add(o)
      if (!o.isReflector) resources.add(o.material)
      if (o.material.map) resources.add(o.material.map)
    })
    resources.forEach((r) => r.dispose())
    scene.clear()
  }
  return {
    scene,
    assembly,
    random,
    fixture,
    profile,
    solid,
    contact,
    blocked,
    contacts,
    seats,
    panel,
    box,
    rounded,
    drum,
    cone,
    oval,
    finish,
    dispose,
  }
}

// Submit a first batch of programs together. On a cold jump this lets the
// driver start linking before the first material needs its uniform locations.
// Reflections and the onscreen Low view use different output colour spaces.
export function prepareRoom(renderer, scene, cam, mirror, subject = scene) {
  if (!mirror) {
    renderer.compile(subject, cam, scene)
    return
  }
  const target = renderer.getRenderTarget()
  try {
    renderer.setRenderTarget(mirror.getRenderTarget())
    renderer.compile(subject, cam, scene)
  } finally {
    renderer.setRenderTarget(target)
  }
}

// Work between frames as the visitor approaches. The linear floor pass
// needs different shader variants from those used for the final display.
// The caller cancels any pending stages before entering or disposing.
export function warmRoom(renderer, scene, cam, mirror, { subject = scene, next, probe, prepareModel } = {}) {
  const maps = new Set()
  subject.traverse(({ material }) => {
    const map = material?.map
    if (map?.isCanvasTexture || map?.isDataTexture) maps.add(map)
  })
  const textures = Array.from(maps)
  textures.sort((a, b) => a.image.width * a.image.height - b.image.width * b.image.height)
  function upload() {
    const start = performance.now()
    let count = 0
    while (textures.length && count++ < 4 && performance.now() - start < 2.4)
      renderer.initTexture(textures.pop())
    return textures.length ? upload : next
  }
  // Through the windows, the campus draws the furniture without an indoor
  // reflection. compileAsync selects its programs synchronously, then polls
  // for completion. Restore the street materials before the next draw.
  function link(compile) {
    try {
      probe?.prepare()
      compile()
    } finally {
      probe?.clear()
    }
  }
  function display() {
    // A postprocessed view draws into a linear target. Use that view's
    // compiler when supplied so the first frame can reuse this stage.
    link(() => {
      if (prepareModel) prepareModel(subject, scene, cam)
      else renderer.compileAsync(subject, cam, scene)
    })
    return upload
  }
  if (!mirror || lightweight(renderer.domElement.dataset.quality)) return display
  return () => {
    link(() => prepareRoom(renderer, scene, cam, mirror, subject))
    return display
  }
}

// Take a small local reflection at the counter. The probe excludes reflective
// meshes and the planar mirror itself so it never samples its render target.
// Keep the same map until a substantial change from daytime to night.
export function counterProbe(scene, materials, dry, position = [1.17, 1.59, 0.235]) {
  const reflect = materials.filter((m) => m.isMeshPhongMaterial && !m.map)
  const excluded = []
  scene.traverse((obj) => {
    if (obj.isReflector || reflect.includes(obj.material)) excluded.push(obj)
  })
  let target, probe, bright
  function attach(map) {
    for (const mat of reflect) {
      if (mat.envMap === map) continue
      mat.envMap = map
      mat.combine = T.MixOperation
      mat.reflectivity = mat.transparent ? 0.39 : 0.195
      mat.needsUpdate = true
    }
  }
  // Link the reflective materials on approach. Wait for the actual visit
  // before capturing the six faces in the current light.
  function prepare() {
    if (!probe) {
      target = new T.WebGLCubeRenderTarget(96, {
        generateMipmaps: true,
        minFilter: T.LinearMipmapLinearFilter,
      })
      probe = new T.CubeCamera(0.07, 66, target)
      probe.position.set(...position)
      probe.layers.enable(2)
    }
    attach(target.texture)
  }
  function update(renderer, day, low, fullCrowd) {
    if (!renderer || low) return attach(null)
    const next = day > (bright === undefined ? 0.5 : bright ? 0.23 : 0.77)
    prepare()
    if (next === bright) return
    // The counter reflects the whole room, including people behind the viewer.
    fullCrowd?.(day)
    const visibility = excluded.map((o) => o.visible)
    const shadows = renderer.shadowMap.needsUpdate,
      wasDry = dry.visible
    try {
      for (const obj of excluded) obj.visible = false
      dry.visible = true
      renderer.shadowMap.needsUpdate = false
      probe.update(renderer, scene)
    } finally {
      renderer.shadowMap.needsUpdate = shadows
      dry.visible = wasDry
      excluded.forEach((obj, i) => {
        obj.visible = visibility[i]
      })
    }
    bright = next
  }
  return { prepare, update, clear: () => attach(null), dispose: () => target?.dispose() }
}

// Bake two scales of contact shading into a polished floor.
// The reflection is intentionally diffuse. Low uses the same floor without
// the extra pass and without changing the position of any objects.
export function polishedFloor(
  { scene, random, contacts },
  left,
  back,
  width,
  depth,
  finish,
) {
  const [widthPx, heightPx] = finish.resolution ?? [1024, 1536]
  const [reflectionWidth, reflectionHeight] = finish.reflectionSize ?? [384, 240]
  const paint = (c, w, h) => {
    if (finish.color) {
      // A quarter-size tile keeps the same fine aggregate density. Leave
      // joints, room-specific art and furniture contacts at full resolution.
      const tile = document.createElement('canvas')
      tile.width = w / 4
      tile.height = h / 4
      const t = tile.getContext('2d', { willReadFrequently: true })
      t.fillStyle = finish.color
      t.fillRect(0, 0, tile.width, tile.height)
      for (let i = 0; i < 38000 / 16; i++) {
        t.fillStyle = i % 2 ? '#ffffff0e' : '#382e2010'
        t.fillRect(random() * tile.width, random() * tile.height, random() * 3, random() * 2)
      }
      c.fillStyle = c.createPattern(tile, 'repeat')
      c.fillRect(0, 0, w, h)
    }
    c.scale(w / width, h / depth)
    c.translate(-left, -back)
    if (finish.color) {
      c.fillStyle = '#261c0d32'
      for (let z = back; z < back + depth; z += 2.34) c.fillRect(left, z, width, 0.009)
      for (let x = left; x < left + width; x += 2.34) c.fillRect(x, back, 0.009, depth)
    }
    finish.paint?.(c)
    for (const [x, z, a, b, opacity, yaw] of contacts) {
      if (yaw) {
        c.save()
        c.translate(x, z)
        c.rotate(-yaw)
        c.translate(-x, -z)
      }
      c.shadowColor = '#241910'
      c.fillStyle = '#241910'
      for (const blur of [28, 7]) {
        c.globalAlpha = opacity * (blur === 7 ? 0.94 : 0.64)
        c.shadowBlur = blur
        c.fillRect(x - a / 2, z - b / 2, a, b)
      }
      if (yaw) c.restore()
    }
  }
  // Two blurs per furniture contact can stall the graphics queue. Prefer
  // CPU-backed canvases for furnished rooms. Large open surfaces like the
  // gym's maple court upload faster with the default backing.
  const backing = contacts.length >= 20 ? { willReadFrequently: true } : undefined
  const texture = painted(widthPx, heightPx, paint, backing)
  let plane
  if (finish.outline) {
    // One shared outline for the reflective and dry floor. Keep UVs tied
    // to the same world coordinates as the contact map, also at recesses.
    const path = new T.Shape(
      finish.outline.map(([x, z]) => new T.Vector2(x - left - width / 2, back + depth / 2 - z)),
    )
    plane = new T.ShapeGeometry(path)
    const { position, uv } = plane.attributes
    for (let i = 0; i < position.count; i++)
      uv.setXY(i, position.getX(i) / width + 0.5, position.getY(i) / depth + 0.5)
  } else if (finish.ramp) {
    plane = new T.PlaneGeometry(width, depth, 48, 48)
    const { position } = plane.attributes
    for (let i = 0; i < position.count; i++) {
      const x = left + width / 2 + position.getX(i)
      const z = back + depth / 2 - position.getY(i)
      position.setZ(i, finish.ramp(x, z))
    }
    plane.computeVertexNormals()
  } else plane = new T.PlaneGeometry(width, depth)
  const dry = new T.Mesh(plane, new T.MeshBasicMaterial({ map: texture }))
  dry.rotation.x = -Math.PI / 2
  dry.position.set(left + width / 2, 0, back + depth / 2)
  const shader = {
    ...Reflector.ReflectorShader,
    vertexShader: `
      uniform mat4 textureMatrix;
      varying vec4 projection;
      varying vec2 coord;
      varying vec3 viewPos, floorNormal;
      void main(){
        coord=uv;
        projection=textureMatrix*vec4(position,1.);
        vec4 p=modelViewMatrix*vec4(position,1.);
        viewPos=p.xyz; floorNormal=normalMatrix*normal;
        gl_Position=projectionMatrix*p;
      }`,
    fragmentShader: `
      uniform sampler2D tDiffuse, slab;
      uniform float daylight;
      uniform vec3 sun;
      varying vec4 projection;
      varying vec2 coord;
      varying vec3 viewPos, floorNormal;
      ${finish.functions ?? ''}
      void main() {
        float fresnel=1.-abs(dot(normalize(viewPos),floorNormal));
        bool glossy=${finish.glossy ?? 'true'};
        vec2 st=vec2(0.);
        vec3 blur=vec3(0.);
        if (glossy) {
          st=projection.xy/projection.w;
          vec2 spread=vec2(.003,.005)*${(finish.roughness ?? 1).toFixed(3)};
          for(int i=-2;i<=2;i++) {
            for(int j=-1;j<=1;j++) {
              blur+=texture2D(tDiffuse,st+vec2(float(j),float(i))*spread).rgb;
            }
          }
        }
        vec3 base=texture2D(slab,coord).rgb;
        ${finish.light}
        gl_FragColor=vec4(mix(lit,blur/15.,glossy ? reflection : 0.),1.);
        #include <colorspace_fragment>
      }`,
  }
  const mirror = new Reflector(plane, {
    shader,
    textureWidth: reflectionWidth,
    textureHeight: reflectionHeight,
    multisample: 0,
  })
  mirror.material.uniforms.slab = { value: texture }
  mirror.material.uniforms.daylight = { value: 1 }
  mirror.material.uniforms.sun = { value: new T.Vector3() }
  mirror.position.copy(dry.position)
  mirror.rotation.copy(dry.rotation)
  scene.add(mirror, dry)
  function update(daylight, low, dir) {
    mirror.material.uniforms.sun.value.set(-dir[0], dir[1], -dir[2])
    dry.visible = low
    mirror.visible = !low
    mirror.material.uniforms.daylight.value = daylight
    if (!finish.litWhenDry) dry.material.color.setScalar(0.5 + daylight * 0.55)
  }
  return { mirror, dry, update }
}
