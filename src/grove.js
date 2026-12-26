import * as T from 'three'
import { needles, redwoodLimb } from './redwood'
import { haze } from './detail'
import { air } from './weather'
import { seasonal, seasonPars, snowPars, snowUniforms } from './season'

const { sin, cos, PI } = Math
function sheet(size) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  return canvas.getContext('2d')
}

// A spray is built from a branching skeleton, with groups of sun and shade
// leaves on the terminal twigs. Its silhouette also cuts out the shadow.
// `bare` takes the same spray as two measures for the leafless months: red
// where a leaf lies, green where a twig runs, a little stouter than in leaf
// and ending in fine shoots.
export function spray(kind, random, olive, bare) {
  const c = sheet(512)
  // The shoots take their own numbers, so the leaves fall where they did.
  let shoot = 11 + kind
  const fine = () => (shoot = (shoot * 16807) % 2147483647) / 2147483647
  if (bare) {
    bare.fillStyle = '#000'
    bare.fillRect(0, 0, 512, 512)
    bare.globalCompositeOperation = 'lighter'
    bare.lineCap = 'round'
    bare.strokeStyle = '#00ff00'
    bare.fillStyle = '#ff0000'
  }
  const pigment = olive ?
    ['#343c2e','#49553e','#64705a','#828d6b','#96a17b','#aeb693','#c9cbb2'] : [
    [
      '#263527',
      '#364629',
      '#526633',
      '#667e39',
      '#859c44',
      '#a0ad57',
      '#c3c775',
    ],
    [],
    [
      '#393335',
      '#495533',
      '#596534',
      '#635082',
      '#896da7',
      '#a689c6',
      '#cdb5ed',
    ],
    [
      '#29352c',
      '#3c4e34',
      '#516541',
      '#66784e',
      '#809461',
      '#9aac72',
      '#b9b988',
    ],
    [
      '#35402a',
      '#556136',
      '#717331',
      '#898543',
      '#999047',
      '#ae934a',
      '#d8b968',
    ],
    ['#183825', '#224530', '#335e32', '#447134', '#638738', '#85a441', '#b6c65b'],
  ][kind]
  function twig(x, y, t, size, depth) {
    const X = x + size * sin(t),
      Y = y - size * cos(t)
    c.lineWidth = 0.55 + depth * depth * 0.22
    c.strokeStyle = depth > 2 ? '#544534' : '#645630'
    c.beginPath()
    c.moveTo(x, y)
    c.lineTo(X, Y)
    c.stroke()
    if (bare) {
      bare.lineWidth = 1.3 + depth * depth * 0.3
      bare.beginPath()
      bare.moveTo(x, y)
      bare.lineTo(X, Y)
      bare.stroke()
      if (!depth)
        for (let i = 0; i < 4; i++) {
          const a = t + (fine() - 0.5) * 2.3, reach = 11 + fine() * 24
          bare.lineWidth = 1
          bare.beginPath()
          bare.moveTo(X, Y)
          bare.lineTo(X + reach * sin(a), Y - reach * cos(a))
          bare.stroke()
        }
    }
    if (depth) {
      for (let side of [-1, 0, 1])
        twig(
          X,
          Y,
          t + side * (0.36 + random() * 0.62) + random() * 0.45 - 0.23,
          size * (0.56 + random() * 0.31),
          depth - 1,
        )
    } else {
      if (X < 33 || X > 479 || Y < 36 || Y > 482) return
      const tint = random() * 2.5 + (260 - Y) / 90
      for (let i = 0; i < (olive ? 26 : 36); i++) {
        const a = random() * 6.28,
          r = Math.sqrt(random()) * 29,
          u = X + cos(a) * r,
          v = Y + sin(a) * r
        const tone = Math.min(
          6,
          Math.max(
            0,
            Math.floor(1.7 + tint + (Y - v) / 16 + 3.1 * random() - 1.65),
          ),
        )
        c.fillStyle = pigment[tone]
        const long = (olive ? 3.2 : 2.8) + random() * 5.5,
          short = olive ? 1.06 + random() * 1.46 : 1.6 + random() * 2.4
        for (const g of bare ? [c, bare] : [c]) {
          g.beginPath()
          g.ellipse(u, v, long, short, t + a * 0.53, 0, 6.29)
          g.fill()
        }
      }
    }
  }
  for (let i = -2; i <= 2; i++) twig(256, 488, i * 0.415, 69 + random() * 30, 4)
  return c.canvas
}
function frond(random) {
  const c = sheet(256)
  for (let s of [-1, 1]) {
    for (let j = 0; j < 86; j++) {
      const y = 249 - j * 2.8,
        width = sin(PI * (0.045 + j / 91)) ** 0.58 * (75 + random() * 39),
        v = 22 + random() * 33,
        x = 128 + s * width
      c.fillStyle = [
        '#394b24',
        '#4e672d',
        '#708236',
        '#819244',
        '#a1a15a',
        '#4e622c',
      ][Math.floor(random() * 6)]
      c.beginPath()
      c.moveTo(128, y + 4)
      c.quadraticCurveTo(
        128 + s * width * 0.69,
        y - v * 0.7,
        x,
        y - v + random() * 16,
      )
      c.quadraticCurveTo(128 + s * width * 0.75, y - v * 0.78, 128, y - 0.5)
      c.fill()
    }
  }
  c.fillStyle = '#8e8850'
  c.fillRect(126, 0, 4, 256)
  return c.canvas
}
function crown(kind, rand, fan, forked) {
  const mature = forked === 'olive'
  // The broadleaved trees of the campus follow the seasons. Conifers do not.
  const seasons = kind !== 1 && forked === false
  const twigs = seasons ? sheet(512) : null
  const map = new T.CanvasTexture(kind === 1 ? frond(rand) : forked==='redwood'?needles(sheet(512),rand):spray(kind, rand, mature, twigs))
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 2
  // Measures, not colours: leave them as they were drawn.
  const bare = seasons ? new T.CanvasTexture(twigs.canvas) : null
  if (bare) bare.anisotropy = 2
  const material = new T.MeshLambertMaterial({
    map,
    alphaTest: forked==='redwood' ? .416 : .35,
    side: T.DoubleSide,
    vertexColors: true,
  })
  // The two kinds of crown are compiled apart.
  material.customProgramCacheKey = () => (seasons ? 'crown in season' : 'crown')
  // The shadow of a crown thins and fills with the crown itself.
  let shadow
  if (seasons) {
    shadow = new T.MeshDepthMaterial()
    shadow.onBeforeCompile = (s) => seasonal(s, bare, false)
    shadow.customProgramCacheKey = () => 'shadow of a crown in season'
  }
  material.onBeforeCompile = (s) => {
    haze(s)
    if (seasons) seasonal(s, bare)
    else {
      // An evergreen keeps its needles, and they hold the snow for days.
      snowUniforms(s)
      s.fragmentShader = seasonPars + snowPars + s.fragmentShader.replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        float loaded=smoothstep(.3,.8,snowFresh);
        if(loaded>0.){
          float heap=.6*seasonNoise(vMapUv*6.)+.4*seasonNoise(vMapUv*23.+7.);
          // White, whatever the tint of the tree under it.
          vec3 white=snowColour*min(1.,1.1*dot(vColor.rgb,vec3(.3333)))/max(vColor.rgb,vec3(.05));
          diffuseColor.rgb=mix(diffuseColor.rgb,white,loaded*smoothstep(.38,.6,heap));
        }`)
    }
    s.uniforms.airTime = air.airTime
    s.uniforms.wind = air.wind
    s.vertexShader = 'uniform float airTime; uniform vec2 wind;\n' + s.vertexShader.replace(
      '#include <begin_vertex>', `
      #include <begin_vertex>
      #ifdef USE_INSTANCING
        // Only the sprays move. Transform the same world breeze back into
        // each tree's rotated local axes so the canopy bends together.
        mat3 tree=mat3(instanceMatrix);
        vec3 root=instanceMatrix[3].xyz;
        float nearby=1.-smoothstep(45.,126.,distance(root,cameraPosition));
        if(nearby>0. && dot(wind,wind)>.01){
          float phase=airTime*1.56-dot(root.xz,vec2(.142,-.05));
          float ripple=.65*sin(phase)+.23*sin(phase*1.81+position.z*8.);
          float lift=smoothstep(.2,1.,position.y)*nearby;
          vec3 gust=vec3(wind.x,0.,wind.y)*(.005+.0046*ripple)*lift;
          vec3 offset=gust*tree;
          transformed+=offset*length(tree[1])/vec3(dot(tree[0],tree[0]),dot(tree[1],tree[1]),dot(tree[2],tree[2]));
        }
      #endif`)
    // Give each spray a rounded normal field and partial back-lighting.
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <normal_fragment_begin>',
        '#include <normal_fragment_begin>\n normal*=faceDirection;',
      )
      .replace(
        '#include <opaque_fragment>',
        `
     outgoingLight += reflectedLight.indirectDiffuse * vec3(.12,.135,.07);
     #include <opaque_fragment>`,
      )
  }
  return { geometry: leafGeometry(kind, rand, fan, forked), material, shadow }
}

