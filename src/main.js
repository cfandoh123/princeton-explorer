import { dragControl } from './drag'
import { lightweight, profiles, qualityController, readQuality } from './quality'
import { checkForUpdate, installButton, saveCampus } from './install'
import { frameStats } from './frameStats'
import { roll, stopRolling } from './momentum'
import { followOrbit } from './bike'
import { renderBikeShadow, prepareRiderShadow } from './bikeShadow'
import { canRide, flightElevation, groundStride, passableStep, ride, startDrop, supportedHeight } from './motion'
import { flightBlocked, obstruction } from './navigation'
import { loadHeights } from './heights'
import { assemble, yieldTask } from './loadSlices'
import { ranges } from './distance'
import { campusShaders, photographicLight, viewShaders } from './light'
import { sunShadows } from './shadows'
import { surfaces } from './masonry'
import { laySnow, season, setSeason, snow } from './season'
import { waterEdges } from './water'
import { fieldOfView } from './lens'
import { soundtrack } from './music'
import * as T from 'three'
import { atmosphere, skyOptions } from './sky'
import { weatherSystem } from './weather'
import { groundCover } from './planting'
import { isStreet } from './streets'
import { snowTracks, underfoot } from './tracks'
import { soundscape } from './soundscape'
import { weatherPanel, weatherSummary } from './weatherPanel'
import { presets as weathers, selectWeather, weatherKind } from './conditions'
import { clock, afternoon, solar, localTime, localDateTime } from './astro'
import './sky.css'
import { build, horizon, nightLight } from './build'
import { move, buildingIndex, roofAt } from './geo'
import { avatars } from './avatar'
import { ui, drawMap, modal, dialog, $, icon } from './ui'
import { labels as placeLabels, landmarks, openMap } from './labels'
import { tour } from './tour'
import { place } from './place'
import { chat } from './students'
import { walkers, routeBatches } from './walkers'
import { interiors } from './interiors'
import { gap } from './rooms/sites'
import { gamesUI } from './games/play'
import { shootout } from './games/shootout'
import { placekick } from './games/placekick'
import { seating } from './landmarks'
import { bridgePlace } from './bridge'
import { fieldPlaces } from './fields'
import { roomServer, waitForRooms } from './together/availability'
import { nearestPlace, reportAddress, viewLink } from './report'

const release = document.documentElement.dataset.release
const edition = '?v=' + (release || 'princeton1')
const load = (k, folder = place.data) => fetch(folder + k + '.json' + edition).then((r) => r.json())
// Private rooms come with a local rooms build, or with a public build that
// names its room server. Every other build is solo and carries no room code.
const localRooms = import.meta.env.MODE === 'rooms'
const roomHost = (localRooms || !!import.meta.env.VITE_ROOMS_URL) &&
  roomServer(location, import.meta.env.MODE, import.meta.env.VITE_ROOMS_URL)
// Look for the room server while the campus loads. A solo start never waits for it.
const roomReady = roomHost && !localRooms && waitForRooms(roomHost, window, () => {
  if (document.querySelector('#campusUpdate')) return
  const reload = document.createElement('button')
  reload.id = 'campusUpdate'
  reload.textContent = 'Rooms were updated · Reload to play together'
  reload.onclick = () => location.reload()
  document.body.append(reload)
})
// The first step downloads the campus and starts 3D graphics. When either
// cannot finish, the loading screen says which and what to try, instead of
// waiting on its first line.
let slow
function halt(message, error) {
  clearTimeout(slow)
  // The page's own catch-all leaves a start that has given its reason alone.
  $('#loading').dataset.stopped = 'named'
  $('#loading span').textContent = message
  offerReload()
  throw error
}
const pending = new Set()
const part = (name, download) => {
  pending.add(name)
  return download.then((value) => (pending.delete(name), value))
}
slow = setTimeout(() => {
  if (pending.size) $('#loading span').textContent = 'Still downloading ' + [...pending].join(' and ') + '…'
}, 12000)
const [data, terrain, stars, relief] = await Promise.all([
  part('the map', load('campus')),
  part('the ground', load('terrain')),
  part('the stars', load('stars', './data/')),
  part('the ground heights', loadHeights(edition)),
  import.meta.env.PROD && checkForUpdate(),
]).catch((error) =>
  halt('Could not download ' + [...pending].join(' and ') + '. Check your connection, then reload.', error),
)
clearTimeout(slow)
terrain.relief = relief
const canvas = $('#world')
const compact = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) ||
  (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1) ||
  navigator.deviceMemory <= 4
const graphics = qualityController(readQuality(), compact)
// WebGL chooses its GPU when the context is created. Auto may temporarily
// reach Maximum, but only a deliberate Maximum launch asks for more power.
const performanceGPU = graphics.choice === 'maximum'
function startGraphics() {
  try {
    return new T.WebGLRenderer({
      canvas, antialias: !compact,
      powerPreference: performanceGPU ? 'high-performance' : 'default',
    })
  } catch (error) {
    // A browser turns 3D graphics off after its graphics process has crashed
    // a few times, when too many pages are drawing 3D, or by a setting.
    halt(
      'This browser could not start 3D graphics. Close other tabs that show 3D, restart the browser and reload. ' +
        'If it still fails, turn on graphics acceleration in the browser’s settings.',
      error,
    )
  }
}
const renderer = startGraphics()
const stats = frameStats()
let startup, contextLosses = 0
// Include all passes, even a reflection, in the same sample.
renderer.info.autoReset = false
const expose = photographicLight(renderer, nightLight)
renderer.shadowMap.enabled = true
renderer.shadowMap.autoUpdate = false
renderer.shadowMap.needsUpdate = true
const scene = new T.Scene(),
  cam = new T.PerspectiveCamera(62, 1, 0.2, 34000)
const sky = new T.HemisphereLight(),
  sun = new T.DirectionalLight()
