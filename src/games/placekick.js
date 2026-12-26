// Kicking field goals on Powers Field: the tiger, a ball on a tee, and the
// goalposts at the closed end of Princeton Stadium. The rules are in
// kicking.js. This draws them in the campus itself and takes the player's
// presses.
import * as T from 'three'
import {
  aiming, ball as size, kick, kickFor, meter, meterAt, needed, posts, roundCount, roundScore, roundStart, roundSummary, rounds,
  spotFor, sweep, windFor,
} from './kicking'
import { goalFrame, gridiron, powers } from '../fields'
import { snow } from '../season'
import { best } from './scores'
import { $, icon } from '../ui'
import './games.css'

const { damp, lerp, smoothstep } = T.MathUtils

// The goal the tiger kicks at: the north one, with the stands behind it.
export const goal = goalFrame(powers, -1)
// One metre across the goal and one metre out from it, on the map.
const origin = goal.point(0, 0)
const across = goal.point(1, 0).map((v, i) => v - origin[i]), out = goal.point(0, 1).map((v, i) => v - origin[i])
// The way the tiger faces, to look along a direction given in the goal's axes.
const headingOf = (dx, dz) => Math.atan2(dx * across[0] + dz * out[0], -(dx * across[1] + dz * out[1]))

// The tiger stands this far behind the ball, and plants its feet so that
// the right paw swings through it.
const stand = 3, beside = .169, short = .26
// The run to the ball, and the swing of the leg once the tiger is there:
// back, then down through the ball, then up.
const runTime = .7, contactAt = .15
const swingAt = (t) => (t < .07 ? lerp(-.35, -1, t / .07) : t < contactAt ? -1 + ((t - .07) / (contactAt - .07)) ** 2
  : t < .32 ? 1 - (1 - (t - contactAt) / (.32 - contactAt)) ** 2 : 1)

// A football: brown leather, a white stripe near each end, and the laces.
function leather() {
  const canvas = document.createElement('canvas')
  canvas.width = 256
  canvas.height = 128
  const c = canvas.getContext('2d')
  c.fillStyle = '#7b4526'
  c.fillRect(0, 0, 256, 128)
  for (let i = 0; i < 900; i++) {
    c.fillStyle = i % 2 ? '#6c3a1e33' : '#8a502d33'
    c.fillRect((i * 97) % 256, (i * 53) % 128, 3, 2)
  }
  c.fillStyle = '#f4f1e6'
  for (const v of [20, 100]) c.fillRect(0, v, 256, 7)
  c.fillRect(124, 44, 8, 40)
  for (let v = 47; v < 84; v += 7) c.fillRect(116, v, 24, 3)
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  return map
}

// The sounds of the kick, made here and not recorded: the paw on the ball,
// the ball on a post, on the turf and on the seats, and the crowd.
function fieldSounds(wanted) {
  let audio, hiss
  return (what, strength = 1) => {
    if (!wanted?.()) return
    try {
      audio ??= new AudioContext()
      if (audio.state === 'suspended') audio.resume()
      const now = audio.currentTime, gain = audio.createGain()
      gain.connect(audio.destination)
      const loud = Math.min(1, strength)
      if (what === 'cheer' || what === 'groan') {
        if (!hiss) {
          hiss = audio.createBuffer(1, audio.sampleRate * 2, audio.sampleRate)
          const data = hiss.getChannelData(0)
          for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
        }
        // A crowd is a rush of noise that swells and dies: bright for a
        // cheer, low and short for a groan.
        const noise = audio.createBufferSource(), band = audio.createBiquadFilter()
        const [pitch, to, length, level] = what === 'cheer' ? [700, 1500, 1.9, .2] : [420, 240, 1, .13]
        noise.buffer = hiss
        band.type = 'bandpass'
        band.Q.value = .7
        band.frequency.setValueAtTime(pitch, now)
        band.frequency.exponentialRampToValueAtTime(to, now + length * .4)
        gain.gain.setValueAtTime(.0001, now)
        gain.gain.exponentialRampToValueAtTime(level, now + length * .22)
        gain.gain.exponentialRampToValueAtTime(.0001, now + length)
        noise.connect(band).connect(gain)
        noise.start(now)
        noise.stop(now + length + .05)
        return
      }
      const [pitch, fall, length, level, shape] = {
        thump: [130, 48, .16, .7, 'sine'], post: [540, 500, .55, .22, 'triangle'], turf: [110, 60, .12, .35, 'sine'],
        wall: [170, 90, .1, .3, 'triangle'],
      }[what]
      const tone = audio.createOscillator()
      tone.type = shape
      tone.frequency.setValueAtTime(pitch, now)
      tone.frequency.exponentialRampToValueAtTime(fall, now + length)
      gain.gain.setValueAtTime(level * loud, now)
      gain.gain.exponentialRampToValueAtTime(.0001, now + length)
      tone.connect(gain)
      tone.start(now)
      tone.stop(now + length + .02)
    } catch { /* No sound device: the game plays in silence. */ }
  }
}