export function leafGeometry(kind, rand, fan = false, forked = false) {
  const mature = forked === 'olive'
  const pos = [],
    uv = [],
    norm = [],
    rgb = []
  const tan = new T.Vector3()
  const uv6 = [
    [0, 0],
    [1, 0],
    [1, 1],
    [0, 0],
    [1, 1],
    [0, 1],
  ]
  if(forked==='redwood'){
    for(let i=0;i<=73;i++){
      const {x,y,z,lift,width,f,tx,tz,lean}=redwoodLimb(i)
      // Cross the main branch with a shorter, drooping secondary spray
      // so that the crown still has depth looking up from the path.
      for(let j=0;j<2;j++){
        const tilt=j?1.27+lean*.69:.57*lean
        for(let k=0;k<2;k++)for(const [u,t] of uv6){
          const v=(t+k)/2
          const side=(u-.5)*width*(j?.77:1)
          const travel=j?v*.817+.109:v
          const shift=side*cos(tilt)+width*lean*travel*travel*.14
          const px=travel*x+tz*shift
          const pz=travel*z-tx*shift
          const dip=width*v*((1-v)*.257+(j?.253:0))
          pos.push(px,y+travel*lift+side*sin(tilt)-dip,pz)
          uv.push(u,v)
          tan.set(px,.082+.102*v,pz).normalize()
          norm.push(tan.x,tan.y,tan.z)
          const tint=.592+.185*f+.215*v+.071*lean
          rgb.push(.941*tint,tint,.987*tint)
        }
      }
    }
  }else if(forked==='cypress'){
    // Layer short upright sprays around a narrow, tapered core.
    for(let i=0;i<65;i++){
      const a=i*2.4, f=i/64, y=.134+.799*f,
        r=(.035-.032*f*f)*(.9+rand()*.19),
        w=(.119-.087*f*f)*(.84+rand()*.23)
      for(const [u,v] of uv6){
        const side=(u-.5)*w, d=r+v*.007,
          x=side*cos(a)+d*sin(a), z=d*cos(a)-side*sin(a)
        pos.push(x,y+(v-.5)*(.238-.109*f),z)
        uv.push(u,v)
        tan.set(x,.004+v*.012,z).normalize()
        norm.push(tan.x,tan.y,tan.z)
        const k=.456+.123*f+.112*v
        rgb.push(k*.713,k,k*.942)
      }
    }
  }else if (forked) {
    // The Mall crowns grow upward in distinct tufts around the ends of
    // each fork. Close the top with inclined sprays, with air below.
    const axes = mature ? oliveStems : mallStems
    for (let i = 0; i < (mature ? 68 : 55); i++) {
      const j = i % 5,
        a = j * 2.4 + 0.37,
        t = i * 2.733,
        end = axes[j * 3 + 3][1],
        upper = i >= (mature ? 52 : 40),
        tilt = upper ? 0.42 + rand() * 0.83 : 0.145 + rand() * 0.739,
        radius = (i < 25 ? 0.114 : 0.087) + rand() * 0.033,
        breadth = (mature ? .217 : 0.262) + rand() * 0.123,
        height = (upper ? 0.244 : mature ? .284 : 0.324) + rand() * 0.125,
        X = end[0] + radius * sin(t),
        Z = end[2] + radius * cos(t),
        Y = (i < 25 ? (mature ? .577 : .52) : upper ? 0.779 : 0.671) + 0.043 * sin(a) + rand() * 0.071,
        orientation = t + rand() * 0.56
      for (const [u, v] of uv6) {
        const dx = (u - 0.5) * breadth,
          dz = (v - 0.38) * height * sin(tilt)
        const x = X + dx * cos(orientation) + dz * sin(orientation),
          y = Y + (v - 0.38) * height * cos(tilt),
          z = Z - dx * sin(orientation) + dz * cos(orientation)
        pos.push(x, y, z)
        uv.push(u, v)
        tan.set(x, y - 0.592, z).normalize()
        norm.push(tan.x, tan.y, tan.z)
        const k = 0.691 + 1.31 * (Y - 0.5) + v * 0.33
        rgb.push(k * 0.924, k, k * 1.075)
      }
    }
  } else if (kind !== 1) {
    // Outward inclined sprays and a second upper tier close holes from overhead.
    for (let i = 0; i < 28; i++) {
      const a = i * 2.4,
        r = i < 13 ? 0.218 : i < 22 ? 0.165 : 0.066
      const Y = (i < 13 ? 0.54 : i < 22 ? 0.68 : 0.775) + rand() * 0.1
      const t = a + rand() * 1.6 - 0.8,
        tilt = i % 4 === 0 ? 1.38 : 0.16 + rand() * 0.95
      const w = 0.41 + rand() * 0.12,
        h = 0.36 + rand() * 0.13
      for (const [u, v] of uv6) {
        const dx = (u - 0.5) * w,
          dz = (v - 0.37) * h * sin(tilt)
        const x = r * sin(a) + dx * cos(t) + dz * sin(t),
          z = r * cos(a) - dx * sin(t) + dz * cos(t),
          y = Y + (v - 0.37) * h * cos(tilt)
        pos.push(x, y, z)
        uv.push(u, v)
        tan.set(x, y - 0.59, z).normalize()
        norm.push(tan.x, tan.y, tan.z)
        const k = 0.52 + (Y - 0.5) * 1.42 + v * 0.29
        rgb.push(k, k, k)
      }
    }
  } else {
    for (let i = 0; i < 33; i++) {
      const t = i * 2.4,
        skirt = fan && i < 9,
        height = i / 32,
        r = skirt ? 0.116 : 0.07 + 0.195 * sin(0.28 + height * PI * 0.88) + rand() * 0.04,
        up = skirt ? 0.026 : 0.08 + 0.12 * height,
        d = 0.285 + 0.035 * rand() - 0.042 * height
      for (let j = 0; j < 5; j++) {
        for (const [u, v] of uv6) {
          const q = (j + v) / 5,
            w = (u - 0.5) * (0.053 + 0.038 * sin(height * PI))
          pos.push(
            sin(t) * r * q + cos(t) * w,
            1 + q * (up * 2 - d * q),
            cos(t) * r * q - sin(t) * w,
          )
          uv.push(u, q)
          tan.set(sin(t) * (d * q - up), r * 0.5, cos(t) * (d * q - up)).normalize()
          norm.push(...tan.toArray())
          const k = height * 0.52 + 0.74
          if (skirt) rgb.push(1.15, 0.63, 0.41)
          else rgb.push(k, k, k * (i < 5 ? 0.47 : 1))
        }
      }
    }
  }
  const g = new T.BufferGeometry()
  for (const [name, list] of Object.entries({
    position: pos,
    normal: norm,
    color: rgb,
    uv,
  }))
    g.setAttribute(name, new T.Float32BufferAttribute(list, name === 'uv' ? 2 : 3))
  return g
}