sun.castShadow = true
sun.shadow.mapSize.set(2048, 2048)
Object.assign(sun.shadow.camera, {
  left: -150,
  right: 150,
  top: 150,
  bottom: -150,
  near: 0.5,
  far: 650,
})
sun.shadow.radius = 1.35
sun.shadow.normalBias = 0.032
sun.shadow.bias = -0.000051
// The wide shadow picture's light comes straight after the sun.
const shadows = sunShadows(sun, renderer)
shadows.refresh(graphics.level)
scene.add(sky, sun, sun.target, shadows.light, shadows.light.target, cam)
scene.fog = new T.FogExp2(0xc4e4ff, 0.000062)
const wet = waterEdges(data)
// Leave time for input and progress updates between construction stages.
// A microtask alone does not let the browser paint.
function loadingStep(label) {
  if (label) $('#loading span').textContent = label
  return yieldTask()
}
await loadingStep('Shaping the terrain…')
let shaders
// Phones take the smaller pictures of stone, brick, slate and paving.
if (compact) surfaces.size = 512
surfaces.relief.value = lightweight(graphics.level) ? 0 : 1
const ground = await build(scene, data, terrain, compact, loadingStep, (mesh) => {
  shaders = expose.prepareGround(mesh, scene, cam, lightweight(graphics.level))
})
await loadingStep('Preparing your view…')
const prepare = (meshes) => {
  for (const mesh of meshes)
    expose.prepareModel(mesh, scene, cam, lightweight(graphics.level))
}
prepare(campusShaders(scene.children))
await loadingStep()
const buildingAt = buildingIndex(data.buildings)
const sceneStart = scene.children.length
horizon(scene, terrain)
await shaders
shaders = undefined
const crowdStart = scene.children.length
await loadingStep('Finding the students…')
const footways = await assemble(routeBatches(data, ground, wet, buildingAt), loadingStep)
const updateWalkers = walkers(scene, data, ground, wet, buildingAt, footways)
prepare(viewShaders(scene.children.slice(crowdStart)))
const cull = ranges(scene, updateWalkers.draw)
const weather = weatherSystem(scene, ground, buildingAt, skyOptions)
// What a foot finds at a spot: a lawn or hard ground, or nothing that snow
// lies on, which is water, a building or a room indoors.
const cover = groundCover(data, isStreet)
const footing = (x, z) => {
  if (rooms?.inside || buildingAt(x, z)) return null
  const kind = cover(x, z)
  return kind === 'water' ? null : kind
}
const tracks = snowTracks(scene, ground, footing)
const ambient = soundscape(scene, skyOptions, () => underfoot(footing(p.x, p.z), snow.lying.value, snow.fresh.value))
const updateSky = atmosphere(scene, sun, sky, stars, renderer, shadows),
  bike = new T.Scene(),
  avatar = avatars(cam, scene, bike),
  map = drawMap(data),
  named = [...fieldPlaces(), ...landmarks(data), bridgePlace(ground)],
  route = tour(named)
prepare(viewShaders(scene.children.slice(sceneStart)))
if (!lightweight(graphics.level)) prepareRiderShadow(renderer, bike)
avatar.leave(tracks.source())
let low, renderWidth, renderHeight
// The signature of the last painted frame. Clear it to force a repaint.
let drawn
// The campus's time when the tracks in the snow were last aged.
let trackedMs
function resize() {
  const width = Math.max(1, innerWidth)
  const height = Math.max(1, innerHeight)
  const ratio = graphics.renderRatio(devicePixelRatio, width, height)
  if (renderWidth === width && renderHeight === height && renderer.getPixelRatio() === ratio)
    return false
  // CSS sizes the view. Set both the viewport and pixel density once to
  // avoid allocating a second full buffer at the old orientation.
  renderWidth = width
  renderHeight = height
  renderer.setDrawingBufferSize(width, height, ratio)
  cam.aspect = width / height
  cam.updateProjectionMatrix()
  return true
}
function applyGraphics() {
  stats.reset()
  const level = graphics.level
  low = lightweight(level)
  scene.userData.graphics = level
  renderer.shadowMap.enabled = !low
  renderer.shadowMap.needsUpdate = true
  shadows.refresh(level)
  expose.quality(level)
  surfaces.relief.value = low ? 0 : 1
  canvas.dataset.quality = level
  canvas.dataset.preference = graphics.choice
  const label = profiles[level].name
  $('#settings').title = 'Settings · ' + (graphics.choice === 'auto' ? 'Auto · ' : '') + label
  resize()
}
addEventListener('resize', () => {
  if (!resize()) return
  stats.reset()
  graphics.reset(performance.now())
  drawn = null
})
document.addEventListener('visibilitychange', () => graphics.reset(performance.now()))
let ms = afternoon(Date.now()),
  syncClock = false,
  speed = 1,
  mode = 1,
  showLabels = true
const home = place.overview
const p = { x: home.x, z: home.z, yaw: home.yaw, orbit: 0, pitch: home.pitch, alt: home.alt }
// In a room everyone shares the host's time and weather. What this visitor
// had chosen alone comes back when they leave.
let social, soloSky, roomWorld, skyChoice, weatherChoice, weatherTimer, mapChanges
// What the host has just chosen shows at once, while the room catches up.
const holding = (choice, current) =>
  choice && performance.now() < choice.until && JSON.stringify(current) === choice.was
function roomEnvironment(world, t, host) {
  roomWorld = world
  if (!world) {
    clearTimeout(weatherTimer)
    skyChoice = weatherChoice = null
    if (soloSky) {
      ;({ ms, syncClock, speed } = soloSky)
      selectWeather(skyOptions, soloSky.kind)
      skyOptions.wind = soloSky.wind
      soloSky = null
    }
    drawn = null
    return
  }
  soloSky ??= { ms, syncClock, speed, kind: weatherKind(skyOptions), wind: skyOptions.wind }
  const { clock: shared, climate } = world
  if (!(host && holding(skyChoice, shared))) {
    skyChoice = null
    ms = shared.ms + (t - shared.at) * shared.speed
    syncClock = shared.live
    speed = shared.speed
  }
  if (!(host && holding(weatherChoice, climate))) {
    weatherChoice = null
    if (weatherKind(skyOptions) !== climate.kind) {
      selectWeather(skyOptions, climate.kind)
      drawn = null
    }
    skyOptions.wind = climate.wind
  }
}
function sendSky() {
  if (!social?.host || !roomWorld) return
  skyChoice = { was: JSON.stringify(roomWorld.clock), until: performance.now() + 1500 }
  social.action('environment', { action: 'time', ms, speed, live: syncClock })
}
function sendWeather() {
  if (!social?.host || !roomWorld) return
  weatherChoice = { was: JSON.stringify(roomWorld.climate), until: performance.now() + 1500 }
  clearTimeout(weatherTimer)
  weatherTimer = setTimeout(() => {
    if (social?.host)
      social.action('environment', { action: 'weather', kind: weatherKind(skyOptions), wind: skyOptions.wind })
  }, 75)
}
const cameraKey = 'princeton.groundView'
let preferFirst = false
try {
  preferFirst = localStorage.getItem(cameraKey) === 'first'
} catch { /* Settings still work with storage disabled. */ }
function chooseCamera(first) {
  preferFirst = first
  try {
    localStorage.setItem(cameraKey, first ? 'first' : 'follow')
  } catch { /* Keep the choice for this session. */ }
  drawn = null
}
const firstPerson = () => preferFirst && mode !== 1 && !photo
const atHome = () => p.x === home.x && p.z === home.z
const keys = {},
  touch = [0, 0]
