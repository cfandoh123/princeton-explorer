import * as T from 'three'

// Share the pivot with the camera clearance test. Heights are in body
// units until we apply p.size. During a fall the hips stay over (x, z).
export function bodyPose(p, phase, fall, gait, out) {
  const seated = p.seatHeight > 0
  const pose = seated ? undefined : p.pose
  const crouch = pose?.crouch ?? 0
  const swing = seated || p.stationary || pose ? 0 : Math.sin(phase) * (1 - fall) * gait
  const hip = seated ? p.seatHeight / p.size + 0.111 : 0.93 - 0.041 * swing * swing - 0.47 * crouch
  out.seated = seated
  out.pose = pose
  out.crouch = crouch
  out.swing = swing
  out.hip = hip
  out.lean = p.lean ?? 0.55 * crouch
  out.pitch = (-Math.PI / 2) * fall * fall * (3 - 2 * fall)
  out.lift = 2.26 * fall * (1 - fall) - (hip - (p.pack ? 0.23 : 0.14)) * fall * fall
  return out
}

// Two shared batches per detail level. Local +Z is the direction of travel.
export function figures(scene, capacity, distant = false, nearEye = false) {
  const material = new T.MeshStandardMaterial({ roughness: 0.86 })
  if (nearEye) material.onBeforeCompile = nearFade
  function batch(geometry, parts) {
    if (nearEye)
      geometry.setAttribute(
        'visibility',
        new T.InstancedBufferAttribute(new Uint8Array(capacity * parts), 1, true),
      )
    const mesh = new T.InstancedMesh(geometry, material, capacity * parts)
    mesh.frustumCulled = false
    mesh.receiveShadow = true
    scene.add(mesh)
    return mesh
  }
  const round = batch(new T.SphereGeometry(1, distant ? 6 : 12, distant ? 5 : 9), 56)
  // Choose the coloured instance program even before the first walker update.
  if (!distant && capacity) round.setColorAt(0, new T.Color())
  const profile = [
    [0.001, -1],
    [0.78, -1],
    [0.86, -0.84],
    [1, 0.52],
    [0.94, 0.8],
    [0.67, 0.96],
    [0.001, 1],
  ]
  const cloth = batch(
    new T.LatheGeometry(
      profile.map(([r, y]) => new T.Vector2(r, y)),
      distant ? 6 : 12,
    ),
    14,
  )
  const root = new T.Object3D(),
    part = new T.Object3D(),
    color = new T.Color()
  function add(mesh, x, y, z, w, h, d, c, rx = 0, rz = 0) {
    part.position.set(x, y, z)
    part.scale.set(w, h, d)
    part.rotation.set(rx, 0, rz)
    part.updateMatrix()
    mesh.setMatrixAt(mesh.count, part.matrix.premultiply(root.matrix))
    mesh.setColorAt(mesh.count++, color.set(c))
  }
  const oval = add.bind(null, round),
    taper = add.bind(null, cloth)
  // In a squat everything above the hips leans forward about them. The
  // legs stay under the figure, so the shoes remain flat on the ground.
  let pivot = 0,
    lean = 0,
    lc = 1,
    ls = 0
  const bent = (part) => (x, y, z, w, h, d, c, rx = 0, rz = 0) =>
    part(x, pivot + (y - pivot) * lc - z * ls, (y - pivot) * ls + z * lc, w, h, d, c, rx + lean, rz)
  const bentOval = bent(oval),
    bentTaper = bent(taper)
  function limb(x, y, z, Y, Z, r, c) {
    taper(
      x,
      (y + Y) / 2,
      (z + Z) / 2,
      r,
      Math.hypot(y - Y, z - Z) / 2 + 0.019,
      r * 1.08,
      c,
      Math.atan2(z - Z, y - Y),
    )
  }
  const body = {}
  function draw(p, x, y, z, yaw, phase, close, fall = 0, gait = 1, opacity = 1) {
    const startRound = round.count,
      startCloth = cloth.count
    const { hair, shirt, skin, pants, id } = p
    const { seated, pose, crouch, swing, hip, pitch, lift } = bodyPose(p, phase, fall, gait, body)
    const head = hip + 0.674,
      width = 0.183 + 0.012 * (id % 4)
    pivot = hip
    lean = body.lean
    lc = Math.cos(lean)
    ls = Math.sin(lean)
    const upper = lean ? bentOval : oval,
      drape = lean ? bentTaper : taper
    const ink = 0x241e22,
      cream = 0xf4eee3,
      jacket = id % 3 === 1
    // Rotate around the hips, then settle face up with the back at grade.
    const offset = -hip * p.size * Math.sin(pitch)
    const height = hip * (1 - Math.cos(pitch)) + lift
    root.position.set(
      x + offset * Math.sin(yaw),
      y + height * p.size,
      z + offset * Math.cos(yaw),
    )
    root.rotation.set(pitch, yaw, 0, 'YXZ')
    root.scale.setScalar(p.size)
    root.updateMatrix()
    oval(0, hip, 0, width * 0.87, 0.115, 0.121, pants)
    drape(0, hip + 0.229, 0, width, 0.293, 0.13, shirt)
    upper(0, hip + 0.405, 0, width + 0.054, 0.092, 0.115, shirt)
    upper(0, hip + 0.52, 0, 0.068, 0.105, 0.068, skin)
    upper(0, hip + 0.49, 0, 0.105, 0.038, 0.096, jacket ? cream : shirt)
    if (jacket) drape(0, hip + 0.24, 0.119, 0.051, 0.24, 0.014, cream)
    if (p.pack) {
      drape(0, hip + 0.203, -0.174, 0.181, 0.239, 0.101, 0x32354a)
      upper(0, hip + 0.114, -0.255, 0.122, 0.093, 0.032, pants)
    }
    upper(0, head, 0.018, 0.123, 0.158, 0.127, skin)
    upper(0, head + 0.084, -0.001, 0.133, 0.097, 0.144, hair)
    upper(0, head + 0.022, -0.062, 0.127, 0.129, 0.085, hair)
    if (p.long) upper(0, head - 0.06, -0.107, 0.14, 0.214, 0.072, hair)
    if (id % 4 === 1) upper(0, head + 0.152, -0.092, 0.095, 0.09, 0.092, hair)
    if (close) {
      upper(-0.043, head + 0.092, 0.107, 0.094, 0.044, 0.035, hair, 0, 0.28)
      if (id % 4 === 2)
        for (let j = -3; j <= 3; j++)
          upper(
            0.034 * j,
            head + 0.141 - 0.006 * j * j,
            0.07,
            0.048,
            0.051,
            0.062,
            hair,
          )
      upper(0, head - 0.031, 0.141, 0.015, 0.022, 0.016, skin)
      upper(0, head - 0.076, 0.132, 0.029, 0.005, 0.005, 0x783f36)
    }
    for (const s of [-1, 1]) {
      if (close) {
        upper(0.12 * s, head - 0.019, 0, 0.019, 0.032, 0.021, skin)
        upper(0.046 * s, head + 0.003, 0.136, 0.013, 0.017, 0.008, ink)
        upper(0.043 * s, head + 0.009, 0.143, 0.004, 0.004, 0.002, cream)
        upper(
          0.047 * s,
          head + 0.036,
          0.131,
          0.027,
          0.006,
          0.006,
          hair,
          0,
          -s * 0.12,
        )
        upper(
          0.029 * s,
          head - 0.072,
          0.128,
          0.01,
          0.004,
          0.005,
          0x783f36,
          0,
          s * 0.49,
        )
        if (p.pack)
          upper(
            0.125 * s,
            hip + 0.314,
            0.082,
            0.022,
            0.191,
            0.027,
            0x32354a,
            0,
            s * -0.13,
          )
      }
      // Bend the recovering knee while the supporting shoe stays planted.
      const f = s * swing,
        lift = seated || p.stationary || pose ? 0 : Math.max(0, s * Math.cos(phase)) * (1 - fall) * gait
      // The shoe sole is 78 mm below the ankle at unit scale. A raised
      // foot bar fixes both the height and the forward reach of the shoe.
      const ankle = seated ? 0.078 + (p.footrest?.height ?? 0) / p.size : 0.082 + 0.117 * lift,
        foot = seated
          ? p.footrest
            ? p.footrest.reach / p.size - 0.052
            : 0.291 + s * 0.043
          : 0.258 * f + 0.1 * crouch
      // In a squat the knee travels forward over the planted shoe.
      const fold = Math.sqrt(Math.max(0, 0.18 - ((hip - ankle) / 2) ** 2)) * Math.min(1, crouch * 4)
      const knee = seated ? hip-.045 : (hip + ankle) / 2,
        reach = seated ? .395 : foot / 2 + 0.18 * lift + 0.033 + fold
      const leg = s * 0.087,
        arm = s * (width + 0.012 + 0.035 * fall)
      limb(leg, hip, 0, knee, reach, 0.092, pants)
      limb(leg, knee, reach, ankle, foot, 0.073, pants)
      oval(leg, knee, reach, 0.073, 0.078, 0.078, pants)
      oval(
        leg,
        ankle,
        foot + 0.052,
        0.075,
        0.071,
        0.143,
        id % 2 ? shirt : cream,
      )
      oval(leg, ankle - 0.047, foot + 0.052, 0.079, 0.031, 0.147, cream)
      if (seated || p.serving) {
        const hand = p.tableHeight
          ? p.tableHeight / p.size + 0.035
          : hip + (p.serving ? 0.261 : 0.287)
        const elbow = p.tableHeight ? hand + 0.02 : hip + 0.217
        // On the longer tables the elbow comes forward with the palm.
        const palmZ = p.tableReach ? p.tableReach / p.size : 0.427
        const elbowZ = 0.132 + (palmZ - 0.427) * 0.6
        limb(arm, hip + 0.435, 0, elbow, elbowZ, 0.073, shirt)
        limb(
          arm,
          elbow,
          elbowZ,
          hand + (p.tableHeight ? 0.017 : 0),
          palmZ - 0.038,
          0.052,
          jacket ? shirt : skin,
        )
        oval(arm, elbow, elbowZ, 0.055, 0.055, 0.056, jacket ? shirt : skin)
        oval(arm, hand, palmZ, 0.046, 0.036, 0.072, skin)
        continue
      }
      const palm = p.palms?.[s < 0 ? 0 : 1]
      if (palm || pose?.hold > 0) {
        // Two equal links from the leaning shoulder to the palm, which is
        // set by its height and its distance in front of the hips. The
        // elbow stays below that line. An arm that cannot reach points
        // at its target.
        const top = hip + 0.435 * lc,
          front = 0.435 * ls,
          h = pose?.hold,
          // A wrist stays a little above a working hand to clear the counter.
          wrist = palm ? 0.036 : 0,
          y = palm
            ? palm.y + wrist
            : (hip - 0.127) * (1 - h) + (pose.hands / p.size) * h + (pose.brush ? s * 0.035 : 0),
          v = palm ? palm.z - 0.03 : 0.07 * (1 - h) + (pose.reach ?? 0.3) * h
        const far = Math.hypot(y - top, v - front),
          near = Math.min(1, 0.525 / far),
          Y = top + (y - top) * near,
          V = front + (v - front) * near,
          d = Math.min(0.525, far),
          bend = d > 1e-4 ? Math.sqrt(Math.max(0, 0.0689 - (d * d) / 4)) / d : 0
        const elbowY = (top + Y) / 2 - (V - front) * bend,
          elbowZ = (front + V) / 2 + (Y - top) * bend
        limb(arm, top, front, elbowY, elbowZ, 0.073, shirt)
        limb(arm, elbowY, elbowZ, Y, V, 0.052, jacket ? shirt : skin)
        oval(arm, elbowY, elbowZ, 0.055, 0.055, 0.056, jacket ? shirt : skin)
        oval(arm, Y - wrist, V + 0.03, 0.046, palm ? 0.035 : 0.05, 0.07, skin)
        continue
      }
      const elbow = hip + 0.166 + 0.034 * f * f,
        hand = elbow - 0.257 + 0.036 * f * f
      limb(arm, hip + 0.435, 0, elbow, -0.108 * f, 0.073, shirt)
      limb(
        arm,
        elbow,
        -0.108 * f,
        hand,
        0.065 - 0.196 * f,
        0.052,
        jacket ? shirt : skin,
      )
      oval(arm, elbow, -0.108 * f, 0.055, 0.055, 0.056, jacket ? shirt : skin)
      oval(
        arm,
        hand - 0.036,
        0.079 - 0.196 * f,
        0.043,
        0.076,
        0.048,
        skin,
        -0.25 + 0.32 * f,
      )
    }
    if (nearEye) {
      const alpha = Math.round(255 * opacity)
      round.geometry.attributes.visibility.array.fill(alpha, startRound, round.count)
      cloth.geometry.attributes.visibility.array.fill(alpha, startCloth, cloth.count)
    }
  }
  return {
    draw,
    begin() {
      round.count = cloth.count = 0
    },
    finish(stationary = false, options) {
      for (const mesh of [round, cloth]) {
        mesh.frustumCulled = stationary
        if (stationary && !options?.keepBounds) mesh.computeBoundingSphere()
        if (!mesh.count) continue
        // Each animation tick rewrites a dense prefix. No unused slots
        // need uploading, even when a whole batch sat offscreen.
        for (const attr of [
          mesh.instanceMatrix,
          mesh.instanceColor,
          mesh.geometry.attributes.visibility,
        ]) {
          if (!attr) continue
          attr.clearUpdateRanges()
          attr.addUpdateRange(0, mesh.count * attr.itemSize)
          attr.needsUpdate = true
        }
      }
    },
  }
}

// Use one fixed screen-space threshold for all the parts of a walker.
// No sorting, and the transparent pixels never enter the depth buffer.
function nearFade(shader) {
  shader.vertexShader =
    'attribute float visibility; varying float visiblePart;\n' +
    shader.vertexShader.replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\n visiblePart = visibility;',
    )
  shader.fragmentShader =
    'varying float visiblePart;\n' +
    shader.fragmentShader.replace(
      '#include <alphatest_fragment>',
      `
  #include <alphatest_fragment>
  if (visiblePart < 1.) {
    float d = fract(52.982 * fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
    if (visiblePart < d) discard;
  }`,
    )
}