// Tapering forks grow from the trunk to the centre of each leaf cluster.
const trunkSegments = [
  [[0, -0.04, 0], [0.009, 0.084, 0.001], 0.036, 0.021, 9],
  [[0.009, 0.084, 0.001], [-0.013, 0.3, 0.007], 0.023, 0.019, 9],
  [[-0.013, 0.3, 0.007], [0.02, 0.56, -0.014], 0.02, 0.012, 7],
  [[0.02, 0.55, -0.014], [-0.018, 0.87, 0], 0.012, 0.003, 5],
]

// Keep the original tile and transform order. Each instance consumes a
// fixed sequence of random values, including the one for its collision radius.
// Split a tile only when its trunk geometry changes.
export function treeBatches(trees, matches) {
  const tiles = new Map()
  for (const [x, z, type, h, lean, pitch, forked = false, spread] of trees) {
    if (!matches(x, z, type)) continue
    const key = Math.floor(x / 160) + ',' + Math.floor(z / 160)
    if (!tiles.has(key)) tiles.set(key, [])
    const tile = tiles.get(key)
    if (tile.at(-1)?.forked !== forked) tile.push({ forked, list: [] })
    tile.at(-1).list.push([x, z, h, lean, pitch, spread])
  }
  return Array.from(tiles.values()).flat()
}

