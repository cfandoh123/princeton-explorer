// Run from the checkout with Node 24. Hooks live only in this temporary Vite
// build. ROOT can be an archived revision with the same module boundaries.
import { build, preview } from 'vite'
import { chromium, devices } from 'playwright'
import { mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { fieldOfView } from '../src/lens.js'

const root = resolve(process.env.ROOT || '.')
const run = process.argv[2] || 'current'
if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(run)) throw Error('Use a simple run name')
const dir = resolve('.cache/realism', run)
const quality = process.env.QUALITY || 'high'
const climate = process.env.WEATHER || 'fair'
const cpuRate = Number(process.env.CPU_RATE ?? 1)
if (!Number.isFinite(cpuRate) || cpuRate < 1) throw Error('CPU_RATE must be at least 1')
if(!['fair','clear','marine','rain','after'].includes(climate))throw Error('Unknown weather preset')
await mkdir(dir, { recursive: true })
const outDir = resolve(dir, 'build')
const hooks = {
  name: 'local-camera-fixture',
  enforce: 'pre',
  transform(code, file) {
    if (['walkers','library'].includes(process.env.PANE_TRIALS)) {
      // Compare the same instant, without a ripple advancing or a pool
      // reusing the first draw's reflection in the second draw.
      const hooks = [
        ['/src/aquatics.js', 'performance.now() * 0.001', '36.0'],
        ['/src/relief.js', 'lastReflection = now', 'lastReflection = -Infinity'],
        ['/src/distance.js', 'drawWalkers?.(view, eye)', 'drawWalkers?.(window.qa?.fullWindow ? null : view, eye)'],
      ]
      for (const [name, anchor, value] of hooks) {
        if (name === '/src/distance.js' && process.env.PANE_TRIALS !== 'walkers') continue
        if (!file.endsWith(name)) continue
        if (!code.includes(anchor)) throw Error('Walker comparison hook is out of date in ' + name)
        return code.replace(anchor, value)
      }
    }
    if (process.env.PANE_TRIALS === 'carpet' && file.endsWith('/src/browneFinishes.js')) {
      const anchor = 'if (frustum.intersectsBox(tiles))'
      if (!code.includes(anchor)) throw Error('Browne floor comparison hook is out of date')
      return code.replace(anchor, 'if (window.qa?.fullWindow || frustum.intersectsBox(tiles))')
    }
    if ((process.env.PANE_TRIALS === 'diners' || process.env.EXPORT_SCENE) && file.endsWith('/src/diningCrowd.js')) {
      // Keep off-camera shadow casters in the offline lighting study. For
      // the comparison, the first draw is always the whole dining room.
      const anchor = '  return (day, cam) => {'
      if (!code.includes(anchor) && process.env.PANE_TRIALS === 'diners')
        throw Error('Dining room comparison hook is out of date')
      const full = process.env.PANE_TRIALS === 'diners'
        ? 'window.qa?.exporting || window.qa?.fullWindow'
        : 'window.qa?.exporting'
      return code.replace(anchor, anchor + ' if (' + full + ') cam = undefined;')
    }
    if (['1','library'].includes(process.env.PANE_TRIALS) && file.endsWith('/src/windowClip.js')) {
      // Reproduce the original whole-wall test in the same animation frame.
      const anchor = '    bounds.makeEmpty()'
      if (!code.includes(anchor)) throw Error('Window reference hook is out of date')
      return code.replace(anchor, `
        if (window.qa?.fullWindow) {
          crop = false
          return panes.some(box => view.intersectsBox(box))
        }
        bounds.makeEmpty()`)
    }
    if (file.endsWith('/src/heights.js')) {
      return code
        .replace('const buf = await', "performance.mark('height-stream'); const buf = await")
        .replace('return unpackHeights(new Uint8Array(buf), survey.width)',
          "{ const relief = unpackHeights(new Uint8Array(buf), survey.width); performance.mark('height-decoded'); return relief }")
    }
    if (file.endsWith('/src/surfaceBake.js')) {
      return code.replace('pending.get(data.kind)', `
        for (const [event, time] of Object.entries(data.timing ?? {}))
          performance.mark(data.kind + '-raster-' + event, {startTime: time - performance.timeOrigin})
        pending.get(data.kind)`).replace('map.image.data = pixels ?? fallback()',
        "performance.mark(message.kind + (pixels ? '-worker' : '-fallback')); map.image.data = pixels ?? fallback()")
    }
    if (file.endsWith('/src/build.js')) {
      if (process.env.BAKE_TREES === '1') {
        code = "import { bakeTreeSites } from '../scripts/bake-tree-sites.js'\n" +
          code.replace('const trees = []','window.treeSites = bakeTreeSites(ctx,buildingAt); const trees = []')
      }
      // Keep profiling marks out of the shipped renderer. Alternate source
      // revisions can omit a phase, so compare only like-for-like markers.
      for (const [mark, needle] of [
        ['terrain-built', 'const contacts = createContacts()'],
        ['buildings-built', 'data.visits = directory('],
        ['landscape-start', (code.includes('await landscape(') ? '  await ' : '  ') +
          'landscape(scene, data, ground, g, grid, steps, poolsMap, compact'],
        ['planting-start', 'const planting = '],
        ['planting-end', 'ctx.putImageData(boundary,'],
        ['gardens-start', 'await assemble(gardenBeds('],
        ['gardens-start', 'gardenBeds(scene, data, ground, ctx, paved, scale)\n'],
        ['cars-start', 'parkCars(scene, Batch, grid'],
        ['roads-start', 'const m = new T.Mesh(g, soil(texture,'],
        ['ground-tiles', 'tileMesh(scene, m, 225)'],
        ['groves-start', 'const trunk = mat.clone()'],
        ['landscape-end', 'streetGardens(decor,ground)'],
        ['fixtures-start', 'poolsMap.value = lightMap('],
        ['decor-pack', 'const fittings = packBatch(decor, table)'],
        ['decor-share', 'await assemble(cornerBatches(fittings), pause)'],
        [code.includes('cornerBatches(fittings)') ? 'decor-ready' : 'decor-share',
          'const furniture = decor.mesh(table, fittings)'],
        ['tiles-start', 'tileMesh(scene, furniture'],
        ['tiles-start', 'await assemble(tileBatches(scene, furniture'],
        ['tiles-start', 'tileMesh(scene, decor.mesh('],
      ]) code = code.replace(needle, "performance.mark('" + mark + "'); " + needle)
    }
    if (process.env.CAT_TREES && file.endsWith('/src/build.js')) {
      return code.replace("const trunk = mat.clone()","window.treeLog=[]; const trunk = mat.clone()")
        .replace("inst.setMatrixAt(i, obj.matrix)", "window.treeLog.push([x,z,h,k,spread,forked,seed]);inst.setMatrixAt(i, obj.matrix)")
    }
    if (process.env.AUDIT === '1' && file.endsWith('/src/contacts.js')) {
      // Keep the diagnostic footprint in the isolated test bundle.
      return code.replace(/function hits\([\s\S]*?\n  }/, (method) =>
        method.replaceAll(') return true', ') { hits.last = shape; return true }'),
      )
    }
    if (process.env.LILY_TRIALS && file.endsWith('/src/relief.js'))
      return code
        .replace('if (pads) return eye.y', 'if (pads) return scene.userData.qaMirror !== false && eye.y')
        .replace('render.call(this, renderer, scene, cam, ...rest)', (call) =>
          call + '; if (this.material.uniforms.pads && window.qa?.record && qa.stats.length>=20) qa.views++',
        )
    if (process.env.TRIALS === '1' && file.endsWith('/src/relief.js'))
      return code.replace(
        'const enabled = renderer.shadowMap.enabled &&',
        'const enabled = scene.userData.qaMirror !== false &&',
      )
    if (process.env.FLOOR_TIMING && file.endsWith('/src/roomKit.js'))
      return code.replace(
        'const [reflectionWidth, reflectionHeight]',
        'scene.userData.floor = { widthPx, heightPx, shadows: contacts.length }; const [reflectionWidth, reflectionHeight]',
      )
    if (process.env.ROOM_TRIALS && file.endsWith('/src/interiors.js'))
      return code.replace(/export function interior\(room[^)]*\) \{/, (header) => `
        ${header}
          const count = (window.interiorBuilds ??= {})
          count[room.code] = (count[room.code] || 0) + 1
        `)
    if (process.env.SKIP_GPU_WARMUP === '1') {
      // Allow comparison with builds before the view compiler was added.
      const warm = file.endsWith('/src/cafeView.js')
        ? /slot\.current\.warm\(renderer\)/
        : file.endsWith('/src/roomCache.js')
          ? /room\.warm\?\.\(renderer(?:, prepareModel)?\)/
          : null
      if (warm) {
        if (!warm.test(code)) throw Error('GPU warmup hook missing in ' + file)
        return code.replace(warm, 'undefined')
      }
    }
    if (process.env.GYM_WALK && file.endsWith('/src/braunGym.js')) {
      for (const [mark, line] of Object.entries({
        start: '  const kit = roomKit(315)',
        structure: '  const net = baskets(kit)',
        fittings: '  const floor = maple(kit)',
        maple: '  const { ball, shade } = basketball(scene)',
        finish: '  return { ...gymPlan()',
      })) code = code.replace(line, "  performance.mark('gym-" + mark + "')\n" + line)
    }
    if ((process.env.ROOM_TRIALS === 'braun' || process.env.GYM_WALK) && /\/src\/(?:exhibits|braunGym)\.js$/.test(file))
      return code.replace('export function gym() {', `
        export function gym() {
          const count = (window.interiorBuilds ??= {})
          count['003'] = (count['003'] || 0) + 1
        `)
    if (file.endsWith('/src/places.js'))
      return code.replace(
        '    browse,',
        '    get point(){return here}, get current(){return room || court}, browse,',
      ).replace('cam.rotation.set(p.pitch, -p.yaw, 0,','cam.rotation.set(p.pitch, -p.yaw, qa.roll || 0,')
    if (file.endsWith('/src/build.js')) return code
    if (file.endsWith('/src/main.js')) {
      if (process.env.ROUTE_TRIALS === '1') {
        code += `
          import { journey, clearance } from './wayfinding/journey'
          import { approaches } from './wayfinding/approaches'
          import { indoorTarget,roomPath } from './wayfinding/indoors'
          import { engine } from './wayfinding/engine'
          import { catalog,nearby as nearRoom } from './interiors'
          const roomsByDoor=catalog(data.roomFootprints,data.visits)
          Object.assign(qa, {journey,clearance,approaches,engine,bikeBlocked,indoorTarget,roomPath,navigation,
            roomAt:(x,z)=>{const r=nearRoom(roomsByDoor,{x,z});return r && [r.code,r.name]},
            walkBlocked:(x,z)=>obstruction(buildingAt,wet,ground,x,z)||fleet.parked(x,z,.22)})
        `
      }
      return code
        .replace('const wet = waterEdges', "performance.mark('data-ready'); const wet = waterEdges")
        .replace('const updateSignals =', "performance.mark('campus-built'); const updateSignals =")
        .replace('await fields.finish()', "performance.mark('mountains-built'); await fields.finish()")
        .replace(
          'mountains(scene, terrain)',
          "performance.mark('routes-built'); mountains(scene, terrain)",
        )
        .replace(
          'frame(last)',
          `const prepared = renderer.info.programs.length
          performance.mark('start-render')
          frame(last)
          performance.mark('end-render')
          qa.programs = { prepared, firstDraw: renderer.info.programs.length - prepared }`,
        )
        .replace('expose(scene, cam, low)', 'expose(scene, cam, low || qa.raw)')
        .replace('const weather = weatherSystem(', 'selectWeather(skyOptions,' + JSON.stringify(climate) + '); const weather = weatherSystem(')
        .replace('weather.step(now,', 'weather.step(qa.weatherAt ?? now,')
        .replace('games.tick(Math.min(0.25, delta)', 'games.tick(qa.gameDelta ?? Math.min(0.25, delta)')
        .replace('dt = Math.min(0.16, delta)', 'dt = (qa.record || qa.driving) ? 1/60 : Math.min(0.16, delta)')
        .replace(
          'function frame(now) {',
          `
        renderer.info.autoReset = false
        const qa = window.qa = {
          games, rooms, renderer, p, cam, setMode, scene, ground, keys, skyOptions, fleet, avatar, sight,
          get mode(){return mode},
          updateWalkers, cull, expose,
          data, buildingAt, wet, obstruction, canRide, ride, passableStep,
          fixed(time) {
            syncClock = false
            speed = 0
            ms = Date.parse(time)
            drawn = null
          },
          get clock(){return ms}, get support(){return stairY}, get low(){return low}, photoMode, stats: [],
        }
        const gl=renderer.getContext(), timer=gl.getExtension('EXT_disjoint_timer_query_webgl2')
        const pending=[]
        function frame(now) {
          while (pending.length && gl.getQueryParameter(pending[0][0],gl.QUERY_RESULT_AVAILABLE)) {
            const [query,row]=pending.shift()
            if (!gl.getParameter(timer.GPU_DISJOINT_EXT)) row[4]=gl.getQueryParameter(query,gl.QUERY_RESULT)/1e6
            gl.deleteQuery(query)
          }
          const q=timer && qa.record && qa.stats.length%4===0 ? gl.createQuery() : null
          if (q) gl.beginQuery(timer.TIME_ELAPSED_EXT,q)
          renderer.info.reset()
          const t=performance.now()
          tick(now)
          if (qa.record && qa.profiles && qa.stats.length >= 20) qa.profiles.add(scene.userData.graphics)
          if (q) gl.endQuery(timer.TIME_ELAPSED_EXT)
          const {calls,triangles}=renderer.info.render
          if(calls)qa.last={calls,triangles}
          if(calls && qa.arrival && rooms.inside===qa.arrival.indoor) {
            qa.arrival.after=performance.now()-qa.arrival.start
            qa.arrival.frameStart=t-qa.arrival.start
            qa.arrival.programs=renderer.info.programs.length
            qa.arrival=null
          }
          if (calls > 0 && qa.record && qa.capture && qa.stats.length % qa.capture.stride === 0)
            qa.capture.images.push(renderer.domElement.toDataURL('image/jpeg',.94))
          if (qa.record) {
            if (qa.sizes) {
              const {width, height, dataset} = renderer.domElement
              const prev = qa.sizes.at(-1)
              if (!prev || width !== prev.width || height !== prev.height || dataset.quality !== prev.level)
                qa.sizes.push({frame: qa.stats.length, width, height, level: dataset.quality})
            }
            const row = [now,performance.now()-t,renderer.info.render.calls,renderer.info.render.triangles]
            if(qa.traceGym)row[5]=rooms.inGym
            qa.stats.push(row)
            if (q) pending.push([q,row])
            if (qa.durationMs ? now - qa.stats[0][0] >= qa.durationMs : qa.stats.length === qa.limit) {
              qa.record=false
              qa.keys[qa.input]=false
            }
          }
        }
        function tick(now) {`,
        )
    }
  },
}
const rasterTiming = {
  name: 'surface-worker-timing',
  enforce: 'pre',
  transform(code,file) {
    if (file.endsWith('/src/surfaceWorker.js')) return code
      .replace('const pixels =', 'const begin = performance.timeOrigin + performance.now(); const pixels =')
      .replace('kind: data.kind, pixels', 'kind: data.kind, pixels, timing:{begin, end: performance.timeOrigin + performance.now()}')
  },
}
await build({ root, plugins: [hooks], worker: {plugins: () => [rasterTiming]},
  logLevel: 'error', build: { outDir, emptyOutDir: true } })
const server = await preview({
  root,
  build: { outDir },
  preview: { host: '127.0.0.1', port: 4195 },
  logLevel: 'error',
})
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH,
  args: ['--enable-unsafe-swiftshader', '--enable-precise-memory-info'],
})
const mobile = process.env.MOBILE === '1'
const viewport = mobile ? devices['Pixel 7'].viewport : { width: 1200, height: 740 }
const day = '2026-12-18T13:30:00-08:00',
  night = '2026-12-18T21:30:00-08:00'
const page = await browser.newPage(mobile ? devices['Pixel 7'] : { viewport })
const errors = []
page.on('pageerror', (e) => {
  errors.push(e.message)
  console.error(e)
})
page.on('console', (m) => {
  if (m.type() === 'error') errors.push(m.text())
})
await page.addInitScript(
  ({ quality, day }) => {
    window.startupTasks = []
    window.startupSpans = []
    if (PerformanceObserver.supportedEntryTypes.includes('longtask')) {
      new PerformanceObserver(list => {
        for (const task of list.getEntries()) {
          window.startupTasks.push(Math.round(task.duration))
          window.startupSpans.push([Math.round(task.startTime), Math.round(task.duration)])
        }
      }).observe({ type: 'longtask', buffered: true })
    }
    let seed = 131
    Math.random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
    Date.now = () => Date.parse(day)
    if (quality) localStorage.setItem('princeton.quality', quality)
  },
  { quality: process.env.QUALITY || 'high', day },
)
const settle = (n = 5) =>
  page.evaluate(async (n) => {
    while (n--) await new Promise(requestAnimationFrame)
  }, n)
async function go(hash) {
  await page.evaluate((hash) => (location.hash = hash), hash)
  await page.waitForFunction((hash) => location.hash === '#' + hash, hash)
  await settle()
}
const cameras = {}
async function shot(name) {
  await settle()
  cameras[name] = await page.evaluate(() => {
    const indoor = qa.rooms.inside
    const camera = indoor ? qa.rooms.current.cam : qa.cam
    return {
      hash: location.hash, indoor, position: camera.position.toArray(),
      quaternion: camera.quaternion.toArray(), verticalFov: camera.fov,
      aspect: camera.aspect, time: new Date(qa.clock).toISOString(),
    }
  })
  await page.locator('#world').screenshot({ path: dir + '/' + name + '.jpg', quality: 94 })
}
async function pose(x, z, yaw, pitch = -0.06) {
  await page.evaluate(
    ({ x, z, yaw, pitch }) => {
      Object.assign(qa.rooms.point, { x, z })
      Object.assign(qa.p, { yaw, pitch })
    },
    { x, z, yaw, pitch },
  )
}
async function outdoor(x, z, yaw, pitch, alt = 1.7) {
  await page.evaluate(
    (p) => {
      qa.setMode(1)
      Object.assign(qa.p, p)
    },
    { x, z, yaw, pitch, alt },
  )
}
async function exportScene() {
  const { roomReference } = await import('./room-reference.mjs')
  function frame(exporting) {
    qa.exporting = exporting
    qa.rooms.invalidate()
    qa.fixed(new Date(qa.clock).toISOString())
  }
  let scene
  try {
    await page.evaluate(frame, true)
    await settle(2)
    scene = await page.evaluate(roomReference)
  } finally {
    await page.evaluate(frame, false)
    await settle(2)
  }
  await writeFile(dir + '/reference.json', JSON.stringify(scene))
}
// Eye-height comparisons at the public entrance and along the center aisle.
// Compare the occupied part of each room without inventing a floor plan.
async function publicRooms() {
  await page.evaluate(() => qa.photoMode(true))
  await page.addStyleTag({ content: '#hud { display:none !important }' })
  const views = {
    '043': [
      ['fairchild-vault', 0, 8.7, 0, 0.156],
      ['fairchild-table', 0.12, 3.13, -0.356, 0.168],
      ['fairchild-side', 0.13, -2.94, 1.633, 0.06],
      ['fairchild-reverse', 0.1, -8.6, Math.PI, 0.095],
    ],
    '074': [
      ['institute-stage', 0.03, 5.6, 0, -0.12],
      ['institute-seats', 3.96, -5.41, -2.51, 0.08],
      ['institute-boards', 0.03, -3.9, 0, 0.156],
    ],
    '091': [
      ['beckman-stage', 0, 12.56, 0, 0.036],
      ['beckman-canopy', -2.5, -6.89, 2.973, 0.34],
      ['beckman-bay', 7.75, -8.78, -2.508, 0.219],
    ],
  }
  for (const [code, poses] of Object.entries(views)) {
    await go('inside-' + code)
    await page.waitForSelector('body.room-view')
    await shot(code + '-arrival')
    for (const [name, x, z, yaw, pitch] of poses) {
      await pose(x, z, yaw, pitch)
      await shot(name)
    }
    await page.keyboard.press('Escape')
    await page.waitForSelector('body.room-view', { state: 'detached' })
    await shot(code + '-door')
  }
}
async function terraceViews() {
  await page.evaluate(() => qa.photoMode(true))
  await page.addStyleTag({ content: '#hud { display:none !important }' })
  const frames = [
    ['overhang', 139.65, 64.45, -0.112, 0.019],
    ['patio-entry', 138.51, 53.42, -0.159, -0.008],
    ['silver-angle', 137.42, 48.33, -2.135, 0.07],
    ['tables', 138.91, 43.3, -0.067, -0.018],
    ['patio-middle', 138.42, 38.48, -0.77, 0.003],
    ['patio-pane', 136.24, 34.19, -1.23, 0.024],
    ['patio-lookback', 138.14, 29.12, -2.72, -0.015],
    ['patio-last', 140.73, 28.11, -0.42, 0.067],
    ['patio-door', 134.92, 20.52, -2.54, 0.121],
    ['patio-wide', 152.73, 14.38, -2.414, 0.145],
    ['patio-cladding', 138, 37, -1.57, -0.06, 4],
  ]
  for (const [name, x, z, yaw, pitch, alt = 1.692] of frames) {
    await outdoor(x, z, yaw, pitch, alt)
    await shot(name)
  }
  await page.evaluate((t) => qa.fixed(t), night)
  for (const [name, x, z, yaw, pitch] of frames.slice(4, 6)) {
    await outdoor(x, z, yaw, pitch, 1.692)
    await shot(name + '-night')
  }
}

async function counterViews() {
  await go('inside-051')
  await pose(3.49, -5.03, Math.PI, -0.21)
  await shot('register')
  await pose(3.48, -4.47, Math.PI, -0.25)
  await page.keyboard.press('e')
  await page.locator('#withPastry').click()
  // Advance the barista, ticket and interaction prompt on the same clock.
  // Only this visual fixture overrides the café methods.
  await page.evaluate(() => {
    const cafe = qa.rooms.current.cafe
    const now = performance.now()
    const start = now - cafe.service(now).elapsed
    qa.offset = 0
    const { service, label, action } = cafe
    cafe.service = () => service(start + qa.offset)
    cafe.label = () => label(start + qa.offset)
    cafe.action = point => action(point, start + qa.offset)
  })
  // Diagnostic staff-side camera aligned to FER's June 2019 equipment photo.
  // Keep the customer walk and the actual pickup interaction at eye height.
  if (!mobile) {
    await page.setViewportSize({ width: 1200, height: 800 })
    const fov = await page.evaluate(() => {
      const { cam } = qa.rooms.current
      const previous = cam.fov
      cam.fov = 43.176
      qa.rooms.point.y = 1.429
      return previous
    })
    await pose(3.371, -2.07, -2.6085, -0.0205)
    await shot('station')
    await page.evaluate(() => {
      qa.offset = 2400
      qa.rooms.point.y = 1.29
    })
    await pose(3.18, -1.16, -2.3, -0.11)
    await shot('extraction')
    await page.evaluate(previous => {
      delete qa.rooms.point.y
      qa.rooms.current.cam.fov = previous
    }, fov)
    await page.setViewportSize(viewport)
  }
  for (const [offset, name] of [
    [900, 'walk'], [2400, 'brew'], [4040, 'carry'], [4830, 'handoff'],
    [5240, 'pickup-detail'], [5300, 'ready'], [7600, 'return'],
  ]) {
    await page.evaluate(t => { qa.offset = t }, offset)
    if (offset < 3000) await pose(1.33, -2.4, 2.36, -0.16)
    else if (name === 'handoff' || name === 'pickup-detail') await pose(1.26, 1.17, 1.62, -0.42)
    else await pose(0.32, 1.17, Math.PI / 2, -0.23)
    await shot(name)
    if (name === 'ready') {
      const prompt = page.locator('#interact')
      if (!(await prompt.innerText()).includes('Pick up espresso')) throw Error('Missing pickup prompt')
      await prompt.click()
    }
  }
}

