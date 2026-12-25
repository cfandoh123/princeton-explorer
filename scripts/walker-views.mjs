// Turn around the same simulation tick twice. The control submits every
// nearby walker, even behind the eye. Include both grades and reflected views.
const stops = [
  [-22, -26, 1.62],
  [130.2, 20.93, 1.67],
  [138, 37, 4],
  [27, 120, 1.69],
  [-111, 8.8, 2.1],
  [-79, -66, 4],
  [126, 133, 62],
  [0, 0, 75],
  [-138, 445, 16],
  [115, 109, 3.7],
  [43, 155, 10],
  [157.3, -4, 1.6],
]

function turn({ pose, night }) {
  const { renderer, scene, cam, expose, cull, updateWalkers, low, p } = qa
  const gl = renderer.getContext(),
    w = gl.drawingBufferWidth,
    h = gl.drawingBufferHeight
  const a = new Uint8Array(w * h * 4),
    b = new Uint8Array(a.length)
  const summary = { frames: 0, reduced: 0, triangles: 0, saved: 0, draws: 0, fewer: 0 }
  const max = scene.userData.graphics === 'maximum'
  updateWalkers(36000 + pose * 721, cam.position, low, night ? 21 : 13, p, {}, 0, 'none')
  function draw(full, pixels) {
    cull(cam.position, low, cam, false, max)
    if (full) updateWalkers.draw(null, cam.position)
    renderer.info.reset()
    expose(scene, cam, low)
    if (!pixels) return
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, pixels)
    const { calls, triangles } = renderer.info.render
    if (!calls || !triangles || gl.isContextLost() || gl.getError() !== gl.NO_ERROR)
      throw Error('Walker frame readback failed')
    return { calls, triangles }
  }
  const pitches = [-0.08, 0.18, -0.21, 0.02, 0.03, -0.4, 0.48, -0.23]
  const airborne = cam.position.y - qa.ground(cam.position.x, cam.position.z) > 15
  for (let i = 0; i < 24; i++) {
    const yaw = Math.PI * (i / 12 - 1) + 0.08 * pose
    const pitch = pitches[(i + pose * 2) % pitches.length] - (airborne ? 0.76 : 0)
    cam.rotation.set(pitch, yaw, 0, 'YXZ')
    draw(false)
    const clipped = draw(false, b)
    const all = draw(true, a)
    summary.frames++
    if (all.triangles > clipped.triangles) summary.reduced++
    summary.triangles += all.triangles
    summary.saved += all.triangles - clipped.triangles
    summary.draws += all.calls
    summary.fewer += all.calls - clipped.calls
    for (let j = 0; j < a.length; j += 4) {
      if (a[j] !== b[j] || a[j + 1] !== b[j + 1] || a[j + 2] !== b[j + 2])
        throw Error('Walker pixel changed at stop ' + pose + ', view ' + i + ', pixel ' + j / 4)
    }
  }
  return summary
}

export async function compareWalkers({ page, settle, outdoor, mobile, when, night }) {
  const viewport = page.viewportSize()
  await page.setViewportSize(mobile ? { width: 320, height: 566 } : { width: 632, height: 378 })
  const clock = await page.evaluate((time) => {
    const before = new Date(qa.clock).toISOString()
    qa.photoMode(true)
    qa.fixed(time)
    return before
  }, when)
  const total = {}
  try {
    for (const [pose, [x, z, alt]] of stops.entries()) {
      await outdoor(x, z, 0, -0.12, alt)
      await settle(5)
      const sample = await page.evaluate(turn, { pose, night })
      for (const [key, n] of Object.entries(sample)) total[key] = (total[key] ?? 0) + n
    }
    if (!total.saved) throw Error('No offscreen walkers encountered')
    return total
  } finally {
    await page.evaluate((time) => {
      qa.photoMode(false)
      qa.fixed(time)
    }, clock)
    await page.setViewportSize(viewport)
  }
}