const axis = (a, b) => +!!keys[a] - !!keys[b]
// Where the visitor stood when the height of their feet was last taken.
let stood = [0, 0]
const blocked = (x, z, y) => obstruction(buildingAt, wet, ground, x, z, y, mode === 2 && y === undefined)
const bikeBlocked = (x, z, wheel) => obstruction(buildingAt, wet, ground, x, z, undefined, !wheel, wheel)
// A rider also stops for a student in the way, unless going fast enough to knock them over.
const bikeTraffic = (x, z, wheel, previousX, previousZ) =>
  bikeBlocked(x, z, wheel) || ground.peopleBlocked?.(x, z, 2, previousX, previousZ)
// Put a walker or a rider on the nearest clear ground.
function settle(fits) {
  if (fits(p.x, p.z)) return
  for (let r = 1; r < 160; r++)
    for (let i = 0; i < 24; i++) {
      const x = p.x + Math.cos(i) * r,
        z = p.z + Math.sin(i) * r
      if (fits(x, z)) {
        p.x = x
        p.z = z
        return
      }
    }
}
function setMode(m) {
  if (rooms?.inside) rooms.leave()
  court?.stop()
  kicker?.stop()
  graphics.reset(performance.now())
  p.fall = undefined
  p.wheels = undefined
  p.saddleGrade = undefined
  p.flightArm = undefined
  stopRolling(p)
  p.seat = null
  // Coming down from flight over a bridge's deck, land on the deck.
  if (mode === 1 && m !== 1) {
    ground.level = undefined
    ground.level = ground(p.x, p.z) + p.alt
    stood = [p.x, p.z]
  }
  mode = m
  if (m !== 1) {
    if (atHome()) Object.assign(p, place.start)
    // Prefer an orientation that fits the current path over relocating
    // the rider when mounting alongside a wall or on a narrow bridge.
    if (m === 2 && !canRide(p.x, p.z, p.yaw, ground, bikeBlocked) && !bikeBlocked(p.x, p.z, false))
      for (const turn of [1, -1, 2, -2, 3, -3, 4]) {
        const yaw = p.yaw + turn * Math.PI / 8
        if (canRide(p.x, p.z, yaw, ground, bikeBlocked)) {
          p.yaw = yaw
          break
        }
      }
    settle((x, z) => (m === 2 ? canRide(x, z, p.yaw, ground, bikeBlocked) : !blocked(x, z)))
    p.pitch = m === 2 ? 0 : 0.17
    p.orbit = 0
    p.arm = undefined
    p.closeView = false
  } else {
    p.alt = atHome() ? home.alt : 39
    p.pitch = atHome() ? home.pitch : -0.256
  }
  document
    .querySelectorAll('.mode')
    .forEach((el, i) => el.classList.toggle('selected', i === m))
  $('#lift').style.visibility = m === 1 ? 'visible' : 'hidden'
  drawn = null
}
function overview() {
  Object.assign(p, { x: home.x, z: home.z, yaw: home.yaw })
  setMode(1)
  dialog.close()
}
// Fly to a place and look at it from the south.
// The tour stop the player is at, and where they arrived. The stop's card
// stays up until they have moved away from that spot.
let touring = null, arrived = [0, 0], rooms, court, kicker
function visit(target) {
  dialog.close()
  reset()
  if (rooms?.inside) rooms.leave()
  if (photo) photoMode(false)
  const span = target.b ? Math.max(target.b.bounds[2] - target.b.bounds[0], target.b.bounds[3] - target.b.bounds[1]) : 40
  const back = Math.max(55, span * .9)
  Object.assign(p, { x: target.x, z: target.z + back, yaw: 0 })
  setMode(1)
  const level = ground(p.x, p.z)
  p.alt = Math.max(30, (target.y ?? ground(target.x, target.z)) - level + back * .3)
  p.pitch = -Math.atan2(p.alt + level - (target.y ?? ground(target.x, target.z)) + 10, back)
  drawn = null
  touring = target.note ? target : null
  arrived = [p.x, p.z]
}
// The next stop after the one on the card, or after the last one visited.
visit.step = (by, shown = touring) => {
  if (!route.length) return
  const from = shown ? shown.stop : by > 0 ? -1 : 0
  visit(route[(from + by + route.length) % route.length])
}
const affiliation = $('#loading .affiliation').outerHTML
function help() {
  modal(
    'Controls',
    affiliation +
      `<p>Drag to look around. Click the view to capture the mouse. Press Esc to release it.</p>` +
      [
        ['Move', 'W A S D'],
        ['Bike · pedal / steer', 'W S / A D'],
        ['Bike · orbit camera', 'Drag'],
        ['Bike · brake', 'Space'],
        ['Look around', 'Arrow keys'],
        ['Faster', 'Shift'],
        ['Fly up / down', 'Space / C'],
        ['Walk / Fly / Bike', '1 / 2 / 3'],
        ['Ground view · follow or first person', 'V'],
        ['Map / Labels', 'M / L'],
        ['Campus tour · next stop', 'N'],
        ['Talk to a student nearby', 'T'],
        ['Go inside a building · use what is nearby', 'E'],
        ['Building interiors', 'I'],
        ['Games', 'G'],
        ['Photo view', 'P'],
        ['Help / Menu', 'H / Esc'],
      ]
        .map(([a, b]) => `<div class="row">${a}<kbd>${b}</kbd></div>`)
        .join('') +
      '<p>Open the map to search for a building or click a spot to fly there.</p>' +
      '<p>On touchscreens, drag the joystick to move. Push past the top edge to sprint. Swipe the scene to look around.</p>' +
      '<p>On a bike, release to coast. Pull back or press S to brake, then keep holding to reverse.</p>',
    'help',
  )
}
function settings() {
  modal(
    place.title + ' menu',
    '<button id="home">Return to campus view</button><button id="insides">Building interiors · ' + rooms.rooms.length +
      '</button><button id="playGames">Games · ' + play.list.length + '</button><button id="names">Building labels · ' +
      (showLabels ? 'On' : 'Off') +
      '</button><label class="quality wide">Graphics' +
      '<select aria-label="Graphics quality" id="quality">' +
      '<option value="auto">Auto · ' + profiles[graphics.level].name + '</option>' +
      Object.entries(profiles).map(([value, profile]) =>
        '<option value="' + value + '">' + profile.name + '</option>').join('') +
      '</select></label><div id="gpu" hidden><span></span><button>Restart</button></div>' +
      '<label class="quality wide">Ground view<select id="groundView">' +
      '<option value="follow">Follow</option><option value="first">First person</option></select></label>' +
      (import.meta.env.PROD ? '<button id="install">' + icon('install') +
        '<span></span><small role="status"></small></button><p class="hint" id="installHelp" hidden></p>' : '') +
      '<button id="photo">Photo view · tap to return</button><button id="keys">Controls</button>' +
      '<button id="diagnostics">Performance and offline copies</button>' +
      '<button id="report">Report a fix</button>',
    'gear',
  )
  $('#home').onclick = overview
  $('#insides').onclick = rooms.browse
  $('#playGames').onclick = play.browse
  $('#names').onclick = () => {
    showLabels = !showLabels
    settings()
  }
  const quality = $('#quality')
  const groundView = $('#groundView')
  groundView.value = preferFirst ? 'first' : 'follow'
  groundView.onchange = () => chooseCamera(groundView.value === 'first')
  if (import.meta.env.PROD) installButton($('#install'))
  const gpu = $('#gpu')
  function gpuNotice() {
    const maximum = graphics.choice === 'maximum'
    gpu.hidden = maximum === performanceGPU || readQuality() !== graphics.choice
    gpu.querySelector('span').textContent = maximum
      ? 'Restart to request the high-performance GPU. This can use more battery.'
      : 'Restart to return GPU selection to the system default.'
  }
  gpu.querySelector('button').onclick = () => location.reload()
  gpuNotice()
  quality.value = graphics.choice
  quality.onchange = () => {
    graphics.select(quality.value, performance.now())
    gpuNotice()
    applyGraphics()
    drawn = null
    quality.options[0].text = 'Auto · ' + profiles[graphics.level].name
  }
  $('#photo').onclick = () => {
    dialog.close()
    photoMode(true)
  }
  $('#keys').onclick = help
  // Opens a prefilled issue in the project's repository, in a new tab.
  $('#report').onclick = () => {
    const inside = rooms.current
    const link = inside
      ? location.origin + location.pathname + '#room=' + inside.key
      : viewLink(location.origin + location.pathname, p, mode)
    window.open(reportAddress({
      place: inside ? inside.title : nearestPlace(named, p.x, p.z),
      link,
      clock: clock(ms),
      weather: weatherSummary(skyOptions, ambient),
    }), '_blank', 'noopener')
    dialog.close()
  }
  $('#diagnostics').onclick = async (event) => {
    const button = event.currentTarget
    try {
      const { diagnostics } = await import('./diagnostics')
      if (dialog.open && button.isConnected)
        diagnostics({ stats, startup, contextLosses, graphics, renderer, release, localRooms, settings })
    } catch {
      button.textContent = 'Performance panel unavailable. Try reconnecting.'
    }
  }
}
let tracked
async function telescope() {
  modal(place.town + ' telescope', '<p id="aiming">Opening the star catalog…</p>', 'telescope')
  const opening = $('#aiming')
  try {
    const { openTelescope } = await import('./observatory/telescope')
    if (!dialog.open || !opening.isConnected) return
    openTelescope({
      stars, instant: ms, options: skyOptions, key: tracked, back: time,
      aim(instant, { yaw, pitch }, key) {
        dialog.close()
        setMode(1)
        Object.assign(p, { x: home.x, z: home.z, alt: 60, yaw, pitch })
        ms = instant
        syncClock = false
        speed = 0
        tracked = key
        skyOptions.names = skyOptions.planets = true
        drawn = null
      },
    })
  } catch (error) {
    console.warn('Telescope unavailable', error)
    if (opening.isConnected) opening.textContent = 'The star catalog could not open. Reload and try again.'
  }
}
function time() {
  const day = afternoon(ms)
  let sunset = day
  while (solar(sunset).elevation > -.833) sunset += 60000
  const presets = [
    ['Afternoon', day, 'sun'],
    ['Sunset', sunset, 'sunset'],
    ['Night', day + 7 * 3600000, 'moon'],
  ]
  const date = new Date(ms).toLocaleDateString('en-US', {
    timeZone: place.timezone, dateStyle: 'medium',
  })
  const live = syncClock && speed === 1
  modal(
    place.town + ' sky',
    `<div class="sky-clock">
      <div><strong>${clock(ms)}</strong><span>${date} · ${place.zone}</span></div>
      <button id="sync-time" aria-label="Sync with live ${place.town} time" aria-pressed="${live}">${icon('live')} Live</button>
    </div>
    <div class="sky-presets">${presets.map(([name, instant, symbol]) =>
      `<button class="sky-${symbol}" aria-pressed="${!live && Math.abs(ms - instant) < 60000}">
        ${icon(symbol)}<span>${name}</span><small>${clock(instant)}</small>
      </button>`).join('')}
    </div>
    <button class="sky-control" id="conditions">${icon('cloud')}Weather &amp; sound <small>${weatherSummary(skyOptions, ambient)}</small></button>
    <form id="skyDate">
      <label for="skyInstant">${place.town} date and time</label>
      <input type="datetime-local" id="skyInstant" value="${localDateTime(ms)}" min="1900-01-01T00:00" max="2100-12-31T23:59" required>
      <button>Set time</button>
    </form>
    <label class="sky-speed">Time speed<select>${[0, 1, 60, 600, 3600].map((v) =>
      `<option value="${v}" ${v === speed ? 'selected' : ''}>${v ? v + '×' : 'Paused'}</option>`).join('')}
    </select></label>
    <fieldset id="skyOptions">
      <legend>Sky &amp; stargazing</legend>
      ${Object.entries({ dark: 'Dark sky', clear: 'Clear sky', names: 'Star names', planets: 'Planet names', lines: 'Constellations' }).map(([k, name]) =>
        `<label><input type="checkbox" name="${k}" ${skyOptions[k] ? 'checked' : ''}>${name}</label>`).join('')}
      <button id="telescope">${icon('telescope')}Telescope</button>
    </fieldset>
    <p class="sky-note">Choose Night and look up. Dark sky removes the town’s glow. Clear sky removes clouds.</p>`,
    solar(ms).elevation > 0 ? 'sun' : 'moon',
  )
  function setTime(instant, sync = false) {
    ms = instant
    syncClock = sync
    speed = 1
    drawn = null
    dialog.close()
    sendSky()
  }
  if (social?.connected && !social.host) {
    for (const el of dialog.querySelectorAll('#sync-time, .sky-presets button, #skyDate input, #skyDate button, .sky-speed select, input[name=clear]'))
      el.disabled = true
    $('.sky-clock').insertAdjacentHTML('afterend', '<p class="sky-note">The host sets the time and weather in this room.</p>')
  }
  $('#sync-time').onclick = () => setTime(Date.now(), true)
  $('#telescope').onclick = telescope
  $('#conditions').onclick = () => {
    weatherPanel(skyOptions, ambient, () => {
      drawn = null
      sendWeather()
    }, time)
  }
  const instant = $('#skyInstant')
  instant.oninput = () => instant.setCustomValidity('')
  $('#skyDate').onsubmit = (event) => {
    event.preventDefault()
    const t = localTime(instant.value)
    if (t !== undefined) return setTime(t)
    instant.setCustomValidity('The clock jumps forward at that hour. Choose another time.')
    instant.reportValidity()
  }
  $('#skyOptions').onchange = ({ target }) => {
    if (target.name === 'clear') {
      selectWeather(skyOptions, target.checked ? 'clear' : 'fair')
      $('#conditions small').textContent = weatherSummary(skyOptions, ambient)
      sendWeather()
    } else skyOptions[target.name] = target.checked
    drawn = null
  }
  dialog.querySelectorAll('.sky-presets button').forEach((button, i) => {
    button.onclick = () => setTime(presets[i][1])
  })
  $('dialog select').onchange = (e) => {
    syncClock = false
    speed = +e.target.value
    dialog.close()
    sendSky()
  }
}
function mini() {
  openMap(map, named, p, visit, route, (ctx, s) => social?.marks(ctx, s))
  const inside = document.createElement('button')
  inside.id = 'insides'
  inside.textContent = 'Building interiors · ' + rooms.rooms.length + ' rooms'
  inside.onclick = rooms.browse
  $('#find').after(inside)
}
ui({ help, settings, mini, time })
// Stand on foot at a building before going in, unless already beside it.
function arrive(site) {
  const [l, t, r, d] = site.bounds
  if (mode === 0 && p.x > l - 15 && p.x < r + 15 && p.z > t - 15 && p.z < d + 15) return
  reset()
  if (photo) photoMode(false)
  touring = null
  Object.assign(p, { x: (l + r) / 2, z: d + 4, yaw: 0 })
  setMode(0)
}
rooms = interiors(data, {
  p,
  arrive,
  entered() {
    nearby = null
    talk.hidden = true
    drawn = null
  },
  left() {
    drawn = null
  },
  activity(item) {
    if (item.game === 'telescope') telescope()
    else play.intro(item.game)
  },
})
// Two games are played out on the campus itself, with the tiger and the
// campus's own camera: basketball on the court, and field goals on Powers Field.
const onCampus = {
  scene, p, tiger: bike,
  // The ball is heard when the campus's sounds are switched on.
  sound: () => ambient.active,
  enter() {
    reset()
    dialog.close()
    document.exitPointerLock?.()
    if (photo) photoMode(false)
    touring = null
    setMode(0)
    mapX = undefined
    lastUpdate = -Infinity
  },
  leave() {
    reset()
    drawn = null
  },
}
court = shootout(onCampus)
// A kicked ball comes down on the turf, or on the seats of the stadium.
const bowl = data.buildings.find((b) => b.name === 'Princeton Stadium' && b.rim && b.holes?.length)
const seats = bowl && seating(bowl, ground)
kicker = placekick({
  ...onCampus,
  surface: (x, z) => Math.max(ground(x, z), seats?.at(x, z) ?? -Infinity),
  night: () => nightLight.value,
})
// The one of them that is being played, if either is.
const staged = () => (court.active ? court : kicker.active ? kicker : null)
const play = gamesUI({ gap, buildings: data.buildings, court, kicker })
$('#games').onclick = play.browse
for (const item of named) item.rooms = rooms.sites.find((site) => site.name === item.name)?.rooms.length
visit.enter = (item) => {
  const site = rooms.sites.find((entry) => entry.name === item.name)
  if (site) rooms.enter(site)
}
applyGraphics()
const updateLabels = placeLabels(named, visit)
soundtrack($('#music'))
document
  .querySelectorAll('.mode')
  .forEach((el, i) => (el.onclick = () => setMode(i)))