const arrow = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.5l6.5 8.5h-4.2v10.5h-4.6V11H5.5z" fill="currentColor"/></svg>'

// `surface` gives the height of whatever a ball may land on at a place on
// the map: the turf, or the seats behind the goal. `night` says how dark it
// is, from 0 to 1.
export function placekick({ scene, p, tiger, enter, leave, sound, surface, night }) {
  const play = fieldSounds(sound)
  const world = (x, y, z, to) => to.set(...goal.at(x, y, z))
  const put = (x, z) => {
    const [wx, wz] = goal.point(x, z)
    p.x = wx
    p.z = wz
  }
  // The height of what lies under the ball, above the field. The field
  // itself is level in these axes.
  const under = (x, z) => {
    if (!surface || (Math.abs(x) < gridiron.half && z > 0 && z < 2 * gridiron.end)) return 0
    const [wx, wz] = goal.point(x, z)
    return surface(wx, wz) - goal.floor(x, z)
  }

  // ---- What the game adds to the campus ----
  const skin = new T.MeshLambertMaterial({ map: leather() })
  skin.emissiveMap = skin.map
  skin.emissive.setScalar(0)
  const egg = new T.SphereGeometry(1, 24, 16).scale(size.round, size.long, size.round)
  const blot = new T.CircleGeometry(1, 20).rotateX(-Math.PI / 2)
  function ballModel() {
    const mesh = new T.Mesh(egg, skin)
    const shade = new T.Mesh(blot, new T.MeshBasicMaterial({ color: 0x0a0d0a, transparent: true, opacity: .3, depthWrite: false }))
    mesh.visible = shade.visible = false
    scene.add(mesh, shade)
    return { mesh, shade, spin: new T.Vector3(1, 0, 0), flight: null, clock: 0, heard: 0 }
  }
  // The ball on the tee, and the one kicked before, still on its way.
  let teed = ballModel(), loose = ballModel()
  const tee = new T.Mesh(new T.BoxGeometry(.11, .03, .11), new T.MeshLambertMaterial({ color: 0xe8602c }))
  // The aim line: a strip along the turf from the ball to the goal line,
  // and a bar standing on the goal line where it ends.
  const guideShape = new T.BufferGeometry()
  guideShape.setAttribute('position', new T.BufferAttribute(new Float32Array(24), 3))
  guideShape.setIndex([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7])
  const guide = new T.Mesh(guideShape, new T.MeshBasicMaterial({
    color: 0xfff0c4, transparent: true, opacity: .62, depthWrite: false, side: T.DoubleSide,
    polygonOffset: true, polygonOffsetFactor: -10, polygonOffsetUnits: -20,
  }))
  guide.frustumCulled = false
  // A ribbon at the top of each upright shows the wind.
  const strip = new T.PlaneGeometry(.8, .13).translate(.4, 0, 0)
  const ribbons = [-1, 1].map((side) => {
    const ribbon = new T.Mesh(strip, new T.MeshLambertMaterial({ color: 0xe8602c, side: T.DoubleSide }))
    ribbon.rotation.order = 'YZX'
    ribbon.userData.side = side
    return ribbon
  })
  // A pale streak follows the ball, so that its flight can be read from far off.
  const tail = 18, streak = new T.Line(new T.BufferGeometry(), new T.LineBasicMaterial({ color: 0xfff6dc, transparent: true, opacity: .5 }))
  streak.geometry.setAttribute('position', new T.BufferAttribute(new Float32Array(tail * 3), 3))
  streak.frustumCulled = false
  // After dark the stadium's lamps are on the field. The posts are drawn
  // over again as those lamps would show them, and the ball is lit too.
  const lit = new T.MeshBasicMaterial({ color: 0xb8962c, transparent: true, opacity: 0 })
  const lamplit = new T.Group()
  const half = posts.wide / 2, top = posts.bar + posts.tall
  for (const [from, to, radius] of [
    [[-half, posts.bar, 0], [half, posts.bar, 0], posts.thick + .01],
    [[-half, posts.bar, 0], [-half, top, 0], posts.slim + .01],
    [[half, posts.bar, 0], [half, top, 0], posts.slim + .01],
    [[0, posts.bar, 0], [0, posts.bar - .5, -posts.set], posts.thick + .015],
    [[0, posts.padded, -posts.set], [0, posts.bar - .5, -posts.set], posts.stem + .01],
  ]) {
    const a = new T.Vector3(...goal.at(...from)), b = new T.Vector3(...goal.at(...to))
    const rod = new T.Mesh(new T.CylinderGeometry(radius, radius, a.distanceTo(b), 10), lit)
    rod.position.copy(a).lerp(b, .5)
    rod.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), b.sub(a).normalize())
    lamplit.add(rod)
  }
  for (const thing of [tee, guide, streak, lamplit, ...ribbons]) {
    thing.visible = false
    scene.add(thing)
  }

  // ---- The panel ----
  const panel = document.createElement('div')
  panel.id = 'kicks'
  panel.hidden = true
  panel.innerHTML = `
    <div class="glass tally">
      <span><b id="kickFrom"></b><small id="kickCount"></small></span>
      <ol id="kickPips" aria-hidden="true"></ol>
      <button id="kickEnd" aria-label="End the game" title="End the game (Esc)">${icon('close')}</button>
    </div>
    <p id="kickCall" role="status"></p>
    <div class="glass shot">
      <div class="lie"><b id="kickYards"></b><span id="kickWind"><i>${arrow}</i><em></em></span></div>
      <div class="power leg" aria-hidden="true"><i></i><s></s><b></b><u hidden></u></div>
      <button id="kickGo" class="primary"><span></span><kbd>Space</kbd></button>
      <small id="kickHint">Stop the line where the ball should go. Then hold for power, and let go in the green.</small>
    </div>
    <div class="glass over" hidden>
      <h3 id="kickTotal"></h3>
      <p id="kickBest"></p>
      <button id="kickAgain" class="primary">Kick again</button>
      <button id="kickSwitch"></button>
      <button id="kickDone">Done</button>
    </div>`
  $('#hud').append(panel)
  const part = (id) => panel.querySelector('#' + id)
  const green = panel.querySelector('.power i'), red = panel.querySelector('.power s')
  const fill = panel.querySelector('.power b'), mark = panel.querySelector('.power u')
  red.style.left = meter.hook * 100 + '%'
  const text = (id, value) => {
    const el = part(id)
    if (el.textContent !== value) el.textContent = value
  }
  const label = (value) => {
    const el = panel.querySelector('#kickGo span')
    if (el.textContent !== value) el.textContent = value
  }

  // ---- The state of play ----
  let active = false, state = 'idle', clock = 0, held = 0, level = 0, pressed = false, launched = false
  let r = roundStart('five'), next = kickFor(r), spot = spotFor(next.yards, next.side), wind = windFor(spot, 0), need = 0
  let begins = 0, aim = 0, shot = null, counted = true, called = 0, callUntil = 0, kindNext = 'long', run = null
  // The tiger's pose, eased from frame to frame.
  const pose = { crouch: 0, hands: 1.05, hold: 0, hop: 0 }
  const eye = new T.Vector3(), look = new T.Vector3(), wantEye = new T.Vector3(), wantLook = new T.Vector3()
  const scratch = new T.Vector3(), axis = new T.Vector3()
  let framed = false

  // From the goal to the ball, the way the kicker faces, and to its right.
  function lie() {
    const far = Math.hypot(spot[0], spot[1]), back = [spot[0] / far, spot[1] / far]
    return { far, back, right: [back[1], -back[0]] }
  }
  // Where the tiger waits: behind the ball, a little to the left of it.
  function waits() {
    const { back, right } = lie()
    return [spot[0] + back[0] * stand - right[0] * beside, spot[1] + back[1] * stand - right[1] * beside]
  }
  // The line the ball is to leave along, for an aim.
  function line(value) {
    const dx = value * aiming.span - spot[0], dz = -spot[1], far = Math.hypot(dx, dz)
    return { far, ahead: [dx / far, dz / far], right: [-dz / far, dx / far] }
  }
  const aimNow = () => (state === 'aim' ? sweep(clock, next.pace, begins) : aim)

  function pips() {
    const lives = r.kind === 'long'
    const count = lives ? rounds.long.misses : rounds.five.kicks.length
    part('kickPips').innerHTML = Array.from({ length: count }, (_, i) => `<li class="${lives ? (i < r.missed ? 'out' : '')
      : i < r.results.length ? (r.results[i] ? 'in' : 'out') : i === r.results.length ? 'next' : ''}"></li>`).join('')
  }
  function tell() {
    text('kickFrom', rounds[r.kind].title)
    if (r.kind === 'long') {
      const left = rounds.long.misses - r.missed
      text('kickCount', (r.longest ? 'Longest ' + r.longest + ' yards' : 'Nothing yet') + (r.done ? '' : ' · ' + left + (left === 1 ? ' miss' : ' misses') + ' left'))
    } else {
      const kicks = rounds.five.kicks.length
      text('kickCount', r.done ? r.made + ' of ' + kicks + ' made' : 'Kick ' + (r.kick + 1) + ' of ' + kicks + ' · ' + r.made + ' made')
    }
    pips()
  }
  function call(message, seconds = 1.8) {
    const el = part('kickCall')
    el.textContent = message
    el.classList.toggle('show', !!message)
    callUntil = message ? performance.now() + seconds * 1000 : 0
  }
  // Set the next kick down: the ball, the wind, and what the bar shows.
  function setUp() {
    next = kickFor(r)
    spot = spotFor(next.yards, next.side)
    wind = windFor(spot, next.gust, Math.random(), Math.random())
    need = needed(spot, wind.blow)
    begins = Math.random() * 2
    aim = 0
    launched = false
    text('kickYards', next.yards + ' yards')
    panel.querySelector('#kickWind em').textContent = wind.mph ? 'Wind ' + wind.mph + ' mph' : 'No wind'
    const pointer = panel.querySelector('#kickWind i')
    pointer.style.transform = 'rotate(' + wind.turn.toFixed(3) + 'rad)'
    pointer.style.visibility = wind.mph ? 'visible' : 'hidden'
    // The green runs from what the kick needs to where the leg is too much.
    const from = Math.min(1, need)
    green.style.left = from * 100 + '%'
    green.style.width = Math.max(0, meter.hook - from) * 100 + '%'
    mark.hidden = true
    world(spot[0], .015, spot[1], tee.position)
    tee.rotation.y = -headingOf(0, -1)
    rest()
  }
  // Stand the ball on the tee, leaning back a little towards the kicker.
  function rest() {
    const { right } = lie()
    world(spot[0], size.long + .03, spot[1], teed.mesh.position)
    axis.set(right[0] * across[0] + right[1] * out[0], 0, right[0] * across[1] + right[1] * out[1]).normalize()
    teed.mesh.quaternion.setFromAxisAngle(axis, .22)
    teed.mesh.visible = teed.shade.visible = active
    shadow(teed, spot[0], spot[1])
  }
  function begin(kind) {
    r = roundStart(kind)
    kindNext = kind === 'five' ? 'long' : 'five'
    panel.querySelector('.over').hidden = true
    panel.querySelector('.shot').hidden = false
    text('kickSwitch', rounds[kindNext].title)
    shot = null
    counted = true
    state = 'walk'
    clock = held = level = 0
    pressed = false
    setUp()
    call(kind === 'five' ? 'Five kicks, each from further out' : 'How far can you kick?', 2.4)
    tell()
  }
  function start(kind = 'five') {
    if (!rounds[kind]) kind = 'five'
    stop()
    r = roundStart(kind)
    next = kickFor(r)
    spot = spotFor(next.yards, next.side)
    // Stand behind the first ball before the campus is told, so that going
    // on foot starts from there.
    put(...waits())
    enter()
    active = true
    begin(kind)
    put(...waits())
    Object.assign(p, { yaw: headingOf(-spot[0], -spot[1]), pitch: .1 })
    framed = false
    panel.hidden = false
    document.body.classList.add('shooting')
    tee.visible = true
    for (const ribbon of ribbons) ribbon.visible = true
    loose.mesh.visible = loose.shade.visible = false
  }
  function stop() {
    if (!active) return
    active = false
    state = 'idle'
    pressed = false
    p.lift = undefined
    panel.hidden = true
    document.body.classList.remove('shooting')
    for (const one of [teed, loose]) one.mesh.visible = one.shade.visible = false
    for (const thing of [tee, guide, streak, lamplit, ...ribbons]) thing.visible = false
    call('')
    leave?.()
  }
  function finish() {
    state = 'over'
    const long = r.kind === 'long'
    const record = best('kick.' + r.kind, roundScore(r))
    text('kickTotal', roundSummary(r))
    text('kickBest', (r.run > 2 ? r.run + ' in a row. ' : '') +
      (record.better ? 'A new best!' : record.before ? 'Your best: ' + record.before + (long ? ' yards.' : ' of ' + rounds.five.kicks.length + '.') : ''))
    panel.querySelector('.shot').hidden = true
    panel.querySelector('.over').hidden = false
    teed.mesh.visible = teed.shade.visible = tee.visible = false
    tell()
  }

  // The paw meets the ball: the rules decide where it flies, from the aim,
  // from how long the button was held, and from a little luck in the strike.
  function letFly() {
    launched = true
    shot = kick(spot, aim, level, { wind: wind.blow, wobble: Math.random() * 2 - 1, surface: under })
    counted = false
    ;[teed, loose] = [loose, teed]
    Object.assign(loose, { flight: shot, clock: 0, heard: 0 })
    loose.mesh.visible = loose.shade.visible = true
    teed.mesh.visible = teed.shade.visible = false
    // The ball tumbles end over end, backwards, about the axis across the kick.
    const { right } = line(aim)
    loose.spin.set(right[0] * across[0] + right[1] * out[0], 0, right[0] * across[1] + right[1] * out[1]).normalize()
    play('thump', .5 + level)
  }
  // Let the button go: the tiger runs at the ball along a path that ends
  // on the line of the kick.
  function release(value) {
    level = value
    mark.style.left = level * 100 + '%'
    mark.hidden = false
    part('kickHint').hidden = true
    const { ahead, right } = line(aim)
    const to = [spot[0] - ahead[0] * short - right[0] * beside, spot[1] - ahead[1] * short - right[1] * beside]
    run = { from: goal.coordinates(p.x, p.z), by: [to[0] - ahead[0] * 1.3, to[1] - ahead[1] * 1.3], to, ahead }
    state = 'run'
    clock = 0
  }
  function hold(down) {
    if (!active) return
    if (state === 'over') {
      if (down) begin(r.kind)
      return
    }
    if (down && !pressed) {
      pressed = true
      if (state === 'aim') {
        aim = sweep(clock, next.pace, begins)
        state = 'set'
        clock = 0
        call('')
      } else if (state === 'set') {
        state = 'charge'
        held = 0
      }
    } else if (!down && pressed) {
      pressed = false
      if (state === 'charge') release(meterAt(held))
    }
  }
  const press = part('kickGo')
  press.onpointerdown = (event) => {
    event.preventDefault()
    press.setPointerCapture?.(event.pointerId)
    hold(true)
  }
  press.onpointerup = press.onpointercancel = press.onlostpointercapture = () => hold(false)
  press.oncontextmenu = (event) => event.preventDefault()
  part('kickEnd').onclick = part('kickDone').onclick = stop
  part('kickAgain').onclick = () => begin(r.kind)
  part('kickSwitch').onclick = () => begin(kindNext)

  // One frame of the game. It stands the tiger behind the ball, runs it up
  // and swings its leg, and sets the pose its body takes.
  function step(dt) {
    clock += dt
    const here = goal.coordinates(p.x, p.z)
    let want = { crouch: 0, hands: 1.05, hold: 0, hop: 0 }, ease = 12
    let swing, share = 0, sway = 0, lean = 0
    let face = headingOf(-spot[0], -spot[1])
    if (state === 'walk') {
      // Jog to the next ball.
      const [tx, tz] = waits(), far = Math.hypot(tx - here[0], tz - here[1])
      if (far > .05) {
        const stride = Math.min(far, 6.4 * dt)
        put(here[0] + (tx - here[0]) / far * stride, here[1] + (tz - here[1]) / far * stride)
        p.yaw = headingOf(tx - here[0], tz - here[1])
        p.lift = undefined
        return true
      }
      state = 'aim'
      clock = 0
    }
    if (state === 'charge') {
      held += dt
      const full = meterAt(held)
      want = { crouch: .04 + .13 * full, hands: 1.05, hold: .25 * full, hop: 0 }
      lean = -.05 * full
      // A leg wound up too long swings anyway, with everything in it.
      if (held > meter.fill + .12) {
        pressed = false
        release(1)
      }
    }
    if (state === 'run') {
      const u = Math.min(1, clock / runTime), s = u ** 1.35, { from, by, to, ahead } = run
      const at = (k) => (1 - s) ** 2 * from[k] + 2 * s * (1 - s) * by[k] + s * s * to[k]
      const x = at(0), z = at(1)
      p.yaw = u < 1 ? headingOf(x - here[0] || ahead[0], z - here[1] || ahead[1]) : headingOf(...ahead)
      put(x, z)
      p.lift = undefined
      if (u >= 1) {
        state = 'strike'
        clock = 0
      }
      return true
    }
    if (state === 'strike') {
      const t = clock
      swing = swingAt(t)
      share = 1 - smoothstep(t, .5, .75)
      sway = -.5 * swing * share
      lean = .12 * smoothstep(swing, -.2, 1) * share
      want = { crouch: .05 * (1 - smoothstep(t, .1, .3)), hands: 1.2, hold: .7 * share,
        hop: .07 * smoothstep(t, contactAt, .3) * (1 - smoothstep(t, .36, .55)) }
      ease = 40
      face = headingOf(...run.ahead)
      if (!launched && t >= contactAt) letFly()
      if (t > .8) {
        state = 'watch'
        clock = 0
      }
    }
    if (shot && !counted && loose.clock >= shot.settles) {
      // The kick is decided.
      counted = true
      called = 0
      roundCount(r, shot)
      call(shot.call + (shot.good && r.streak >= 3 ? ' ' + r.streak + ' in a row.' : ''), 2.2)
      play(shot.good ? 'cheer' : 'groan')
      tell()
    }
    if (state === 'watch') {
      face = headingOf(...run.ahead)
      if (counted) {
        called += dt
        // Both arms up, as the officials signal a good kick. Or not.
        want = shot.good ? { crouch: 0, hands: 1.95, hold: 1, hop: called < 1.3 ? .1 * Math.abs(Math.sin(called * 7)) : 0 }
          : { crouch: .1, hands: .95, hold: .3, hop: 0 }
        ease = shot.good ? 26 : 8
        if (called > 1.9) {
          if (r.done) finish()
          else {
            setUp()
            state = 'walk'
            clock = 0
          }
        }
      }
    }
    const turn = Math.atan2(Math.sin(face - p.yaw), Math.cos(face - p.yaw))
    p.yaw += turn * Math.min(1, dt * 12)
    for (const key of ['crouch', 'hands', 'hold', 'hop']) pose[key] = damp(pose[key], want[key], ease, dt)
    p.lift = { crouch: pose.crouch, hands: pose.hands, hold: pose.hold, hop: pose.hop, squeeze: 0,
      kick: share > 0 ? swing : undefined, leg: share, sway, lean }
    return true
  }
  function shadow({ mesh, shade }, x, z) {
    const floor = under(x, z), [, y] = goal.at(x, floor, z)
    const height = Math.max(0, mesh.position.y - y - size.size)
    shade.position.set(mesh.position.x, y + .03, mesh.position.z)
    shade.scale.setScalar(size.size * (1.1 + .12 * Math.min(height, 12)))
    shade.material.opacity = .34 / (1 + .5 * height)
  }
  // Draw the aim line for an aim. A pale line is lost on snow, so there it
  // is orange, and so is the streak behind the ball.
  function drawGuide(value) {
    const white = snow.lying.value > .4
    guide.material.color.set(white ? 0xd9531e : 0xfff0c4)
    streak.material.color.set(white ? 0xd9531e : 0xfff6dc)
    const { far, ahead, right } = line(value), points = guideShape.attributes.position
    const corner = (i, x, y, z) => {
      world(x, y, z, scratch)
      points.setXYZ(i, scratch.x, scratch.y, scratch.z)
    }
    const from = .7, near = .05, wide = Math.max(.1, .0045 * far), end = [value * aiming.span, 0]
    const start = [spot[0] + ahead[0] * from, spot[1] + ahead[1] * from]
    corner(0, start[0] - right[0] * near, .035, start[1] - right[1] * near)
    corner(1, start[0] + right[0] * near, .035, start[1] + right[1] * near)
    corner(2, end[0] + right[0] * wide, .035, end[1] + right[1] * wide)
    corner(3, end[0] - right[0] * wide, .035, end[1] - right[1] * wide)
    const tall = posts.bar + posts.tall + .6
    corner(4, end[0] - wide, 0, 0)
    corner(5, end[0] + wide, 0, 0)
    corner(6, end[0] + wide, tall, 0)
    corner(7, end[0] - wide, tall, 0)
    points.needsUpdate = true
  }
  // Move what flies and flutters, and set the view. Called once the tiger
  // has been posed, so that the camera here is the one the frame is drawn with.
  function view(cam, dt) {
    const flying = loose.flight && loose.mesh.visible
    let ballAt
    if (flying) {
      loose.clock += dt
      const { knocks } = loose.flight
      while (loose.heard < knocks.length && knocks[loose.heard][0] <= loose.clock) {
        const [, what, speed] = knocks[loose.heard++]
        play(what, speed / 12)
      }
      ballAt = loose.flight.at(loose.clock)
      const before = scratch.copy(loose.mesh.position)
      world(...ballAt, loose.mesh.position)
      const moved = before.distanceTo(loose.mesh.position)
      if (loose.clock > dt) loose.mesh.rotateOnWorldAxis(loose.spin, Math.min(.9, moved / size.long * .16))
      shadow(loose, ballAt[0], ballAt[2])
      // The streak: where the ball has been in the last third of a second.
      const trail = streak.geometry.attributes.position
      for (let i = 0; i < tail; i++) {
        world(...loose.flight.at(Math.max(0, loose.clock - i * .02)), scratch)
        trail.setXYZ(i, scratch.x, scratch.y, scratch.z)
      }
      trail.needsUpdate = true
      if (loose.clock >= loose.flight.time + .6) loose.mesh.visible = loose.shade.visible = false
    }
    streak.visible = !!flying && loose.mesh.visible && loose.clock < loose.flight.settles + .5
    // The ball waits on the tee until the paw reaches it.
    teed.mesh.visible = teed.shade.visible = tee.visible && !launched && state !== 'over'
    // The ribbons stream with the wind and hang when there is none.
    const now = performance.now() / 1000, blow = wind.blow
    const way = Math.atan2(-(blow[0] * across[1] + blow[1] * out[1]), blow[0] * across[0] + blow[1] * out[0])
    for (const ribbon of ribbons) {
      const { side } = ribbon.userData, strength = Math.min(1, wind.speed / 6)
      world(side * posts.wide / 2, posts.bar + posts.tall, 0, ribbon.position)
      ribbon.rotation.y = way + .12 * strength * Math.sin(now * 6.1 + side)
      ribbon.rotation.z = -lerp(1.4, .16, strength) + .1 * Math.sin(now * 9.3 + side * 2)
      ribbon.rotation.x = .5 * Math.sin(now * 7.7 + side)
    }
    const dark = Math.min(1, Math.max(0, night?.() ?? 0))
    lamplit.visible = dark > .02
    lit.opacity = .92 * dark
    skin.emissive.setScalar(.6 * dark)
    const aimed = state === 'aim' || state === 'set' || state === 'charge'
    guide.visible = aimed
    if (aimed) drawGuide(aimNow())
    if (callUntil && performance.now() > callUntil) call('')
    fill.style.width = (state === 'charge' ? meterAt(held) : state === 'run' || state === 'strike' ? level : 0) * 100 + '%'
    label(state === 'aim' ? 'Set the aim' : state === 'set' ? 'Hold for power' : state === 'charge' ? 'Let go to kick' : state === 'walk' ? 'Next kick' : '…')

    // Behind the kicker and to its right, high enough that the ball on its
    // tee stands clear above the panel and the whole of the posts is seen.
    // The view looks down the field, not at the posts, so that it is the
    // same from either hash.
    const { back, right } = lie(), tall = cam.aspect < 1
    const behind = tall ? 14 : 12, high = tall ? 4.8 : 4.2, side = tall ? 1.9 : 2.9, ahead = 40
    const from = [spot[0] + back[0] * behind + right[0] * side, spot[1] + back[1] * behind + right[1] * side]
    world(from[0], high, from[1], wantEye)
    world(from[0] - back[0] * ahead, high - ahead * .196, from[1] - back[1] * ahead, wantLook)
    let quick = 3.2
    if (flying && (state === 'strike' || state === 'watch')) {
      // Follow the ball down the field, and stop short of the goal line to
      // watch it over the bar.
      const [bx, by, bz] = ballAt
      const z = Math.min(from[1], Math.max(9, bz + 12))
      const share = 1 - smoothstep(z, 9, from[1])
      world(lerp(from[0], bx * .5, share), high + Math.min(3, by * .2) * share, z, wantEye)
      world(bx, Math.max(1.2, by), bz, scratch)
      wantLook.lerp(scratch, .85)
      quick = 4.2
    }
    if (!framed) {
      eye.copy(wantEye)
      look.copy(wantLook)
      framed = true
    } else {
      eye.x = damp(eye.x, wantEye.x, quick, dt)
      eye.y = damp(eye.y, wantEye.y, quick, dt)
      eye.z = damp(eye.z, wantEye.z, quick, dt)
      look.x = damp(look.x, wantLook.x, 6, dt)
      look.y = damp(look.y, wantLook.y, 6, dt)
      look.z = damp(look.z, wantLook.z, 6, dt)
    }
    cam.position.copy(eye)
    cam.lookAt(look)
    tiger.visible = true
  }

  return {
    start,
    stop,
    hold,
    step,
    view,
    // Let go of a leg wound up without kicking, as when the window loses focus.
    cancel() {
      if (state === 'charge') {
        state = 'set'
        held = 0
      }
      pressed = false
    },
    fov: (aspect) => (aspect < 1 ? 64 : 56),
    // On the field, on foot, to be asked to play.
    near(x, z) {
      const [wide, deep] = goal.coordinates(x, z)
      return Math.abs(wide) < gridiron.half + 5 && deep > -3 && deep < 2 * gridiron.end + 3
    },
    get active() {
      return active
    },
    // What a page test can read of the game.
    get state() {
      return { active, phase: state, kind: r.kind, kick: r.kick, made: r.made, missed: r.missed, longest: r.longest, yards: next.yards,
        spot: [...spot], aim: aimNow(), level: state === 'charge' ? meterAt(held) : level, need, wind: { ...wind },
        last: shot && counted ? { good: shot.good, call: shot.call } : null, ball: (launched ? loose : teed).mesh.position.toArray() }
    },
  }
}