async function capture() {
  await page.evaluate(() => qa.photoMode(true))
  await page.addStyleTag({ content: '#hud {display:none !important}' })
  await shot('approach')
  await outdoor(137, 17.8, -2.47, 0.13)
  await shot('entrance')
  await outdoor(151.6, 14.1, -2.43, 0.08)
  await shot('terrace')
  await outdoor(142, 86, -0.13, 0.095)
  await shot('passage')
  for (const [name, x, z, yaw, pitch] of [
    ['lawn', 140.3, 79.46, -0.17, 0.093],
    ['underpass', 140.32, 67.201, 0.122, 0.006],
    ['underpass-exit', 139.64, 54.36, -0.148, -0.026],
    ['patio', 138.6, 39, -0.075, 0.025],
    ['corner', 137, 30.02, 0.036, 0.024],
    ['front-door', 134.92, 20.52, -2.54, 0.121],
    ['silver-door', 137.55, 51.62, -1.5, 0.034],
    ['recess', 142.115, 65.14, 0.946, 0.012],
  ]) {
    await outdoor(x, z, yaw, pitch, 1.696)
    await shot(name)
  }
  await go('inside-051')
  await page.waitForSelector('body.room-view')
  await shot('arrival')
  // The original illustrative room had a different plan. Keep fixed coordinates
  // for direct comparisons and capture its counter head-on separately.
  await pose(0, 2.35, 0)
  await shot('aisle')
  await pose(-0.45, -4.36, 2.38, -0.052)
  await shot('counter')
  if (process.env.EXPORT_SCENE) await exportScene()
  await pose(-2.74, 4.36, 1.06, -0.12)
  await shot('table')
  await page.evaluate(() => qa.fixed('2026-12-18T09:00:00-08:00'))
  await pose(-0.45, -4.36, 2.38, -0.052)
  await shot('morning')
  await page.evaluate((t) => qa.fixed(t), day)
  await pose(0.04, 0.08, 1.58, -0.19)
  await shot('espresso')
  await pose(2.65, -4.7, Math.PI, -0.337)
  await shot('pastries')
  await pose(-2.54, 3.775, 1.202, -0.071)
  await shot('front-counter')
  await pose(0.18, 1.19, Math.PI / 2, -0.23)
  await shot('pickup')
  await pose(3.49, -5.03, Math.PI, -0.21)
  await shot('reverse')
  await pose(0, 1.45, Math.PI, 0)
  await shot('exit')
  await pose(0, -0.74, -0.24, -0.1)
  await shot('original-bar')
  if (await page.evaluate(() => qa.rooms.current.blocked(0, -10) === false)) {
    await pose(0, -12, 3.12, -0.035)
    await shot('lounge')
    await pose(7.1, -2.05, 2.48, -0.12)
    await shot('shop')
    for (const [name, x, z, yaw, pitch] of [
      ['queue', 3.907, -11.75, -2.915, -0.126],
      ['from-lobby', 3.936, -16.86, -2.909, -0.06],
      ['gallery', 2.63, -11.524, 2.102, 0.057],
      ['exchange', 2.823, -14.352, -0.36, -0.474],
      ['lobby', 5.343, -17.443, 0.004, -0.055],
      ['patio-exit', -0.02, -20.48, -1.553, -0.095],
      ['stairs', 6.62, -17.748, 1.386, 0.036],
      ['pastry', 2.65, -4.77, Math.PI, -0.285],
    ]) {
      await pose(x, z, yaw, pitch)
      await shot(name)
    }
  }
  await page.evaluate((t) => qa.fixed(t), night)
  await pose(-0.45, -4.36, 2.38, -0.052)
  await shot('evening')
  await pose(0, 1.45, Math.PI, 0)
  await shot('night-exit')
  await page.keyboard.press('Escape')
  await shot('returned')
  await go('inside-052')
  await shot('browne')
}
async function gradeGallery() {
  await page.evaluate(() => qa.photoMode(true))
  await page.addStyleTag({ content: '#hud {display:none !important}' })
  for (const [name, ...position] of [
    ['garage', -257, 350.03, -1.56, -0.074],
    ['garage-foot', -269.83, 350.19, -1.55, -0.073],
    ['polytechnic', -294.42, 340.1, 3.08, -0.17],
    ['garage-overhead', -264, 383, -0.392, -0.785, 34],
    ['young', 60.35, 233.72, 2.827, -0.15],
    ['stair-north', 128.5, 21.38, -1.75, 0.171],
    ['gates', -74.61, 31.04, 3.14, -0.02],
    ['avery', 156.46, -275.3, -0.15, -0.024],
  ]) {
    await outdoor(...position)
    await shot(name)
  }
}
async function mallFlight() {
  // Cross the low west service roof and stop under the BBB concrete
  // overhang. These checks exercise the final camera clamp too.
  await page.evaluate(() => qa.photoMode(true))
  const log = []
  async function flight(name, key, count) {
    await hold(key, count)
    const position = await page.evaluate(() => ({ x: qa.p.x, z: qa.p.z, eye: qa.cam.position.y }))
    log.push({ name, ...position })
    await writeFile(dir + '/mall-flight.json', JSON.stringify(log, null, 2))
    if (process.env.TIMING_ONLY !== '1') await shot('mall-' + name)
    return position
  }
  await page.evaluate(() => {
    qa.setMode(1)
    const x = -76,
      z = -117
    Object.assign(qa.p, { x, z, alt: 8.06 - qa.ground(x, z), yaw: Math.PI / 2, pitch: 0.14 })
  })
  await settle()
  const over = await flight('under-wing', 'w', 16)
  if (over.x < -70.7 || over.eye > 10 || over.eye < 7)
    throw Error('Jumped over the BBB service drive')
  const up = await flight('ceiling', 'Space', 28)
  if (up.eye > 13.4 || up.eye < 12.86) throw Error('Clipped through the BBB soffit')
  const left = await flight('return', 'KeyS', 16)
  if (left.x > -75.8 || left.eye > 14) throw Error('Caught under eave on return flight')
  await page.evaluate(() => qa.photoMode(false))
  return log
}

async function mallRides() {
  const log = []
  async function position(name) {
    const pose = await page.evaluate(() => ({
      x: qa.p.x,
      z: qa.p.z,
      y: qa.ground(qa.p.x, qa.p.z),
      seat: qa.p.seat?.y,
      eye: qa.cam.position.y,
    }))
    log.push({ name, ...pose })
    await writeFile(dir + '/mall-rides.json', JSON.stringify(log, null, 2))
    if (process.env.TIMING_ONLY !== '1') await shot('mall-' + name)
    return pose
  }
  await go('baxter-steps')
  const arrival = await position('arrival')
  if (Math.abs(arrival.x + 10.82) > 0.04) throw Error('Missed Baxter walking link')
  for (const mode of [0, 2]) {
    const label = mode === 0 ? 'walk' : 'bike'
    await page.evaluate((mode) => {
      qa.setMode(mode)
      Object.assign(qa.p, { x: -8.14, z: -95.92, yaw: Math.PI / 2, orbit: 0, pitch: -0.097 })
    }, mode)
    await settle()
    await hold('w', mode === 0 ? 67 : 30)
    const climb = await position(label + '-climb')
    if (climb.y < 2.23 || climb.y > 2.51) throw Error(label + ' missed Baxter steps')
    await hold('w', mode === 0 ? 108 : 51)
    const end = await position(label + '-end')
    if (end.x < 3.71 || end.x > 5.19 || Math.abs(end.y - 2.47) > 0.03)
      throw Error(label + ' missed the landing or passed through the doors')
    await backtrack(mode === 0 ? 124 : 54)
    const back = await position(label + '-back')
    if (back.x > -4.6 || back.y > 2.11) throw Error(label + ' blocked on stair return')
  }
  for (const [name, x, z] of [
    ['cap', -3.645, -90.918],
    ['mall-seat', -7.93, -83.05],
  ]) {
    await page.evaluate(
      ({ x, z }) => {
        qa.setMode(0)
        Object.assign(qa.p, { x, z, yaw: Math.PI / 2, pitch: 0 })
      },
      { x, z },
    )
    await settle()
    await page.keyboard.press('e')
    await settle()
    const seated = await position(name)
    if (!seated.seat || seated.eye < seated.seat + 0.64) throw Error(name + ' seat obstructed')
    await page.keyboard.press('e')
    await settle()
    if (await page.evaluate(() => !!qa.p.seat)) throw Error('Could not stand up')
  }
  return log
}

async function pondRides() {
  const log = []
  for (const [x, z] of [
    [-4, -40],
    [-41, -39],
    [11.69, -34.54],
    [22.42, -35.83],
    [2.8, -34.34],
    [14.2, -34.34],
  ]) {
    for (const mode of [0, 2]) {
      const outcome = await page.evaluate(
        ({ x, z, mode }) => {
          qa.setMode(1)
          Object.assign(qa.p, { x, z, yaw: 0, alt: 6, pitch: 0 })
          qa.setMode(mode)
          const { p, obstruction, buildingAt, wet, ground } = qa
          return {
            x,
            z,
            mode,
            landed: [p.x, p.z],
            blocked: !!obstruction(buildingAt, wet, ground, p.x, p.z, undefined, mode === 2),
          }
        },
        { x, z, mode },
      )
      log.push(outcome)
    }
  }
  await writeFile(dir + '/pond-rides.json', JSON.stringify(log, null, 2))
  for(const {x,z,landed:[u,v],blocked} of log){
    const formerPier = z === -34.34
    if(blocked || (formerPier ? Math.hypot(x-u,z-v)>.01 : Math.hypot(x-u,z-v)<.25))throw Error('Bad pond landing at '+[x,z]+' -> '+[u,v])
  }
  for (const [side, x] of [
    ['east', -9.82],
    ['west', -36.74],
  ]) {
    await page.evaluate((x) => {
      qa.setMode(1)
      Object.assign(qa.p, { x, z: -52.6, yaw: Math.PI, orbit: 0 })
      qa.setMode(2)
    }, x)
    for (let i = 0; i < 4; i++) {
      await hold('w', 51)
      const position = await page.evaluate(() => ({
        x: qa.p.x,
        z: qa.p.z,
        y: qa.ground(qa.p.x, qa.p.z),
      }))
      log.push({ side, ...position })
      if (process.env.TIMING_ONLY !== '1') await shot('ramo-bike-' + side + '-' + i)
    }
    await writeFile(dir + '/pond-rides.json', JSON.stringify(log, null, 2))
    if (log.at(-1).z < -17.66) throw Error('Bike could not cross the ' + side + ' pond walk')
  }
  for (const [side, start, direction] of [
    ['from-east', -43.29, -1],
    ['from-west', -68.61, 1],
  ]) {
    await page.evaluate(
      ({ start, direction }) => {
        qa.setMode(1)
        Object.assign(qa.p, {
          x: start,
          z: -31.207,
          yaw: (direction * Math.PI) / 2,
          orbit: 0,
          pitch: -0.151,
        })
        qa.setMode(2)
      },
      { start, direction },
    )
    for (let k = 0; k < 4; k++) {
      await hold('w', 34)
      const step = await page.evaluate(() => ({
        x: qa.p.x,
        z: qa.p.z,
        y: qa.ground(qa.p.x, qa.p.z),
        eye: qa.cam.position.toArray(),
        labels: [...document.querySelectorAll('#labels button:not([hidden])')].map(
          (chip) => chip.textContent,
        ),
      }))
      log.push({ side, ...step })
      await writeFile(dir + '/pond-rides.json', JSON.stringify(log, null, 2))
      if (process.env.TIMING_ONLY !== '1') await shot('ramo-bike-' + side + '-' + k)
      if (k === 1 && Math.abs(step.y + 2.67) > 0.02) throw Error('Missed the low landing ' + side)
      if (k === 1 && side === 'from-east' && step.labels.includes('Chem Storage Bldg'))
        throw Error('Label visible through the west pond wall')
    }
    if ((log.at(-1).x - start) * direction < 24)
      throw Error('Could not ride up the opposite BBB stair ' + side)
  }
  await go('biology-steps')
  const start = await page.evaluate(() => [qa.p.x, qa.p.z])
  if (Math.abs(start[0] + 43.51) > 0.02 || Math.abs(start[1] + 31.207) > 0.02)
    throw Error('Missing step view')
  for (const [name, frames] of [
    ['head', 36],
    ['descent', 60],
    ['foot', 53],
    ['ascent', 93],
    ['return', 65],
  ]) {
    await hold('w', frames)
    const walk = await page.evaluate(() => ({
      x: qa.p.x,
      z: qa.p.z,
      height: qa.ground(qa.p.x, qa.p.z),
      eye: qa.cam.position.y,
    }))
    log.push({ walk: name, ...walk })
    if (process.env.TIMING_ONLY !== '1') await shot('ramo-walk-' + name)
  }
  await writeFile(dir + '/pond-rides.json', JSON.stringify(log, null, 2))
  if (log.at(-1).x > -68 || Math.abs(log.at(-3).height + 2.67) > 0.011)
    throw Error('Could not walk through the lower entry and back to grade')
  await page.evaluate(() => {
    qa.photoMode(true)
    Object.assign(qa.p, { yaw: Math.PI / 2, pitch: -0.229 })
  })
  for (const [name, n] of [
    ['top', 26],
    ['treads', 51],
    ['lower', 79],
    ['landing', 67],
    ['rise', 49],
    ['street', 40],
  ]) {
    await hold('w', n)
    const point = await page.evaluate(() => ({
      x: qa.p.x,
      z: qa.p.z,
      height: qa.ground(qa.p.x, qa.p.z),
      eye: qa.cam.position.y,
    }))
    log.push({ firstPerson: name, ...point })
    if (process.env.TIMING_ONLY !== '1') await shot('ramo-eye-' + name)
    if (Math.abs(point.eye - point.height - 1.77) > 0.1)
      throw Error('Eye left the walking surface at ' + name)
  }
  await writeFile(dir + '/pond-rides.json', JSON.stringify(log, null, 2))
  if (log.at(-1).x < -44) throw Error('First person stuck on the way up')
  await page.evaluate(() => qa.photoMode(false))
  return log
}

async function lilyGallery() {
  await page.evaluate(() => qa.photoMode(true))
  await page.addStyleTag({ content: '#hud{display:none!important}' })
  async function view(name, x, z, yaw, pitch, y, fov = 52) {
    const alt = await page.evaluate(([x, z, y]) => y - qa.ground(x, z), [x, z, y])
    await outdoor(x, z, yaw, pitch, alt)
    await page.evaluate((f) => {
      qa.cam.fov = f
      qa.cam.updateProjectionMatrix()
    }, fov)
    await shot('ramo-' + name)
    const actual = await page.evaluate(() => qa.cam.position.y)
    if (Math.abs(actual - y) > 0.005)
      throw Error('Eye height changed in ' + name + ' ' + actual + ' / ' + y)
  }
  // The venue photo looks along the rim, west toward the crossing.
  await view('lip', 31.29, -26.371, -1.566, 0.036, 1.103, 48)
  await view('rim', 31.392, -26.643, -1.564, 0.064, 0.937, 47)
  await view('water', 26.982, -26.816, -1.431, 0.022, 1.238, 48)
  await view('bloom', -4.405, -25.207, 1.246, 0.056, 1.05, 47)
  await view('island', 3.822, -30.988, -2.415, -0.39, 2.158, 62)
  await view('apron', 9.612, -26.157, -0.917, 0.081, 1.287, 34)
  await view('petals', 31.103, -26.928, -1.48, -0.41, 1.66, 46)
  await view('reverse', 10.58, -31.066, 2.8, -0.023, 2.187, 68)
  await view('west-pool', -69.727, -26.469, 1.091, -0.136, 1.763, 56)
  await view('aerial', -18.26, 4.116, 0.042, -1.17, 55.12, 53)
  await page.evaluate((t) => qa.fixed(t), night)
  await view('night-pool', -0.848, -31.176, 2.402, -0.122, 2.243, 61)
  await view('night-lip', 26.982, -26.816, -1.431, 0.022, 1.238, 48)
}

async function ramoRides() {
  const log = []
  for (const [side, x, z, yaw] of [
    ['west', 4.73, -36.23, 1.235],
    ['east', 18.73, -36.24, -1.272],
  ]) {
    await outdoor(x, z, yaw, 0)
    await page.evaluate(() => qa.setMode(0))
    await settle()
    const prompt = await page.locator('#interact').innerText()
    if (!prompt.includes('Ramo')) throw Error(side + ' offered ' + prompt)
    await page.keyboard.press('e')
    await settle()
    const title = await page.locator('#exitGym').textContent()
    if (!title.includes('Ramo')) throw Error(side + ' entered ' + title)
    await page.keyboard.press('Escape')
    await settle()
    const outside = await page.evaluate(() => [qa.p.x, qa.p.z, qa.rooms.inside])
    if (outside[2] || Math.hypot(outside[0] - x, outside[1] - z) > 0.02)
      throw Error('Exit failed ' + side)
    await hold('w', 38)
    const { x: u, z: v } = await page.evaluate(() => qa.p)
    if (Math.hypot(u - x, v - z) > 1.41) throw Error('Wall passed on foot ' + side)
    log.push({ side, prompt, title, outside, stopped: [u, v] })
  }
  await outdoor(34, -24, Math.PI / 2, 0)
  await page.evaluate(() => {
    qa.setMode(2)
    qa.p.pitch = 0.3
  })
  await settle(26)
  const camera = await page.evaluate(() => qa.cam.position.toArray())
  if (camera[0] < 31) throw Error('Chase camera in east pond ' + camera)
  log.push({ camera })
  await outdoor(32.85, -34, Math.PI, 0)
  await page.evaluate(() => qa.setMode(2))
  for (let i = 0; i < 4; i++) {
    await hold('w', 32)
    const state = await page.evaluate(() => [qa.p.x, qa.p.z, qa.ground(qa.p.x, qa.p.z)])
    log.push({ riding: state })
    if (process.env.TIMING_ONLY !== '1') await shot('pond-lane-' + i)
  }
  if (log.at(-1).riding[1] < -15.1)
    throw Error('Bike blocked on east pond lane ' + JSON.stringify(log))
  return log
}

async function auditoriumWalk() {
  const paths = []
  // Walk both running aisles without camera teleports. Capture actual entrance,
  // seating eye and final outdoor landing, and check repeated room ownership.
  for (const [side, x, z, yaw] of [
    ['west', 4.73, -36.23, 1.235],
    ['east', 18.73, -36.24, -1.272],
  ]) {
    await outdoor(x, z, yaw, 0)
    await page.evaluate(() => qa.setMode(0))
    await settle()
    await page.keyboard.press('e')
    await settle()
    const path = []
    async function trace(label) {
      const v = await page.evaluate(() => ({
        eye: qa.rooms.current?.cam.position.toArray(),
        p: [qa.rooms.point?.x, qa.rooms.point?.z],
        draw: qa.last,
        mem: { ...qa.renderer.info.memory },
        seat: qa.rooms.current?.seating.seat?.id,
      }))
      if (!v.eye || v.eye[0] * (side === 'west' ? -1 : 1) < 2.8)
        throw Error('Wrong aisle ' + side + JSON.stringify(v))
      path.push({ label, ...v })
      if (process.env.TIMING_ONLY !== '1') await shot('auditorium-' + side + '-' + label)
    }
    await trace('arrival')
    await hold('w', 56)
    await trace('turn')
    await page.keyboard.press('e')
    await settle()
    await trace('sitting')
    if (!path.at(-1).seat) throw Error('Missed chair')
    await page.keyboard.press('e')
    await page.evaluate(() => Object.assign(qa.p, { yaw: 0, pitch: -0.155 }))
    for (let k = 0; k < 5; k++) {
      await hold('w', 44)
      await trace('step-' + k)
    }
    const last = path.at(-1)
    if (last.p[1] > -3 || last.p[1] < -3.25 || last.eye[1] !== 1.66)
      throw Error('Did not stop at stage ' + JSON.stringify(last))
    await page.evaluate(() => Object.assign(qa.p, { yaw: Math.PI, pitch: 0.065 }))
    await hold('w', 308)
    const exit = await page.evaluate(() => ({ p: [qa.p.x, qa.p.z], inside: qa.rooms.inside }))
    if (exit.inside || exit.p[1] < z + 0.89 || Math.abs(exit.p[0] - x) > 1.55)
      throw Error('Could not exit to plaza ' + JSON.stringify(exit))
    paths.push({ side, path, exit })
  }
  return paths
}

async function auditoriumGallery() {
  await page.evaluate(() => {
    const item = qa.data.visits.find((v) => v.name === 'Ramo Auditorium')
    qa.rooms.forPlace(item)()
  })
  await page.addStyleTag({ content: '#hud{display:none!important}' })
  await shot('auditorium-entry')
  const anchors = []
  // Use identical optical centres for the old room and the inclined house.
  // Entering normally is the exception, since the original door was central.
  async function view(name, x, y, z, yaw, pitch, fov = 67) {
    const result = await page.evaluate(
      ({ x, y, z, yaw, pitch, fov }) => {
        const room = qa.rooms.current
        Object.assign(qa.rooms.point, { x, y, z })
        Object.assign(qa.p, { yaw, pitch })
        room.cam.fov = fov
        room.cam.updateProjectionMatrix()
        return { blocked: room.blocked(x, z), expected: room.eyeHeight?.(x, z) }
      },
      { x, y, z, yaw, pitch, fov },
    )
    await shot('auditorium-' + name)
    const eye = await page.evaluate(() => qa.rooms.current.cam.position.toArray())
    if (Math.hypot(eye[0] - x, eye[1] - y, eye[2] - z) > 0.01) throw Error('Camera missed ' + name)
    anchors.push({ name, eye, yaw, pitch, fov, ...result })
  }
  await page.setViewportSize({ width: 1280, height: 720 })
  await view('house', -6.18, 4.516, 9.58, 0.578, -0.184, 39.36)
  await view('chart', -6.29, 4.516, 8.68, 0.586, -0.205, 40.2)
  await view('level', -6.19, 4.516, 9.32, 0.58, -0.193, 41.52)
  await view('left', -4.05, 4.312, 8.4, 0.449, -0.265, 54)
  await view('wide', -4.12, 4.516, 10.72, 0.506, -0.193, 62)
  await page.setViewportSize(viewport)
  await view('reverse', 0, 1.7, -2.78, Math.PI, 0.14, 76)
  await view('rows', 4.05, 3.12, 3.754, -1.48, -0.131, 59)
  await view('wings', -4.04, 3.11, 3.75, -1.35, -0.172, 69)
  await view('aisle', 4.045, 4.521, 10.43, 0, -0.241, 66)
  await view('booth', -4.05, 4.12, 7.35, 2.48, 0.12, 69)
  await view('rear', 4.045, 4.53, 9.71, Math.PI, 0.025, 69)
  await view('apron', -4.05, 1.66, -2.731, 0.568, 0.013, 70)
  await view('center', 0, 2.68, 1.933, 0, -0.084, 58)
  await view('velour', 3.85, 1.66, -2.78, -0.356, 0.21, 64)
  await view('positions', 4.06, 2.51, 0.986, -0.432, 0.85, 84)
  await view('west', -4.04, 3.67, 6.16, 0.19, -0.134, 62)
  await view('armrests', 4.06, 2.09, -0.642, -1.14, -0.512, 58)
  if (process.env.SCREEN === '1') {
    await view('dark', 0, 1.66, -2.79, 0, 0.098, 55)
    await page.keyboard.press('e')
    await settle()
    if (
      !(await page.evaluate(() => qa.rooms.current.scene.getObjectByName('Southern sky')?.visible))
    )
      throw Error('Projection did not start')
    await shot('auditorium-winter')
    await page.setViewportSize({width:390,height:844})
    await shot('auditorium-apron-mobile')
    await page.setViewportSize(viewport)
    await page.evaluate(() => qa.fixed('2026-07-01T11:30:00-07:00'))
    await shot('auditorium-summer')
    await view('lectern', -3.6, 1.66, -2.88, 0.297, 0.045, 52)
    await view('lecture', -4.05, 4.516, 10.35, 0.226, -0.154, 52)
    await view('evening', 0, 2.68, 1.933, 0, -0.084, 58)
    await page.evaluate((time) => qa.fixed(time), day)
    async function sit(id, mobile = false) {
      await page.setViewportSize(mobile ? { width: 390, height: 844 } : viewport)
      await page.evaluate((id) => {
        const c = qa.rooms.current.chairs.find((v) => v.id === id)
        Object.assign(qa.rooms.point, { x: c.x, z: c.z - 0.417 })
        delete qa.rooms.point.y
      }, id)
      await settle()
      await page.keyboard.press('e')
      await settle()
      const seat = await page.evaluate(() => qa.rooms.current.seating.seat?.id)
      if (seat !== id) throw Error('Projection from ' + id + ' selected ' + seat)
      await shot('auditorium-seat-' + id + (mobile ? '-mobile' : ''))
      await page.keyboard.press('e')
      await settle()
    }
    await sit('U108')
    await sit('J4')
    await sit('D1', true)
    await sit('S112', true)
    await page.setViewportSize(viewport)
  }
  await writeFile(dir + '/auditorium.json', JSON.stringify(anchors, null, 2))
}

async function oliveRides() {
  const routes = await page.evaluate(() => {
    const { obstruction, buildingAt, wet, ground, canRide } = qa
    const blocked = (x, z, wheel) =>
      obstruction(buildingAt, wet, ground, x, z, undefined, !wheel, wheel)
    let checks = 0
    const path = (x, z, u, v) => {
      const n = Math.ceil(Math.hypot(u - x, v - z) * 12)
      for (let i = 0; i <= n; i++) {
        const a = x + ((u - x) * i) / n,
          b = z + ((v - z) * i) / n
        if (obstruction(buildingAt, wet, ground, a, b, undefined, false))
          throw Error('Walk blocked at ' + [a, b])
        if (!canRide(a, b, Math.atan2(u - x, z - v), ground, blocked))
          throw Error('Bike blocked at ' + [a, b])
        checks++
      }
    }
    for (let i = 0; i < 8; i++) {
      const x = 204.44 + 3.106 * (i + 0.5)
      path(x, 103, x, 114.5)
    }
    for (const z of [106.16, 107.62]) path(262.4, z, 267.64, z)
    path(263.921, 109.28, 263.921, 118.35)
    path(264.544, 119.28, 264.544, 136.64)
    path(264.544, 136.6, 275, 136.6)
    for (const [x, z] of [
      [263.12, 119.857],
      [263.22, 130.915],
      [265.49, 135.28],
      [265.4, 106.89],
    ]) {
      if (!blocked(x, z, false)) throw Error('Missing rack or post at ' + [x, z])
    }
    for (const id of [488, 490, 491, 492, 590, 774]) {
      const [points] = qa.data.paths[id]
      points.slice(1).forEach((p, i) => path(...points[i], ...p))
    }
    return checks
  })
  const log = []
  async function record(name) {
    await settle()
    const pose = await page.evaluate(() => ({
      x: qa.p.x,
      z: qa.p.z,
      eye: qa.cam.position.toArray(),
      seat: qa.p.seat?.y,
      arm: qa.p.seatArm,
      inWall: qa.buildingAt(qa.cam.position.x, qa.cam.position.z, qa.cam.position.y)?.code,
    }))
    log.push({ name, ...pose })
    await writeFile(dir + '/olive-rides.json', JSON.stringify(log, null, 2))
    if (process.env.TIMING_ONLY !== '1') await shot('olive-' + name)
    if (pose.inWall) throw Error('Camera in wall ' + JSON.stringify(pose))
    return pose
  }
  await go('cloister-bench')
  const here = await record('sit-here')
  if (Math.hypot(here.x - 207.69, here.z - 108.71) > 0.01) throw Error('Arcade bench link moved')
  await page.keyboard.press('e')
  const sitting = await record('seated')
  if (sitting.seat == null || sitting.eye[1] < sitting.seat + 0.63)
    throw Error('No view from arcade bench')
  await page.keyboard.press('e')
  if ((await record('stand')).seat != null) throw Error('Still seated in arcade')
  for (const [name, x, z, yaw, count] of [
    ['across', 215.31, 101.61, Math.PI, 86],
    ['along', 191.3, 107.19, Math.PI / 2, 285],
  ]) {
    await outdoor(x, z, yaw, 0.085)
    await page.evaluate(() => qa.setMode(2))
    for (let i = 0; i < 3; i++) {
      await hold('w', Math.round(count / 3))
      await record(name + '-' + i)
    }
    const p = log.at(-1)
    if (name === 'across' ? p.z < 112 : p.x < 241)
      throw Error('Could not ride ' + name + ' ' + JSON.stringify(p))
  }
  const wantsEntry = async () =>
    page.locator('#interact').evaluate((b) => (b.hidden ? '' : b.textContent))
  for (const [name, x, z] of [
    ['Fleming', 199.14, 107],
    ['Ricketts', 235.1, 107],
    ['Ricketts', 267.63, 136.6],
  ]) {
    await outdoor(x, z, Math.PI, 0)
    await page.evaluate(() => qa.setMode(0))
    await settle()
    if (!(await wantsEntry()).includes(name)) throw Error('Missing entry at ' + [x, z])
    await page.keyboard.press('e')
    await settle()
    if (!(await page.locator('#exitGym').textContent()).includes(name))
      throw Error('Wrong room at ' + [x, z])
    await page.keyboard.press('Escape')
    await settle()
    const [a, b, inside] = await page.evaluate(() => [qa.p.x, qa.p.z, qa.rooms.inside])
    if (inside || Math.hypot(a - x, b - z) > 0.02) throw Error('Exit moved at ' + [x, z])
  }
  await go('ricketts-east')
  if ((await wantsEntry()).includes('Ricketts')) throw Error('Entry prompt in the open gallery')
  await hold('w', 80)
  const turn = await record('turn-east')
  if (Math.abs(turn.x - 263.9) > 0.14) throw Error('Could not reach eastern twin arches')
  await hold('ArrowRight', 52)
  await hold('w', 149)
  if ((await record('south-door')).z < 118.43) throw Error('Could not reach the bike racks')
  if ((await wantsEntry()).includes('Ricketts')) throw Error('Entry prompt by the bicycle hoops')
  await outdoor(264.544, 119.28, Math.PI, 0.027)
  await page.evaluate(() => qa.setMode(2))
  await hold('w', 61)
  await record('bike-racks')
  await hold('w', 34)
  const junction = await record('bike-turn')
  if (junction.z < 136.25 || junction.z > 136.99) throw Error('Missed gallery corner')
  await hold('ArrowLeft', 52)
  await hold('w', 58)
  const end = await record('leave-arcade')
  if (end.x < 273.2) throw Error('Blocked exiting to east walk ' + JSON.stringify(end))
  return { routes, log }
}

