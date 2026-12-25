import * as T from 'three'
import { airflow, presets, visibilityInterval, weatherKind } from './conditions'

// Shared uniforms, independent of the terrain material's construction order.
export const air = {
  wetPass: { value: false },
  airTime: { value: 0 },
  wind: { value: new T.Vector2() },
  rainShift: { value: new T.Vector2() },
  cloudShift: { value: new T.Vector2() },
  overcast: { value: 0 },
  damp: { value: 0 },
  rainfall: { value: 0 },
  skylight: { value: new T.Color() },
  sunward: { value: new T.Vector3() },
  rainField: { value: null },
  tile: { value: new T.Vector3() },
}

// A small, local height map clips rain inside buildings and below covered
// returns. Refresh in strips as the eye moves instead of sampling every drop.
export function canopyField(ground, buildingAt, n = 48) {
  const depths = new Float32Array(n * n)
  const texture = new T.DataTexture(depths, n, n, T.RedFormat, T.FloatType)
  texture.magFilter = texture.minFilter = T.NearestFilter
  const area = new T.Vector3()
  let left, top
  function update(position) {
    const x0 = Math.floor(position.x / 4) * 4 - n / 2 + 2
    const z0 = Math.floor(position.z / 4) * 4 - n / 2 + 2
    if (left === x0 && top === z0) return
    const dx = x0 - left,
      dz = z0 - top
    if (Math.abs(dz) < n && Math.abs(dx) < n) {
      const length = n - Math.abs(dx)
      for (let i = 0; i < n - Math.abs(dz); i++) {
        const j = dz < 0 ? n - i - 1 : i
        const dest = j * n + Math.max(0, -dx)
        const source = dest + dz * n + dx
        depths.copyWithin(dest, source, source + length)
      }
    }
    for (let z = 0; z < n; z++)
      for (let x = 0; x < n; x++) {
        if (x + dx >= 0 && x + dx < n && z + dz >= 0 && z + dz < n) continue
        const X = x0 + x + 0.5,
          Z = z0 + z + 0.5
        depths[z * n + x] = buildingAt.shelter(X, Z, ground(X, Z))
      }
    left = x0
    top = z0
    area.set(x0, z0, 1 / n)
    texture.needsUpdate = true
  }
  return { texture, area, update }
}

export function shower(scene, terrace = false) {
  // All streaks in a single call. Motion and wrapping stay on the GPU.
  const count = terrace ? 1120 : 2850
  const geometry = new T.BufferGeometry()
  const points = new Float32Array(count * 6)
  let seed = 1705
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  for (let i = 0; i < count; i++) {
    const x = random(),
      y = random(),
      z = random()
    points.set([x, y, z, x, y + 1, z], i * 6)
  }
  geometry.setAttribute('position', new T.BufferAttribute(points, 3))
  const material = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    defines: terrace ? { TERRACE: 1 } : {},
    uniforms: air,
    vertexShader: `
    uniform sampler2D rainField;
    uniform vec3 tile;
    uniform float airTime;
    uniform vec2 wind,rainShift;
    uniform vec3 skylight;
    varying float intensity;
    void main(){
      vec3 span=vec3(28.,15.,28.);
      vec3 flow=vec3(wind.x*.61,-7.1,wind.y*.61);
      // Wind changes gradually. Use a steady advection term rather than
      // multiplying accumulated time by the instantaneous gust amplitude.
      vec3 fall=vec3(rainShift.x,flow.y*airTime,rainShift.y);
      #ifdef TERRACE
        // Both horizontal axes reverse in the terrace's local frame.
        flow.xz*=-1.;
        fall.xz*=-1.;
      #endif
      vec3 offset=mod(fract(position)*span+fall-cameraPosition,span)-span*.5;
      vec3 source=offset+cameraPosition;
      #ifdef TERRACE
      float height=(source.x < -3.6 || source.z > 5.7 || source.z < -22.2) ? 0. : 20.;
      // The full upper wing runs over the shop and open passage.
      if(abs(source.x+2.2)<16.7 && abs(source.z+29.51)<7.44)height=10.66;
      if(abs(source.x)<1.55 && abs(source.z-6.32)<.94)height=3.21;
      #else
      float height=texture2D(rainField,(source.xz-tile.xy)*tile.z).r;
      #endif
      float strength=1.-smoothstep(.72,1.,max(max(abs(offset.x)/14.,abs(offset.z)/14.),abs(offset.y)/7.5));
      vec3 drop=source+flow*(.021+.017*position.x)*floor(position.y);
      intensity=strength*smoothstep(.0,.22,source.y-height)*smoothstep(.8,2.7,length(offset));
      gl_Position=projectionMatrix*viewMatrix*vec4(drop,1.);
    }`,
    fragmentShader: `
    uniform vec3 skylight;
    varying float intensity;
    void main(){
      gl_FragColor=vec4(mix(vec3(.56,.67,.83),skylight,.12),intensity*.28);
      #include <colorspace_fragment>
    }`,
  })
  const spray = new T.LineSegments(geometry, material)
  spray.frustumCulled = false
  spray.renderOrder = 115
  spray.name = 'Passing rain'
  scene.add(spray)
  return spray
}

export function weatherSystem(scene, ground, buildingAt, options) {
  scene.userData.outdoors = true
  let field,
    spray,
    last = 0,
    travel = 0,
    previousWind = options.wind
  // The same world also renders through indoor windows. That camera is
  // offset from the visitor's saved outdoor position, sometimes by a wing.
  scene.onBeforeRender = (_renderer, _scene, cam) => {
    if (air.damp.value) field.update(cam.position)
  }
  return {
    step(now, low, busy, shared) {
      const config = presets[weatherKind(options)]
      const seconds = now * 0.001
      const breeze = airflow(seconds, options.wind)
      air.wind.value.set(breeze.x, breeze.z)
      air.airTime.value = seconds
      // Integrate displacement. Multiplying a new speed by total session
      // time would teleport every cloud and raindrop as the slider moves.
      if(shared) travel=shared.travel+(now-shared.at)*.001*shared.wind
      else travel += (seconds - last) * previousWind
      last = seconds
      previousWind = options.wind
      air.cloudShift.value.set(-0.00094 * travel, 0.00034 * travel)
      air.rainShift.value.set((0.57 * travel) % 28, (-0.207 * travel) % 28)
      air.overcast.value = config.cloud
      air.rainfall.value = config.rain
      air.damp.value = config.wet
      if (config.wet && !field) {
        field = canopyField(ground, buildingAt)
        air.rainField.value = field.texture
        air.tile.value = field.area
      }
      if (config.rain) {
        spray ??= shower(scene)
        spray.geometry.setDrawRange(0, low ? 2700 : 5700)
        spray.visible = true
      } else if (spray) spray.visible = false
      return visibilityInterval(config, options.wind, low, busy)
    },
  }
}
