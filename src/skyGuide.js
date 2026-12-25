import * as T from 'three'

// HR numbers from BSC5. These are selected familiar stick figures, not
// constellation borders. Multiple paths let separate strokes share stars.
export const figures = {
  'Ursa Major': [[5191, 5054, 4905, 4660, 4301, 4295, 4554, 4660]],
  'Ursa Minor': [[424, 6789, 6322, 5903, 5563, 5735, 6116, 5903]],
  Cassiopeia: [[21, 168, 264, 403, 542]],
  Cepheus: [[8162, 8238, 8974, 8694, 8465, 8162], [8238, 8694]],
  Orion: [[2061, 1790, 1852, 1713, 2004, 1948, 2061], [1852, 1903, 1948]],
  Cygnus: [[7924, 7796, 7417], [7528, 7796, 7949]],
  Lyra: [[7001, 7056, 7139, 7178, 7106, 7056]],
  Aquila: [[7525, 7557, 7602], [7235, 7377, 7557, 7710, 7377, 7236]],
  Scorpius: [[5984, 5953, 5944], [5953, 6084, 6134, 6165, 6241, 6247, 6271, 6380, 6553, 6580, 6527, 6508]],
  Sagittarius: [[6746, 6859, 6879, 6746], [6859, 6913, 7039, 6859], [6879, 7194, 7039, 7121, 7234, 7194]],
  Leo: [[3873, 3905, 4031, 4057, 3975, 3982, 4359, 4534, 4357, 4057], [4359, 4357]],
  Taurus: [[1791, 1409, 1373, 1346, 1412, 1457, 1910]],
  Gemini: [[2891, 2473, 2286, 2216], [2990, 2777, 2650, 2421], [2891, 2990]],
  Auriga: [[1708, 2088, 2095, 1791, 1577, 1708]],
  Andromeda: [[15, 165, 337, 603], [337, 269, 226]],
  Pegasus: [[15, 8775, 8781, 39, 15], [8781, 8634, 8450, 8308]],
  'Corona Borealis': [[5778, 5747, 5793, 5849, 5889, 5947, 6018]],
  Boötes: [[5340, 5429, 5435, 5602, 5681, 5506, 5340, 5235]],
  Virgo: [[5056, 4825, 4689, 4540], [4825, 4910, 4932]],
  Perseus: [[834, 915, 1017, 1122, 1220, 1203], [1017, 936, 921]],
  'Canis Major': [[2294, 2491, 2653, 2693, 2827], [2693, 2618, 2282]],
}
export const starNames = {
  15: 'Alpheratz', 337: 'Mirach', 424: 'Polaris', 472: 'Achernar',
  617: 'Hamal', 936: 'Algol', 1017: 'Mirfak', 1457: 'Aldebaran',
  1708: 'Capella', 1713: 'Rigel', 1790: 'Bellatrix', 1791: 'Elnath',
  1852: 'Mintaka', 1903: 'Alnilam', 1948: 'Alnitak', 2004: 'Saiph',
  2061: 'Betelgeuse', 2326: 'Canopus', 2421: 'Alhena', 2491: 'Sirius',
  2618: 'Adhara', 2693: 'Wezen', 2891: 'Castor', 2943: 'Procyon',
  2990: 'Pollux', 3748: 'Alphard', 3982: 'Regulus', 4301: 'Dubhe',
  4534: 'Denebola', 4905: 'Alioth', 5054: 'Mizar', 5056: 'Spica',
  5191: 'Alkaid', 5340: 'Arcturus', 5563: 'Kochab', 6134: 'Antares',
  6527: 'Shaula', 6879: 'Kaus Australis', 7001: 'Vega', 7121: 'Nunki',
  7557: 'Altair', 7796: 'Sadr', 7924: 'Deneb', 8728: 'Fomalhaut',
}