async function oliveFrontRides() {
  const route = await page.evaluate(() => {
    const { obstruction, buildingAt, wet, ground, canRide } = qa
    const blocked = (x, z, wheel) =>
      obstruction(buildingAt, wet, ground, x, z, undefined, !wheel, wheel)
    let n = 0
    for (const [x, z] of [
      [196.85, 97.68],
      [198.56, 97.94],
      [197.23, 100.39],
    ])
      if (!blocked(x, z, false)) throw Error('Missing carriage at ' + [x, z])
    for (const [x, z, d, f] of [
      [163, 93.72, 101, 0],
      [199.401, 94, 0, 11.6],
      [235.12, 93.8, 0, 11.8],
    ]) {
      for (let i = 0; i <= Math.hypot(d, f) * 10; i++) {
        const a = x + (d ? i / 10 : 0),
          b = z + (f ? i / 10 : 0)
        if (!canRide(a, b, d ? Math.PI / 2 : Math.PI, ground, blocked))
          throw Error('Bike blocked near Fleming at ' + [a, b])
        if (obstruction(buildingAt, wet, ground, a, b, undefined, false))
          throw Error('Walk blocked near Fleming at ' + [a, b])
        n++
      }
    }
    return n
  })
  const log = []
  async function record(name) {
    await settle()
    const point = await page.evaluate(() => [qa.p.x, qa.p.z])
    if (process.env.TIMING_ONLY !== '1') await shot('olive-' + name)
    log.push({ name, point })
    return point
  }
  await outdoor(196.558, 96.07, Math.PI / 2, -0.18, 3.23)
  await hold('w', 4)
  const approach = await record('overhang')
  await hold('KeyC', 2)
  const clearance = await page.evaluate(() => {
    const { p, cam, obstruction, buildingAt, wet, ground } = qa
    const y = cam.position.y
    return { x: p.x, z: p.z, y, inside: !!obstruction(buildingAt, wet, ground, p.x, p.z, y, false) }
  })
  if (approach[0] > 197.85 || clearance.inside)
    throw Error('Crossed overhang ' + JSON.stringify(clearance))
  await go('page-bench')
  await page.keyboard.press('e')
  await record('bulletin')
  const card = page.locator('#card article')
  if (await card.isVisible()) throw Error('Building card obscures seat')
  const bench = await page.evaluate(() => ({
    x: qa.p.seat?.x,
    z: qa.p.seat?.z,
    eye: qa.cam.position.toArray(),
    arm: qa.p.seatArm,
  }))
  if (bench.x !== 201.636 || bench.z !== 86.873 || bench.eye[2] < 86.341)
    throw Error('Bulletin board obscured the view ' + JSON.stringify(bench))
  await page.keyboard.press('e')
  await settle()
  if (await page.evaluate(() => !!qa.p.seat)) throw Error('Could not leave Page bench')
  if (!(await card.isVisible())) throw Error('Missing card after standing')
  if ((await card.locator('h3').textContent()) !== 'Page House') throw Error('Wrong bulletin board card')
  await card.getByRole('button', { name: 'Dismiss' }).click()
  for (let i = 0; i < 2; i++) {
    await page.keyboard.press('e')
    await settle()
  }
  if (await card.isVisible()) throw Error('Dismissed card reappeared after sitting')
  log.push({ name: 'seat', ...bench })
  await go('fleming-cannon')
  const start = await record('landmark')
  if (Math.abs(start[0] - 192.73) > 0.02) throw Error('Fleming link moved')
  await outdoor(199.401, 94, Math.PI, 0)
  await page.evaluate(() => qa.setMode(0))
  await hold('w', 43)
  await record('beside')
  await page.keyboard.press('e')
  await page
    .locator('dialog[open]')
    .getByText('Begin search', { exact: true })
    .waitFor({ timeout: 3000 })
  await page.keyboard.press('Escape')
  await settle()
  await hold('w', 112)
  if ((await record('arrived'))[1] < 106) throw Error('Entry walk blocked')
  await outdoor(179, 93.72, Math.PI / 2, 0)
  await page.evaluate(() => qa.setMode(2))
  for (let i = 0; i < 6; i++) {
    await hold('w', 67)
    await record('ride-east-' + i)
  }
  if (log.at(-1).point[0] < 249) throw Error('Ride along Olive Walk blocked')
  return { route, log }
}

async function northPorchRides() {
  const paths = await page.evaluate(() => {
    const { obstruction, buildingAt, wet, ground, canRide } = qa
    const blocked = (x, z, wheel) =>
      obstruction(buildingAt, wet, ground, x, z, undefined, !wheel, wheel)
    let n = 0
    for (const [x, z, yaw, len] of [
      [201.084, 84.409, -Math.PI / 2, 5.56],
      [204.55, 82.9, 0, 8.61],
      [209.8, 90.9, 0, 12.3],
      [220.49, 91.41, 0, 5.61],
    ]) {
      for (let i = 0; i <= len * 12; i++) {
        const a = x + (Math.sin(yaw) * i) / 12,
          b = z - (Math.cos(yaw) * i) / 12
        if (!canRide(a, b, yaw, ground, blocked)) throw Error('Porch bicycle blocked at ' + [a, b])
        if (obstruction(buildingAt, wet, ground, a, b)) throw Error('Porch blocked at ' + [a, b])
        n++
      }
    }
    return n
  })
  for (const [x, z] of [
    [208.32, 86.672],
    [209.8, 85.25],
    [209.8, 80.8],
    [198.08, 84.4],
    [226.8, 87.5],
  ]) {
    await outdoor(x, z, 0, 0)
    await page.evaluate(() => qa.setMode(0))
    await settle()
    if (
      (await page.locator('#interact').evaluate((o) => (o.hidden ? '' : o.textContent))).includes(
        'House',
      )
    )
      throw Error('False doorway at ' + [x, z])
  }
  const log = []
  async function record(name) {
    await settle()
    const state = await page.evaluate(() => {
      const { p, cam, obstruction, buildingAt, wet, ground } = qa
      const q = cam.position
      return {
        x: p.x,
        z: p.z,
        y: ground(p.x, p.z),
        eye: q.toArray(),
        hit: !!obstruction(buildingAt, wet, ground, q.x, q.z, q.y, false),
      }
    })
    log.push({ name, ...state })
    await writeFile(dir + '/porch-path.json', JSON.stringify(log, null, 2))
    if (process.env.TIMING_ONLY !== '1') await shot('olive-north-' + name)
    if (state.hit) throw Error('Porch camera in a solid at ' + JSON.stringify(state))
    return state
  }
  for (const [id, title, n] of [
    ['page-landing', 'Page', 67],
    ['lloyd-entry', 'Lloyd', 30],
  ]) {
    await go(id)
    const start = await record(id)
    await hold('w', n)
    const door = await record(id + '-at')
    if (id === 'page-landing' && (door.y - start.y < 0.78 || door.x > 196.1))
      throw Error('Failed to reach landing')
    if (id === 'lloyd-entry' && door.z > 85.73) throw Error('Failed to approach Lloyd')
    const label = await page.locator('#interact').evaluate((o) => (o.hidden ? '' : o.textContent))
    if (!label.includes(title)) throw Error('Wrong door at ' + id + ' ' + label)
    await page.keyboard.press('e')
    await settle()
    if (!(await page.locator('#exitGym').textContent()).includes(title))
      throw Error('Wrong room at ' + id)
    await page.keyboard.press('Escape')
    const landing = await record(id + '-exit')
    if (Math.hypot(landing.x - door.x, landing.z - door.z) > 0.025) throw Error('Exit moved ' + id)
    const card = page.locator('#card article')
    if (!(await card.locator('h3').textContent()).includes(title))
      throw Error('Wrong card at ' + id)
    await card.locator('.enterRoom').click()
    await settle()
    if (!(await page.locator('#exitGym').textContent()).includes(title))
      throw Error('Card missed ' + id)
    await page.keyboard.press('Escape')
    const back = await record(id + '-card')
    if (Math.hypot(back.x - door.x, back.z - door.z) > 0.025)
      throw Error('Card exit moved ' + id + ' to ' + [back.x, back.z])
  }
  await go('page-landing')
  await page.evaluate(() => qa.setMode(2))
  await hold('w', 21)
  await record('climbing')
  await hold('w', 10)
  const top = await record('top')
  if (top.x > 196.09 || top.y < -0.72) throw Error('Bike missed top of Page steps')
  await backtrack(31)
  const down = await record('down')
  if (down.x < 200.2 || down.y > -1.24) throw Error('Bike trapped on landing')
  await outdoor(209.8, 90.76, 0, 0)
  await page.evaluate(() => qa.setMode(2))
  await hold('w', 55)
  const court = await record('court')
  if (court.z > 81.4) throw Error('Blocked in passage')
  return { paths, log }
}

async function oliveGallery() {
  await page.evaluate(() => qa.photoMode(true))
  await page.addStyleTag({ content: '#hud{display:none!important}' })
  const anchors = []
  async function view(name, x, z, yaw, pitch = 0, fov = 72, alt = 1.69) {
    await outdoor(x, z, yaw, pitch, alt)
    await page.evaluate((f) => {
      qa.cam.fov = f
      qa.cam.updateProjectionMatrix()
    }, fov)
    await shot('olive-' + name)
    const point = await page.evaluate(() => qa.cam.position.toArray())
    anchors.push({ name, x, z, yaw, pitch, fov, alt, point })
  }
  const E = Math.PI / 2,
    S = Math.PI,
    W = -E
  if (process.env.SCENES === 'north-porch') {
    await page.setViewportSize({ width: 1280, height: 720 })
    await view('north-crossing', 218.6, 93.09, -1.344, 0.105, 80)
    await view('north-clock', 211.44, 90.44, -0.746, 0.31, 73)
    await view('north-recycle', 212.715, 91.029, -1.247, 0.252, 83)
    await view('north-bin', 208.58, 89.15, -0.355, 0.258, 61)
    await view('north-approach', 197.35, 93.43, 1.424, 0.086, 80)
    await view('north-page', 198.42, 92.23, 0.667, 0.123, 65)
    await view('north-board', 204.781, 89.068, -0.841, 0.111, 69)
    await view('north-bench', 201.853, 89.309, -0.111, 0.041, 67, 1.51)
    await view('north-screen', 204.05, 89.42, -1.36, 0.15, 77)
    await view('north-stair', 200.28, 84.341, W, -0.039, 76)
    await view('north-stair-back', 195.35, 84.814, E, -0.114, 71, 1.733)
    await view('north-window', 192.192, 92.675, 0.34, 0.181, 74)
    await view('north-mail', 204.945, 82.021, -2.601, 0.006, 69)
    await view('north-walk', 205.786, 91.6, -0.096, 0.015, 75)
    await view('north-gate', 204.55, 82.27, 0.11, 0.074, 64)
    await view('north-lobby', 220.295, 88.76, 0.042, 0.158, 68)
    await view('north-trellis', 227.335, 92.079, -1.084, 0.173, 78)
    await view('north-side', 234.812, 92.64, -1.114, 0.127, 70)
    await view('north-wall', 234.183, 89.295, -0.769, 0.194, 73)
    await view('north-roof', 209.077, 85.49, 0, -1.564, 42, 44)
    await page.evaluate((t) => qa.fixed(t), night)
    await view('north-night', 210.301, 90.071, -0.601, 0.209, 68)
    await view('north-aisle', 206.376, 82.31, -2.167, 0.059, 74)
    await view('north-face', 208.38, 89.312, 0.139, 0.71, 40)
    await writeFile(dir + '/olive.json', JSON.stringify(anchors, null, 2))
    return
  }
  if (process.env.SCENES === 'olive-front') {
    // Fit to the two wheels and Fleming portal in the January 2024 view.
    await page.setViewportSize({ width: 1024, height: 768 })
    await view('carriage', 193.812, 96.301, 2.01429, 0.14242, 67.202, 1.371)
    await page.setViewportSize({ width: 1280, height: 720 })
    await view('carriage-east', 201.94, 95.68, -2.14, 0.007, 58)
    await view('carriage-south', 199.43, 102.67, -0.348, -0.147, 57)
    await view('wheel', 195.041, 96.95, 2.025, -0.292, 61, 1.33)
    await view('gatehouse', 193.14, 94.26, 1.813, 0.014, 79, 1.54)
    await view('front', 200.128, 94.081, 3.125, 0.094, 80)
    await view('page-walk', 201.726, 92.082, -1.226, 0.292, 76)
    await view('page-aisle', 201.303, 91.264, -0.976, 0.245, 69)
    await view('house-clock', 211.42, 92.466, -1.134, 0.181, 73)
    await view('lloyd-tree', 221.584, 92.39, -0.919, 0.273, 78)
    await view('east-bollard', 226.27, 92.966, -1.133, 0.098, 71)
    await view('west-bend', 249.63, 93.137, -1.548, 0.066, 77)
    await view('west-lane', 260.819, 92.993, -1.61, 0.04, 77)
    await view('two-trees', 198.795, 92.224, -1.486, 0.198, 77)
    await view('notice', 208.179, 91.066, -1.341, 0.032, 77)
    await view('direction', 180.03, 94.43, 1.589, 0.055, 77)
    await view('path', 185.83, 94.42, 1.621, 0.079, 73)
    await view('shade', 174.13, 94.1, 1.447, 0.075, 75)
    await view('fleming', 198.61, 94.39, 3.082, 0.227, 64)
    await view('grove', 199.22, 97.05, 1.441, 0.008, 76)
    await view('lamp-tree', 201.09, 95.21, 2.034, 0.067, 69)
    await view('ricketts-est', 227.39, 94.52, 2.229, 0.187, 67)
    await view('south-beds', 209.58, 94.24, 0.587, 0.036, 73)
    await view('north-beds', 216.32, 95.04, -1.63, 0.054, 69)
    await view('north-front', 204.44, 95.83, -0.453, 0.137, 73)
    await view('logs', 226.47, 107.73, -1.937, 0.031, 73)
    await view('plantings', 243.2, 106.85, 1.204, -0.02, 71)
    await view('ring', 241.69, 92.67, 1.763, -0.009, 71)
    await view('court-west', 261.23, 92.82, -1.624, 0.022, 68)
    await view('plan', 211, 92.5, 0, -1.567, 47, 78)
    await view('north-east', 263.54, 108.36, 2.443, 0.026, 78)
    await view('south-east', 269.49, 124.04, -2.964, 0.063, 71)
    await page.evaluate((t) => qa.fixed(t), night)
    await view('fleming-light', 193.14, 94.26, 1.813, 0.014, 70)
    await view('east-lights', 193.94, 93.975, 1.613, 0.06, 60)
    await writeFile(dir + '/olive.json', JSON.stringify(anchors, null, 2))
    return
  }
  await page.setViewportSize({ width: 1232, height: 720 })
  await view('filming', 204.368, 107.703, 1.550585, -0.00387, 64.465, 1.734)
  await view('west', 221.27, 108.19, -1.58, 0.045, 47, 1.72)
  await page.setViewportSize({ width: 1280, height: 720 })
  await view('seat', 207.69, 108.71, Math.PI, -0.171, 69)
  await view('junction', 165.3, 94.19, E, 0.034, 73)
  await view('toward-houses', 179.54, 94.13, E, 0.051, 73)
  await view('cannon', 192.31, 94.36, 1.862, 0.023, 76)
  await view('cannon-left', 193.44, 96.18, 2.25, 0.041, 64)
  await view('entrance', 198.41, 97.41, 3.108, 0.15, 71)
  await view('gate', 199.19, 102.92, 3.12, 0.045, 67)
  await view('fleming-door', 198.54, 105.2, 2.76, 0.124, 78)
  await view('fleming-east', 200.53, 106.86, E, 0.021, 70)
  await view('first-bay', 204.82, 107.27, 1.35, 0.17, 76)
  await view('gallery', 206.18, 108, E, 0.097, 65)
  await view('reverse', 229.28, 108.23, W, 0.031, 64)
  await view('ceiling', 215.22, 107.73, 1.5, 0.88, 78)
  await view('capital', 219.95, 107.67, 0.312, 0.435, 49)
  await view('garden', 215.37, 107.97, 3.144, -0.041, 76)
  await view('stone', 215.47, 108.15, 1.89, -0.74, 68)
  await view('ricketts-recess', 229.31, 107.73, 1.53, 0.091, 70)
  await view('ricketts-door', 232.9, 106.71, 2.31, 0.127, 73)
  await view('tile', 235.2, 106.9, E, 0.079, 69)
  await view('fleming-close', 197.88, 99.71, 2.891, 0.378, 50)
  await view('ricketts-close', 237.41, 99.47, -3.019, 0.404, 48)
  await view('fleming-dais', 199.33, 104.73, -3.081, -0.037, 79, 1.52)
  await view('corbel', 201.43, 107, 1.52, 0.489, 64)
  await view('ricketts-vault', 231.87, 106.96, 1.543, 0.07, 70, 1.585)
  await view('ricketts-panel', 234.75, 105.18, 2.99, 0.217, 71, 1.637)
  await view('ricketts-gate', 237.29, 107.155, 1.562, 0.007, 69, 1.561)
  await view('ricketts-ceiling', 232.73, 107.26, 1.571, 1.01, 71)
  await view('rafters', 240.64, 107.15, 1.56, 0.106, 65)
  await view('gallery-end', 251.57, 107.1, 1.571, 0.007, 69)
  await view('turn', 258.92, 107.12, 1.558, 0.077, 72)
  await view('east-exit', 262.26, 107, 1.556, 0.027, 75)
  await view('east-south', 263.46, 109.31, 3.152, 0.039, 67)
  await view('east-arcade', 264.08, 117.93, 3.169, 0.051, 78)
  await view('east-rack', 267.24, 121.88, -2.811, 0.034, 72)
  await view('east-return', 266.85, 126.12, -2.85, 0.057, 69)
  await view('east-quad', 281.37, 117.84, -1.516, 0.082, 68)
  await view('east-corner', 271.86, 98.57, -2.525, 0.17, 68)
  await view('gallery-east', 243.51, 106.7, E, 0.034, 73)
  await view('gallery-west', 189.75, 106.75, W, 0.077, 73)
  await view('ricketts-entry', 237.64, 97.51, -2.866, 0.197, 64)
  await view('arches', 211.51, 94.43, 2.807, 0.18, 69)
  await view('court', 211.24, 125.24, 0.278, 0.13, 65)
  await view('roof', 199, 76, 2.741, -0.634, 58, 35)
  await view('north', 230.03, 94.31, W, 0.067, 74)
  await view('lloyd', 218.39, 97.41, -0.362, 0.08, 73)
  await view('firestone', 177.1, 94.13, W, 0.042, 73)
  await page.evaluate((t) => qa.fixed(t), night)
  await view('night', 207.22, 108, E, 0.054, 65)
  await view('warm-tile', 232.63, 107.19, E, 0.164, 72)
  await view('west-lantern', 199.64, 98.44, 3.2, 0.245, 64)
  await view('lamp', 199.13, 102.41, S, 0.206, 68)
  await view('lanterns', 233.6, 95.41, -2.38, 0.123, 72)
  await writeFile(dir + '/olive.json', JSON.stringify(anchors, null, 2))
}

async function entranceGallery() {
  await page.evaluate(() => qa.photoMode(true))
  await page.addStyleTag({ content: '#hud{display:none!important}' })
  async function view(name, x, z, yaw, pitch, y, fov = 56) {
    const alt = await page.evaluate(([x, z, y]) => y - qa.ground(x, z), [x, z, y])
    await outdoor(x, z, yaw, pitch, alt)
    await page.evaluate((f) => {
      qa.cam.fov = f
      qa.cam.updateProjectionMatrix()
    }, fov)
    await shot('ramo-' + name)
    const actual = await page.evaluate(() => qa.cam.position.y)
    if (Math.abs(actual - y) > 0.01)
      throw Error('Height mismatch in ' + name + ' ' + actual + ' / ' + y)
  }
  // Match the 16:9 Visit Pasadena photo at the west pond corner.
  await page.setViewportSize({ width: 1280, height: 720 })
  await view('pasadena', -3.655, -20.734, 0.3962, 0.364, 1.68, 57.41)
  await page.setViewportSize(viewport)
  await view('arrive', -7.74, -32.014, 1.245, 0.23, 2.41, 56)
  await view('poster', 0.137, -31.77, 0.609, 0.052, 2.283, 51)
  await view('west-entry', 3.71, -34.96, 0.966, 0.009, 2.374, 65)
  await view('entrance', 4.478, -35.885, 1.161, -0.155, 2.422, 78)
  await view('fins', 11.71, -30.866, 0, 0.5, 2.297, 85)
  await view('south-wall', 11.872, -16.958, 0, 0.217, 2.147, 56)
  await view('east-entry', 20.195, -35.13, -1.196, 0.007, 2.285, 67)
  await view('east-apron', 26.944, -30.285, -1.211, 0.193, 2.285, 57)
  await view('magazine', 33.33, -24.65, -1.212, 0.018, 1.09, 14.64)
  await view('sculpture-lawn', 7.477, -17.522, 0.373, 0.184, 2.11, 54)
  await page.setViewportSize({ width: 1280, height: 720 })
  await view('bronze', 10.518, -16.219, 0.3067, 0.0781, 1.394, 12.81)
  // The wide symposium crop shows both the canopy and the east inscription.
  await page.setViewportSize({ width: 1600, height: 582 })
  await view('symposium', 20.229, -27.797, -0.5314, 0.0287, 2.169, 26.37)
  await page.setViewportSize(viewport)
  await view('back', 5.03, -36.48, -2.967, -0.052, 2.402, 71)
  await view('foot', 14.937, -30.871, -0.291, 0.103, 2.257, 53)
  await page.evaluate((t) => qa.fixed(t), night)
  await view('west-night', 3.71, -34.96, 0.966, 0.009, 2.374, 65)
  await view('dusk', 11.872, -16.958, 0, 0.217, 2.147, 56)
}

async function ramoGallery() {
  await page.evaluate(() => qa.photoMode(true))
  await page.addStyleTag({ content: '#hud{display:none!important}' })
  async function view(name, x, z, yaw, pitch, alt = 1.67, fov = 62) {
    await outdoor(x, z, yaw, pitch, alt)
    await page.evaluate((f) => {
      qa.cam.fov = f
      qa.cam.updateProjectionMatrix()
    }, fov)
    await shot('ramo-' + name)
  }
  await view('front', 8.48, -18.066, 0.01, 0.191, 1.731, 53)
  await view('door', 8.51, -31.207, 0, 0.126, 1.586, 72)
  await view('east', 14.487, -31.462, -0.845, 0.056, 1.62, 51)
  await view('west', -1.997, -31.87, 1.177, 0.143, 1.67, 51)
  await view('sculpture', 18.63, -31.83, -0.315, 0.027, 1.58, 53)
  await view('pool', 26.982, -26.816, -1.431, 0.022, 0.688, 48)
  await view('pond', -4.405, -25.207, 1.246, 0.056, 0.5, 47)
  await view('south', -9.814, -53.64, 3.134, -0.027)
  await view('wall', -9.787, -42.385, 2.943, -0.048)
  await view('olive', -9.729, -32.68, 3.127, 0.028)
  await view('bend', -9.134, -45.765, 3.105, -0.021, 1.64, 71)
  await view('shade', -9.796, -36.98, 3.118, -0.021, 1.635, 71)
  await view('trees', -9.638, -27.216, 3.133, -0.056, 1.637, 71)
  await view('fork', -9.817, -19.939, 3.122, -0.083, 1.63, 71)
  await view('juncture', -9.833, -11.077, 3.09, -0.042, 1.63, 71)
  await view('pads', 1.494, -30.619, 0.621 + Math.PI, -0.382, 1.253, 58)
  await view('hill', -9.687, -29.023, 0.138, 0.111)
  await view('cross', -18.72, -32.441, 1.611, 0.133)
  // Offset the camera south to center the ponds at the flight pitch limit.
  await view('pair', -21.409, -26.764 + 65 / Math.tan(1.46), 0, -1.46, 65, 55)
  await view('westwall', -35.902, -42.23, 3.235, -0.075)
  await view('biology', -44.22, -28.714, -1.064, 0.077)
  await view('stair-east', -43.51, -31.184, -1.493, -0.318, 1.63, 61)
  await view('stair-west', -67.29, -31.188, 1.494, -0.34, 1.63, 63)
  await view('bbb-facade', -51.445, -18.07, -0.202, 0.277, 1.53, 52)
  await view('bbb-plan', -55.71, -27.036, 0, -1.173, 19.46, 53)
  await view('bbb-turn', -55.961, -31.228, 0, 0.162, 1.61, 69)
  await view('bbb-return', -55.866, -34.418, 3.141, 0.115, 1.609, 77)
  await view('bbb-basin', -51.243, -33.9, -1.236, 0.095, 1.603)
  await page.evaluate((t) => qa.fixed(t), night)
  await view('glass', 8.49, -19.11, 0, 0.176, 1.637, 54)
  await view('night', -11.119, -27.05, 1.017, 0.124, 1.644, 57)
}