// Low, splayed forks in the planting beds along the two long fronts.
// Share the limb axes with collision tests so the opening stays clear.
export const mallStems = [[[0, -0.024, 0], [0, 0.055, 0], 0.042, 0.035]]
for (let i = 0; i < 5; i++) {
  const t = i * 2.4 + 0.37
  const point = (r, y, delta) => [sin(t + delta) * r, y, cos(t + delta) * r]
  const root = point(0.021, 0.017 + 0.007 * i, 0)
  const knee = point(0.067, 0.15 + 0.038 * sin(12.3 * i), 0.163)
  const elbow = point(0.139 + 0.026 * sin(i * 3.91), 0.357 + 0.063 * cos(i * 2.31), -0.093)
  const crown = point(0.205 + 0.054 * sin(i * 4.4), 0.651 + 0.095 * cos(i * 2.1), 0.058)
  mallStems.push(
    [root, knee, 0.021, 0.017],
    [knee, elbow, 0.017, 0.012],
    [elbow, crown, 0.012, 0.0044],
  )
}

// On the older specimens the heavy central trunk divides higher. The outward
// limbs twist and spread below a more open canopy. Keep the same ordering
// as the younger specimens so leaves and collisions share the fork tips.
export const oliveStems = [[[0, -0.024, 0], [0.007, 0.091, -0.002], 0.056, 0.038]]
for (let i = 0; i < 5; i++) {
  const a = i * 2.4 + 0.37
  const pt = (r, h, turn) => [Math.sin(a + turn) * r, h, Math.cos(a + turn) * r]
  const root = pt(0.021, 0.06 + 0.009 * i, -0.19)
  const fork = pt(0.036 + 0.013 * Math.sin(2.7 * i), 0.163 + 0.058 * Math.cos(4.2 * i), 0.075)
  const elbow = pt(0.156 + 0.034 * Math.sin(3.91 * i), 0.376 + 0.057 * Math.cos(3.8 * i), -0.149)
  const tip = pt(0.235 + 0.052 * Math.sin(4.4 * i), 0.676 + 0.087 * Math.cos(2.1 * i), 0.068)
  oliveStems.push(
    [root, fork, 0.026, 0.022],
    [fork, elbow, 0.022, 0.0123],
    [elbow, tip, 0.0123, 0.0048],
  )
}
oliveStems.push([[0.007, 0.091, -0.002], [0, 0.216, 0.009], 0.038, 0.0067])