// Draw text in world space so buildings, foliage and mountains occlude it.
// Generate textures on first use only, and cull overlapping names in CSS pixels.
export function skyGuide(scene, uniforms, shader, stars, positions, planetNames) {
  const ids = new Map(stars.map((s, i) => [s[3], i]))
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', positions)
  const segments = []
  const labels = []
  for (const [name, paths] of Object.entries(figures)) {
    for (const path of paths)
      for (let i = 1; i < path.length; i++) segments.push(ids.get(path[i - 1]), ids.get(path[i]))
    labels.push({ name, ids: [...new Set(paths.flat())].map((n) => ids.get(n)), kind: 'lines' })
  }
  geometry.setIndex(segments)
  const lines = new T.LineSegments(geometry, new T.ShaderMaterial({
    uniforms, depthWrite: false, transparent: true,
    vertexShader: shader + `
      varying float alpha;
      void main(){
        vec3 d=horizon*position;
        alpha=visibility(d)*smoothstep(.03,.16,d.y);
        gl_Position=projectionMatrix*viewMatrix*vec4(cameraPosition+d*27500.,1.);
      }`,
    fragmentShader: `varying float alpha;
      void main(){gl_FragColor=vec4(.55,.76,1.,.36*alpha);}`,
  }))
  lines.frustumCulled = false
  lines.renderOrder = 101
  scene.add(lines)

  for (const [hr, name] of Object.entries(starNames))
    labels.push({ name, ids: [ids.get(Number(hr))], kind: 'names' })
  planetNames.forEach((name, i) =>
    labels.push({ name, ids: [stars.length + i], kind: 'planets' }),
  )
  const plane = new T.PlaneGeometry(1, 1)
  function create(label) {
    const canvas = document.createElement('canvas')
    canvas.width = 320
    canvas.height = 48
    const ctx = canvas.getContext('2d')
    ctx.font = label.kind === 'lines' ? '22px sans-serif' : '500 26px sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.shadowColor = '#030821'
    ctx.shadowBlur = 5
    ctx.fillStyle = { lines: '#a0c3ec', names: '#e9f1ff', planets: '#ffd89e' }[label.kind]
    ctx.fillText(label.name, 160, 24)
    const mesh = new T.Mesh(plane, new T.ShaderMaterial({
      uniforms: { ...uniforms, glyph: { value: new T.CanvasTexture(canvas) }, aim: { value: new T.Vector3() } },
      transparent: true, depthWrite: false,
      vertexShader: shader + `
        uniform vec3 aim;
        uniform vec2 viewport;
        varying float alpha;
        varying vec2 tex;
        void main(){
          tex=uv;
          alpha=visibility(aim);
          gl_Position=projectionMatrix*viewMatrix*vec4(cameraPosition+aim*27000.,1.);
          gl_Position.xy+=(position.xy*vec2(160.,24.)+vec2(0.,-15.))*2./viewport*gl_Position.w;
        }`,
      fragmentShader: `uniform sampler2D glyph;
        varying vec2 tex;
        varying float alpha;
        void main(){gl_FragColor=texture2D(glyph,tex);gl_FragColor.a*=alpha;}`,
    }))
    mesh.frustumCulled = false
    mesh.renderOrder = 103
    scene.add(mesh)
    return mesh
  }
  const aim = new T.Vector3(), scratch = new T.Vector3()
  return (camera, options, visible, magnitudes) => {
    lines.visible = visible && options.lines
    for (const l of labels) if (l.mesh) l.mesh.visible = false
    if (!visible || !(options.names || options.lines || options.planets)) return
    camera.updateMatrixWorld()
    const boxes = []
    const { x: width, y: height } = uniforms.viewport.value
    const priority = (label) => label.kind === 'planets' ? -10 :
      label.kind === 'lines' ? 5 : magnitudes[label.ids[0]]
    for (const label of labels.sort((a, b) => priority(a) - priority(b))) {
      if (!options[label.kind]) continue
      aim.set(0, 0, 0)
      for (const i of label.ids) aim.add(scratch.fromBufferAttribute(positions, i))
      aim.normalize().applyMatrix3(uniforms.horizon.value)
      if (aim.y < .04) continue
      const limit = uniforms.limit.value - .22 * (1 / aim.y - 1)
      if (label.kind !== 'lines' && magnitudes[label.ids[0]] > limit) continue
      scratch.copy(aim).multiplyScalar(27000).add(camera.position).project(camera)
      if (scratch.z > 1 || scratch.z < 0) continue
      const x = width * (1 + scratch.x) / 2, y = height * (1 - scratch.y) / 2 + 15
      const w = label.name.length * 4 + 7
      if (x < w || x > width - w || y < 94 || y > height - 94) continue
      if (boxes.some(([X,Y,W]) => Math.abs(X-x) < W+w && Math.abs(Y-y) < 26)) continue
      boxes.push([x,y,w])
      label.mesh ??= create(label)
      label.mesh.material.uniforms.aim.value.copy(aim)
      label.mesh.visible = true
    }
  }
}