async function mallGallery() {
  await page.evaluate(() => qa.photoMode(true))
  await page.addStyleTag({ content: '#hud{display:none !important}' })
  // The crosswalk is GIS path 21, between the aligned recessed portals.
  // The four 'walk' views follow the video south along the Baxter side.
  async function view(name, x, z, yaw, pitch, alt = 1.66, fov = 62) {
    await outdoor(x, z, yaw, pitch, alt)
    await page.evaluate((fov) => {
      qa.cam.fov = fov
      qa.cam.updateProjectionMatrix()
    }, fov)
    await shot('mall-' + name)
  }
  const east = Math.PI / 2
  await view('center', -21.81, -27.84, 0, 0.092, 1.62, 46)
  await view('baxter', -34.441, -94.15, east - 0.004, 0.1, 1.568, 42)
  await view('marker', -9.947, -90.765, east + 0.37, -0.231, 1.522, 51)
  await view('cheek', -6.113, -91.562, east - 0.453, -0.138, 1.594, 56)
  await view('trail', -9.385, -96.929, 3.045, 0.015, 1.777, 66)
  await view('bins', -9.17, -82.83, 2.458, -0.119)
  await view('bbb-entry', -37.25, -97.46, -1.963, 0.104)
  await view('bbb-glass', -41.109, -94.349, -Math.PI / 2, -0.011)
  await view('west', -11.75, -94.105, -east - 0.002, 0.113, 1.62, 42)
  await view('walk1', -10.11, -121.44, 3.047, 0.14)
  await view('walk2', -9.78, -99.89, 3.103, 0.072)
  await view('walk3', -9.823, -82.39, 3.133, 0.041)
  await view('walk4', -10.021, -43.505, 3.21, 0.041)
  await view('bays', -8.871, -105.209, 0.884, 0.395)
  await view('recess', -9.154, -94.162, east, 0.347)
  await view('door', -1.188, -94.183, east, 0.176)
  await view('bbb', -37.091, -105.312, -2.135, 0.194)
  await view('bench', -9.672, -71.715, 0.828, -0.104)
  await view('north', -22.72, -129.38, Math.PI, 0.043)
  await view('ramo', -12.16, -27.09, 0.984, 0.156)
  await view('southwest', -59.713, -24.323, 0.175, 0.171)
  await view('lab', -78.619, -64.739, 1.079, 0.296)
  await view('portal', 12.788, -139.871, 3.419, 0.191)
  await view('plan', -22.42, -79.99, 0, -1.563, 115, 52)
  await view('panels', -12.91, -43.187, 0.518, -0.714, 42)
  await view('vents', -70.933, -118.61, 2.69, -0.722, 41)
  await page.evaluate(() => qa.fixed('2026-12-18T16:42:00-08:00'))
  await view('sunset', -34.441, -94.15, east - 0.004, 0.063, 1.568, 44)
  await page.evaluate(() => qa.fixed('2026-12-18T16:57:00-08:00'))
  await view('evening', -34.441, -94.15, east - 0.004, 0.1, 1.568, 42)
  await view('dusk', -21.81, -27.84, 0, 0.092, 1.62, 46)
  await page.evaluate((t) => qa.fixed(t), night)
  await view('lamps', -18.113, -100.44, 1.859, 0.216)
  await view('passage', -4.22, -94.065, east, 0.329)
}

async function instituteRides() {
  const log = []
  const hideHud = await page.addStyleTag({ content: '#hud{display:none !important}' })
  async function state(name) {
    const pose = await page.evaluate(() => {
      const { p, ground, cam } = qa
      return { x: p.x, z: p.z, yaw: p.yaw, y: ground(p.x, p.z), eye: cam.position.y }
    })
    log.push({ name, ...pose })
    await writeFile(dir + '/institute.json', JSON.stringify(log, null, 2))
    if (process.env.TIMING_ONLY !== '1') await shot('bi-' + name)
    return pose
  }
  for (const [label, dir, x, z] of [
    ['north', -1, -131.015, -177.81],
    ['south', 1, -130.98, -154.4],
  ]) {
    await page.evaluate(
      ({ x, z, dir }) => {
        qa.setMode(2)
        Object.assign(qa.p, {
          x,
          z: z - dir * 6.5,
          yaw: dir > 0 ? Math.PI : 0,
          pitch: -0.047,
          orbit: 0,
        })
      },
      { x, z, dir },
    )
    await settle()
    const start = await state(label + '-start')
    await hold('w', 18)
    await state(label + '-climb')
    await hold('w', 17)
    const landing = await state(label + '-landing')
    if (Math.abs(landing.z - z) > 0.21 || landing.y < start.y + 2.1)
      throw Error(label + ' blocked below first landing')
    // Turn toward the east doors and keep riding until the guard stops the tyre.
    await hold(dir > 0 ? 'KeyA' : 'KeyD', 52)
    await hold('w', 51)
    const top = await state(label + '-top')
    if (top.x - x < 6.57 || top.x - x > 6.94 || top.y < landing.y + 2.4)
      throw Error(label + ' rider missed upper landing')
    await backtrack(37)
    await hold(dir > 0 ? 'KeyD' : 'KeyA', 52)
    await backtrack(35)
    const end = await state(label + '-back')
    if (Math.hypot(start.x - end.x, start.z - end.z) > 0.46) throw Error(label + ' return blocked')
  }
  for (const dir of [-1, 1])
    for (const east of [false, true]) {
      const label = 'patio-' + (dir < 0 ? 'n' : 's') + (east ? 'e' : 'w')
      await page.evaluate(
        ({ dir, east }) => {
          qa.setMode(2)
          Object.assign(qa.p, {
            x: east ? -112.44 : -155.19,
            z: -166.14 + dir * (east ? 7.27 : 10.412),
            yaw: east ? (dir > 0 ? Math.PI : 0) : Math.PI / 2,
            pitch: -0.047,
            orbit: 0,
          })
        },
        { dir, east },
      )
      await settle()
      const base = await state(label + '-start')
      await hold('w', 25)
      const high = await state(label + '-door')
      if (Math.abs(high.y - 5.044) > 0.065 || high.eye < high.y + 0.32)
        throw Error(label + ' missed covered patio landing')
      if (!east) {
        await hold('w', 25)
        const across = await state(label + '-across')
        if (across.x < -146.26 || across.y > 4.45) throw Error(label + ' missed opposing flight')
      }
      await backtrack(east ? 25 : 50)
      const end = await state(label + '-back')
      if (Math.hypot(end.x - base.x, end.z - base.z) > 0.28)
        throw Error(label + ' patio return blocked')
    }
  for (const [key, y] of [
    ['Space', 16.22],
    ['KeyC', 23.9],
  ]) {
    await page.evaluate((y) => {
      qa.setMode(1)
      qa.photoMode(true)
      Object.assign(qa.p, {
        x: -104.8,
        z: -166.14,
        yaw: -Math.PI / 2,
        alt: y - qa.ground(-104.8, -166.14),
        pitch: 0,
      })
    }, y)
    await hold(key, 20)
    const { eye } = await state('eave-' + key)
    if (key === 'Space' ? eye < 16.36 || eye > 16.87 : eye < 22.3 || eye > 23.2)
      throw Error('Crossed the cornice with ' + key)
  }
  // Browne's deep soffit uses the solids index, outside its footprint.
  await page.evaluate(() => {
    const x = 157.88,
      z = 10.1
    Object.assign(qa.p, { x, z, yaw: Math.PI / 2, alt: 6.4 - qa.ground(x, z), pitch: -0.49 })
  })
  await hold('KeyC', 19)
  const over = await state('soffit')
  if (over.eye < 5.3 || over.eye > 5.49) throw Error('Crossed the Browne canopy')
  await page.evaluate(() => qa.photoMode(false))
  await hideHud.evaluate(style => style.remove())
  return log
}

async function instituteGallery() {
  await page.evaluate(() => qa.photoMode(true))
  await page.addStyleTag({ content: '#hud{display:none !important}' })
  for (const [name, ...pose] of [
    ['promenade', -65.885, -171.455, -1.423, 0.073, 1.64],
    ['benches', -80.912, -171.43, -1.714, 0.044, 1.64],
    ['pool', -59.27, -166.37, -Math.PI / 2, 0.075, 1.69],
    ['tile', -72.54, -161.352, -0.38, -0.42, 1.535],
    ['reverse', -99.39, -161.332, 1.361, 0.046, 1.616],
    ['entry', -93.458, -171.53, -1.166, 0.325, 1.68],
    ['vine', -99.46, -170.813, -1.409, 0.561, 1.596],
    ['arcade', -102.22, -166.34, -Math.PI / 2, 0.121, 1.681],
    ['court', -119.1, -166.152, -Math.PI / 2, 0.087, 1.641],
    ['cube', -125.311, -168.218, -1.617, 0.01, 1.67],
    ['granite', -137.085, -166.32, Math.PI / 2 + 0.023, -0.022, 1.51],
    ['stone', -132.91, -167.54, 2.196, -0.232, 1.444],
    ['water', -131.849, -163.902, 0.27, -0.643, 1.507],
    ['rear', -128.337, -162.08, 1.067, 0.382, 1.65],
    ['southwall', -134.921, -160.666, 2.845, 0.301, 1.65],
    ['side', -113.558, -170.756, 0.532, 0.176, 1.73],
    ['covered', -108.689, -173.311, 3.416, 0.067, 1.68],
    ['frontsteps', -112.698, -168.541, 0.097, 0.123, 1.661],
    ['ramp', -122.24, -174.01, 1.128, 0.129, 1.672],
    ['weststeps', -149.418, -164.37, -0.146, 0.102, 1.687],
    ['westdoor', -153.245, -158.356, 2.805, 0.148, 1.71],
    ['steps', -130.991, -160.978, Math.PI, 0.284, 1.699],
    ['walk', -134.98, -161.715, 0.215, 0.067, 1.681],
    ['top', -131, -165.61, 0, -1.44, 46],
    ['lawn', -194.83, -166.213, Math.PI / 2, 0.151, 1.642],
    ['bloom', -164.549, -169.414, 1.814, 0.457, 1.637],
    ['frieze', -166.534, -166.81, 1.621, 0.68, 1.635],
    ['roof', -194.5, -190.213, 1.951, -0.426, 35],
  ]) {
    await outdoor(...pose)
    await shot('bi-' + name)
  }
  // Match the narrow field of the end-on reference photos with a longer lens.
  async function axial(name, alt, pitch, fov, x = -59.14, z = -166.27, yaw = -Math.PI / 2) {
    await outdoor(x, z, yaw, pitch, alt)
    await page.evaluate((fov) => {
      qa.cam.fov = fov
      qa.cam.updateProjectionMatrix()
    }, fov)
    await shot(name)
    await page.evaluate(() => qa.photoMode(true))
  }
  // Compare the covered patio from either side. The public photograph
  // shows the inner piers on the right and a bank of lamps on the left.
  await axial('bi-under-east', 1.91, 0.097, 44.36, -107.08, -176.04, 3.604)
  await axial('bi-under-west', 1.91, 0.097, 44.36, -154.92, -156.24, 0.4624)
  await axial('bi-elevation', 1.49, 0.143, 30.2)
  const seat = await page.evaluate(() =>
    qa.ground.benches.some((b) => Math.abs(b.x + 81.678) < 0.01),
  )
  if (seat) {
    await go('gene-pool-bench')
    await page.keyboard.press('e')
    await settle()
    if (!(await page.evaluate(() => !!qa.p.seat))) throw Error('Could not sit in the hedge recess')
    await shot('bi-seated')
    await page.keyboard.press('e')
    await settle()
    // Interacting with a seat leaves photo mode. Hide the flying avatar again.
    await page.evaluate(() => qa.photoMode(true))
  }
  await page.evaluate((t) => qa.fixed(t), night)
  await outdoor(-75.917, -171.242, -1.391, 0.113, 1.67)
  await shot('bi-night')
  await axial('bi-lanterns', 0.91, 0.032, 15.84)
  await outdoor(-121.91, -165.48, -1.591, 0.099, 1.62)
  await shot('bi-nightcourt')
  await outdoor(-109.51, -161.47, 3.505, 0.114, 1.68)
  await shot('bi-nightpatio')
}

async function browneGallery() {
  await page.evaluate(() => qa.photoMode(true))
  await page.addStyleTag({ content: '#hud {display:none !important}' })
  for (const [name, ...args] of [
    ['browne-west', 142.14, 23.22, 0.937, 0.023, 1.64],
    ['browne-terrace', 139.13, 21.78, 1.22, 0.068, 1.61],
    ['browne-east-walk', 143.09, 20.94, 1.42, 0.13, 1.7],
    ['browne-doors', 155.73, 10, 1.57, 0.113, 1.7],
    ['browne-path', 140.68, 23.79, -0.072, -0.06, 1.69],
    ['browne-bin', 138.81, 20.83, 0.037, -0.22, 1.64],
    ['browne-sign', 158.3, -12.8, 2.49, 0.137, 1.66],
    ['browne-north', 154.4, -18.9, 2.372, 0.104, 1.65],
    ['browne-vestibule', 162.2, -9.73, 3.14, 0.057, 1.68],
    ['browne-roof', 171.62, -23.54, 2.97, -0.72, 32],
  ]) {
    await outdoor(...args)
    await shot(name)
  }
  await go('inside-052')
  await shot('browne-spawn')
  const detailed = await page.evaluate(() => !!qa.rooms.current.seating)
  if (detailed && !mobile) {
    // The published guide is tilted. The table positions and camera are
    // estimates, so use the fixed partition and door as the wall anchors.
    await page.setViewportSize({ width: 1229, height: 830 })
    await page.evaluate(() => {
      qa.roll = -0.196
      qa.rooms.point.y = 1.73
      qa.rooms.current.cam.fov = 49.34
      if (qa.rooms.current.blocked(-14.54, -14.31)) throw Error('Browne table blocks the aisle')
    })
    await pose(-14.54, -14.31, 2.896, -0.295)
    await shot('browne-lunch')
    await page.evaluate(() => {
      qa.roll = 0
      delete qa.rooms.point.y
    })
    await page.setViewportSize(viewport)
  }
  for (const [name, x, z, yaw, pitch, fov = 68] of detailed
    ? [
        ['browne-register', 2.438, 1.16, -0.141, -0.052, 52],
        ['browne-pos', 1.677, 0.422, -0.052, -0.034, 53],
        ['browne-view', 1.76, -8.415, 0.115, -0.028, 56],
        ['browne-food', -0.22, -9.688, -0.34, -0.07, 52],
        ['browne-seating', 1.49, -1.9, 2.69, -0.106],
        ['browne-doorway', -14.87, -0.72, 0.6, -0.09],
        ['browne-table', -14.277, -16.64, 2.739, -0.119, 59],
        ['browne-place', -11.67, -12.13, -1.55, -0.253, 53],
        ['browne-frames', -12.48, -5.293, 2.939, -0.068, 54],
        ['browne-aisle', -11.55, -6.1, -0.207, -0.114, 69],
        ['browne-coffee', 3.15, -9.973, 0.746, -0.063, 68],
        ['browne-porch', -15.32, -1.91, 3.098, -0.056, 65],
        ['browne-gallery', -10.76, -7.43, -2.3, -0.035],
        ['browne-exit', 0, 2.4, Math.PI, -0.08],
      ]
    : [
        ['browne-register', 0, 2.35, 0, -0.056],
        ['browne-view', 0, 0.05, 0.031, -0.042],
        ['browne-food', 0, -0.97, -0.221, -0.13],
        ['browne-seating', 3.78, 1.45, 1.93, -0.106],
        ['browne-exit', 0, 2.4, Math.PI, -0.08],
      ]) {
    await page.evaluate(
      ({ name, x, z, fov }) => {
        const room = qa.rooms.current
        if (room.seating && room.blocked(x, z)) throw Error('Unreachable camera · ' + name)
        room.cam.fov = fov
      },
      { name, x, z, fov },
    )
    await pose(x, z, yaw, pitch)
    await shot(name)
  }
  await page.evaluate((t) => qa.fixed(t), night)
  await pose(0, 1.72, 0)
  await shot('browne-dusk')
  await page.keyboard.press('Escape')
  await page.evaluate(() => qa.photoMode(true))
  await outdoor(154.4, -18.9, 2.372, 0.104, 1.65)
  await shot('browne-night')
  await page.evaluate((t) => qa.fixed(t), day)
}

async function gymWalk() {
  await go('braun')
  await settle(24)
  const entryState = await page.evaluate(() => {
    qa.traceGym = true
    return {
      start: [qa.p.x, qa.p.z],
      prepared: window.interiorBuilds?.['003'] ?? 0,
      marks: performance
        .getEntriesByType('mark')
        .filter((m) => m.name.startsWith('gym-'))
        .map((m) => [m.name, m.startTime]),
    }
  })
  const frames = await hold('w', 139)
  const door = frames.findIndex((row) => row[5])
  const arrival = await page.evaluate(() => {
    qa.traceGym = false
    return { inside: qa.rooms.inGym, position: [qa.p.x, qa.p.z] }
  })
  if (!arrival.inside || door < 0)
    throw Error('Missed exterior approach ' + JSON.stringify({ entryState, arrival }))
  const transition = {
    ...entryState,
    ...arrival,
    door,
    gpuWarmup: process.env.SKIP_GPU_WARMUP !== '1',
    cpuMs: frames[door][1],
    worstFrameMs: Math.max(...frames.slice(1).map((r, i) => r[0] - frames[i][0])),
    frames: frames.slice(door - 2, door + 5),
  }
  if (process.env.TIMING_ONLY === '1') {
    await go('braun')
    return { transition }
  }
  const log = []
  async function frame(label, screen = false) {
    await settle(3)
    const state = await page.evaluate(() => {
      const { cam, ball, seating } = qa.rooms.current
      return {
        eye: cam.position.toArray(),
        position: [qa.rooms.point.x, qa.rooms.point.z],
        seated: !!seating.seat,
        fov: cam.fov,
        prompt: document.querySelector('#interact').innerText,
        ball: ball.position.toArray(),
        count: qa.games.running?.count,
        made: qa.games.running?.points,
      }
    })
    log.push({ label, ...state })
    if (process.env.TIMING_ONLY !== '1') {
      if (screen) await page.screenshot({ path: dir + '/braun-' + label + '.jpg', quality: 93 })
      else await shot('braun-' + label)
    }
    return state
  }
  const entry = await frame('arrive')
  await hold('w', 104)
  await frame('entering')
  await hold('w', 110)
  const court = await frame('midcourt')
  if (!court.prompt.includes('Quantum Hoops'))
    throw Error('Missed court ' + JSON.stringify({ entry, court }))
  // Hold each sampled moment across screenshot frames. Keep the actual game
  // and input handlers, camera, shot clock and result dialog.
  await page.evaluate(() => (qa.gameDelta = 0))
  await page.keyboard.press('e')
  await page.locator('#start').click({ timeout: 5000 })
  const play = await frame('play', true)
  if (play.eye[2] !== 6.52) throw Error('Missed free throw camera')
  for (const [power, frames] of [
    [0, [[1.25, 'bounce']]],
    [
      0.852,
      [
        [1.038, 'rim'],
        [1.175, 'glass'],
      ],
    ],
    [
      0.76,
      [
        [0.48, 'arc'],
        [1, 'make'],
        [1.108, 'netting'],
      ],
    ],
    [0.92, [[1.134, 'wide']]],
    [0.79, []],
  ]) {
    await page.evaluate((power) => (qa.games.running.t = power), power)
    await page.keyboard.press('Space')
    for (const [time, label] of frames) {
      await page.evaluate((t) => (qa.games.running.ball.t = t), time)
      const moment = await frame(label)
      if (label === 'wide' && Math.abs(moment.ball[0]) < 0.36)
        throw Error('Bank shot scored on a miss')
      if (moment.ball[1] < 0.121 || (label === 'make' && Math.abs(moment.ball[2]) > 0.02))
        throw Error('Missed shot ' + JSON.stringify(moment))
    }
    await page.evaluate(() => (qa.games.running.ball.t = 1.31))
    await settle(3)
  }
  const result = await page.locator('dialog').innerText()
  if (!result.includes('2 of 5')) throw Error('Unexpected outcome ' + result)
  await page.keyboard.press('Escape')
  await page.evaluate(() => delete qa.gameDelta)
  const end = await frame('return')
  if (court.eye.join() !== end.eye.join() || end.fov !== court.fov)
    throw Error('Lost court position')
  await pose(10.03, 12.7254, -Math.PI / 2)
  await settle()
  await page.keyboard.press('e')
  const seat = await frame('seated', true)
  await hold('w', 4)
  const stand = await frame('standing')
  if (!seat.seated || seat.eye[1] > 1.4 || stand.seated || stand.position[0] >= 10)
    throw Error('Bleacher seat failure')
  const exits = []
  for (const side of [-1, 1]) {
    for (const [x, z, yaw] of [
      [13.46, 12.7254 + 14.735 * side, Math.PI / 2],
      [10.608, 12.7254 + 16.24 * side, side < 0 ? 0 : Math.PI],
      [-10.608, 12.7254 + 16.24 * side, side < 0 ? 0 : Math.PI],
    ]) {
      if (exits.length) {
        await go('braun')
        await go('inside-003')
      }
      await pose(x, z, yaw)
      await settle()
      await hold('w', 3)
      const to = await page.evaluate(() => ({ inside: qa.rooms.inside, x: qa.p.x, z: qa.p.z }))
      if (to.inside) throw Error('Missed exit ' + JSON.stringify({ x, z, yaw, to }))
      exits.push({ x, z, to })
    }
  }
  await go('braun')
  return { transition, log, result, exits }
}

async function gymPlazaWalk() {
  const log = []
  const angle = 2.131,
    pitch = 3.665
  const pos = (bay, v) => ({
    x: -185.22 + Math.cos(angle) * (bay * pitch - 0.78) + Math.sin(angle) * v,
    z: 407 - Math.sin(angle) * (bay * pitch - 0.78) + Math.cos(angle) * v,
    yaw: -angle,
    pitch: 0.044,
  })
  await go('braun')
  const land = async (bay, v, mode) => {
    await page.evaluate(
      ({ p, mode }) => {
        qa.setMode(0)
        Object.assign(qa.p, p)
        qa.setMode(mode)
      },
      { p: pos(bay, v), mode },
    )
    await settle(8)
  }
  const state = async (bay, action) => {
    const row = await page.evaluate(() => {
      const { p, rooms, ground, buildingAt, wet, obstruction, cam } = qa
      return {
        x: p.x,
        z: p.z,
        inside: rooms.inGym,
        alt: p.alt,
        eye: cam.position.toArray(),
        blocked: !rooms.inGym && !!obstruction(buildingAt, wet, ground, p.x, p.z),
      }
    })
    log.push({ bay, action, ...row })
    await writeFile(dir + '/gym-bays.json', JSON.stringify(log, null, 2))
    return row
  }
  for (const bay of [2, -2, 1, -1, 0]) {
    for (const method of ['walk', 'key', 'card']) {
      await land(bay, 3.79, 0)
      if (method === 'walk') await hold('w', 29)
      else if (method === 'key') await page.keyboard.press('e')
      else {
        const btn = page.locator('#card .enterRoom')
        if (!(await btn.isVisible()))
          throw Error(
            'Card unavailable for bay ' + bay + ' ' + (await page.locator('#card').textContent()),
          )
        await btn.click({ timeout: 7500 })
      }
      await settle()
      if (!(await state(bay, method)).inside) throw Error('Missed bay ' + bay + ' ' + method)
      await page.keyboard.press('Escape')
      await settle()
      const row = await state(bay, 'exit-' + method),
        target = pos(bay, 3.79)
      if (row.inside || row.blocked || Math.hypot(row.x - target.x, row.z - target.z) > 0.01)
        throw Error('Wrong return ' + JSON.stringify(row))
    }
  }
  for (const [bay, v] of [
    [0, 12.8],
    [1, 5.26],
    [-0.5, 5.26],
  ]) {
    await land(bay, v, 2)
    await hold('w', 60)
    const r = await state(bay, 'bike')
    const distance = Math.hypot(r.x - pos(bay, 0).x, r.z - pos(bay, 0).z)
    if (
      r.inside ||
      r.blocked ||
      distance < (bay === 0 ? 9.79 : bay === 1 ? 2.08 : 2.97) ||
      distance > v - 0.13
    )
      throw Error('Bike contact at ' + JSON.stringify(r))
  }
  await go('red-door')
  return log
}

async function catalinaSeats() {
  const chairs = await page.evaluate(() => qa.ground.chairs)
  if (chairs.length !== 12) throw Error('Incomplete Catalina seating')
  const results = []
  for (const [i, c] of chairs.entries()) {
    const result = await page.evaluate(
      ({ c }) => {
        const { p, ground, obstruction, wet, buildingAt } = qa
        qa.setMode(1)
        for (const r of [0.57, 0.68, 0.79])
          for (const offset of [0, -0.32, 0.32, -0.6, 0.6])
            for (const sign of [1, -1]) {
              const a = c.yaw + sign * (Math.PI / 2 + offset),
                x = c.x + Math.sin(a) * r,
                z = c.z + Math.cos(a) * r
              if (
                Math.abs(ground(x, z) - c.y + 0.46) > 0.08 ||
                obstruction(buildingAt, wet, ground, x, z, undefined, false)
              )
                continue
              if (
                ground.chairs.some((q) => q.x !== c.x && Math.hypot(q.x - x, q.z - z) < r - 0.001)
              )
                continue
              Object.assign(p, { x, z, yaw: Math.PI - c.yaw, pitch: 0 })
              qa.setMode(0)
              return { x, z }
            }
        return { error: 'No clear approach' }
      },
      { c },
    )
    results.push({ i, c, ...result })
    if (result.error) continue
    await settle()
    await page.keyboard.press('e')
    await settle()
    const on = await page.evaluate(() => ({
      index: qa.ground.chairs.indexOf(qa.p.seat),
      eye: qa.cam.position.toArray(),
    }))
    const row = results.at(-1)
    Object.assign(row, on)
    if (i !== on.index || on.eye[1] < c.y + 0.62) row.error = 'Missed seat or low camera'
    await shot('cats-chair-' + i)
    if (on.index !== -1) await page.keyboard.press('e')
    await settle()
    if (await page.evaluate(() => !!qa.p.seat)) row.error = 'Could not stand'
  }
  await writeFile(dir + '/chairs.json', JSON.stringify(results, null, 2))
  if (results.some((r) => r.error)) throw Error('Table seating issues')
}

async function catalinaArrivals() {
  const visits = await page.evaluate(() =>
    qa.data.visits
      .filter((row) => Number(row.code) >= 100 && Number(row.code) <= 120)
      .map((row) => ({ code: row.code, walk: row.walk, name: row.name })),
  )
  if (visits.length !== 21) throw Error('Missing Catalina destinations')
  const results = []
  for (const { code, name, walk } of visits.sort((a, b) => a.code - b.code)) {
    await go(
      { 106: 'catalina-south', 111: 'catalina', 116: 'catalina-north' }[code] || 'building-' + code,
    )
    const check = await page.evaluate(() => {
      const { p, ground, wet, buildingAt, obstruction, canRide } = qa
      const blocked = (x, z, wheel) =>
        obstruction(buildingAt, wet, ground, x, z, undefined, !wheel, wheel)
      return {
        start: [p.x, p.z],
        walkable: !obstruction(buildingAt, wet, ground, p.x, p.z, undefined, false),
        ride: canRide(p.x, p.z, p.yaw, ground, blocked),
        yaw: p.yaw,
        mode: document.querySelector('.mode.selected').dataset.mode,
      }
    })
    if (Math.hypot(check.start[0] - walk[0], check.start[1] - walk[1]) > 0.05)
      check.error = 'Wrong destination'
    await shot('cats-arrive-' + code)
    await hold('w', 14)
    const walked = await page.evaluate(([x, z]) => Math.hypot(qa.p.x - x, qa.p.z - z), check.start)
    if (!check.walkable || !check.ride || walked < 1.01 || check.mode !== '0')
      check.error = 'Blocked'
    results.push({ code, name, ...check, walked })
  }
  await writeFile(dir + '/cats-arrivals.json', JSON.stringify(results, null, 2))
  const failed = results.filter((r) => r.error)
  if (failed.length) throw Error('Arrival checks ' + JSON.stringify(failed))
}