// For leaning trunks and forked specimens use the same bends as the mesh,
// expanding each slice by half its horizontal travel so no gaps can open.
export function leaningTrunk(contacts, tree, segments = trunkSegments) {
  const radius = Math.max(tree.scale.x, tree.scale.z)
  const center = new T.Vector3()
  for (const [a, z, r, R] of segments) {
    const start = new T.Vector3(...a).applyMatrix4(tree.matrix)
    const end = new T.Vector3(...z).applyMatrix4(tree.matrix)
    const travel = Math.hypot(start.x - end.x, start.z - end.z)
    const count = Math.max(1, Math.ceil(travel / 0.21))
    const step = (end.y - start.y) / count
    for (let i = 0; i < count; i++) {
      center.lerpVectors(start, end, (i + 0.5) / count)
      const width = radius * T.MathUtils.lerp(r, R, i / count) + travel / (count * 2)
      contacts.circle(center.x, center.z, width, center.y - step / 2, center.y + step / 2)
    }
  }
}

export function tree(b, kind, random, fan = false, forked = false) {
  const wood = kind === 3 ? '#695b4e' : kind === 4 ? '#98806a' : '#716252'
  function stem(a, z, r, R, c = wood, n = 5) {
    const A = new T.Vector3(...a),
      Z = new T.Vector3(...z),
      D = Z.clone().sub(A)
    const q = new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), D.clone().normalize())
    const rot = new T.Euler().setFromQuaternion(q, 'YXZ')
    const g = new T.CylinderGeometry(R, r, 1, n, 1, true)
    b.shape(g, ...A.lerp(Z, 0.5).toArray(), 1, D.length(), 1, c, rot.y, rot.z, rot.x)
    g.dispose()
  }
  if(forked==='redwood'){
    // Flared fibrous bases and a clear trunk beneath the high boughs.
    const color='#684738'
    stem([0,-.054,0],[0,.034,0],.032,.0207,color,13)
    stem([0,.034,0],[0,.31,0],.0207,.0165,color,13)
    stem([0,.31,0],[0,.718,0],.0165,.0091,color,9)
    stem([0,.718,0],[0,.99,0],.0091,.0024,color,7)
    for(let i=0;i<72;i++){
      const {x,y,z,lift,f}=redwoodLimb(i)
      stem([0,y,0],[x*.638,y+lift*.638,z*.638],.0031-.00165*f,.00071,color,4)
    }
  }else if(forked==='cypress'){
    stem([0,-.04,0],[0,.81,0],.012,.003,wood,7)
    // Dense inner needles hold the column silhouette between sprays.
    stem([0,.063,0],[0,.51,0],.026,.031,'#253527',8)
    stem([0,.51,0],[0,.99,0],.031,.0022,'#2d3d2a',8)
  }else if (forked) {
    // Visible flares where the roots break through the soil. Keep them
    // below the ankle and share them across all the forked olives.
    for (let i = 0; i < 7; i++) {
      const t = i * 2.4, length = .076 + .016 * sin(8.41 * i)
      stem(
        [sin(t) * length, .007, cos(t) * length],
        [sin(t) * .02, .052 + .013 * cos(i), cos(t) * .02],
        .008, .016, i % 2 ? '#665747' : '#7b6b56', 5,
      )
    }
    // Connect horizontal rings at the exact collision cross sections.
    // Independent open cylinders leave dark cracks at each change in angle.
    const mature = forked === 'olive'
    const axes = mature ? oliveStems : mallStems
    for (const [a, z, r, R] of axes) {
      function point(p, width, j) {
        const t = (2 * PI * (j % 10)) / 10
        const f = width * (1 + (mature ? .129 : .057) * sin(t * 5 + 0.73) + 0.042 * sin(t * 3 + 0.5))
        return [p[0] + sin(t) * f, p[1], p[2] + cos(t) * f]
      }
      for (let j = 0; j < 10; j++)
        b.quad(
          point(a, r, j),
          point(a, r, j + 1),
          point(z, R, j + 1),
          point(z, R, j),
          mature ? (j%3===0?'#615446':'#7d6956') : j % 3 === 0 ? '#817768' : '#8e8374',
        )
    }
    for (let i = 0; i < 5; i++) {
      const [a, end] = axes[i * 3 + 3]
      for (let j = 0; j < 5; j++) {
        const t = i * 2.4 + j * 2.114
        const pos = a.map((x, k) => x + (end[k] - x) * (0.19 + j * 0.116))
        const split = [pos[0] + sin(t) * 0.092, pos[1] + 0.094, pos[2] + cos(t) * 0.085]
        stem(pos, split, 0.008 - 0.00073 * j, 0.0041, '#807766')
        for (const s of [-1, 1]) {
          const q = [split[0] + sin(t + s) * 0.067, split[1] + 0.13, split[2] + cos(t + s) * 0.055]
          stem(split, q, 0.0042, 0.0018, '#675947', 4)
        }
      }
    }
  } else if (fan) {
    stem([0, -0.04, 0], [0, 0.17, 0], 0.048, 0.034, '#655044', 12)
    stem([0, 0.17, 0], [0, 0.96, 0], 0.034, 0.03, '#574438', 12)
    stem([0, 0.86, 0], [0, 1, 0], 0.035, 0.018, '#503725', 12)
  } else if (kind === 1) {
    stem([0, -0.04, 0], [0.006, 0.33, -0.004], 0.024, 0.013, '#877764', 12)
    stem([0.006, 0.33, -0.004], [0, 1, 0], 0.013, 0.0105, '#8e826e', 12)
    stem([0, 0.89, 0], [0, 0.982, 0], 0.013, 0.026, '#625339', 10)
    stem([0, 0.973, 0], [0, 1.012, 0], 0.027, 0.01, '#554528', 10)
  } else {
    for (const [a, z, r, R, n] of trunkSegments) stem(a, z, r, R, wood, n)
    for (let i = 0; i < 8; i++) {
      const a = i * 2.4,
        y = 0.29 + i * 0.033
      const end = [0.114 * sin(a), y + 0.128, 0.114 * cos(a)]
      stem([-0.013 + 0.004 * i, y, 0.007 - 0.0025 * i], end, 0.014, 0.0095)
      for (const side of [-1, 1]) {
        const t = a + side * 0.45
        const e = [sin(t) * 0.21, y + 0.24 + 0.045 * sin(i * 123.7), cos(t) * 0.21]
        stem(end, e, 0.009, 0.0037, wood, 4)
      }
    }
  }

  // Fruit shares the trunk and canopy transform, including wind-independent
  // variation in height, spread and rotation along Orange Walk.
  if (kind === 5) {
    const orange = new T.IcosahedronGeometry(1)
    for (let i = 0; i < 54; i++) {
      const a = i * 2.4,
        r = 0.22 + random() * 0.074
      const size = 0.011 + random() * 0.005
      b.shape(
        orange,
        sin(a) * r,
        0.49 + random() * 0.27,
        cos(a) * r,
        size,
        size,
        size,
        i % 3 ? '#ff870b' : '#ffad16',
      )
    }
    orange.dispose()
  }
  return crown(kind, random, fan, forked)
}

