// Compare final framebuffer colors without advancing the clock, moving the
// characters or letting Auto change quality between the two draws.
const stops = {
  '032': [
    [-5.17, -2.2],
    [1.47, -4.82],
    [-5.17, -3.18],
    [0, 0],
  ],
  '051': [
    [-1.12, -3.46],
    [1.26, 1.17],
    [0.2, 4.29],
    [6.27, -5.73],
    [-2.4, -20.25],
  ],
  '052': [
    [0, -8.47],
    [-11.55, -6.22],
    [-15, -12.3],
  ],
  '017': [
    [-4.15, -2.42],
    [0.38, -5.93],
  ],
  '019': [],
  '016': [],
}

// The reading level has its own south-facing axes. Include an eye in
// each study area, the power doors, a carrel and both ends of the vault.
const libraryStops = {
  '043-b': [
    [0, 3.46],
    [7.85, 0.22],
    [11.71, 2.33],
    [0, -6.874],
    [-2.93, 14.815],
  ],
  '043-1': [
    [-2.036, 0],
    [1.55, 0],
    [0, -5.915],
    [-5.363, -14.849],
    [-3.41, 9.51],
  ],
  '043-2': [
    [1.433, -8.749],
    [5.348, -2.29],
    [2.73, 7.374],
    [5.826, 9.148],
    [0, 15.114],
  ],
  '043': [
    [0, 8.7],
    [0, -9.81],
    [0.12, 3.13],
    [0.13, -2.94],
    [0.214, -3.46],
  ],
}

const carpetStops = [
  [-13.12, -1.48],
  [-11.68, -11.24],
  [-12.49, -12.83],
  [-16.1, -18.66],
  [-6.85, 2.23],
  [-2.85, 1.5],
  [-8.74, -3.01],
  [-8.75, 0.87],
  [-11.98, 0.28],
]

function turn({ x, z, pose, steps }) {
  const { renderer, rooms } = qa
  const gl = renderer.getContext()
  const w = gl.drawingBufferWidth,
    h = gl.drawingBufferHeight
  const a = new Uint8Array(w * h * 4),
    b = new Uint8Array(a.length)
  const summary = { frames: 0, saved: 0, full: [0, 0], clipped: [0, 0] }
  function draw(full, pixels) {
    qa.fullWindow = full
    renderer.info.reset()
    rooms.invalidate()
    if (!rooms.draw(...qa.drawParams)) throw Error('Idle room during comparison')
    if (!pixels) return
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, pixels)
    const { calls, triangles } = renderer.info.render
    if (!calls || !triangles || gl.isContextLost() || gl.getError() !== gl.NO_ERROR)
      throw Error('Window readback failed')
    const total = full ? summary.full : summary.clipped
    total[0] += calls
    total[1] += triangles
    return triangles
  }
  Object.assign(rooms.point, { x, z })
  let firstCenter
  const pitches = [-0.08, 0.18, -0.21, 0.02, 0.03, -0.4, 0.48, -0.23]
  for (let i = 0; i < steps; i++) {
    const yaw = Math.PI * ((2 * i) / steps - 1) + 0.08 * pose
    const pitch = pitches[(i + pose * 2) % pitches.length]
    Object.assign(qa.p, { yaw, pitch })
    // A missing mirror pass should show the previous direction. Rendering
    // the control first would leave a correct, current image in the target.
    draw(false)
    const after = draw(false, b)
    const before = draw(true, a)
    if (after < before) summary.saved++
    summary.frames++
    const center = (Math.floor(h / 2) * w + Math.floor(w / 2)) * 4
    const color = (a[center] << 16) | (a[center + 1] << 8) | a[center + 2]
    if (!i) firstCenter = color
    if (color !== firstCenter) summary.moved = true
    for (let k = 0; k < a.length; k += 4) {
      if (a[k] === b[k] && a[k + 1] === b[k + 1] && a[k + 2] === b[k + 2]) continue
      throw Error(
        'Changed window pixel ' +
          JSON.stringify({
            room: rooms.location().code,
            x,
            z,
            yaw,
            pitch,
            pixel: [(k / 4) % w, Math.floor(k / (4 * w))],
            full: Array.from(a.slice(k, k + 3)),
            clipped: Array.from(b.slice(k, k + 3)),
          }),
      )
    }
  }
  if (!summary.moved) throw Error('No change in center pixel during a full turn')
  return summary
}

export async function compareWindows({ page, go, settle, when, mobile }) {
  const previous = page.viewportSize()
  const viewport = mobile ? { width: 380, height: 720 } : { width: 640, height: 390 }
  try {
    await page.setViewportSize(viewport)
    const rooms = await sampleRooms(page, go, settle, when)
    return { viewport, when, rooms }
  } finally {
    await page.evaluate(() => qa.restoreWindow?.())
    await page.setViewportSize(previous)
  }
}

async function sampleRooms(page, go, settle, when) {
  await page.evaluate((time) => {
    const draw = qa.rooms.draw
    const original = new Date(qa.clock).toISOString()
    const weather = qa.weatherAt
    qa.restoreWindow = () => {
      qa.rooms.draw = draw
      qa.fixed(original)
      qa.weatherAt = weather
      delete qa.restoreWindow
      delete qa.fullWindow
      delete qa.drawParams
      qa.rooms.invalidate()
    }
    qa.fixed(time)
    qa.weatherAt = 9394
    qa.rooms.draw = function (...args) {
      qa.drawParams = args
      return draw.apply(this, args)
    }
  }, when)
  await settle(24)
  const results = {}
  // Depending on time of day, a room may have no walkers outside.
  const walkers = process.env.PANE_TRIALS === 'walkers'
  const diners = process.env.PANE_TRIALS === 'diners'
  const carpet = process.env.PANE_TRIALS === 'carpet'
  const library = process.env.PANE_TRIALS === 'library'
  for (const [id, positions] of Object.entries(library ? libraryStops : stops)) {
    if (carpet && id !== '052') continue
    if (diners && id !== '051' && id !== '052') continue
    await go('inside-' + id)
    await page.waitForFunction(
      (id) => (qa.rooms.current?.libraryKey ?? qa.rooms.location()?.code) === id,
      id,
    )
    await settle(12)
    const start = await page.evaluate(() => [qa.rooms.point.x, qa.rooms.point.z])
    const totals = { frames: 0, saved: 0, full: [0, 0], clipped: [0, 0] }
    const views = [start, ...positions]
    if (carpet) views.push(...carpetStops)
    for (const [pose, [x, z]] of views.entries()) {
      const part = await page.evaluate(turn, { x, z, pose, steps: carpet ? 48 : 24 })
      totals.frames += part.frames
      totals.saved += part.saved
      for (const key of ['full', 'clipped']) for (const i of [0, 1]) totals[key][i] += part[key][i]
    }
    // The café uses a separate patio model below High, with no live campus pass.
    const patio =
      id === '051' &&
      (await page.evaluate(
        () => !['high', 'maximum'].includes(qa.renderer.domElement.dataset.quality),
      ))
    const matte = carpet && (await page.evaluate(() => qa.low))
    if (matte && totals.saved) throw Error('Unexpected mirror pass on a matte floor')
    if (!walkers && !matte && (diners || !patio) && !totals.saved)
      throw Error('No geometry saved in room ' + id + '. Check comparison hooks.')
    results[id] = totals
  }
  if (walkers && !Object.values(results).some((sample) => sample.saved))
    throw Error('No offscreen walkers excluded in any window. Check comparison hooks.')
  return results
}