async function catalinaStairs() {
  const count = await page.evaluate(() => qa.ground.galleries.towers.length)
  const results = []
  for (let id = 0; id < count; id++) {
    if (process.env.CAT_ONLY && !process.env.CAT_ONLY.split(',').includes(String(id))) continue
    const result = await page.evaluate(async (id) => {
      const { p, ground, keys } = qa,
        t = ground.galleries.towers[id]
      const pt = (u, v) => [t.x + t.c * u - t.s * v, t.z + t.s * u + t.c * v]
      const [x, z] = pt(-0.66, -0.72)
      qa.setMode(1)
      Object.assign(p, { x, z })
      qa.setMode(0)
      const report = { id, label: t.label, spawn: [x, z, p.x, p.z], floor: [], maxJump: 0 }
      const finish = (error) => {
        qa.driving = false
        keys.KeyW = false
        if (error) report.error = error
        return report
      }
      if (Math.hypot(p.x - x, p.z - z) > 0.02) return finish('Cannot start')
      qa.driving = true
      let last = ground(x, z)
      const path = []
      for (let i = 0; i < 2; i++)
        path.push(
          [-0.66, 2.96],
          [0.66, 2.96],
          [0.66, -0.72, i + 1],
          ...(!i ? [[-0.66, -0.72]] : []),
        )
      for (let i = 2; i > 0; i--)
        path.push(
          [0.66, 2.96],
          [-0.66, 2.96],
          [-0.66, -0.72, i - 1],
          ...(i > 1 ? [[0.66, -0.72]] : []),
        )
      for (const [u, v, n] of path) {
        const [X, Z] = pt(u, v)
        const len = Math.hypot(X - p.x, Z - p.z)
        const steps = Math.round(len * 12)
        keys.KeyW = true
        p.yaw = Math.atan2(X - p.x, p.z - Z)
        p.pitch = v > 0 ? 0.19 : -0.28
        for (let i = 0; i < steps; i++) {
          await new Promise(requestAnimationFrame)
          const y = qa.support ?? ground(p.x, p.z)
          report.maxJump = Math.max(report.maxJump, Math.abs(y - last))
          last = y
        }
        keys.KeyW = false
        if (Math.hypot(X - p.x, Z - p.z) > 0.087)
          return finish({
            target: [u, v, X, Z],
            actual: [p.x, p.z, last],
            hit: ground.contacts.hits.last,
          })
        if (n !== undefined) {
          report.floor.push(last)
          if (Math.abs(last - (n ? t.base + n * 2.72 : ground(X, Z))) > 0.16)
            return finish('Wrong level ' + n)
        }
      }
      return finish(report.maxJump > 0.32 ? 'Too high a step' : null)
    }, id)
    results.push(result)
    console.log(JSON.stringify(result))
    await writeFile(dir + '/cats-stairs.json', JSON.stringify(results, null, 2))
  }
  if (results.some((r) => r.error)) throw Error('Incomplete Catalina stair runs')
}

async function catalinaPerformance() {
  const tests = []
  // Hold a fixed lens, clock and path. Keep the ground turns away from
  // upper-storey footprints, including the unmodified comparator's roofs.
  await page.setViewportSize({ width: 1200, height: 740 })
  for (const [name, x, z, yaw, pitch, alt, input] of [
    ['approach', -391, -309, 1.55, -0.772, 49, 'w'],
    ['lawn', -337.96, -136.45, -1.347, 0.049, 1.77, 'ArrowRight'],
    ['street', -337.51, -317.92, -1.703, 0.053, 1.77, 'ArrowRight'],
    ['flight', -338, -247, Math.PI, -0.647, 29, 'w'],
    ['evening', -334.82, -306.73, 2.714, 0.115, 1.77, 'ArrowRight'],
  ]) {
    if (name === 'evening') await page.evaluate((t) => qa.fixed(t), night)
    await outdoor(x, z, yaw, pitch, alt)
    await settle(12)
    const start = await page.evaluate(() => qa.cam.position.toArray())
    const timing = await sample(input, 150)
    const end = await page.evaluate(() => qa.cam.position.toArray())
    tests.push({ name, start, end, ...timing })
  }
  const resources = await memory()
  await writeFile(dir + '/catalina.json', JSON.stringify({ tests, resources }, null, 2))
}

async function catalinaLanding() {
  await go('catalina-steps')
  await shot('cats-foot')
  await hold('w', 32)
  await shot('cats-ascent')
  await hold('w', 42)
  const state = () => page.evaluate(() => [qa.p.x, qa.p.z, qa.support, qa.cam.position.y])
  const edge = await state()
  await hold('w', 18)
  const stopped = await state()
  if (!stopped[2] || Math.abs(edge[0] - stopped[0]) > 0.024)
    throw Error('Walked through the landing rail')
  await page.evaluate(() => {
    qa.p.pitch = -0.987
    qa.p.yaw = 1.13
  })
  await shot('cats-guard')
  await page.evaluate(() => {
    qa.p.pitch = -0.477
    qa.p.yaw = -1.58
  })
  await shot('cats-descent')
  await page.keyboard.press('3')
  const warning = await page.locator('dialog[open]').innerText()
  if (!warning.includes('Walk back down')) throw Error('Mounted on landing')
  await page.keyboard.press('Escape')
  await go('bike')
  const ride = await state()
  if (ride[2] != null || Math.abs(ride[0] + 32.5) > 0.02)
    throw Error('Did not release gallery height')
  await writeFile(dir + '/landing.json', JSON.stringify({ edge, stopped, ride }))
}

// Capture real simulation steps after draw and before the browser clears
// its drawing buffer. Never use these readback frames as timing samples.
async function motionStrip(name, key, frames, stride = 3) {
  await page.evaluate((stride) => {
    qa.capture = { images: [], stride }
  }, stride)
  await hold(key, frames)
  const images = await page.evaluate(() => {
    const { images } = qa.capture
    delete qa.capture
    return images
  })
  if (images.length !== Math.ceil(frames / stride)) throw Error('Missing motion frames: ' + name)
  for (let i = 0; i < images.length; i++) {
    const bytes = Buffer.from(images[i].split(',')[1], 'base64')
    if (bytes.length < 2000) throw Error('Empty frame: ' + name)
    await writeFile(dir + '/' + name + '-' + String(i).padStart(3, '0') + '.jpg', bytes)
  }
}

async function serviceMotion() {
  await page.evaluate((t) => {
    qa.fixed(t)
    qa.photoMode(true)
  }, day)
  await page.setViewportSize({ width: 960, height: 540 })
  for (const [name, x, z, y, pitch] of [
    ['panels', -254.2, 353.86, 2.72, 0.04],
    ['roof', -242.78, 353.86, 18.38, -0.47],
  ]) {
    const base = await page.evaluate(([x, z]) => qa.ground(x, z), [x, z])
    await outdoor(x, z, Math.PI / 2, pitch, y - base)
    await settle()
    await motionStrip('service-' + name, 'KeyD', 99)
  }
  await page.evaluate(() => qa.photoMode(false))
  await page.setViewportSize({ width: 1200, height: 740 })
}

async function workshopRides() {
  const paths = await page.evaluate(() => {
    const { obstruction, buildingAt, wet, ground, canRide } = qa
    const blocked = (x, z, wheel) =>
      obstruction(buildingAt, wet, ground, x, z, undefined, !wheel, wheel)
    const results = []
    for (const [label, x, z, yaw, length] of [
      ['HR sidewalk', 217.84, -110, 0, 15],
      ['HR north', 218.19, -119.34, -Math.PI / 2, 8.06],
      ['HR middle', 218.19, -117.44, -Math.PI / 2, 8.06],
      ['HR south', 218.19, -115.54, -Math.PI / 2, 8.06],
      ['Facilities', 167.79, -21.82, 0, 7.65],
      ['Arcade', 257.52, -265.88, 0, 6.68],
      ['Driveway', 232.14, -196.29, Math.PI / 2, 13.13],
    ]) {
      let n = 0
      for (let i = 0; i <= length * 20; i++) {
        const a = x + (Math.sin(yaw) * i) / 20,
          c = z - (Math.cos(yaw) * i) / 20
        if (!canRide(a, c, yaw, ground, blocked) || obstruction(buildingAt, wet, ground, a, c)) {
          throw Error(
            'Blocked ' +
              label +
              ' ' +
              [
                a,
                c,
                ground(a, c),
                ground.railBlocked(a, c, 0.52),
                ground.contacts.hits(a, c, 0.52, ground(a, c), ground(a, c) + 2.1),
                ground.solids.hits(a, c, 0.52, ground(a, c), ground(a, c) + 2.1),
              ],
          )
        }
        n++
      }
      results.push([label, n])
    }
    return results
  })
  const log = []
  async function position(label) {
    const state = await page.evaluate(() => {
      const { p, ground, cam, buildingAt } = qa
      const { x, y, z } = cam.position
      if (buildingAt(x, z, y)) throw Error('Camera entered a shop at ' + [x, y, z])
      return { x: p.x, z: p.z, y: ground(p.x, p.z), camera: [x, y, z] }
    })
    log.push({ label, ...state })
    await writeFile(dir + '/workshop-motion.json', JSON.stringify({ paths, log }, null, 2))
    return state
  }
  for (const [code, x, z, yaw, h] of [
    ['083', 167.79, -21.82, 0, 0.9],
    ['084', 218.77, -117.44, -Math.PI / 2, 1.44],
  ]) {
    await go('building-' + code)
    const a = await position(code + ' arrival')
    if (Math.hypot(a.x - x, a.z - z) > 0.12) throw Error('Arrival at ' + JSON.stringify(a))
    for (const mode of [0, 2]) {
      const name = code + (mode ? ' bike' : ' walk')
      await page.evaluate(
        ({ x, z, yaw, mode }) => {
          qa.setMode(mode)
          Object.assign(qa.p, { x, z, yaw, pitch: -0.074, orbit: 0 })
        },
        { x, z, yaw, mode },
      )
      await settle()
      await hold('w', mode ? 60 : 130)
      const end = await position(name + ' landing')
      if (Math.abs(end.y - h) > 0.03 || Math.hypot(end.x - x, end.z - z) < 7.5)
        throw Error(name + ' missed landing ' + JSON.stringify(end))
      await shot('service-' + code + '-' + mode)
      const building =
        code === '083' ? 'Facilities Bldg' : 'Human Resources and Campus Facilities Shops'
      const title = await page.locator('#card h3').textContent({ timeout: 2500 })
      if (title !== building) throw Error(code + ' incorrect door card ' + title)
      if (mode === 0) {
        await page.locator('#card .enterRoom').click()
        await settle()
        if (!(await page.locator('#exitGym').textContent()).includes(building))
          throw Error(code + ' wrong room')
        await page.locator('#exitGym').click()
        await settle()
        const ret = await position(building + ' card exit')
        if (Math.hypot(ret.x - end.x, ret.z - end.z) > 0.02)
          throw Error(code + ' moved outside the door on exit')
      }
      await backtrack(mode ? 46 : 101)
      const ret = await position(name + ' return')
      if (Math.hypot(end.x - ret.x, end.z - ret.z) < 7) throw Error(name + ' return blocked')
    }
  }
  return { paths, log }
}

async function serviceRides() {
  const paths = await page.evaluate(() => {
    const { obstruction, buildingAt, wet, ground, canRide } = qa
    const blocked = (x, z, wheel) =>
      obstruction(buildingAt, wet, ground, x, z, undefined, !wheel, wheel)
    const result = []
    for (const [x, z, yaw, length] of [
      [-238.48, 391, 0, 38],
      [-235.19, 389.85, Math.PI / 2, 36],
      [-231.13, 383.4, 0, 24.5],
    ]) {
      let n = 0
      for (let i = 0; i <= length * 12; i++) {
        const a = x + (Math.sin(yaw) * i) / 12,
          b = z - (Math.cos(yaw) * i) / 12
        if (!canRide(a, b, yaw, ground, blocked) || obstruction(buildingAt, wet, ground, a, b))
          throw Error('Blocked plant approach at ' + [a, b])
        n++
      }
      result.push(n)
    }
    return result
  })
  const log = []
  async function start(x, z, yaw, mode, pitch = 0.08, eye = 1) {
    const h = await page.evaluate(([x, z]) => qa.ground(x, z), [x, z])
    await outdoor(x, z, yaw, pitch, eye - h)
    if (mode !== 1) await page.evaluate((m) => qa.setMode(m), mode)
    await settle()
  }
  async function drive(key, n, label) {
    await hold(key, n)
    const p = await page.evaluate(() => {
      const { p, ground, cam, buildingAt } = qa
      const { x, y, z } = cam.position
      if (buildingAt(x, z, y)) throw Error('Camera inside building at ' + [x, y, z])
      return { x: p.x, z: p.z, flight: p.alt + ground(p.x, p.z), camera: [x, y, z] }
    })
    log.push({ label, ...p })
    await writeFile(dir + '/service-motion.json', JSON.stringify({ paths, log }, null, 2))
    return p
  }
  // A bicycle and pedestrian must both stop short of the service ramp.
  for (const mode of [0, 2]) {
    await start(-210.22, 388.43, Math.PI, mode)
    const p = await drive('w', mode ? 31 : 61, 'rail-' + mode)
    if (p.z >= 392 || p.z < 390.44) throw Error('Missed gym railing ' + JSON.stringify(p))
  }
  await start(-231, 368, 0, 1, 0.33, 3.83)
  const up = await drive('Space', 21, 'soffit')
  if (up.flight > 6.32 || up.flight < 6.19)
    throw Error('Passed through soffit ' + JSON.stringify(up))
  await start(-220.6, 387.45, 0, 1, -0.6, 12)
  const down = await drive('KeyC', 22, 'coping')
  if (down.flight < 9.07 || down.flight > 9.21) throw Error('Missed rim ' + JSON.stringify(down))
  await start(-231.39, 372, Math.PI / 2, 1, 0.13, 0.28)
  const stop = await drive('w', 20, 'wall')
  // The forward probe starts clear. Stop within one integration step of the wall.
  if (stop.x < -229.62 - 22 / 60 || stop.x > -229.62 || stop.flight > 2.2)
    throw Error('Passed through west wall ' + JSON.stringify(stop))
  return { paths, log }
}

async function serviceGallery() {
  await page.addStyleTag({ content: '#hud{display:none!important}' })
  await page.evaluate(() => qa.photoMode(true))
  const cameras = []
  // The drone views use absolute scene height and vertical field of view.
  // Fits use four outer roof corners and the centres of the first and last rims.
  async function camera(name, x, z, y, yaw, pitch, fov, width = 1040, height = 630) {
    await page.setViewportSize({ width, height })
    const base = await page.evaluate(([x, z]) => qa.ground(x, z), [x, z])
    await outdoor(x, z, yaw, pitch, y - base)
    await page.evaluate((f) => {
      qa.cam.fov = f
      qa.cam.updateProjectionMatrix()
    }, fov)
    await shot('service-' + name)
    const actual = await page.evaluate(() => qa.cam.position.toArray())
    const error = Math.hypot(actual[0] - x, actual[1] - y, actual[2] - z)
    cameras.push({ name, x, z, y, yaw, pitch, fov, width, height, actual, error })
    if (!(error <= 0.04)) throw Error('Service camera moved: ' + name + ' by ' + error)
  }
  async function street(name, x, z, X, Z, pitch = 0.11, fov = 63, height = 1.68) {
    const base = await page.evaluate(([x, z]) => qa.ground(x, z), [x, z])
    return camera(name, x, z, base + height, Math.atan2(X - x, z - Z), pitch, fov)
  }
  if (process.env.SCENES==='workshops'){
    await page.evaluate(t=>qa.fixed(t),'2026-04-22T16:12:00-07:00')
    await camera('garage-fit',212.28,-253.99,3.43,2.338,.06315,43.66,1080,810)
    await street('frontage',228.35,-145.2,248.19,-178.37,.127,54)
    await street('numbers',239.75,-243.17,247.46,-238.21,.298,56)
    await street('arches',237.29,-225.45,248.16,-211.4,.138,56)
    await street('terrace',239.55,-194.12,247.37,-177.43,.09,57)
    await street('ramp',230.29,-196.2,248.22,-196.2,.168,57)
    await street('dome',240.58,-258.72,254.21,-260.46,.201,47)
    await street('satellite-top',234.1,-242.1,260,-260,-.67,38,31.85)
    await street('passage',252.39,-271.3,257.11,-265.96,.23,67)
    await street('open-sky',257.45,-266.08,257.52,-272.21,.368,74)
    await street('bay',252.81,-253.83,258,-254.75,.244,65)
    await street('garage-ramp',301,-145,277,-184,-.432,48,22.8)
    await street('garage-east',291.67,-178.92,285,-194,.201,67)
    await street('hr-number',213.27,-119.6,208.73,-120.24,.13,48)
    await street('garage-top',215.78,-187.9,266.72,-208.65,-.436,53,35)
    await page.evaluate(t=>qa.fixed(t),day)
    await camera('facilities-fit',166.22879,-19.88319,1.6,-.06144,.053,55.59,1080,718)
    await street('facilities-door',167.791,-24.67,167.82,-31.14,.148,54)
    await street('facilities-steps',172.71,-26.65,167.69,-30.81,.12,61)
    await street('facilities-garden',154.12,-20.81,173.83,-30.78,.05,54)
    await street('facilities-roof',147.92,-4.21,170,-38.55,-.482,58,27.7)
    await page.evaluate(t=>qa.fixed(t),'2026-02-20T09:19:00-08:00')
    await camera('hr-walk',224,-111.90702,2.10,-1.30218,.00659,46.34449,1080,718)
    await camera('hr-fit',240.15857,-106.65476,2.18,-1.27082,.00245,22.53124,1080,718)
    await street('hr-east',225.53,-117.42,208.81,-117.42,.044,46)
    await street('hr-door',216.96,-117.42,208.81,-117.42,.147,56)
    await street('hr-side',218.27,-111.02,212,-117.31,.191,64)
    await street('hr-rails',214.82,-117.34,212.3,-117.42,.045,67)
    await street('hr-roof',238.53,-138.27,189.58,-98.45,-.62,40,44.2)
    await street('shop-east',-265.84,-157,-277,-169,-.35,54,9.7)
    await street('shop-lane',-285.7,-158.53,-285.8,-169,.216,64)
    await street('shop-west',-315.71,-160,-305.88,-170.6,-.397,53,9.7)
    await street('shop-top',-295,-171,-295,-172,-1.45,43,36)
    await page.evaluate(t=>qa.fixed(t),night)
    await street('hr-night',220.52,-115.23,208.81,-117.48,.087,57)
    await street('garage-night',232.57,-236.14,248.2,-218.47,.16,61)
    await writeFile(dir+'/shop-views.json',JSON.stringify(cameras,null,2))
    return
  }
  await page.evaluate((t) => qa.fixed(t), '2026-02-15T09:35:00-08:00')
  await camera('wilson', -269.82961, 372.23883, 18.90216, 1.56234, -0.37985, 43.53594, 940, 793)
  await camera('overlook', -250.00838, 425.52212, 32.58872, 0.5093, -0.52661, 50.13915, 940, 793)
  await camera('diamond', -182.0394, 372.80372, 23.6124, -1.53881, -0.4847, 40.29324, 1048, 589)
  await camera('wells', -259.17459, 409.27853, 45.08156, 0.7842, -0.62485, 31.79582, 960, 486)
  await page.evaluate((t) => qa.fixed(t), day)
  await street('street', -246.76, 366.25, -228.37, 373.8, 0.211, 55)
  await street('sidewalk', -235.75, 390.42, -231.55, 379.77, 0.277)
  await street('braun', -218.32, 390.36, -234.6, 390.13, 0.085, 69)
  await street('north-leaf', -206.71, 388.68, -213.77, 393.82, 0.122, 61)
  await street('west-leaf', -232.14, 399.97, -227.66, 408.61, 0.187, 61)
  await street('arrays', -245.2, 374.56, -208.23, 412.17, -0.519, 48, 34)
  await street('track', -190.64, 351.84, -215.46, 366.47, 0.197, 52)
  await street('field', -152.46, 343.26, -214.44, 365.4, 0.061, 36)
  await street('plant', -238.36, 302.2, -228.74, 289.4, 0.147, 66)
  await street('corner', -238.41, 247.68, -220.12, 268.24, 0.139, 63)
  await street('north', -267, 252, -205.2, 284.08, -0.65, 54, 51)
  await street('above', -274.43, 332.24, -225, 294, -0.681, 57, 66)
  await street('roof', -224.1, 303.7, -220.6, 321.61, -1.31, 66, 98)
  await street('fascia', -223.6, 393.12, -220, 374, -0.48, 63, 21.5)
  await street('long', -229.29, 407.69, -225.1, 339, -0.336, 52, 24.1)
  await street('stacks', -228, 321.67, -222.48, 341.76, -0.235, 58, 17.2)
  await street('holliston', 232.84, -253.83, 250.14, -223.34, 0.132, 51)
  await street('garage', 231.38, -222.01, 249.79, -215.3, 0.15, 57)
  await street('parking', 235.96, -177.94, 254.85, -162.86, 0.168, 56)
  await street('satellite', 236.34, -279.19, 260.04, -260.83, 0.107, 56)
  await street('canopies', 210.35, -151.22, 259.11, -224.66, -0.578, 54, 54)
  await street('arch', 199.32, -130.96, 273.6, -222.56, -0.326, 42, 47)
  await street('shop', -310.89, -153.19, -290.87, -172.43, -0.684, 51, 26.1)
  await street('facilities', 179.6, -12.76, 185.68, -48, 0.092, 47)
  await street('human', 216.31, -65.89, 202.36, -78.58, 0.129, 67)
  await street('garden', 215.24, -107.9, 201.94, -92, 0.144, 62)
  await street('yard', 231.25, -35.85, 184.46, -66.67, -0.66, 53, 56)
  await page.evaluate((t) => qa.fixed(t), night)
  await street('lanterns', -205.76, 390.01, -214.31, 393.4, 0.071, 56)
  await street('lights', -236.61, 387.47, -230.3, 371.59, 0.235, 56)
  await street('evening', 233.47, -229.61, 249.68, -212.26, 0.176, 54)
  await writeFile(dir + '/service-views.json', JSON.stringify(cameras, null, 2))
}

async function catalinaGallery() {
  await page.addStyleTag({ content: '#hud{display:none!important}' })
  await page.evaluate(() => qa.photoMode(true))
  if (process.env.CAT_TIMING) return catalinaPerformance()
  if (process.env.CAT_LANDING) return catalinaLanding()
  if (process.env.CAT_SEATS) return catalinaSeats()
  if (process.env.CAT_ARRIVALS) return catalinaArrivals()
  if (process.env.CAT_WALK) return catalinaStairs()
  if (process.env.CAT_TREES)
    return writeFile(dir + '/trees.json', JSON.stringify(await page.evaluate(() => window.treeLog)))
  const cameras = []
  const view = async (name, x, z, X, Z, pitch = 0, fov = 67, alt = 1.66) => {
    const yaw = Math.atan2(X - x, z - Z)
    await outdoor(x, z, yaw, pitch, alt)
    await page.evaluate((f) => {
      qa.cam.fov = f
      qa.cam.updateProjectionMatrix()
    }, fov)
    await shot('cats-' + name)
    const actual = await page.evaluate(() => qa.cam.position.toArray())
    const base = await page.evaluate(([x, z]) => qa.ground(x, z), [x, z])
    if (Math.hypot(x - actual[0], base + alt - actual[1], z - actual[2]) > 0.04)
      throw Error('Camera moved off the Catalina mark at ' + name)
    cameras.push({ name, x, z, yaw, pitch, alt, fov, actual })
  }
  await view('north', -374, -272, -341, -307, -0.812, 58, 55)
  await view('central', -378, -165, -338, -206, -0.813, 58, 56)
  await view('south', -378, -70, -337, -113, -0.82, 58, 56)
  await page.setViewportSize({ width: 990, height: 556 })
  await view('middle-lawn', -329.08, -200.18, -336.63, -186.41, 0.101, 51)
  await view('middle-lawn-2', -328.12, -198.41, -336.55, -183.24, 0.114, 51)
  await view('middle-bench', -328.79, -196.96, -337.38, -183.72, 0.069, 48)
  await view('dining', -334.71, -207.475, -339.293, -216.25, -0.042, 47.6, 1.651)
  await view('front', -326.532, -137.083, -332.976, -144.421, 0.185, 38.75, 1.85)
  await view('brick', -327.51, -140.35, -332.43, -146.64, 0.064, 57)
  await page.evaluate((t) => qa.fixed(t), '2026-03-15T10:50:00-07:00')
  await view('morning', -334.71, -207.475, -339.293, -216.25, -0.042, 47.6, 1.651)
  await page.evaluate((t) => qa.fixed(t), day)
  await view('stair-south', -330.67, -123.69, -336.66, -110.71, 0.074, 52)
  await view('south-lawn', -326.84, -86.02, -339.71, -86.73, 0.06, 54)
  await page.setViewportSize({ width: 990, height: 742 })
  await view('courtyard', -339.34, -318.87, -349.63, -329.51, 0.076, 62)
  await page.setViewportSize({ width: 990, height: 556 })
  await view('doors', -341.91, -140.77, -328.75, -147.34, 0.181, 63)
  await view('court', -334.28, -135.61, -341.35, -146.78, 0.067)
  await view('stair', -334.82, -306.73, -337.73, -297.35, 0.118, 56)
  await view('stair-2', -334.09, -306.8, -339.08, -293.45, 0.067, 48)
  await view('stair-3', -335.62, -305.68, -339.88, -292.7, 0.11, 67)
  await view('south-face', -341.34, -114.28, -340.73, -104.66, 0.085)
  await view('passage', -327.2, -141.49, -327.5, -148.5, 0.172, 73)
  await view('eaves', -344.95, -109.18, -340.18, -118.97, 0.115, 68)
  await view('south-club', -330.08, -107.78, -343.2, -103, 0.041, 68)
  await view('garden', -342.18, -109.2, -338.64, -104.33, -0.03, 65)
  await view('central-club', -329.47, -229.91, -343.29, -233.44, 0.038)
  await view('rec', -346.85, -232.52, -333.58, -227.83, 0.004, 64)
  await view('tower', -332.02, -210.62, -323.17, -217.49, 0.139, 67)
  await view('diagonal', -347.85, -191.43, -345, -205.58, 0.12)
  await view('north-club', -334.23, -274.27, -343, -279.82, 0.089, 63)
  await view('gallery', -344.33, -323.58, -351.29, -314.65, 0.18)
  await view('link', -337.66, -329.06, -348.6, -329.94, 0.186, 69)
  await view('walk', -346.51, -322.97, -332.88, -333.56, 0.069, 63.3)
  await view('corner', -342.89, -270.52, -348.74, -264.77, 0.11, 72)
  await view('deck', -348.53, -274.93, -340, -277.44, 0.025, 64)
  await view('bright', -334.28, -143.9, -340.4, -147.36, 0.225, 66)
  await view('lawn', -337.96, -136.45, -346.89, -143.14, 0.044, 64.2)
  await view('west-club', -341.81, -209.01, -335.8, -216.6, 0.033, 56)
  await view('top', -347.01, -148.15, -346.6, -137.6, -0.181, 70, 7.176)
  await view('street', -365.59, -289.61, -358.81, -277.97, 0.129, 66)
  await page.evaluate((t) => qa.fixed(t), night)
  await view('lantern', -341.91, -140.77, -328.75, -147.34, 0.181, 63)
  await view('evening', -334.82, -306.73, -337.73, -297.35, 0.118, 56)
  await writeFile(dir + '/cats-view.json', JSON.stringify(cameras, null, 2))
}