setMode(1)
// The student within reach, and the button that starts a conversation.
const talk = document.createElement('button')
talk.className = 'glass'
talk.id = 'talk'
talk.hidden = true
$('#hud').append(talk)
let nearby, walkerPause = 0, lastUpdate = -Infinity, animate = false, minute, hour
const localHour = new Intl.DateTimeFormat('en-US', { hourCycle: 'h23', hour: 'numeric', timeZone: place.timezone })
talk.onclick = () => {
  if (nearby) chat(nearby, modal, weatherKind(skyOptions))
}
const reset = () => {
  for (let k in keys) keys[k] = false
  stopRolling(p)
  cancelLook()
  cancelStick()
}
let photo = false
function photoMode(enabled) {
  photo = enabled
  document.body.classList.toggle('photo', enabled)
  $('#hud').style.visibility = enabled ? 'hidden' : ''
  cam.fov = enabled ? 62 : fieldOfView(mode, cam.aspect)
  cam.updateProjectionMatrix()
  reset()
  drawn = null
}
canvas.addEventListener(
  'wheel',
  (event) => {
    if (!photo || dialog.open) return
    event.preventDefault()
    cam.fov = T.MathUtils.clamp(cam.fov + event.deltaY * 0.055, 28, 76)
    cam.updateProjectionMatrix()
    drawn = null
  },
  { passive: false },
)
onblur = () => {
  reset()
  court.cancel()
  kicker.cancel()
}
onkeydown = (e) => {
  if (dialog.open) return
  // In a game on the campus the only keys are the one that shoots or kicks
  // and the one that ends the game.
  const game = staged()
  if (game) {
    if (e.code === 'Space' || e.code === 'Enter') {
      e.preventDefault()
      if (!e.repeat) game.hold(true)
    } else if (e.code === 'Escape') game.stop()
    return
  }
  if (!e.repeat && e.code === 'KeyP') {
    photoMode(!photo)
    return
  }
  if (photo && ['KeyH', 'KeyM', 'Escape'].includes(e.code)) {
    photoMode(false)
    if (e.code === 'Escape') return
  }
  keys[e.code] = true
  // Space is held to brake or climb. Cancel its repeats too, or releasing
  // it clicks whichever button last had focus.
  if (e.code === 'Space') e.preventDefault()
  if (e.repeat) return
  if (/^Digit[123]$/.test(e.code)) setMode(Number(e.code.slice(-1)) - 1)
  if (e.code === 'KeyV' && !e.metaKey && !e.ctrlKey && !e.altKey && mode !== 1 && !photo)
    chooseCamera(!preferFirst)
  if (e.code === 'KeyM') mini()
  if (e.code === 'KeyL') showLabels = !showLabels
  if (e.code === 'KeyN' && !e.metaKey && !e.ctrlKey && !e.altKey) visit.step(e.shiftKey ? -1 : 1)
  if (e.code === 'KeyT' && !talk.hidden) talk.click()
  if (e.code === 'KeyE') rooms.interact()
  if (e.code === 'KeyI') rooms.browse()
  if (e.code === 'KeyG') play.browse()
  if (e.code === 'KeyH') help()
  if (e.code === 'Escape') rooms.inside ? rooms.leave() : settings()
}
onkeyup = (e) => {
  if (e.code === 'Space' && !dialog.open) e.preventDefault()
  if (e.code === 'Space' || e.code === 'Enter') staged()?.hold(false)
  keys[e.code] = false
}
let drag = 0, looking = false, holdUntil = 0
const cancelLook = dragControl(canvas, (event, dx, dy) => {
  drag += Math.abs(dx) + Math.abs(dy)
  if (mode === 2) {
    p.orbit += dx * 0.006
    holdUntil = performance.now() + 280
  } else p.yaw += dx * 0.003
  p.pitch = T.MathUtils.clamp(p.pitch - dy * 0.003, -1.45, mode === 1 ? Math.PI / 2 : 1.45)
}, () => {
  looking = true
  drag = 0
}, (event) => {
  looking = false
  if (event?.type !== 'pointerup' || drag >= 4) return
  if (photo) return photoMode(false)
  if (staged()) return
  if (event.pointerType === 'mouse' && !document.pointerLockElement)
    canvas.requestPointerLock?.()?.catch(() => {})
})