export function bark(s) {
  haze(s)
  snowUniforms(s)
  s.vertexShader =
    'varying vec3 barkPoint;\n' +
    s.vertexShader.replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\nbarkPoint=position;',
    )
  s.fragmentShader =
    'varying vec3 barkPoint;\n' +
    snowPars +
    s.fragmentShader.replace(
      '#include <normal_fragment_maps>',
      `#include <normal_fragment_maps>
 // New snow lies along the top of every limb for a day or two.
 float limb=smoothstep(.6,.9,snowFresh)*smoothstep(.3,.7,normalize(normal*mat3(viewMatrix)).y);
 diffuseColor.rgb=mix(diffuseColor.rgb,snowColour,limb);`,
    ).replace(
      '#include <color_fragment>',
      `
 #include <color_fragment>
 vec3 p=barkPoint;
 float n=fract(52.982*fract(dot(floor(vec2(p.x+p.z*.74,p.y*.35)*1700.),vec2(.06711,.005837))));
 // Fade the fine pattern below a screen pixel, especially in flight.
 float footprint=length(fwidth(p));
 float grain=1.-smoothstep(.00038,.0016,footprint);
 float split=sin(2881.*(p.x+p.z*.64)+sin(p.y*154.)*.61);
 float rind=sin(488.*(p.x-p.z*.87)+sin(p.y*93.)*1.9+sin(291.*p.z));
 float ring=sin(p.y*618.+cos(p.x*106.)*.74);
 float grooves=(.112*rind+.052*ring)*(1.-smoothstep(.002,.009,footprint));
 diffuseColor.rgb *= (.965+grain*(.29*(n-.5)+.145*split)+grooves)*(.61+.39*smoothstep(0.,.12,p.y));
 `,
    )
}