// Run each comparison in a new browser. Let the previous outdoor frame
// settle before forcing a direct jump from another district, without approach.
async function floorTiming() {
  const results = {}
  for (const code of ['051', '052', '017', '003', '043']) {
    await settle(75)
    const enter = await transition('inside-' + code, true)
    await settle(10)
    const { current, floor } = await page.evaluate(() => ({
      current: qa.rooms.location().code,
      floor: qa.rooms.current.scene.userData.floor,
    }))
    if (current !== code) throw Error('Landed in the wrong room for ' + code)
    results[code] = { enter, floor, return: await transition('hall-pool', false) }
  }
  return results
}

async function diningGate() {
  const browne = Boolean(process.env.BROWNE_GATE)
  const gate = process.env.BROWNE_GATE || process.env.CAFE_GATE
  const jump = gate === 'jump'
  const long = jump || gate === 'long'
  if (jump) await settle(75)
  // Follow the strip between the umbrella tables and the west wall, then
  // use the same interaction as a walker at the door.
  const pose = browne
    ? { x: 157.315, z: long ? -3.96 : 2.04, yaw: Math.PI, pitch: 0 }
    : { x: 130.2, z: long ? 4.09 : 20.34, yaw: Math.PI, pitch: 0 }
  const frames = browne ? (long ? 168 : 96) : long ? 304 : 64
  const approach = await hold('w', frames, { mode: 0, pose })
  const ahead = approach.slice(1).map(([t], i) => t - approach[i][0])
  const result = await page.evaluate(async () => {
    const { x, z } = qa.p
    const programs = qa.renderer.info.programs.length
    const request = (qa.arrival = { indoor: true, start: performance.now() })
    qa.rooms.interact()
    const interact = performance.now() - request.start
    while (!request.after) {
      await new Promise(requestAnimationFrame)
      if (performance.now() - request.start > 2200)
        throw Error('Unable to enter dining area at ' + x + ',' + z)
    }
    await new Promise(requestAnimationFrame)
    return {
      x,
      z,
      enter: request.after,
      interact,
      wait: request.frameStart - interact,
      render: request.after - request.frameStart,
      frame: performance.now() - request.start,
      programs,
      room: qa.rooms.location()?.code,
      newPrograms: qa.renderer.info.programs.length - programs,
    }
  })
  if (result.room !== (browne ? '052' : '051')) throw Error('Entered the wrong dining room')
  return {
    ...result,
    frames: ahead.length,
    ...(jump && {
      first: ahead[0],
      firstCpu: approach[0][1],
      firstCalls: approach[0][2],
      firstTriangles: approach[0][3],
      firstGpu: approach[0][4] ?? null,
      afterFirst: Math.max(...ahead.slice(1)),
    }),
    p95: percent(ahead, 0.95),
    longest: Math.max(...ahead),
    over33: ahead.filter((t) => t > 33.5).length,
  }
}

async function cahillGate() {
  await go('cahill-entry')
  await settle(64)
  const result = await page.evaluate(async () => {
    const request = (qa.arrival = { indoor: true, start: performance.now() })
    qa.rooms.interact()
    while (!request.after) {
      await new Promise(requestAnimationFrame)
      if (performance.now() - request.start > 1800) throw Error('Cahill walk-in failed')
    }
    await new Promise(requestAnimationFrame)
    return { enter: request.after, frame: performance.now() - request.start, draw: qa.last }
  })
  await page.keyboard.press('Escape')
  await settle()
  await go('red-door')
  await writeFile(dir + '/cahill-gate.json', JSON.stringify(result))
  return result
}

async function cahillWalk() {
  const log = []
  async function record(name, check) {
    await settle()
    const v = await page.evaluate(() => {
      const { rooms, p, cam, buildingAt, wet, ground, obstruction } = qa
      const { x, z } = rooms.inside ? rooms.point : p
      return {
        x,
        z,
        inside: rooms.inside,
        eye: (rooms.current?.cam || cam).position.toArray(),
        label: document.getElementById('interact').innerText,
        seat: !!rooms.current?.seating?.seat,
        blocked: rooms.inside
          ? rooms.current.blocked(x, z)
          : !!obstruction(buildingAt, wet, ground, x, z),
        draw: qa.last,
      }
    })
    log.push({ name, ...v })
    await writeFile(dir + '/cahill-walk.json', JSON.stringify(log, null, 2))
    if (v.blocked || !check(v)) throw Error(name + ' ' + JSON.stringify(v))
    if (process.env.TIMING_ONLY !== '1') await shot('ch-walk-' + name)
  }
  await go('cahill-entry')
  await settle(24)
  await record('entry', (v) => !v.inside && /Cahill/i.test(v.label))
  const start = await page.evaluate(() => performance.now())
  await page.keyboard.press('e')
  await page.waitForFunction(() => qa.rooms.inside)
  const delay = await page.evaluate((t) => Math.round(performance.now() - t), start)
  await record('spawn', (v) => v.inside && Math.abs(v.z + 1.47) < 0.01)
  await hold('w', 112)
  await record('aisle', (v) => Math.abs(v.z + 7.16) < 0.06)
  await hold('KeyD', 52)
  await record('foot', (v) => Math.abs(v.x - 2.64) < 0.08)
  await hold('w', 119)
  await record('landing', (v) => v.eye[1] > 3.84 && v.z < -13)
  await page.keyboard.press('e')
  await record('look', (v) => v.eye[1] > 3.84 && v.z < -13)
  if (!(await page.evaluate(() => qa.p.pitch > 0.5 && qa.p.yaw < -2)))
    throw Error('Missed atrium view')
  await page.evaluate(() => Object.assign(qa.p, { pitch: -0.06, yaw: 0 }))
  await hold('KeyS', 119)
  await hold('KeyA', 52)
  await hold('KeyS', 120)
  await hold('KeyD', 56)
  await record('near', (v) => v.inside && /Sit/.test(v.label))
  await page.keyboard.press('e')
  await record('seat', (v) => v.seat && v.eye[1] < 1.35)
  await page.keyboard.press('e')
  await record('stand', (v) => !v.seat && v.eye[1] > 1.6)
  await page.evaluate(() => (qa.p.yaw = 0))
  await hold('KeyA', 56)
  await hold('w', 32)
  await hold('KeyA', 143)
  await hold('KeyS', 10)
  await record('long', (v) => /Sit/.test(v.label))
  await page.keyboard.press('e')
  await record('projection', (v) => v.seat && v.eye[0] < -6.5)
  await page.keyboard.press('e')
  await page.evaluate(() => (qa.p.yaw = 0))
  await hold('w', 10)
  await hold('KeyD', 143)
  await hold('KeyS', 52)
  const outside = (v) => !v.inside && Math.abs(v.x + 73.7) < 1.45 && Math.abs(v.z - 228.36) < 0.24
  await record('exit', outside)
  for (const [x, key] of [
    [-75, 'e'],
    [-74.18, 'card'],
    [-73.22, 'e'],
    [-72.4, 'card'],
  ]) {
    await page.evaluate((x) => Object.assign(qa.p, { x, z: 228.18, yaw: 3.26 }), x)
    await settle(8)
    if (key === 'card') await page.locator('#card .enterRoom').click({ timeout: 3400 })
    else await page.keyboard.press(key)
    await record('enter-' + x, (v) => v.inside)
    await page.keyboard.press('Escape')
    await record('return-' + x, (v) => outside(v) && Math.abs(v.x - x) < 0.15)
  }
  await page.evaluate(() => {
    qa.setMode(2)
    Object.assign(qa.p, { x: -54, z: 228.18, yaw: -Math.PI / 2 })
  })
  await hold('w', 127)
  await record('ride', (v) => !v.inside && v.x < -72 && v.x > -78.6)
  await go('red-door')
  return { delay, log }
}

async function cahillGallery() {
  const anchors = []
  await page.addStyleTag({ content: '#hud{display:none!important}' })
  await page.evaluate(() => qa.photoMode(true))
  async function view(name, x, z, yaw, pitch, fov, alt = 1.685, shift = 0) {
    const overGround = await page.evaluate(
      ([x, z, alt]) => alt - 1.92 - qa.ground(x, z),
      [x, z, alt],
    )
    await outdoor(x, z, yaw, pitch, overGround)
    await page.evaluate(
      ({ fov, shift }) => {
        qa.cam.fov = fov
        qa.cam.clearViewOffset()
        if (shift) qa.cam.setViewOffset(innerWidth, innerHeight, 0, -shift, innerWidth, innerHeight)
        qa.cam.updateProjectionMatrix()
      },
      { fov, shift },
    )
    await shot('ch-' + name)
    const camera = await page.evaluate(() => qa.cam.position.toArray())
    anchors.push({ name, x, z, yaw, pitch, fov, alt, shift, camera })
  }
  // The 2013 archive views down both sides of the glazed wall.
  await page.setViewportSize({ width: 1024, height: 684 })
  await view('day', -47.283, 213.018, 3.958285, 0, 56.595, 2.35, -6.66)
  await view('street', -49.08, 208.33, 4.15, 0.18, 53.1)
  await view('sign', -55.18, 215.05, 4.455, -0.069, 63.3)
  await view('arrive', -51.3, 226.1, 4.47, 0.07, 68)
  await view('door', -73.48, 227.87, 3.261, 0.0, 82)
  await view('above', -34.17, 198.24, 4.02, -0.521, 58.2, 36.48)
  await page.evaluate((t) => qa.fixed(t), night)
  await page.setViewportSize({ width: 1024, height: 720 })
  await view('night', -47.374, 219.902, 4.09238, 0, 48.125, 1.927, 191.96)
  await view('lit', -45.35, 211.94, 4.063, 0.157, 56)
  await view('address', -54.89, 214.55, 4.391, -0.071, 67.1)
  await view('outward', -74.3, 227.92, 2.15, -0.028, 68)
  await view('glass', -59.84, 228.85, 4.216, -0.062, 68)
  await page.evaluate((t) => {
    qa.cam.clearViewOffset()
    qa.fixed(t)
    qa.photoMode(false)
  }, day)
  await page.setViewportSize(viewport)
  await go('inside-017')
  if (!(await page.evaluate(() => qa.rooms.inside))) throw Error('Missed Cahill')
  await shot('ch-enter')
  const spawn = await page.evaluate(() => ({ ...qa.rooms.point }))
  const lobby = await page.evaluate(() => qa.rooms.current.lookout === 'cahill')
  await page.setViewportSize({ width: 1024, height: 720 })
  anchors.push({ name: 'enter', spawn })
  for (const [name, x, z, yaw, pitch, fov] of [
    ['reverse', 0, -2.98, Math.PI, -0.024, 73],
    ['slot', 0.23, 0.94, 0, 0.509, 93],
    ['turn', 2.61, -11.69, -2.43, 0.575, 73],
    ['wall', -2.94, -1.06, -1.35, 0.039, 71],
    ['stair', 0.316, -4.75, 0.046, -0.056, 69],
    ['fine', 0.827, -3.854, -0.1942, 0.036, 63.75],
    ['well', 0.66, -5.151, -0.089, 1.168, 70],
    ['art', -0.621, -5.639, -1.294, 0.27, 67],
    ['east', -15.84, -1.678, 1.53, 0.054, 76],
    ['up', 2.728, -11.532, 3.031, -0.355, 76],
    ['service', -1.236, -0.221, -0.884, 0.012, 70],
  ]) {
    // Moving this close to the old generic door would leave the room.
    if (!lobby && (z > 0 || name === 'east')) continue
    await pose(x, spawn.z + z, yaw, pitch)
    await page.evaluate((f) => {
      qa.rooms.current.cam.fov = f
    }, fov)
    await shot('ch-' + name)
    anchors.push({ name, x, z: spawn.z + z, yaw, pitch, fov })
  }
  if (lobby) {
    await page.setViewportSize({ width: 670, height: 1004 })
    await pose(0.25, spawn.z + 1.02, 0, 0.316)
    await page.evaluate(() => {
      qa.rooms.current.cam.fov = 92
    })
    await shot('ch-portrait')
    anchors.push({ name: 'portrait', x: 0.25, z: spawn.z + 1.02, yaw: 0, pitch: 0.316, fov: 92 })
    await page.setViewportSize(viewport)
  }
  await page.evaluate(() => document.getElementById('exitGym').click())
  await page.evaluate(() => qa.photoMode(true))
  await shot('ch-exit')
  await writeFile(dir + '/ch-entry.json', JSON.stringify(anchors, null, 2))
}

async function gymEntryGallery() {
  await page.evaluate(() => qa.photoMode(true))
  await page.addStyleTag({ content: '#hud{display:none!important}' })
  // Fixed local frame also works before the survey correction.
  const t = 2.131,
    s = Math.sin(t),
    c = Math.cos(t),
    anchors = []
  async function view(name, u, v, yaw, pitch, fov, height = 1.69) {
    const x = -185.22 + c * (u - 0.78) + s * v,
      z = 407 - s * (u - 0.78) + c * v
    await outdoor(x, z, yaw - t, pitch, height)
    await page.evaluate((f) => {
      qa.cam.fov = f
      qa.cam.updateProjectionMatrix()
    }, fov)
    await shot('gym-' + name)
    const point = await page.evaluate(() => qa.cam.position.toArray())
    anchors.push({ name, x, z, yaw: yaw - t, pitch, fov, height, point })
  }
  // Approximate cameras for the two athletics archive views.
  await page.setViewportSize({ width: 1221, height: 810 })
  await view('oblique', -9.7751, 11.359, 0.6962, 0.2083, 51.13, 2.175)
  await page.setViewportSize({ width: 1185, height: 666 })
  await view('front', -0.538, 9.8018, 0.0714, 0.5148, 41.86, 0.842)
  await page.setViewportSize({ width: 1280, height: 720 })
  await view('plaza', -0.55, 17.85, 0.04, 0.147, 53.9)
  await view('left', -4.133, 12.529, 0.226, 0.154, 69.5)
  await view('arch', -0.63, 4.85, 0.158, 0.277, 75)
  await view('lock', -3.19, 3.1, -0.207, -0.113, 82)
  await view('pedestal', -2.53, 8.79, 1.065, -0.184, 48)
  await view('right', 7.95, 10.271, -0.687, 0.159, 61)
  await view('landing', 0, 3.79, Math.PI, -0.075, 75)
  await view('overhead', 2.23, 14.6, -0.313, -1.081, 68, 22.4)
  await view('cypress', -2.57, 11.49, 3.1, 0.355, 86)
  await view('field', 16.44, 39, -0.435, -0.286, 51, 16)
  await view('path', 5.56, 4.735, -1.434, -0.113, 78)
  await page.evaluate((time) => qa.fixed(time), night)
  await view('lamps', 2.63, 9.981, -0.21, 0.17, 68)
  await page.evaluate((time) => qa.fixed(time), day)
  await page.setViewportSize(viewport)
  await writeFile(dir + '/gym-entry.json', JSON.stringify(anchors, null, 2))
}

async function gymGallery() {
  await go('inside-003')
  if (!(await page.evaluate(() => qa.rooms.inGym))) throw Error('Missed Braun Gym')
  await page.addStyleTag({ content: '#hud { display:none!important }' })
  const anchors = []
  const view = async (name, x, y, z, yaw, pitch, fov, roll = 0) => {
    await page.evaluate(
      ({ x, y, z, yaw, pitch, fov, roll }) => {
        Object.assign(qa.rooms.point, { x, y, z })
        Object.assign(qa.p, { yaw, pitch })
        qa.roll = roll
        qa.rooms.current.cam.fov = fov
      },
      { x, y, z, yaw, pitch, fov, roll },
    )
    await shot('braun-' + name)
    const pose = await page.evaluate(() => {
      const { cam } = qa.rooms.current
      return { eye: cam.position.toArray(), roll: cam.rotation.z, stats: qa.last }
    })
    if (Math.abs(pose.roll - roll) > 0.0001) throw Error('Camera roll not applied')
    anchors.push({ name, x, y, z, yaw, pitch, fov, ...pose })
  }
  await shot('braun-spawn')
  // Two fitted poses for Athletics' end-line and sideline views.
  // The end-line camera is behind the old back wall. Also take a pair
  // 61 cm forward for an unobstructed, like-for-like comparison.
  await page.setViewportSize({ width: 1440, height: 810 })
  await view('end', 3.149, 0.825, 29.528, -0.2775, 0.0118, 70.514, 0.0016)
  await view('baseline', 3.149, 0.825, 28.918, -0.2775, 0.0118, 70.514, 0.0016)
  await page.setViewportSize({ width: 1200, height: 900 })
  await view('sideline', 9.106, 1.552, 27.913, -0.7583, -0.008, 86.332, 0.0343)
  await page.setViewportSize(viewport)
  await view('throw', 0, 1.75, 6.52, 0, Math.atan(1 / 6.52), 59)
  await view('score', -5.24, 1.7, 2.45, 0.197, 0.313, 55)
  await view('reverse', -6.19, 1.71, 6.27, 2.383, 0.071, 65)
  await view('doors', 2.5, 1.67, 21.11, 2.89, 0.094, 69)
  await view('basket', 0.467, 1.72, 2.89, -0.221, 0.596, 70)
  await view('net', -1.77, 1.773, 2.21, 0.667, 0.46, 36)
  await view('torch', -3.079, 1.6, 14.26, -1.537, 0.133, 68)
  await view('home', 0.276, 1.69, 11.62, 1.44, 0.109, 64)
  await view('floor', 5.52, 1.78, 11.998, -1.65, -0.506, 71)
  await view('beams', -4.017, 1.79, 17.91, 0.693, 1.036, 76)
  await view('court', 7.532, 1.68, 21.751, -0.5, 0.084, 63)
  await page.evaluate((t) => qa.fixed(t), night)
  await view('evening', 7.532, 1.68, 21.751, -0.5, 0.084, 63)
  await page.keyboard.press('Escape')
  await shot('braun-exit')
  await writeFile(dir + '/gym.json', JSON.stringify(anchors, null, 2))
}

async function parkingGallery() {
  await page.addStyleTag({ content: '#hud{display:none!important}' })
  await page.evaluate(() => qa.photoMode(true))
  // Older builds keep separate trim and enamel instances. Count each
  // vehicle once and report all the geometry, including off-camera cars.
  const parked = await page.evaluate(() => {
    const totals = { cars: 0, batches: 0, triangles: 0, matrixBytes: 0 }
    for (const m of qa.scene.children) {
      if (!m.isInstancedMesh || !m.material.customProgramCacheKey().includes('coatSky')) continue
      const count = m.instanceMatrix.count
      if (m.instanceColor) totals.cars += count
      totals.batches++
      totals.triangles += (count * (m.geometry.index ?? m.geometry.attributes.position).count) / 3
      totals.matrixBytes += m.instanceMatrix.array.byteLength
    }
    return totals
  })
  if (!parked.cars) throw Error('Missing parked cars')
  await writeFile(dir + '/parking.json', JSON.stringify(parked, null, 2))
  await page.evaluate(() => {
    qa.cam.fov = 52
    qa.cam.updateProjectionMatrix()
  })
  for (const [name, x, z, X, Z, pitch, alt = 1.67] of [
    ['steele', 162.4, -95, 166.9, -92, -0.15],
    ['lamp', 298.8, -154.3, 296.9, -149.8, -0.173, 1.52],
    ['tire', 299.7, -150.4, 296.9, -149.8, -0.24, 1.36],
    ['side', 294.5, -147.2, 296.2, -148.5, -0.4, 1.22],
    ['aisle', 285.7, -106.5, 282, -85, -0.07],
    ['night', 162.4, -95, 166.9, -92, -0.15],
  ]) {
    await page.evaluate((time) => qa.fixed(time), name === 'night' ? night : day)
    await outdoor(x, z, Math.atan2(X - x, z - Z), pitch, alt)
    await settle(10)
    await shot('parking-' + name)
  }
}

async function hallGallery() {
  await page.addStyleTag({ content: '#hud {display:none !important}' })
  await go('inside-032')
  await page.waitForSelector('body.room-view')
  await shot('hall-arrival')
  await pose(-5, 2, 0)
  await shot('hall-original')
  const poses = [
    ['hall-north', -6.84, -1.63, 0, -0.022],
    ['hall-tables', 2.91, -4.92, -1, -0.186, 50],
    ['hall-lifts', -7.56, -0.54, 1.76, 0.018],
    ['hall-west', -5.17, -1.59, -1.47, -0.105],
    ['hall-pods', -1.419, -5.29, Math.PI, -0.362, 78],
    ['hall-class', 6.403, 4.62, -1.49, -0.102, 51],
    ['hall-east', 5.68, -3.71, 2.69, -0.09],
    ['hall-south', 6.46, 5.11, Math.PI, -0.181],
    ['hall-mountains', -5.87, -5.36, 0, -0.043, 55],
  ]
  for (const [name, x, z, yaw, pitch, fov = 68] of poses) {
    await page.evaluate(
      ({ name, x, z, fov }) => {
        const room = qa.rooms.current
        if (room.lookout && room.blocked(x, z)) throw Error('Unavailable camera · ' + name)
        room.cam.fov = fov
      },
      { name, x, z, fov },
    )
    await pose(x, z, yaw, pitch)
    await shot(name)
  }
  // Keep the last pose and lens fixed as the lights come on.
  await page.evaluate((t) => qa.fixed(t), night)
  await shot('hall-night')
  await page.keyboard.press('Escape')
  await shot('hall-return')
}
function percent(values, p) {
  return values.sort((a, b) => a - b)[Math.ceil(values.length * p) - 1]
}
async function hold(key, limit, start, cruising = false) {
  // Drive the usual movement code at a fixed simulation step. Measure real
  // requestAnimationFrame intervals, including long frames, after warm-up.
  await page.evaluate(
    ({ key, limit, start, cruising }) => {
      // No animation frame may slip between a map jump and recording.
      if (start) {
        qa.setMode(start.mode)
        Object.assign(qa.p, start.pose)
      }
      if (cruising && qa.mode === 2 && qa.p.speed !== undefined) qa.p.speed = 11
      qa.stats = []
      qa.input = key === 'w' ? 'KeyW' : key
      qa.durationMs = limit.durationMs
      qa.limit = limit
      qa.keys[qa.input] = true
      qa.record = true
    },
    { key, limit, start, cruising },
  )
  await page.waitForFunction(() => !qa.record, null, { timeout: 120000 })
  await settle(6)
  // Observe the final pose after coasting, without adding idle frames to
  // the measured interval. Older comparison builds have no vehicle speed.
  if (key === 'w' || key === 'KeyS')
    await page.waitForFunction(() => !qa.p.speed || qa.mode !== 2, null, { timeout: 3000 })
  return page.evaluate(() => qa.stats)
}

// Return over the same ground. The new reverse gear runs at half speed.
async function backtrack(frames) {
  const reverse = await page.evaluate(() => qa.mode === 2 && qa.p.speed !== undefined)
  return hold('KeyS', reverse ? 2 * frames : frames)
}

async function sample(key, frames = 150) {
  // Compare the same steady-speed stretch of the bridge across revisions.
  // Separate ride trials exercise the full acceleration and coasting curve.
  return frameSample((await hold(key, frames + 20, undefined, key === 'w')).slice(20), key)
}