const stick = $('#stick')
const knob = stick.firstElementChild
let sprinting = false, centerX, centerY
const cancelStick = dragControl(stick, (event) => {
  const dx = event.clientX - centerX
  const forward = centerY - event.clientY
  touch[0] = T.MathUtils.clamp(dx / 34, -1, 1)
  touch[1] = T.MathUtils.clamp(forward / 34, -1, 1)
  // Leave room to steer without repeatedly crossing the sprint threshold.
  sprinting = forward > (sprinting ? 42 : 55)
  stick.classList.toggle('sprinting', sprinting)
  const scale = 30 / Math.max(34, Math.hypot(dx, forward))
  knob.style.transform = 'translate(' + dx * scale + 'px,' + -forward * scale + 'px)'
}, (event) => {
  // Capturing a pointer still permits a WebKit selection drag underneath.
  event.preventDefault()
  const bounds = stick.getBoundingClientRect()
  centerX = bounds.left + bounds.width / 2
  centerY = bounds.top + bounds.height / 2
}, (event) => {
  if (event?.type !== 'pointerup') stopRolling(p)
  sprinting = false
  touch.fill(0)
  knob.style.transform = 'none'
  stick.classList.remove('sprinting')
})
window.addEventListener('orientationchange', reset)
function cancelDrags() {
  cancelStick()
  cancelLook()
}
window.addEventListener('resize', cancelDrags)
window.visualViewport?.addEventListener('resize', cancelDrags)
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    activeFrame = false
    reset()
  }
})
// Safari also sends non-standard gesture events for two-finger page zoom.
for (const type of ['gesturestart', 'gesturechange']) {
  document.addEventListener(type, (event) => {
    if (!dialog.open || event.target.closest?.('#plan, #eyepiece')) event.preventDefault()
  }, { passive: false })
}
document.querySelectorAll('#lift button').forEach((b, i) => {
  let k = i ? 'KeyC' : 'Space'
  b.onpointerdown = (e) => {
    b.setPointerCapture(e.pointerId)
    keys[k] = true
  }
  b.onlostpointercapture = () => (keys[k] = false)
})
let last = performance.now(),
  bank = 0,
  hoverAfter = 0,
  paintedAt = 0
