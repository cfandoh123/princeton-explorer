import * as T from 'three'
import { airflow, presets, visibilityInterval, weatherKind } from './conditions'
import { settleSnow, snow } from './season'

// Shared uniforms, independent of the terrain material's construction order.
export const air = {
  wetPass: { value: false },
  airTime: { value: 0 },
  wind: { value: new T.Vector2() },
  rainShift: { value: new T.Vector2() },
  snowShift: { value: new T.Vector2() },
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

// How far a point is under cover, from the same height map: 0 in the open
// and 1 beneath a roof. Blend the four nearest texels explicitly so phones
// do not require linearly filtered float data.
export const shelterPars = `
uniform sampler2D rainField;
uniform vec3 tile;
float sheltered(vec3 point){
  vec2 cell=(point.xz-tile.xy)*tile.z;
  float edge=max(abs(cell.x-.5),abs(cell.y-.5));
  if(edge>=.48)return 0.;
  vec2 ij=cell/tile.z-.5;
  vec2 o=(floor(ij)+.5)*tile.z;
  vec2 jump=vec2(tile.z,0.);
  vec4 heights=vec4(texture2D(rainField,o).r,texture2D(rainField,o+jump.xy).r,
                    texture2D(rainField,o+jump.yx).r,texture2D(rainField,o+jump.xx).r);
  vec4 covered=smoothstep(.75,1.35,heights-point.y);
  vec2 w=fract(ij);
  vec2 pair=mix(covered.xz,covered.yw,w.x);
  return mix(pair.x,pair.y,w.y)*(1.-smoothstep(.34,.48,edge));
}
`

// Falling snow: flakes in one call, as the rain is. Each drifts down at its
// own pace, swaying, and is carried on the wind. They wrap about the eye,
// and none falls indoors or under a roof.
export function flurry(scene) {
  const count = 22000
  const geometry = new T.BufferGeometry()
  const points = new Float32Array(count * 3)
  let seed = 2311
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  for (let i = 0; i < count * 3; i++) points[i] = random()
  geometry.setAttribute('position', new T.BufferAttribute(points, 3))
  const material = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { ...air, ratio: { value: 1 }, tall: { value: 760 } },
    vertexShader: `
    uniform sampler2D rainField;
    uniform vec3 tile;
    uniform float airTime,ratio,tall;
    uniform vec2 snowShift;
    varying float intensity;
    void main(){
      vec3 span=vec3(30.,18.,30.);
      // Three numbers of the flake's own.
      vec3 own=fract(position*vec3(7.13,5.71,3.37)+position.yzx);
      float pace=1.+.9*own.x;
      // The wind carries a flake along with it as it falls.
      vec3 fall=vec3(snowShift.x,-pace*airTime,snowShift.y);
      vec3 offset=mod(position*span+fall-cameraPosition,span)-span*.5;
      // Each flake wanders about its line of fall.
      float turn=airTime*(.7+own.y)+own.z*6.283;
      offset.xz+=.28*vec2(sin(turn),cos(turn*.83+own.x*4.));
      vec3 source=offset+cameraPosition;
      float height=texture2D(rainField,(source.xz-tile.xy)*tile.z).r;
      float reach=length(offset);
      float strength=1.-smoothstep(.72,1.,max(max(abs(offset.x)/15.,abs(offset.z)/15.),abs(offset.y)/9.));
      intensity=strength*smoothstep(.0,.3,source.y-height)*smoothstep(.5,1.6,reach);
      vec4 seen=viewMatrix*vec4(source,1.);
      gl_Position=projectionMatrix*seen;
      // A flake is drawn a few centimetres across, larger than life, so
      // that it shows: large close to, a dot far off.
      float size=(.018+.022*own.z)*.5*tall*projectionMatrix[1][1]/max(.3,-seen.z);
      // Smaller than a dot, it is drawn as one and fainter.
      intensity*=min(1.,size*size*.6);
      gl_PointSize=max(1.4,size)*ratio;
    }`,
    fragmentShader: `
    uniform vec3 skylight;
    varying float intensity;
    void main(){
      vec2 d=gl_PointCoord-.5;
      float soft=1.-smoothstep(.1,.5,length(d));
      gl_FragColor=vec4(mix(vec3(.93,.95,.98),skylight,.25),intensity*soft*.85);
      #include <colorspace_fragment>
    }`,
  })
  const flakes = new T.Points(geometry, material)
  flakes.frustumCulled = false
  flakes.renderOrder = 115
  flakes.name = 'Falling snow'
  flakes.onBeforeRender = (renderer) => {
    material.uniforms.ratio.value = renderer.getPixelRatio()
    material.uniforms.tall.value = renderer.domElement.clientHeight || 760
  }
  scene.add(flakes)
  return flakes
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
    flakes,
    stepped,
    last = 0,
    travel = 0,
    previousWind = options.wind
  // The same world also renders through indoor windows. That camera is
  // offset from the visitor's saved outdoor position, sometimes by a wing.
  scene.onBeforeRender = (_renderer, _scene, cam) => {
    if (field) field.update(cam.position)
  }
  return {
    // How many flakes are in the air.
    get flakes() {
      return flakes?.visible ? flakes.geometry.drawRange.count : 0
    },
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
      air.snowShift.value.set((0.94 * travel) % 30, (-0.34 * travel) % 30)
      air.overcast.value = config.cloud
      air.rainfall.value = config.rain
      air.damp.value = config.wet
      // Snow settles while it falls, and goes when the weather turns.
      const settling = settleSnow(config.snow, stepped === undefined ? 0 : Math.min(.25, (now - stepped) * .001))
      stepped = now
      // Rain and snow both need to know what is under a roof.
      if ((config.wet || snow.lying.value || snow.fresh.value) && !field) {
        field = canopyField(ground, buildingAt)
        air.rainField.value = field.texture
        air.tile.value = field.area
      }
      if (config.rain) {
        spray ??= shower(scene)
        spray.geometry.setDrawRange(0, low ? 2700 : 5700)
        spray.visible = true
      } else if (spray) spray.visible = false
      if (config.snowfall) {
        flakes ??= flurry(scene)
        flakes.geometry.setDrawRange(0, low ? 7000 : 22000)
        flakes.visible = true
      } else if (flakes) flakes.visible = false
      const interval = visibilityInterval(config, options.wind, low, busy)
      return settling ? Math.min(interval, low ? 90 : 50) : interval
    },
  }
}