function frameSample(data, key) {
  const frames = data.length
  const painted = data.filter((x) => x[2] > 0)
  if (painted.length < 0.95 * frames)
    throw Error('Too few active frames in ' + key + ': ' + painted.length)
  const gpu = painted.filter((x) => x[4] > 0).map((x) => x[4])
  const delta = data
    .slice(1)
    .map(([t, , calls], i) => (calls ? Math.round((t - data[i][0]) * 10) / 10 : null))
    .filter((v) => v !== null)
  return {
    frames: data.length,
    painted: painted.length,
    p50: percent(delta, 0.5),
    p95: percent(delta, 0.95),
    p99: percent(delta, 0.99),
    over33: delta.filter((v) => v > 33.5).length,
    over50: delta.filter(v => v > 50).length,
    over100: delta.filter(v => v > 100).length,
    gpuSamples: gpu.length,
    gpu95: gpu.length ? Math.round(percent(gpu, 0.95) * 10) / 10 : null,
    cpu95:
      Math.round(
        percent(
          painted.map((x) => x[1]),
          0.95,
        ) * 10,
      ) / 10,
    draws: percent(
      painted.map((x) => x[2]),
      0.5,
    ),
    triangles: percent(
      painted.map((x) => x[3]),
      0.5,
    ),
  }
}
// Optional, separate retained-heap pass. A forced GC belongs outside
// every frame-time and transition window on this page.
async function retained() {
  if (process.env.COLLECT_GC !== '1') return
  const session = await page.context().newCDPSession(page)
  try {
    await session.send('HeapProfiler.collectGarbage')
    const { usedSize, embedderHeapUsedSize, backingStorageSize } =
      await session.send('Runtime.getHeapUsage')
    return { usedSize, embedderHeapUsedSize, backingStorageSize }
  } finally {
    await session.detach()
  }
}
async function memory() {
  return page.evaluate(() => ({
    ...qa.renderer.info.memory,
    programs: qa.renderer.info.programs.length,
    heap: performance.memory?.usedJSHeapSize,
  }))
}
async function transition(hash, indoor) {
  return page.evaluate(
    async ({ hash, indoor }) => {
      const request = (qa.arrival = { indoor, start: performance.now() })
      location.hash = hash
      do {
        await new Promise(requestAnimationFrame)
        if (performance.now() - request.start > 15000) throw Error('Scene did not draw · ' + hash)
      } while (!request.after)
      return Math.round(request.after)
    },
    { hash, indoor },
  )
}
async function roomTrials(report) {
  const browne = process.env.ROOM_TRIALS === 'browne'
  const ramo = process.env.ROOM_TRIALS === 'ramo'
  const braun = process.env.ROOM_TRIALS === 'braun'
  const cahill = process.env.ROOM_TRIALS === 'cahill'
  const [room, outside, first, second, label] = {
    basement: ['inside-043-b','building-043',[0,3.46,0,-.038],[7.85,.22,1.571,-.034],'basement'],
    fairchild: ['inside-043','building-043',[0,8.7,0,.156],[.13,-2.94,1.633,.06],'fairchild'],
    service: ['inside-043-1','building-043',[5.89,0,-1.57,-.054],[0,-5.915,0,-.123],'service'],
    stacks: ['inside-043-2','building-043',[0,3.46,0,-.038],[1.433,-8.749,1.571,-.121],'stacks'],
    cafe: ['inside-051', 'red-door', [-1.12, -3.46, -1.57, -0.11], [-1.15, 1.38, -1.93, 0.03], 'cafe'],
    cahill: ['inside-017','cahill-entry',[-4.15,-2.42,-.93,.046],[.38,-5.93,.1,.05],'cahill'],
    braun: ['inside-003', 'braun', [0.8, 18, 0.68, 0.05], [-6.19, 6.27, 2.383, 0.071], 'braun'],
    ramo: [
      'inside-ramo',
      'ramo-doors',
      [-6.18, 9.58, 0.578, -0.184],
      [4.056, 3.73, 0, -0.21],
      'ramo',
    ],
    browne: ['inside-052', 'browne-plaza', [0, -8.47, 0, -0.06], [-11.55, -6.22, -0.91], 'dining'],
    hall: ['inside-032', 'hall-pool', [-5.17, -2.2, -2.11, 0.04], [-5.17, -3.18, 0], 'hall'],
  }[process.env.ROOM_TRIALS === '1' ? 'hall' : process.env.ROOM_TRIALS]
  if (label === 'cafe') await settle(75)
  if (label === 'cafe' && await page.evaluate(() => window.interiorBuilds?.['051'])) {
    throw Error('Café was built before the direct-entry timing')
  }
  const entry = await transition(room, true)
  await settle(20)
  if (browne && !process.env.ROOT) {
    await page.waitForFunction(() => window.interiorBuilds?.['051'] === 1, null, { timeout: 4000 })
  }
  // Earlier journeys may have deliberately released a distant room.
  // Count only new builds between this visit and the nearby repeats.
  const initial = await page.evaluate(() => window.interiorBuilds)
  await pose(...first)
  await settle(6)
  const turn = await sample('ArrowRight', 204)
  const owned = await page.evaluate(() => {
    const seen = new Set()
    qa.disposed = []
    qa.rooms.current.scene.traverse(({ geometry }) => {
      if (!geometry || seen.has(geometry)) return
      const index = seen.size
      seen.add(geometry)
      qa.disposed[index] = 0
      geometry.addEventListener('dispose', () => qa.disposed[index]++)
    })
    return seen.size
  })
  await pose(...second)
  await settle()
  await page.evaluate((t) => qa.fixed(t), night)
  const nightView = await sample('ArrowRight', 164)
  await page.evaluate((t) => qa.fixed(t), day)
  await transition(outside, false)
  await settle()
  const before = await memory(),
    visits = []
  const heapBefore = await retained()
  for (let i = 0; i < 10; i++) {
    const enter = await transition(room, true)
    await settle(4)
    const exit = await transition(outside, false)
    await settle(4)
    visits.push({ enter, exit, ...(await memory()) })
  }
  if (browne) {
    await transition('inside-051', true)
    await settle(4)
    await transition(outside, false)
    await transition(room, true)
    await settle(4)
    await transition(outside, false)
    await settle(4)
  }
  const heapAfter = await retained()
  const entries = await page.evaluate(() => window.interiorBuilds)
  if (!process.env.ROOT && browne && (entries?.['051'] !== 1 || entries?.['052'] !== 1))
    throw Error('Dining room rebuilt while nearby · ' + JSON.stringify(entries))
  if (cahill && (!initial?.['017'] || entries?.['017'] !== initial['017']))
    throw Error('Cahill rebuilt while nearby · ' + JSON.stringify(entries))
  if (braun && (!initial?.['003'] || entries?.['003'] !== initial['003']))
    throw Error('Braun rebuilt while nearby · ' + JSON.stringify(entries))
  if (ramo && (!initial?.['077'] || entries?.['077'] !== initial['077']))
    throw Error('Ramo rebuilt while nearby · ' + JSON.stringify(entries))
  if (label === 'cafe' && (!initial?.['051'] || entries?.['051'] !== initial['051']))
    throw Error('Café rebuilt while nearby · ' + JSON.stringify(entries))
  const nearbyDisposals = await page.evaluate(() => qa.disposed.reduce((a, b) => a + b, 0))
  await go('bechtel-gate')
  const released = await page.evaluate(() => qa.disposed)
  const distantDisposals = released.reduce((a, b) => a + b, 0)
  if (!process.env.ROOT && (!owned || nearbyDisposals || released.some((n) => n !== 1)))
    throw Error(
      'Expected one disposal per room geometry after the jump · ' +
        JSON.stringify({ owned, nearbyDisposals, released }),
    )
  await go(outside)
  const returned = await memory()
  report[label] = {
    entries,
    entry,
    turn,
    nightView,
    before,
    visits,
    owned,
    nearbyDisposals,
    heapBefore,
    heapAfter,
    distantDisposals,
    returned,
  }
}

async function start(reload = false) {
  if (reload) await page.reload()
  else {
    // Start outside the dining district so a room visit exercises cold entry.
    const coldDining = process.env.FLOOR_TIMING || process.env.CAFE_GATE === 'jump' || process.env.BROWNE_GATE ||
      ['browne', 'cafe'].includes(process.env.ROOM_TRIALS)
    const hash = process.env.PARKING_PASS === '1' ? '#carts' :
      process.env.STARTUP_HOME === '1' ? '' :
      process.env.FLY_THROUGH === '1' || coldDining ? '#hall-pool' : '#red-door'
    await page.goto(server.resolvedUrls.local[0] + hash)
  }
  await page.waitForFunction(() => window.qa && !document.querySelector('#loading'), null, {
    timeout: 90000,
  })
  const lightweight = quality === 'low' || quality === 'performance' || (mobile && quality === 'auto')
  if (lightweight && !(await page.evaluate(() => qa.low))) {
    await page.click('#settings')
    await page.click('#quality')
    await page.keyboard.press('Escape')
  }
  if (quality !== 'auto' && (await page.evaluate(() => qa.low)) !== lightweight)
    throw Error('Wrong graphics setting')
  const selected = await page.locator('#world').getAttribute('data-quality')
  if (selected && quality !== 'auto' && selected !== quality)
    throw Error('Wrong effective level: ' + selected)
  return page.evaluate((day) => {
    qa.fixed(day)
    const resources = performance.getEntriesByType('resource')
    return {
      phases: Object.fromEntries(
        performance.getEntriesByType('mark').map((m) => [m.name, Math.round(m.startTime)]),
      ),
      ready: Math.round(performance.now()),
      scene: location.hash || 'home',
      programs: qa.programs,
      effectiveQuality: document.getElementById('world').dataset.quality,
      longTasks: window.startupTasks,
      spans: window.startupSpans,
      survey: resources.filter(r => /data\/(?:heights\.packed|relief\.bin)/.test(r.name))
        .map(r => ({ url: new URL(r.name).pathname, responseEnd: Math.round(r.responseEnd), bytes:r.transferSize })),
      lastResponse: Math.round(Math.max(...resources.map((r) => r.responseEnd))),
      bytes: resources.reduce((s, r) => s + r.transferSize, 0),
      body: resources.reduce((s, r) => s + r.decodedBodySize, 0),
    }
  }, day)
}
async function historyViews() {
  await go('throop')
  const canvas = page.locator('#history canvas')
  await page.locator('#history canvas[data-year="1957"]').waitFor()
  for (const year of [1957, 1910, 2026]) {
    await page.locator('button[data-year="' + year + '"]').click()
    for (const view of ['lawn', 'west', 'arches', 'east', 'plan']) {
      await page.locator('button[data-preset="' + view + '"]').click()
      await page
        .locator('#history canvas[data-view="' + view + '"][data-year="' + year + '"]')
        .waitFor()
      const name = 'throop-' + year + '-' + view
      cameras[name] = { year, view, viewport, zoom: await canvas.getAttribute('data-zoom') }
      await page.locator('.era-stage').screenshot({ path: dir + '/' + name + '.jpg', quality: 95 })
    }
  }
  const trials = await page.evaluate(async () => {
    const canvas = document.querySelector('#history canvas')
    const gl = canvas.getContext('webgl2')
    const count = { draw: 0, create: 0, remove: 0 }
    // Observe only the model's context. Do not include campus resources or
    // force GPU readback. A correct cycle returns to the same buffer count.
    for (const method of [
      'drawElements',
      'drawArrays',
      'drawElementsInstanced',
      'drawArraysInstanced',
      'createBuffer',
      'deleteBuffer',
    ]) {
      const original = gl[method]
      const field = method.startsWith('draw')
        ? 'draw'
        : method === 'createBuffer'
          ? 'create'
          : 'remove'
      gl[method] = function (...args) {
        count[field]++
        return original.apply(this, args)
      }
    }
    const frame = () => new Promise(requestAnimationFrame)
    const rows = []
    for (const year of [1910, 1957, 2026, 1910, 1957, 2026, 1910, 1957, 2026]) {
      await frame()
      const start = performance.now()
      const calls = count.draw
      document.querySelector('button[data-year="' + year + '"]').click()
      const switchMs = performance.now() - start
      await frame()
      await frame()
      const ms = performance.now() - start
      if (+canvas.dataset.year !== year) throw Error('Wrong period')
      rows.push({
        year,
        switchMs,
        ms,
        calls: count.draw - calls,
        buffers: count.create - count.remove,
      })
    }
    const draws = count.draw
    for (let i = 0; i < 9; i++) await frame()
    if (draws !== count.draw) throw Error('The idle model kept drawing')
    document.querySelector('dialog').close()
    await frame()
    await frame()
    return { rows, released: gl.isContextLost() }
  })
  await writeFile(dir + '/throop.json', JSON.stringify(trials, null, 2))
  if (!trials.released || trials.rows.at(-1).buffers > trials.rows[2].buffers)
    throw Error('Check model resources after a year change')
}

async function stadiumViews() {
  await page.addStyleTag({ content: '#hud {display:none !important}' })
  await page.evaluate(() => qa.photoMode(true))
  if (!mobile) {
    // The two mast heads and feet in Athletics' elevated 1000×563
    // photograph fix a near-level camera with a downward lens shift.
    await page.setViewportSize({ width: 1000, height: 563 })
    const eye = await page.evaluate(
      () => qa.ground(-175.7, 460.6) + 9.65 - qa.ground(-184.73, 449.25),
    )
    await outdoor(-184.73, 449.25, 2.519, 0.011, eye)
    await page.evaluate(() => {
      qa.cam.fov = 61
      qa.cam.setViewOffset(1000, 563, 0, 64.5, 1000, 563)
    })
    await shot('upper-deck')
    cameras['upper-deck'].offsetY = 64.5
    await page.evaluate(() => {
      qa.cam.fov = 62
      qa.cam.clearViewOffset()
    })
    await page.setViewportSize(viewport)
  }
  for (const [name, x, z, yaw, pitch, eye = 1.66, dark] of [
    ['terrace', -163.9, 448.3, 2.84, -0.35, 14.2],
    ['apron', -169, 447, 2.59, -0.285, 12.8],
    ['service', -185, 453.6, 1.17, 0.06, 1.7],
    ['pool-wing', -171.9, 448, -1.59, -1.46, 24],
    ['deck', -174.8, 429.55, Math.PI / 2, -0.47, 9.32],
    ['swim', -172, 425, 1.775, -0.09, 1.7],
    ['bleacher', -117.534, 460.89, Math.PI - 0.008, -0.1, 1.32],
    ['turn', -138, 445, Math.PI - 0.06, -0.51, 16],
    ['roof', -114, 504, 0, -1.55, 117],
    ['cage', -168.2, 497.8, -2.04, 0.09],
    ['circle', -182.15, 504.3, 1.59, -0.03],
    ['finish', -72.1, 538.3, -Math.PI / 2 - 0.008, -0.15, 1.55],
    ['jump', -96, 548.8, -1.655, -0.15],
    ['stands', -100.3, 464.2, -0.99, -0.07],
    ['south', -163.3, 545.1, 0.51, -0.01],
    ['dusk', -166.8, 452.6, 2.6, -0.11, 6.5, '2026-12-18T17:13:00-08:00'],
    ['night', -119.8, 532.1, -0.92, -0.02, 1.62, night],
    ['lanes', -128.4, 533.5, -1.9, -0.27, 1.62, night],
  ]) {
    if (dark) await page.evaluate((t) => qa.fixed(t), dark)
    await outdoor(x, z, yaw, pitch, eye)
    await shot(name)
  }
}

async function gardenViews() {
  // Exercise the actual forked and leaning trunk contacts after their
  // orientation, scale and ground elevation have all been applied.
  const paths = await page.evaluate(() => {
    const { data, ground } = qa
    const blocked = []
    let samples = 0
    for (const [path] of data.paths) {
      for (let i = 1; i < path.length; i++) {
        const [x, z] = path[i - 1],
          [u, v] = path[i]
        if (
          Math.max(x, u) < -6 ||
          Math.min(x, u) > 37 ||
          Math.max(z, v) < 60 ||
          Math.min(z, v) > 124
        )
          continue
        const n = Math.max(1, Math.ceil(Math.hypot(x - u, z - v) * 6))
        const count = i + 1 === path.length ? n + 1 : n
        for (let j = 0; j < count; j++) {
          const a = x + ((u - x) * j) / n,
            b = z + ((v - z) * j) / n
          if (a < -6 || a > 37 || b < 60 || b > 124) continue
          const base = ground(a, b)
          samples++
          if (ground.contacts.hits(a, b, 0.52, base, base + 2.1)) blocked.push([a, b])
        }
      }
    }
    return { samples, blocked }
  })
  await writeFile(dir + '/garden-paths.json', JSON.stringify(paths))
  if (paths.samples < 1000 || paths.blocked.length)
    throw Error('Check garden contacts at ' + (paths.blocked[0] ?? 'missing paths'))
  await page.evaluate(() => qa.photoMode(true))
  await page.addStyleTag({ content: '#hud {display:none !important}' })
  for (const [name, x, z, yaw, pitch, eye = 1.66] of [
    ['garden-entry', 31.4, 83.8, Math.PI, -0.05],
    ['garden-marker', 30.13, 87.47, -3, -0.16],
    ['garden-rocks', 31.62, 89.34, -1.59, -0.058, 1.45],
    ['garden-fork', 28.43, 104.22, -1.36, -0.05],
    ['garden-path', 30.4, 109, -2.96, 0.03],
    ['garden-clock', 23, 118, -3.112, 0.62],
    ['garden-corner', 29, 120.1, -2.43, 0.46],
    ['garden-bend', 16.01, 102.71, -1.86, -0.17],
    ['garden-pond', 7.88, 102, 0, -0.51, 1.1],
    ['garden-bridge', 23, 95, -1.32, -0.56, 8],
    ['garden-site', 27.3, 92.25, -Math.PI / 2, -1.46, 88],
    ['garden-arches', -112.76, 4, Math.PI, 0.27, 1.9],
    ['garden-portal', -112.76, 6.48, Math.PI, 0.43, 1.9],
    ['garden-relief', -112.76, 10, Math.PI, 0.11, 10.6],
  ]) {
    await outdoor(x, z, yaw, pitch, eye)
    await shot(name)
  }
}

async function landingViews() {
  await page.evaluate(() => qa.photoMode(true))
  await page.addStyleTag({ content: '#hud {display:none !important}' })
  for (const [name, x, z, yaw, pitch, eye = 1.66] of [
    ['hall-sw', -85.25, 105, 0, -0.025],
    ['hall-west', -117, 92.25, Math.PI / 2, 0.087],
    ['hall-wing', -121.5, 92.25, Math.PI / 2, 0.456],
    ['hall-east', -14.6, 91.8, -Math.PI / 2, 0.34],
    ['hall-above', -108, 110, 1.1, -0.48, 61],
    ['hall-nw', -85.25, 79.5, Math.PI, -0.025],
    ['hall-return', -84.25, 101.25, 0.12, -0.19],
    ['baxter-west', 1, -95, 1.57, -0.06],
    ['fairchild-east', 58, 39.27, -1.57, 0.01],
    ['watson-south', 76.6, -141, 0, -0.05],
    ['broad-cafe', -136, -238.6, 2.84, -0.1],
    ['bridge-north', -100.25, 122, Math.PI, -0.02],
    ['bridge-west', -67, 148.75, 1.57, -0.03],
    ['keck-west', -127, -247.5, 1.57, 0],
    ['resnick-north', -182.25, -118, Math.PI, -0.04],
    ['parsons-east', -45, 36.25, -1.57, 0.03],
    ['annenberg-north', 143.33, -248, Math.PI, -0.01],
  ]) {
    await outdoor(x, z, yaw, pitch, eye)
    await shot(name)
  }
  await page.setViewportSize({ width: 720, height: 1080 })
  await outdoor(-118, 92.25, Math.PI / 2, 0.48, 1.66)
  await page.evaluate(() => {
    qa.cam.fov = 74
    qa.cam.updateProjectionMatrix()
  })
  await shot('hall-portrait')
  await page.evaluate(() => {
    qa.cam.fov = 62
    qa.cam.updateProjectionMatrix()
  })
  await page.setViewportSize(viewport)
  await page.evaluate((t) => qa.fixed(t), night)
  await outdoor(-117, 92.25, Math.PI / 2, 0.087, 1.66)
  await shot('hall-dusk')
}

async function telescopeViews() {
  const { makeAtlas, locate } = await import('../src/observatory/atlas.js')
  const { default: stars } = await import('../public/data/stars.json', { with: { type: 'json' } })
  const atlas = makeAtlas(stars)
  await go('stargazing')
  await page.click('#time')
  const telescope = (await page.locator('#telescope').count()) > 0
  await page.click('#close')
  for (const [view, target, hour, action] of [
    ['local-moon', 'Moon', 0],
    ['north-moon', 'Moon', 0, 'north'],
    ['saturn', 'Saturn', 0],
    ['jupiter', 'Jupiter', 3, 'north'],
    ['jovian-moons', 'Jupiter', 4, 'moons'],
    ['mars', 'Mars', 3],
    ['sirius', 2491, 0, 'finder'],
  ]) {
    const time = Date.parse(night) + 3600000 * hour
    const { yaw, pitch } = locate(atlas.sky(time).get(target).dir)
    await page.evaluate(t => qa.fixed(t), new Date(time).toISOString())
    await outdoor(-22, 12, yaw, pitch, 56)
    await settle()
    // Older builds can only show the target in its normal outdoor field.
    if (telescope) {
      await page.click('#time')
      await page.click('#telescope')
      await page.fill('#objectName', String(target))
      await page.press('#objectName', 'Enter')
      if (action === 'north') await page.click('#scopeNorth')
      if (action === 'finder') await page.click('#fieldWide')
      if (action === 'moons') for (let i = 0; i < 4; i++) await page.click('#lensOut')
      await page.waitForSelector(`#eyepiece[data-state="ready"][data-target="${target}"]`)
    }
    await shot(view)
    cameras[view].target = target
    if (telescope) {
      cameras[view].eyepiece = await page.locator('#fieldWidth').innerText()
      await page.click('#close')
    }
  }
}

async function patioViews() {
  await go('inside-051')
  await page.waitForSelector('body.room-view')
  await page.addStyleTag({ content: '#hud {display:none !important}' })
  await page.evaluate(() => {
    qa.photoMode(true)
    qa.weatherAt = 14850
  })
  const day = '2026-12-18T14:05:00-08:00'
  const rows = {}
  for (const [name, x, z, yaw, pitch, time = day, preset = 'fair'] of [
    ['trees', -1.15, 1.38, -1.93, 0.03],
    ['shade', -1.12, -3.46, -1.57, -0.11],
    ['porch', -0.3, 3.84, -2.91, -0.06],
    ['lane', -2.1, -9.5, -1.38, -0.08],
    ['south', -0.5, -18.28, -0.33, -0.09],
    ['wet', -1.12, -3.46, -1.57, -0.11, day, 'rain'],
    ['evening', -1.15, 1.38, -1.93, 0.03, night],
    ['lamps', -0.3, 3.84, -2.91, -0.06, night, 'rain'],
  ]) {
    await page.evaluate(
      ([time, preset]) => {
        Object.assign(qa.skyOptions, { climate: preset, clear: false, wind: 3.5 })
        qa.fixed(time)
      },
      [time, preset],
    )
    await pose(x, z, yaw, pitch)
    await shot(name)
    rows[name] = await page.evaluate(() => qa.last)
  }
  const costs = await page.evaluate(() => {
    const meshes = []
    qa.rooms.current.scene.traverse((o) => {
      if (!o.isMesh) return
      const count = o.isInstancedMesh ? o.count : 1
      const triangles =
        Math.min(
          o.geometry.drawRange.count,
          o.geometry.index?.count ?? o.geometry.attributes.position.count,
        ) / 3
      meshes.push({
        name: o.name,
        layer: o.layers.mask,
        count,
        triangles,
        total: count * triangles,
      })
    })
    return { meshes: meshes.sort((a, b) => b.total - a.total) }
  })
  await writeFile(dir + '/batches.json', JSON.stringify(costs, null, 2))
  await writeFile(dir + '/patio.json', JSON.stringify(rows, null, 2))
}

async function climateViews() {
  await page.addStyleTag({ content: '#hud {display:none !important}' })
  await page.evaluate(() => { qa.photoMode(true); qa.weatherAt = 14850 })
  const afternoon = '2026-12-18T14:05:00-08:00'
  const sunset = '2026-12-18T16:47:00-08:00'
  const late = '2026-12-19T23:38:29-08:00'
  const olive = [124,90.7,-1.57,-.13,1.65]
  const pool = [-72,-166,-1.55,-.1,1.77]
  const sky = [-76,98,0,-.12,44]
  for (const [name,at,time,preset,motion] of [
    ['leaves',olive,afternoon,'fair'],
    ['marine',pool,'2026-06-18T08:00:00-07:00','marine'],
    ['horizon',sky,afternoon,'marine'],
    ['drizzle',olive,afternoon,'rain'],
    ['drizzle-next',olive,afternoon,'rain',15009],
    ['after',[-11,103,-1.27,-.14,1.72],sunset,'after'],
    ['road',[169,-107,Math.PI,-.19,1.7],afternoon,'after'],
    ['rain-night',[142,26,-1.6,-.13,1.7],night,'rain'],
    ['night-hills',[-76,98,0,.36,44],late,'fair'],
    ['storm-hills',sky,late,'rain'],
    ['clear-sky',[-22,12,0,.55,19],night,'clear'],
    ['sky-overcast',[-22,12,0,.55,19],night,'marine'],
    ['sky-summer',[-22,12,0,-.21,120],'2026-06-21T13:30:00-07:00','fair'],
    ['sky-winter',[-22,12,0,-.21,120],'2026-12-21T13:30:00-08:00','fair']
  ]) {
    await page.evaluate(([time,preset,motion]) => {
      Object.assign(qa.skyOptions,{climate:preset,clear:preset==='clear',wind:3.5})
      qa.weatherAt=motion
      qa.fixed(time)
    },[time,preset,motion??14850])
    await outdoor(...at)
    await page.evaluate(()=>{qa.cam.fov=62;qa.cam.updateProjectionMatrix()})
    await shot(name)
  }
  await go('inside-051')
  await page.waitForSelector('body.room-view')
  await page.evaluate(t => {
    Object.assign(qa.skyOptions,{climate:'rain',clear:false})
    qa.fixed(t)
  }, afternoon)
  await pose(-1.12,-3.46,-1.57,-.11)
  await shot('wet-patio')
}
async function horizonViews() {
  await page.addStyleTag({ content: '#hud {display:none !important}' })
  const rows = {}
  for (const [name, x, z, yaw, pitch, altitude] of [
    ['foothills', -76, 98, 0, -0.12, 44],
    ['north-high', 3, 119, 0, -0.22, 190],
    ['west-high', -150, 246, -1.42, -0.23, 167],
    ['east', 232, 62, 1.8, -0.15, 63],
    ['south', 84, 324, 3.1, -0.19, 117],
    ['evening', 3, 119, 0, -0.22, 190],
  ]) {
    if (name === 'evening') await page.evaluate((t) => qa.fixed(t), night)
    await outdoor(x, z, yaw, pitch, altitude)
    // A slow historical build can start with an inverted lens. Lock both
    // sides of the comparison to the same settled field of view.
    const fov = fieldOfView(1, viewport.width / viewport.height)
    await page.evaluate((v) => {
      qa.cam.fov = v
      qa.cam.updateProjectionMatrix()
    }, fov)
    await shot(name)
    if (Math.abs(cameras[name].verticalFov - fov) > 0.001)
      throw Error('Unsettled horizon camera ' + name)
    rows[name] = await page.evaluate(() => qa.last)
  }
  await writeFile(dir + '/horizon.json', JSON.stringify(rows, null, 2))
}

// Lane four is clear across the whole straight. Pin the same 20 m of
// ground for walking and sprinting, including 20 frames of warm-up.
async function strideTrials(report) {
  const x = -164.91115, z = 539.00896, yaw = Math.PI / 2 - .008
  report.strides = {}
  for (const [name, frames, sprint] of [['walk', 240, false], ['sprint', 120, true]]) {
    await page.evaluate(({x, z, yaw}) => {
      qa.setMode(0)
      Object.assign(qa.p, {x, z, yaw, pitch: -.05})
    }, {x, z, yaw})
    await settle(30)
    if (!sprint) await shot('start')
    if (sprint) await page.keyboard.down('Shift')
    const s = await sample('w', frames - 20)
    if (sprint) await page.keyboard.up('Shift')
    const end = await page.evaluate(() => [qa.p.x, qa.p.z])
    if (Math.abs(Math.hypot(end[0] - x, end[1] - z) - 20) > .04)
      throw Error(name + ' diverged from lane four at ' + end)
    report.strides[name] = { ...s, end }
    if (sprint) await shot('stride')
  }
  // Record the moving feet in a separate pass without polluting timers.
  await page.keyboard.down('Shift')
  await motionStrip('sprint', 'w', 30)
  await page.keyboard.up('Shift')
  // Look back down the straight from beyond the finish as in the
  // August 2018 reopening photo. The photographer's exact lens is unknown.
  await outdoor(-72.1, 538.3, -Math.PI / 2 - .008, -.15, 1.55)
  await page.evaluate(() => qa.photoMode(true))
  await shot('finish')
  await outdoor(-138, 445, Math.PI-.06, -.51, 16)
  await shot('turn')
  await page.evaluate(() => qa.photoMode(false))
}
async function parkingPass() {
  await settle(70)
  // Start inside the actual click dispatch, before the simulator starts
  // the motor. Stop counting new programs on the first submitted frame.
  const button = page.locator('#interact')
  await button.evaluate((control) => {
    control.addEventListener(
      'click',
      () => {
        qa.board = qa.arrival = {
          start: performance.now(),
          indoor: false,
          before: qa.renderer.info.programs.length,
        }
        qa.stats = []
        qa.limit = 32
        qa.input = 'KeyW'
        qa.keys.KeyW = true
        qa.record = true
      },
      { capture: true, once: true },
    )
    control.addEventListener(
      'click',
      () => {
        qa.board.handler = performance.now() - qa.board.start
      },
      { once: true },
    )
  })
  await button.click()
  await page.waitForFunction(() => qa.board?.after && !qa.record)
  await settle(6)
  const { boarding, click } = await page.evaluate(() => {
    if (!qa.fleet.active) throw Error('No cart at the boarding point')
    return { boarding: qa.stats, click: qa.board }
  })
  // Fly north along the same aisle, then pan across both rows of cars.
  await outdoor(285.5, -71, 0, -0.12, 2)
  await settle(45)
  const pass = await hold('w', 150)
  await outdoor(285.5, -105, 0.82, -0.13, 1.64)
  await settle(30)
  const turn = await hold('ArrowRight', 200)
  await writeFile(dir + '/parking-motion.json', JSON.stringify({ boarding, pass, turn }))
  return {
    boarding: {
      programs: click.programs - click.before,
      handler: click.handler,
      clickToRender: click.after,
      cpu: boarding[0][1],
      next: boarding[1][0] - boarding[0][0],
      gpu: boarding[0][4] ?? null,
    },
    pass: frameSample(pass, 'north aisle'),
    turn: frameSample(turn, 'parked cars'),
  }
}