const miniCanvas = $('#mini canvas')
let mapX, mapZ, mapYaw, mapTime = -Infinity
let previousYaw, previousPitch, previousOrbit, activeFrame = false
// Three.js rebuilds GPU state on restore.
let suspended = false
canvas.addEventListener('webglcontextlost', (event) => {
  event.preventDefault()
  reset()
  contextLosses++
  suspended = true
})
canvas.addEventListener('webglcontextrestored', () => {
  suspended = false
  renderer.info.autoReset = false
  if (graphics.choice === 'auto') graphics.select('auto', performance.now())
  applyGraphics()
  drawn = null
  last = performance.now()
})
// Keep the clock in the corner on the minute.
function tellTime(sunlight) {
  const label = clock(ms)
  if ($('#time').textContent !== label)
    $('#time').innerHTML =
      icon(sunlight.elevation > 0 ? 'sun' : 'moon') + label + icon('down')
}
function frame(now) {
  if (suspended || renderer.getContext().isContextLost()) {
    requestAnimationFrame(frame)
    return
  }
  // A queued frame can predate initialization or WebGL restoration.
  // Running exponential camera damping backwards can invert the view.
  now = Math.max(now, last)
  let delta = (now - last) / 1000,
    dt = Math.min(0.16, delta)
  last = now
  if (dialog.open) graphics.reset(now)
  // The interval ending now belongs to the preceding render. Never train
  // on sky animation, hover, loading, cached frames or a hidden tab.
  const measuring = activeFrame && !document.hidden && !dialog.open
  stats.record(delta * 1000, measuring && now > startup + 1200, renderer.info.render)
  renderer.info.reset()
  if (graphics.observe(now, measuring)) {
    applyGraphics()
    drawn = null
  }
  activeFrame = false
  if (dialog.open) {
    // The clock and motion pause here. Preview sound while the weather
    // menu is open, including a change from rain to clear and back.
    walkerPause += delta * 1000
    if (ambient.active) ambient.tick(now, cam, p, mode, 0)
    reset()
    requestAnimationFrame(frame)
    return
  }
  social?.prepare()
  const fast = keys.ShiftLeft || sprinting
  // A game on the court or the field places the tiger and the camera itself.
  const game = rooms.inside ? null : staged()
  const shooting = !!game
  let step = dt * (mode === 1 ? 22 : 5) * (fast ? 2 : 1)
  let f = shooting ? 0 : axis('KeyW', 'KeyS') + touch[1],
    s = shooting ? 0 : axis('KeyD', 'KeyA') + touch[0]
  p.frameTime = dt
  p.firstPerson = !shooting && firstPerson()
  if (!photo) {
    const target = game ? game.fov(cam.aspect) : fieldOfView(mode, cam.aspect, p.firstPerson)
    if (target !== cam.fov) {
      cam.fov = Math.abs(target - cam.fov) < .025 ? target : T.MathUtils.damp(cam.fov, target, 10, dt)
      cam.updateProjectionMatrix()
    }
  }
  // A visitor who was put somewhere else since the last frame stands on the
  // ground there, under any deck.
  if (ground.level !== undefined && Math.hypot(p.x - stood[0], p.z - stood[1]) > 4) ground.level = undefined
  const oldYaw = p.yaw
  p.yaw += axis('ArrowRight', 'ArrowLeft') * dt * 1.8
  p.pitch = T.MathUtils.clamp(
    p.pitch + axis('ArrowUp', 'ArrowDown') * dt * 1.3,
    -1.46,
    mode === 1 ? Math.PI / 2 : 1.46,
  )
  if (rooms.inside) {
    // Indoors the visitor walks the room, and the campus waits outside.
    const stride = step * .61 / Math.max(1, Math.hypot(f, s))
    const a = Math.sin(p.yaw), b = Math.cos(p.yaw)
    rooms.walk((a * f + b * s) * stride, (-b * f + a * s) * stride)
    rooms.update()
    if (!social?.connected) ms = syncClock && speed === 1 ? Date.now() : ms + delta * 1000 * speed
    walkerPause += delta * 1000
    const sunlight = solar(ms)
    nightLight.value = 1 - T.MathUtils.smoothstep(sunlight.elevation, -5, 5)
    setSeason(ms)
    tellTime(sunlight)
    updateLabels(now, cam, mode, false, p, null)
    if (ambient.active) ambient.tick(now, cam, p, mode, 0)
    const turning = previousYaw !== p.yaw || previousPitch !== p.pitch
    previousYaw = p.yaw
    previousPitch = p.pitch
    social?.tick(now, undefined, dt)
    const painted = rooms.draw(renderer, cam.aspect, expose, low, Math.round((1 - nightLight.value) * 64) / 64, sunlight.dir)
    activeFrame = painted && !!(turning || f || s)
    drawn = null
    requestAnimationFrame(frame)
    return
  }
  const startX = p.x,
    startZ = p.z
  const steering = s + axis('ArrowRight', 'ArrowLeft')
  if (mode === 2) {
    const brake = keys.Space || (keys.KeyW && keys.KeyS)
    const travel = roll(p, dt, f, fast, brake, false)
    p.pedalling = !brake && f * travel > 0
    p.pedalSpeed = dt ? travel / dt : 0
    step = Math.abs(travel)
    f = Math.sign(travel)
    p.yaw += s * dt * 1.8
    if (!looking && now >= holdUntil && (f || steering))
      p.orbit = followOrbit(p.orbit, dt)
    s = 0
    p.pitch = T.MathUtils.clamp(p.pitch, -0.72, 0.3)
  }
  let a = Math.sin(p.yaw),
    b = Math.cos(p.yaw)
  const lift = axis('Space', 'KeyC')
  if (mode === 1 && lift) {
    const terrain = ground(p.x, p.z)
    const target = T.MathUtils.clamp(p.alt + lift * dt * 17, Math.min(3, p.alt), 320)
    const eye = flightElevation(terrain + p.alt, target - p.alt, (y) => blocked(p.x, p.z, y))
    p.alt = eye - terrain
  }
  let bikeBlockedStep = false
  if (game) game.step(dt)
  else if (mode === 2) {
    const turn = p.yaw - oldYaw
    p.yaw = oldYaw
    bikeBlockedStep = !ride(p, turn, f * step, ground, bikeTraffic)
  } else
    move(
      p,
      (a * f + b * s) * step,
      (-b * f + a * s) * step,
      (x, z) => {
        if (mode === 1) {
          const eye = ground(x, z) + p.alt
          return flightBlocked(buildingAt, wet, ground, x, z, eye)
        }
        const from = ground(p.x, p.z), to = ground(x, z)
        if (blocked(x, z) || !passableStep(from, to) || ground.peopleBlocked?.(x, z, 0, p.x, p.z)) return true
        startDrop(p, from, to)
        return false
      },
      mode !== 2,
      mode === 0 ? groundStride : undefined,
    )
  const under = mode === 1 && buildingAt(p.x, p.z)
  if (under) {
    const groundY = ground(p.x, p.z)
    p.alt = Math.max(p.alt, roofAt(under, p.x, p.z) - groundY + 2)
  }
  const floor = supportedHeight(p, ground(p.x, p.z), dt)
  // Where the visitor's feet are, which decides whether a bridge's deck
  // carries them or they pass beneath it. In flight there is no such level.
  ground.level = mode === 1 || rooms.inside ? undefined : floor
  stood = [p.x, p.z]
  cam.position.set(p.x, floor + (mode === 1 ? p.alt : 1.77), p.z)
  cam.rotation.set(p.pitch, -p.yaw, 0, 'YXZ')
  const distance = Math.hypot(p.x - startX, p.z - startZ)
  // A rider held at a wall must restart from rest, even if they keep
  // pressing forward. Steering in place and backing out remain possible.
  if (bikeBlockedStep) stopRolling(p)
  const travel = mode === 0 ? distance : Math.sign(f) * distance
  const walk = mode === 0 && !photo ? {
    floor,
    heading: distance && !p.lift ? Math.atan2(p.x - startX, startZ - p.z) : p.yaw,
  } : null
  const tilt =
    mode === 2
      ? T.MathUtils.clamp(steering, -1, 1) * Math.abs(Math.sign(travel))
      : s
  bank += (-tilt * 0.24 - bank) * Math.min(1, dt * 7)
  const starGuide = mode === 1 && p.pitch > .2 && nightLight.value > .7 &&
    (skyOptions.lines || skyOptions.names || skyOptions.planets)
  avatar(mode, now, bank, cam.aspect, p, ground, travel, blocked, photo || starGuide, null, walk)
  if (game) game.view(cam, dt)
  social?.tick(now, floor, dt)
  if (!social?.connected) ms = syncClock && speed === 1 ? Date.now() : ms + delta * 1000 * speed
  if (minute !== Math.floor(ms / 60000)) {
    minute = Math.floor(ms / 60000)
    hour = Number(localHour.format(ms))
    lastUpdate = -Infinity
  }
  // The students move twenty times a second, and with every step the visitor takes.
  if ((mode === 2 && travel) || now - lastUpdate >= 50 || (mode === 0 && (f || s))) {
    const vehicle = mode === 1 ? 'none' : mode === 2 ? 'bike' : 'walk'
    const state = updateWalkers(social?.connected ? social.now() : now - walkerPause, cam.position, low, hour, p, talk, mode === 2 ? travel : 0, vehicle, floor)
    nearby = mode === 1 || photo ? null : state.friend
    if (!nearby) talk.hidden = true
    animate = state.active
    lastUpdate = now
    const onFoot = mode === 0 && !photo && !shooting
    rooms.offer(p.x, p.z, onFoot, play.offer(p.x, p.z, onFoot))
    play.arrive(p.x, p.z, mode !== 1 && !photo)
  }
  const weatherFrame = weather.step(social?.connected ? social.now() : now, low, now <= hoverAfter || delta >= .1,
    social?.connected ? roomWorld?.climate : undefined)
  const starry = updateSky(ms, cam, photo)
  const sunlight = solar(ms)
  nightLight.value = 1 - T.MathUtils.smoothstep(sunlight.elevation, -5, 5)
  setSeason(ms)
  // Tracks in the snow fill or soften as the campus's own time passes.
  if (tracks.update((ms - (trackedMs ?? ms)) / 1000, !!weathers[weatherKind(skyOptions)].snowfall)) drawn = null
  trackedMs = ms
  tellTime(sunlight)
  // The horizontal camera right axis stays defined even looking vertically.
  cam.updateMatrixWorld()
  const heading = Math.atan2(cam.matrixWorld.elements[2], cam.matrixWorld.elements[0])
  $('#compass div').style.transform =
    'translateX(' +
    -((((((heading * 4) / Math.PI) % 8) + 12) % 8) - 4) * 57 +
    'px)'
  if (!photo && now - mapTime >= (mode === 1 ? 66 : 33) &&
    (mapX !== p.x || mapZ !== p.z || mapYaw !== p.yaw || mapChanges !== social?.changes)) {
    mapTime = now
    mapChanges = social?.changes
    map(miniCanvas, p, mode === 1 ? 210 : 128, p.x, p.z, social && ((ctx, s) => social.marks(ctx, s)))
    mapX = p.x
    mapZ = p.z
    mapYaw = p.yaw
  }
  if (touring && Math.hypot(p.x - arrived[0], p.z - arrived[1]) > 70) touring = null
  updateLabels(now, cam, mode, showLabels && !photo, p, photo ? null : touring)
  if (ambient.active) ambient.tick(now, cam, p, mode, distance)
  const turning = previousYaw !== p.yaw || previousPitch !== p.pitch || previousOrbit !== p.orbit
  previousYaw = p.yaw
  previousPitch = p.pitch
  previousOrbit = p.orbit
  // Reuse the completed canvas on idle frames. In flight retain a gentle hover.
  const signature = [
    cam.position.x,
    cam.position.y,
    cam.position.z,
    cam.fov,
    p.pitch,
    p.yaw,
    p.orbit,
    mode,
    low,
    renderWidth,
    renderHeight,
    Math.floor(ms / 15000),
  ].join('/')
  if (
    drawn !== signature ||
    shooting ||
    (!photo && now - paintedAt >= weatherFrame) ||
    (starry && !photo && !low && now - paintedAt >= 170 && delta < .08 && now > hoverAfter) ||
    (animate && mode !== 1 && !photo && now - paintedAt >= 80 && delta < .09) ||
    Math.abs(bank) > 0.002 ||
    (mode === 1 &&
      !photo &&
      delta < 0.045 &&
      now - paintedAt > 150 &&
      now > hoverAfter)
  ) {
    activeFrame = !!(turning || distance || (mode === 1 && lift))
    cull(cam.position, low, cam,
      renderer.shadowMap.enabled && renderer.shadowMap.needsUpdate && (shadows.casting || true),
      graphics.level === 'maximum')
    renderBikeShadow(renderer, sun, walk || mode === 2 ? bike : null, !!walk, null, blocked)
    expose(scene, cam, low)
    if (performance.now() - now > 55 || delta > 0.085)
      hoverAfter = performance.now() + 2800
    paintedAt = now
    drawn = signature
  }
  requestAnimationFrame(frame)
}
// A link can open on a view: #view=x,z,yaw,pitch,height,mode. Height is
// metres above the ground in flight. Mode is 0 walk, 1 fly, 2 bike.
// #stargazing, #telescope, #rain and #snow open on the night sky, the
// instrument, a shower and a snowfall. #room=key opens inside a building.
function visitLink(event) {
  if (social?.link()) return
  const inside = location.hash.match(/^#room=(\w+)$/)
  const view = location.hash.match(/^#view=(-?[\d.]+),(-?[\d.]+)(?:,(-?[\d.]+))?(?:,(-?[\d.]+))?(?:,(-?[\d.]+))?(?:,([012]))?$/)
  if (view) {
    const [x, z, yaw = 0, pitch = -.3, alt = 60, travel = 1] = view.slice(1).map((v) => (v === undefined ? v : Number(v)))
    reset()
    dialog.close()
    touring = null
    Object.assign(p, { x, z, yaw })
    setMode(travel)
    Object.assign(p, { yaw, pitch, alt })
  } else if (inside) {
    const entry = rooms.rooms.find((item) => item.key === inside[1])
    if (entry) rooms.visit(entry)
  } else if (location.hash === '#stargazing' || location.hash === '#telescope') {
    ms = afternoon(ms) + 7 * 3600000
    syncClock = false
    speed = 1
    Object.assign(skyOptions, { dark: true, clear: true, names: true, lines: true })
    Object.assign(p, { pitch: .6 })
    // Paint a full frame before pausing the world behind the instrument.
    if (location.hash === '#telescope') requestAnimationFrame(() => {
      if (location.hash === '#telescope' && !dialog.open) telescope()
    })
  } else if (location.hash === '#rain') {
    selectWeather(skyOptions, 'rain')
    skyOptions.wind = 3.5
  } else if (location.hash === '#snow') {
    // Snow that has been falling for hours.
    selectWeather(skyOptions, 'snow')
    laySnow(weathers.snow.snow)
    skyOptions.wind = 2
  } else if (event?.type === 'hashchange' && !location.hash) overview()
  drawn = null
  if (view || inside) social?.jump()
  else {
    sendSky()
    sendWeather()
  }
}
// Load the room code only for a build that has rooms.
async function enableRooms() {
  const { together } = await import('./together/client')
  const site = (key) => rooms.rooms.find((item) => item.key === key)
  social = together({
    server: roomHost,
    rooms, scene, cam, ground, p, avatar, tracks,
    sight: blocked,
    environment: roomEnvironment,
    mode: () => mode,
    // Where a room is on the map, and what it is called.
    place(key) {
      const entry = site(key)
      if (!entry) return
      const [l, t, r, d] = entry.site.bounds
      return { x: (l + r) / 2, z: (t + d) / 2, title: entry.title.split(' · ').pop() }
    },
    // Arrive beside another visitor: on clear ground outdoors, or in their room.
    teleport(at) {
      reset()
      dialog.close()
      if (photo) photoMode(false)
      touring = null
      if (at.room) {
        const entry = site(at.room)
        if (entry && rooms.current?.key !== at.room) rooms.visit(entry)
        return
      }
      if (rooms.inside) rooms.leave()
      Object.assign(p, { x: at.x, z: at.z, yaw: at.yaw })
      setMode(0)
      p.pitch = at.pitch
      mapX = undefined
      lastUpdate = -Infinity
    },
    invalidate() {
      drawn = null
      rooms.invalidate()
    },
  })
}
if (localRooms && roomHost) await enableRooms()
await loadingStep()
addEventListener('hashchange', visitLink)
visitLink()
if (!dialog.open && new URLSearchParams(location.search).get('photo') === '1') photoMode(true)
frame(last)
startup = performance.now()
// A page test or a console can read where the visitor is and what was built.
window.explorer = { p, census: ground.census, get mode() { return mode }, rooms, games: play, court, kicker, get social() { return social }, shadows, surfaces, season, snow, weather, tracks, sound: ambient, ground }
$('#loading').remove()
if (import.meta.env.PROD && !localRooms) saveCampus()
if (roomReady) roomReady.then(async (available) => {
  if (!available) return
  try {
    await enableRooms()
    social.link()
  } catch (error) {
    console.warn('Private rooms unavailable', error)
  }
})