async function flyThrough() {
  await outdoor(126, 264, 0, -0.49, 62)
  await settle(30)
  await page.keyboard.down('Shift')
  const path = await hold('w', 710)
  await page.keyboard.up('Shift')
  const turn = await hold('ArrowRight', 210)
  await writeFile(dir + '/flight.json', JSON.stringify({ path, turn }))
  await outdoor(126, 133, 0, -0.48, 62)
  await settle()
  await shot('flight')
  await profile(false)
  await outdoor(138, 37, -1.57, -0.06, 4)
  await settle()
  await shot('windows')
}

async function bench(report) {
  report.warm = await start(true)
  const gl = await page.evaluate(() => {
    const gl = qa.renderer.getContext(),
      debug = gl.getExtension('WEBGL_debug_renderer_info')
    return {
      gpu: debug && gl.getParameter(debug.UNMASKED_RENDERER_WEBGL),
      gpuTimer: !!gl.getExtension('EXT_disjoint_timer_query_webgl2'),
      size: [gl.drawingBufferWidth, gl.drawingBufferHeight],
    }
  })
  Object.assign(report, gl)
  if (process.env.STARTUP_ONLY === '1') return
  await go('bike')
  report.bike = await sample('w', 110)
  // View links evolve along with the model. Pin the actual camera instead.
  await outdoor(141.58,21.67,1.19,.041,2.05)
  await settle()
  report.turn = await sample('ArrowRight')
  await outdoor(80, 172, -0.4, -0.45, 60)
  await page.keyboard.down('Shift')
  report.flight = await sample('w')
  await page.keyboard.up('Shift')
  await go('inside-051')
  report.indoor = await sample('ArrowRight')
  await page.keyboard.press('Escape')
  await settle()
  report.before = await memory()
  report.heapBefore = await retained()
  report.transitions = []
  report.entryMs = []
  report.exitMs = []
  const timeKey = async (key, indoor) => {
    await page.evaluate(indoor => {
      qa.transition = qa.arrival = { indoor, start: performance.now() }
    }, indoor)
    await page.keyboard.press(key)
    await page.waitForFunction(() => qa.transition.after !== undefined)
    return page.evaluate(() => Math.round(qa.transition.after))
  }
  for (let i = 0; i < 10; i++) {
    report.entryMs.push(await timeKey('e', true))
    await page.waitForSelector('body.room-view')
    await settle(2)
    report.exitMs.push(await timeKey('Escape', false))
    await settle(3)
    report.transitions.push(await memory())
  }
  report.heapAfter = await retained()
  await go('stargazing')
  await page.evaluate((t) => qa.fixed(t), night)
  report.night = await sample('ArrowRight')
}
// Isolate individual costs on the same hardware and in one browser. Use a
// separate run for timing and instrumentation to avoid skewing measurements.
async function windowTrials(report) {
  await go('inside-051')
  await page.waitForSelector('body.room-view')
  report.windows = []
  const initial = await page.evaluate(() => [
    qa.renderer.domElement.dataset.quality,
    qa.scene.userData.graphics,
  ])
  try {
    for (const level of ['balanced', 'high', 'maximum', 'maximum', 'high', 'balanced']) {
      await page.evaluate((level) => {
        qa.renderer.domElement.dataset.quality = qa.scene.userData.graphics = level
      }, level)
      if (process.env.WINDOW_TRIALS === 'counts') {
        const views = []
        for (const yaw of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
          await pose(0.04, -1.476, yaw, 0.01)
          await settle(3)
          views.push(await page.evaluate(() => qa.last))
        }
        report.windows.push({ level, views })
        continue
      }
      await pose(0.04, -1.476, -1.76, 0.01)
      await settle(12)
      const turn = await sample('ArrowRight', 140)
      await pose(0.04, 3.57, 0, -0.08)
      await settle(9)
      const aisle = await sample('w', 146)
      report.windows.push({ level, turn, aisle })
    }
  } finally {
    await page.evaluate(([quality, graphics]) => {
      qa.renderer.domElement.dataset.quality = quality
      qa.scene.userData.graphics = graphics
    }, initial)
  }
}

// Toggle only the close-range pond reflections. Count actual renders on
// the same frames as the movement statistics, including when using Low.
async function lilyTrials(report) {
  report.ponds = []
  await page.evaluate(() => qa.photoMode(true))
  for (const enabled of process.env.LILY_TRIALS === 'once' ? [true] : [false, true, true, false]) {
    const mirrors = await page.evaluate((enabled) => {
      qa.scene.userData.qaMirror = enabled
      qa.profiles = new Set()
      qa.views = 0
      return qa.scene.children.filter((m) => m.material?.uniforms?.pads).length
    }, enabled)
    await outdoor(18.66, -30.79, -2.14, -0.242, 1.672)
    await settle(32)
    const turn = await sample('ArrowLeft', 57)
    const mirrorStats = () => page.evaluate(() => ({ views: qa.views, levels: [...qa.profiles] }))
    Object.assign(turn, await mirrorStats())
    await page.evaluate(() => {
      qa.views = 0
      qa.profiles.clear()
      qa.setMode(0)
      Object.assign(qa.p, { x: 19.71, z: -31.885, yaw: -1.749, pitch: -0.19 })
    })
    await settle(15)
    const walk = await sample('w', 96)
    Object.assign(walk, await mirrorStats())
    for (const pass of [turn, walk]) {
      const active = (level) => enabled && mirrors > 0 && ['high', 'maximum'].includes(level)
      if (pass.views ? !pass.levels.some(active) : pass.levels.every(active))
        throw Error('Unexpected lily reflection count: ' + JSON.stringify(pass))
    }
    const end = await page.evaluate(() => [qa.p.x, qa.p.z])
    if (Math.abs(end[0] - 10.196) > 0.1 || Math.abs(end[1] + 30.171) > 0.1)
      throw Error('Walking path stopped at ' + end)
    report.ponds.push({ enabled, mirrors, turn, walk, end, memory: await memory() })
  }
  await page.evaluate(() => {
    delete qa.scene.userData.qaMirror
    delete qa.profiles
    delete qa.views
  })
}

// Toggle only the overlapping foliage sprays, keeping the same walk and
// opaque hedge body. Use two passes in each direction to limit order bias.
async function leafTrials(report) {
  report.foliage = []
  await page.evaluate(() => {
    qa.leafMasks = qa.scene.children
      .filter((m) => m.name === 'Hedge foliage')
      .map((m) => [m, m.layers.mask])
  })
  try {
    for (const enabled of [false, true, true, false]) {
      const instances = await page.evaluate((on) => {
        let count = 0
        for (const [m, mask] of qa.leafMasks) {
          m.layers.mask = on ? mask : 0
          count += m.instanceMatrix.count
        }
        return count
      }, enabled)
      if (!instances) throw Error('No hedge instances to compare')
      await outdoor(150.18, -17.11, 1.16, 0.004, 1.68)
      await settle(28)
      const north = await sample('ArrowRight', 68)
      await outdoor(143.35, 21.1, 1.346, 0.097, 1.71)
      await settle()
      if (report.foliage.length < 2) await shot(enabled ? 'leaf' : 'base')
      const west = await sample('ArrowLeft', 73)
      report.foliage.push({ enabled, instances, north, west })
    }
  } finally {
    await page.evaluate(() => {
      for (const [m, mask] of qa.leafMasks) m.layers.mask = mask
      delete qa.leafMasks
    })
  }
}

// Keep captures outside the timing loop. Use the very same view before
// and after a sustained turn, including on an older archived checkout.
async function resolutionTrials(report) {
  async function views(suffix) {
    await go('inside-051')
    await pose(-1.12, -3.46, -1.57, -0.11)
    await shot('patio-' + suffix)
    await go('red-door')
    await shot('portal-' + suffix)
    await outdoor(27, 120, -2.68, -0.45, 27)
    await shot('flight-' + suffix)
  }
  await page.evaluate(() => {
    qa.weatherAt = 14850
    document.querySelector('#hud').style.display = 'none'
  })
  await views('start')
  await settle(84)
  await page.evaluate(() => {
    qa.sizes = []
  })
  // The controller responds to elapsed time, including on 30 and 120 Hz screens.
  const motion = await hold('ArrowRight', { durationMs: 52500 })
  const sizes = await page.evaluate(() => {
    const sizes = qa.sizes
    delete qa.sizes
    return sizes
  })
  const stages = sizes.map((step, i) => {
    const segment = motion.slice(step.frame, sizes[i + 1]?.frame)
    const at = Math.round(segment[0][0] - motion[0][0])
    const cost = segment.length >= 12 ? frameSample(segment, 'resolution') : null
    return { ...step, at, cost }
  })
  report.resolution = { ...frameSample(motion, 'resolution'), stages }
  await views('finish')
}

async function trials(report) {
  const results = {}
  for (const variant of [
    'high',
    'resolution',
    'post',
    'shadows',
    'reflections',
    'balanced',
    'low',
    'maximum',
    'high-repeat',
  ]) {
    await page.evaluate((variant) => {
      const graphics = document.querySelector('#settings')
      graphics.click()
      const choice = document.querySelector('#quality')
      choice.value = ['balanced', 'low', 'maximum'].includes(variant) ? variant : 'high'
      choice.dispatchEvent(new Event('change'))
      document.querySelector('#close').click()
      if (variant === 'resolution') qa.renderer.setPixelRatio(0.83)
      qa.raw = variant === 'post'
      if (variant === 'shadows') qa.renderer.shadowMap.enabled = false
      qa.scene.userData.qaMirror = !['low', 'reflections'].includes(variant)
    }, variant)
    await go('bike')
    const bike = await sample('w', 100)
    await outdoor(80, 172, -0.4, -0.45, 60)
    await page.keyboard.down('Shift')
    const flight = await sample('w', 100)
    await page.keyboard.up('Shift')
    await shot(variant)
    await go('hall-pool')
    const pool = await sample('ArrowRight', 48)
    await shot(variant + '-pool')
    results[variant] = { bike, flight, pool }
    console.log(variant, JSON.stringify(results[variant]))
    await writeFile(dir + '/trials.json', JSON.stringify(results, null, 2))
    await go('browne-plaza')
  }
  report.trials = results
}
// Include the actual rendered contacts. The unit-test terrain fixture only
// contains permanent obstructions. Keep parked carts out of the static count.
async function audit() {
  const paths = await page.evaluate(() => {
    const { data, buildingAt, wet, obstruction, ground, canRide, ride } = qa
    const block = (x, z, wheel) =>
      obstruction(buildingAt, wet, ground, x, z, undefined, !wheel, wheel)
    const hits = [],
      slopes = [],
      passes = [],
      stretches = []
    const round = (x) => Number(x.toFixed(2))
    for (const [id, [line]] of data.paths.entries()) {
      let run,
        passage,
        grade = 0,
        steepest
      for (let i = 1; i < line.length; i++) {
        const [x, z] = line[i - 1],
          [X, Z] = line[i],
          dx = X - x,
          dz = Z - z
        const length = Math.hypot(dx, dz),
          n = Math.ceil(length * 4)
        for (let j = 0; j < n; j++) {
          const t = (j + 0.5) / n,
            a = x + dx * t,
            b = z + dz * t
          if (Math.abs(a) > 495 || b > 561 || b < -575) {
            run = passage = null
            continue
          }
          const bottom = ground(a, b),
            top = bottom + 2.1,
            yaw = Math.atan2(dx, -dz)
          const slope = Math.abs(
            ground(a + (0.5 * dx) / length, b + (0.5 * dz) / length) -
              ground(a - (0.5 * dx) / length, b - (0.5 * dz) / length),
          )
          if (slope > grade) {
            grade = slope
            steepest = { id, grade: round(grade), x: round(a), z: round(b) }
          }
          // Sample both wheels too. Record these failures independently so
          // the earlier rider-centre survey can still be reproduced.
          const fits = canRide(a, b, yaw, ground, block)
          const hit = !fits && block(a, b)
          if (!fits) {
            const reason = hit
              ? 'rider'
              : canRide(a, b, yaw, ground, () => false)
                ? 'wheel'
                : 'grade'
            if (!passage || passage.reason !== reason) {
              passage = { id, reason, x: round(a), z: round(b), length: 0 }
              stretches.push(passage)
            }
            passage.length += length / n
          } else passage = null
          if (!hit) {
            run = null
            continue
          }
          const cause = ground.contacts?.hits(a, b, 0.52, bottom, top)
            ? 'contact'
            : ground.solids?.hits(a, b, 0.52, bottom, top)
              ? 'solid'
              : hit?.code || 'other'
          if (!run || run.cause !== cause) {
            run = { id, cause, x: round(a), z: round(b), length: 0, bypass: [true, true] }
            const contact =
              cause === 'contact' ? ground.contacts : cause === 'solid' ? ground.solids : null
            if (contact?.hits.last) {
              const { x, z, radius, w, d, bottom, top, meta } = contact.hits.last
              run.obstacle = { x, z, radius, w, d, bottom, top, seat: !!meta }
            }
            hits.push(run)
            passes.push({ a, b, yaw, run })
          }
          run.length += length / n
          run.end = [a, b]
          for (const [k, side] of [-0.9, 0.9].entries()) {
            run.bypass[k] &&= canRide(
              a + (side * dz) / length,
              b - (side * dx) / length,
              yaw,
              ground,
              block,
            )
          }
        }
      }
      if (grade > 0.1) slopes.push(steepest)
    }
    // Test straight approach chords 1.2 m beyond each contact. These are
    // diagnostics for an artist, not a guarantee of a turn at a junction.
    for (const { a, b, yaw, run } of passes) {
      const dx = run.end[0] - a,
        dz = run.end[1] - b
      run.end = run.end.map(round)
      const d = Math.hypot(dx, dz)
      const heading = d < 0.05 ? yaw : Math.atan2(dx, -dz)
      const u = Math.sin(heading),
        v = -Math.cos(heading)
      // Right normal uses (dz, -dx) as in the per-sample bypass probe.
      run.offsets = [0, -0.9, 0.9, -1.5, 1.5]
      run.walking = run.offsets.map((offset) =>
        [1, -1].map((sign) => {
          const n = Math.ceil((d + 2.4) / 0.12)
          let last
          for (let j = 0; j <= n; j++) {
            const s = -1.2 + ((sign === 1 ? j : n - j) * (d + 2.4)) / n
            const x = a + s * u + offset * v,
              z = b + s * v - offset * u
            const y = ground(x, z)
            if (
              obstruction(buildingAt, wet, ground, x, z, undefined, false) ||
              (last !== undefined && !qa.passableStep(last, y))
            )
              return false
            last = y
          }
          return true
        }),
      )
      run.crossings = run.offsets.map((offset) =>
        [1, -1].map((sign) => {
          const start = sign === 1 ? -1.2 : d + 1.2
          const p = {
            x: a + start * u + offset * v,
            z: b + start * v - offset * u,
            yaw: heading + (sign === 1 ? 0 : Math.PI),
          }
          if (!canRide(p.x, p.z, p.yaw, ground, block)) return false
          const { x, z } = p
          ride(p, 0, d + 2.4, ground, block)
          return Math.hypot(p.x - x, p.z - z) > d + 2.39
        }),
      )
      run.length = round(run.length)
    }
    for (const segment of stretches) segment.length = round(segment.length)
    return {
      count: data.paths.length,
      blocked: new Set(hits.map((r) => r.id)).size,
      hits,
      stretches,
      slopes: slopes.sort((a, b) => b.grade - a.grade),
    }
  })
  await writeFile(dir + '/paths.json', JSON.stringify(paths, null, 2))
}

async function profile(bike = true) {
  if (bike) await go('bike')
  const result = await page.evaluate(async () => {
    const { renderer, scene } = qa,
      rows = {}
    const draw = renderer.renderBufferDirect
    renderer.renderBufferDirect = function (camera, s, g, m, obj, group) {
      const attributes = g.attributes
      const count = Math.min((g.index || attributes.position).count, g.drawRange.count)
      const kind = obj.isInstancedMesh
        ? 'instances'
        : obj.userData.staticTile
          ? 'terrain/decor'
          : obj.userData.range
            ? 'district'
            : g.type
      const id = kind + ' ' + m.type + ' ' + Object.keys(attributes).join(',')
      const item = (rows[id] ??= { calls: 0, triangles: 0 })
      item.calls++
      item.triangles += Math.floor(((obj.isInstancedMesh ? obj.count : 1) * count) / 3)
      return draw.call(this, camera, s, g, m, obj, group)
    }
    qa.p.yaw += 0.08
    await new Promise(requestAnimationFrame)
    renderer.renderBufferDirect = draw
    const buffers = new Map()
    scene.traverse((o) => {
      if (!o.geometry) return
      for (const a of [
        ...Object.values(o.geometry.attributes),
        o.geometry.index,
        o.instanceMatrix,
        o.instanceColor,
      ]) {
        if (a?.array) buffers.set(a.array.buffer, a.array.byteLength)
      }
    })
    return {
      rows: Object.entries(rows).sort((a, b) => b[1].triangles - a[1].triangles),
      scope:
        'Backing buffers of attached scene geometry, excluding inactive LODs, textures, render targets and driver allocations',
      used: [...buffers.values()].reduce((a, b) => a + b, 0),
      reserved: [...buffers.keys()].reduce((sum, b) => sum + b.byteLength, 0),
    }
  })
  await writeFile(dir + '/geometry.json', JSON.stringify(result, null, 2))
}

try {
  if (cpuRate !== 1) {
    // Slow the renderer process only. The host GPU, memory and network
    // are unchanged, including when using a mobile viewport.
    const session = await page.context().newCDPSession(page)
    await session.send('Emulation.setCPUThrottlingRate', { rate: cpuRate })
  }
  const report = {
    viewport,
    device: mobile ? 'Pixel 7 emulation' : 'desktop',
    cpuRate,
    quality,
    day,
    climate,
    nightTime: night,
    browser: browser.version(),
    cold: await start(),
    errors,
  }
  if (process.env.ROUTE_TRIALS === '1') {
    const { routeTrials } = await import('./route-trials.mjs')
    await routeTrials(page,dir)
  }
  if (process.env.BAKE_TREES === '1') {
    const sites = await page.evaluate(() => Array.from(window.treeSites))
    await writeFile(dir + '/treeSites.bin', new Uint8Array(sites))
  }
  if (process.env.BAKE_WAYS === '1') {
    const { bakeWays } = await import('./bake-ways.mjs')
    await bakeWays(page, dir)
  }
  report.captured = { flight: process.env.FLY_THROUGH === '1', geometry: false }
  if (report.captured.flight) {
    await flyThrough()
    report.captured.geometry = true
  }
  if (process.env.GYM_WALK === '1') report.gymWalk = await gymWalk()
  if (process.env.PARKING_PASS === '1') report.parking = await parkingPass()
  if (process.env.FLOOR_TIMING) report.floors = await floorTiming()
  if (process.env.CAFE_GATE || process.env.BROWNE_GATE) report.gate = await diningGate()
  if (process.env.CAHILL_GATE === '1') report.gate=await cahillGate()
  if (process.env.CAHILL_WALK === '1') report.cahillWalk = await cahillWalk()
  if (process.env.GYM_PLAZA === '1') report.gymPlaza = await gymPlazaWalk()
  if (process.env.VEHICLE_TRIALS === '1') {
    const { groundControls } = await import('./vehicle-trials.mjs')
    report.controls = await groundControls({ go, page, dir })
  }
  if (process.env.RIDES === '1') report.institute=await instituteRides()
  if (process.env.MALL_FLIGHT === '1') report.mallFlight = await mallFlight()
  if (process.env.AUDITORIUM_WALK === '1') report.auditorium = await auditoriumWalk()
  if (process.env.OLIVE_RIDES === '1') report.oliveRides = await oliveRides()
  if (process.env.NORTH_PORCH_RIDES === '1') report.northPorch = await northPorchRides()
  if (process.env.OLIVE_FRONT_RIDES === '1') report.oliveFrontRides = await oliveFrontRides()
  if (process.env.RAMO_RIDES === '1') report.ramoRides = await ramoRides()
  if (process.env.POND_RIDES === '1') report.pondRides = await pondRides()
  if (process.env.FAIRCHILD_VISITS === '1') {
    const { fairchildVisits } = await import('./fairchild-views.mjs')
    report.libraryVisits = await fairchildVisits({ page, go, settle })
  }
  if (process.env.SERVICE_MOTION === '1') await serviceMotion()
  if (process.env.WORKSHOP_RIDES === '1')report.shops=await workshopRides()
  if (process.env.SERVICE_RIDES === '1') report.serviceRides = await serviceRides()
  if (process.env.MALL_RIDES === '1') report.mallRides = await mallRides()
  if (process.env.STRIDE_TRIALS) {
    await strideTrials(report)
  } else if (process.env.LILY_TRIALS) {
    await lilyTrials(report)
  } else if (process.env.LEAF_TRIALS === '1') {
    await leafTrials(report)
  } else if (['1', 'library', 'diners', 'carpet', 'walkers'].includes(process.env.PANE_TRIALS)) {
    if (process.env.PANE_TRIALS === 'walkers') {
      const { compareWalkers } = await import('./walker-views.mjs')
      const dark = process.env.DARK === '1'
      report.walkers = await compareWalkers({ page, settle, outdoor, mobile, when: dark ? night : day, night: dark })
    }
    const { compareWindows } = await import('./window-views.mjs')
    report.panes = await compareWindows({ page, go, settle, mobile, when: process.env.DARK === '1' ? night : day })
  } else if (process.env.ROOM_TRIALS) {
    await roomTrials(report)
  } else if (process.env.WINDOW_TRIALS) {
    await windowTrials(report)
  } else if (process.env.AUDIT === '1') {
    await audit()
  } else if (process.env.PROFILE === '1') {
    await profile()
    report.captured.geometry = true
  } else if (process.env.RESOLUTION_TRIALS === '1') {
    await resolutionTrials(report)
  } else if (process.env.TRIALS === '1') {
    await profile()
    report.captured.geometry = true
    await go('browne-plaza')
    await trials(report)
  } else if (process.env.SOAK === '1') {
    const startTime = performance.now()
    report.rounds = []
    do {
      const round = {}
      await bench(round)
      report.rounds.push(round)
      await writeFile(dir + '/rounds.json', JSON.stringify(report.rounds))
    } while (performance.now() - startTime < 300000)
  } else if (process.env.VISUAL_ONLY !== '1') await bench(report)
  console.log(JSON.stringify(report))
  await writeFile(dir + '/metrics.json', JSON.stringify(report, null, 2))
  if (process.env.TIMING_ONLY !== '1' && process.env.STARTUP_ONLY !== '1' && process.env.TRIALS !== '1') {
    await go('red-door')
    await page.evaluate(([t,preset]) => {
      Object.assign(qa.skyOptions, {
        dark: false, clear: preset === 'clear', names: false, lines: false,
        climate: preset === 'clear' ? 'fair' : preset,
      })
      qa.fixed(t)
    }, [day, climate])
    if (process.env.SCENES === 'directions') {
      const { tripViews } = await import('./route-trials.mjs')
      await tripViews(page,dir)
    }
    else if (process.env.SCENES === 'throop') await historyViews()
    else if (process.env.SCENES === 'stadium') await stadiumViews()
    else if (process.env.SCENES === 'garden') await gardenViews()
    else if (process.env.SCENES === 'landings') await landingViews()
    else if (process.env.SCENES === 'public-rooms') await publicRooms()
    else if (process.env.SCENES === 'library') {
      const { libraryApproaches } = await import('./fairchild-views.mjs')
      await libraryApproaches({ page,go,shot,outdoor,night })
    }
    else if (process.env.SCENES === 'fairchild') {
      const { fairchildViews } = await import('./fairchild-views.mjs')
      await fairchildViews({ page,go,shot,pose,day,night })
    }
    else if (process.env.SCENES === 'market') {
      const { marketViews } = await import('./market-views.mjs')
      await marketViews({ page, go, shot, outdoor, pose, day, night, mobile, exportScene })
    }
    else if (process.env.SCENES === 'cafe-patio') await patioViews()
    else if (process.env.SCENES === 'climate') await climateViews()
    else if (process.env.SCENES === 'ground') {
      const { groundViews } = await import('./vehicle-trials.mjs')
      await groundViews({ page, dir, go, shot, day, night, hold, frameSample })
    }
    else if (process.env.SCENES === 'carts') {
      const { cartViews } = await import('./cart-trials.mjs')
      await cartViews({ page, dir, go, outdoor, shot, day, night, hold, frameSample })
    }
    else if (process.env.SCENES === 'telescope') await telescopeViews()
    else if (process.env.SCENES === 'horizon') await horizonViews()
    else if (process.env.SCENES === 'terrace') await terraceViews()
    else if (process.env.SCENES === 'counter') await counterViews()
    else if (process.env.SCENES === 'lilies') await lilyGallery()
    else if (process.env.SCENES === 'ramo-doors') await entranceGallery()
    else if (['olive', 'olive-front', 'north-porch'].includes(process.env.SCENES)) await oliveGallery()
    else if (process.env.SCENES === 'auditorium') await auditoriumGallery()
    else if (process.env.SCENES === 'ramo') await ramoGallery()
    else if (process.env.SCENES === 'cahill') await cahillGallery()
    else if (['service', 'workshops'].includes(process.env.SCENES)) await serviceGallery()
    else if (process.env.SCENES === 'catalina') await catalinaGallery()
    else if (process.env.SCENES === 'braun') await gymGallery()
    else if (process.env.SCENES === 'braun-court') await gymEntryGallery()
    else if (process.env.SCENES === 'hall') await hallGallery()
    else if (process.env.SCENES === 'parking') await parkingGallery()
    else if (process.env.SCENES === 'mall') await mallGallery()
    else if (process.env.SCENES === 'grades') await gradeGallery()
    else if (process.env.SCENES === 'institute') await instituteGallery()
    else if (process.env.SCENES === 'browne') await browneGallery()
    else await capture()
  }
  if (Object.keys(cameras).length)
    await writeFile(dir + '/cameras.json', JSON.stringify(cameras, null, 2))
  if (errors.length) throw Error(errors.join('\n'))
} finally {
  await browser.close()
  await server.close()
}
