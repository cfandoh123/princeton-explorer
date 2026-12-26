// Shooting baskets on the Outdoor Court: the tiger, a ball, and the north
// basket under the wall of Dillon's pool wing. The rules are in hoops.js.
// This draws them in the campus itself and takes the player's presses.
import * as T from 'three'
import { basket, meter, meterAt, releaseAt, roundCount, roundStart, roundSummary, rounds, shoot, standFor } from './hoops'
import { fromBasket, netShape, pit } from '../pit'
import { best } from './scores'
import { $, icon } from '../ui'
import './games.css'

const { clamp, damp, lerp, smoothstep } = T.MathUtils

// The tiger's arms turn at the shoulder, 1.38 m up, and with the paws
// brought together reach .53 m from it. The body stands .11 m into its
// stride. From these, where a ball held in the paws is, as metres ahead of
// the feet and above the floor.
function inPaws(height, sink) {
  const reach = clamp((height + .11 + sink - 1.382) / .53, -1, 1)
  const high = smoothstep(height, 1.2, 1.7)
  return [.53 * Math.sqrt(1 - reach * reach) + .015 + .03 * high, height + .03 + .09 * high]
}

// A ball with its seams painted on.
function leather() {
  const canvas = document.createElement('canvas')
  canvas.width = 256
  canvas.height = 128
  const c = canvas.getContext('2d')
  c.fillStyle = '#d6682a'
  c.fillRect(0, 0, 256, 128)
  // A little mottling, so that the ball can be seen to spin.
  for (let i = 0; i < 900; i++) {
    c.fillStyle = i % 2 ? '#c95e2422' : '#e2793822'
    c.fillRect((i * 97) % 256, (i * 53) % 128, 3, 2)
  }
  c.strokeStyle = '#2b1a12'
  c.lineWidth = 4
  for (const u of [0, 64, 128, 192, 256]) {
    c.beginPath()
    c.moveTo(u, 0)
    c.lineTo(u, 128)
    c.stroke()
  }
  for (const v of [36, 92]) {
    c.beginPath()
    c.moveTo(0, v)
    c.lineTo(256, v)
    c.stroke()
  }
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  return map
}

// The sounds of the court, made here and not recorded: the ball on the
// floor, on the iron and on the glass, and the net.
function courtSounds(wanted) {
  let audio, hiss
  return (what, strength = 1) => {
    if (!wanted?.()) return
    try {
      audio ??= new AudioContext()
      if (audio.state === 'suspended') audio.resume()
      const now = audio.currentTime, out = audio.createGain()
      out.connect(audio.destination)
      const loud = Math.min(1, strength)
      if (what === 'net') {
        if (!hiss) {
          hiss = audio.createBuffer(1, audio.sampleRate * .4, audio.sampleRate)
          const data = hiss.getChannelData(0)
          for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
        }
        const noise = audio.createBufferSource(), band = audio.createBiquadFilter()
        noise.buffer = hiss
        band.type = 'bandpass'
        band.Q.value = .9
        band.frequency.setValueAtTime(3400, now)
        band.frequency.exponentialRampToValueAtTime(900, now + .3)
        out.gain.setValueAtTime(.0001, now)
        out.gain.exponentialRampToValueAtTime(.22 * loud, now + .04)
        out.gain.exponentialRampToValueAtTime(.0001, now + .34)
        noise.connect(band).connect(out)
        noise.start(now)
        noise.stop(now + .36)
        return
      }
      // A struck thing rings at its own pitch and dies away.
      const [pitch, fall, length, level, shape] = {
        floor: [150, 62, .16, .5, 'sine'], wall: [120, 70, .12, .4, 'sine'], iron: [640, 590, .2, .16, 'triangle'],
        glass: [260, 200, .12, .3, 'triangle'],
      }[what]
      const tone = audio.createOscillator()
      tone.type = shape
      tone.frequency.setValueAtTime(pitch, now)
      tone.frequency.exponentialRampToValueAtTime(fall, now + length)
      out.gain.setValueAtTime(level * loud, now)
      out.gain.exponentialRampToValueAtTime(.0001, now + length)
      tone.connect(out)
      tone.start(now)
      tone.stop(now + length + .02)
    } catch { /* No sound device: the game plays in silence. */ }
  }
}

export function shootout({ scene, p, tiger, enter, leave, sound }) {
  const hoop = pit.baskets[0]
  const play = courtSounds(sound)
  const floor = () => pit.floor
  const world = (x, y, z, out) => {
    const [wx, wz] = fromBasket(hoop, x, z)
    return out.set(wx, floor() + y, wz)
  }

  // ---- What the game adds to the campus ----
  const skin = new T.MeshLambertMaterial({ map: leather() })
  const round = new T.SphereGeometry(basket.ball, 28, 18)
  const blot = new T.CircleGeometry(1, 20).rotateX(-Math.PI / 2)
  function ballModel() {
    const mesh = new T.Mesh(round, skin)
    const shade = new T.Mesh(blot, new T.MeshBasicMaterial({ color: 0x0a0d0a, transparent: true, opacity: .3, depthWrite: false }))
    mesh.visible = shade.visible = false
    scene.add(mesh, shade)
    return { mesh, shade, spin: new T.Vector3(1, 0, 0), flight: null, clock: 0 }
  }
  // The ball in play, and the one from the shot before, still bouncing away.
  let ball = ballModel(), loose = ballModel()
  const nets = pit.baskets.map((at) => {
    const net = new T.Mesh(netShape(), new T.MeshLambertMaterial({ color: 0xf3f1e8, side: T.DoubleSide }))
    net.userData.swing = 0
    scene.add(net)
    return { net, at }
  })
  const hang = () => {
    for (const { net, at } of nets) net.position.set(at.x, floor() + basket.height, at.z)
  }
  hang()

  // ---- The panel ----
  const panel = document.createElement('div')
  panel.id = 'court'
  panel.hidden = true
  panel.innerHTML = `
    <div class="glass tally">
      <span><b id="courtFrom"></b><small id="courtCount"></small></span>
      <ol id="courtPips" aria-hidden="true"></ol>
      <button id="courtEnd" aria-label="End the game" title="End the game (Esc)">${icon('close')}</button>
    </div>
    <p id="courtCall" role="status"></p>
    <div class="glass shot">
      <div class="power" aria-hidden="true"><i></i><b></b><u hidden></u></div>
      <button id="courtShoot" class="primary"><span>Hold to shoot</span><kbd>Space</kbd></button>
      <small id="courtHint">Let go when the bar reaches the green</small>
    </div>
    <div class="glass over" hidden>
      <h3 id="courtTotal"></h3>
      <p id="courtBest"></p>
      <button id="courtAgain" class="primary">Shoot again</button>
      <button id="courtSwitch"></button>
      <button id="courtDone">Done</button>
    </div>`
  $('#hud').append(panel)
  const part = (id) => panel.querySelector('#' + id)
  const sweet = panel.querySelector('.power i'), fill = panel.querySelector('.power b'), mark = panel.querySelector('.power u')
  sweet.style.left = (meter.sweet - meter.green) * 100 + '%'
  sweet.style.width = 2 * meter.green * 100 + '%'
  const text = (id, value) => {
    const el = part(id)
    if (el.textContent !== value) el.textContent = value
  }

  // ---- The state of play ----
  let active = false, state = 'idle', clock = 0, held = 0, level = 0, pressed = false
  let r = roundStart('line'), stand = [0, 4.5], shot = null, counted = true, callUntil = 0, kindNext = 'line'
  // The tiger's pose, eased from frame to frame.
  const pose = { crouch: 0, hands: 1.15, hold: 0, hop: 0, squeeze: 1 }
  const eye = new T.Vector3(), aim = new T.Vector3(), wantEye = new T.Vector3(), wantAim = new T.Vector3()
  const spot = new T.Vector3(), scratch = new T.Vector3()
  let framed = false

  const facing = () => Math.atan2(hoop.x - p.x, p.z - hoop.z)
  function pips() {
    const { shots } = rounds[r.kind]
    part('courtPips').innerHTML = Array.from({ length: shots }, (_, i) =>
      `<li class="${i < r.results.length ? (r.results[i] ? 'in' : 'out') : i === r.results.length ? 'next' : ''}"></li>`).join('')
  }
  function tell() {
    const { title, shots, worth } = rounds[r.kind]
    text('courtFrom', title)
    text('courtCount', r.done ? r.made + ' of ' + shots + ' made'
      : 'Shot ' + (r.shot + 1) + ' of ' + shots + ' · ' + (worth > 1 ? r.points + ' points' : r.made + ' made'))
    pips()
  }
  function call(message, seconds = 1.6) {
    const el = part('courtCall')
    el.textContent = message
    el.classList.toggle('show', !!message)
    callUntil = message ? performance.now() + seconds * 1000 : 0
  }
  function place() {
    stand = standFor(r)
    const [x, z] = fromBasket(hoop, stand[0], stand[1])
    return spot.set(x, 0, z)
  }
  function begin(kind) {
    r = roundStart(kind)
    kindNext = kind === 'line' ? 'three' : 'line'
    panel.querySelector('.over').hidden = true
    panel.querySelector('.shot').hidden = false
    text('courtSwitch', rounds[kindNext].title)
    shot = null
    counted = true
    mark.hidden = true
    state = 'ready'
    clock = held = level = 0
    pressed = false
    call(kind === 'line' ? 'Ten free throws' : 'Ten threes, two from each spot', 2.2)
    tell()
  }
  function start(kind = 'line') {
    if (!rounds[kind]) kind = 'line'
    stop()
    r = roundStart(kind)
    place()
    // Stand at the first place before the campus is told, so that going on
    // foot starts from there.
    Object.assign(p, { x: spot.x, z: spot.z })
    enter()
    begin(kind)
    Object.assign(p, { x: spot.x, z: spot.z, yaw: facing(), pitch: .1 })
    active = true
    framed = false
    hang()
    panel.hidden = false
    document.body.classList.add('shooting')
    ball.mesh.visible = ball.shade.visible = true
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
    for (const one of [ball, loose]) one.mesh.visible = one.shade.visible = false
    call('')
    leave?.()
  }
  function finish() {
    state = 'over'
    const { shots, worth } = rounds[r.kind]
    const record = best('hoops.' + r.kind, worth > 1 ? r.points : r.made)
    text('courtTotal', roundSummary(r))
    text('courtBest', (r.run > 2 ? 'Best run: ' + r.run + ' in a row. ' : '') + (r.swishes ? r.swishes + (r.swishes > 1 ? ' swishes. ' : ' swish. ') : '') +
      (record.better ? 'A new best!' : record.before ? 'Your best: ' + record.before + (worth > 1 ? ' points.' : ' of ' + shots + '.') : ''))
    panel.querySelector('.shot').hidden = true
    panel.querySelector('.over').hidden = false
    tell()
  }

  // Let the ball go: the rules decide where it flies from how long the
  // button was held, and a little luck in the release.
  function letGo() {
    shot = shoot(stand, rounds[r.kind].loft, level, Math.random() * 2 - 1, hoop.wall)
    counted = false
    state = 'flight'
    clock = 0
    ;[ball, loose] = [loose, ball]
    loose.flight = shot
    loose.clock = 0
    loose.heard = 0
    // Leave a mark on the bar where the button was let go.
    mark.style.left = level * 100 + '%'
    mark.hidden = false
    loose.mesh.visible = loose.shade.visible = true
    ball.mesh.visible = ball.shade.visible = false
    // Backspin, about the axis across the shot.
    world(stand[0], 0, stand[1], scratch)
    loose.spin.set(hoop.z - scratch.z, 0, scratch.x - hoop.x).normalize()
  }
  function hold(down) {
    if (!active) return
    if (state === 'over') {
      if (down) begin(r.kind)
      return
    }
    if (down && !pressed && state === 'ready') {
      pressed = true
      state = 'charge'
      held = 0
      call('')
    } else if (!down && pressed) {
      pressed = false
      if (state === 'charge') {
        level = meterAt(held)
        state = 'release'
        clock = 0
        // The way to shoot needs saying only once.
        part('courtHint').hidden = true
      }
    }
  }
  const press = part('courtShoot')
  press.onpointerdown = (event) => {
    event.preventDefault()
    press.setPointerCapture?.(event.pointerId)
    hold(true)
  }
  press.onpointerup = press.onpointercancel = press.onlostpointercapture = () => hold(false)
  press.oncontextmenu = (event) => event.preventDefault()
  part('courtEnd').onclick = part('courtDone').onclick = stop
  part('courtAgain').onclick = () => begin(r.kind)
  part('courtSwitch').onclick = () => begin(kindNext)

  // One frame of the game. It stands the tiger where it shoots from, or
  // walks it to the next place, and sets the pose its body takes.
  function step(dt) {
    clock += dt
    const [tx, tz] = [place().x, spot.z]
    const far = Math.hypot(tx - p.x, tz - p.z)
    let want = { crouch: .05, hands: 1.15, hold: 1, hop: 0 }, ease = 14
    if (far > .04 && (state === 'ready' || state === 'walk')) {
      // Jog to the next place round the arc.
      state = 'walk'
      const stride = Math.min(far, 4.6 * dt)
      p.x += (tx - p.x) / far * stride
      p.z += (tz - p.z) / far * stride
      p.lift = undefined
      pose.hold = 0
      ball.mesh.visible = ball.shade.visible = false
      return true
    }
    if (state === 'walk') {
      state = 'ready'
      clock = 0
    }
    // Turn to the basket.
    const turn = Math.atan2(Math.sin(facing() - p.yaw), Math.cos(facing() - p.yaw))
    p.yaw += turn * Math.min(1, dt * 12)
    if (state === 'charge') {
      held += dt
      const full = meterAt(held)
      want = { crouch: .08 + .3 * smoothstep(full, 0, .85), hands: 1.15 + .12 * full, hold: 1, hop: 0 }
      // A ball held too long goes anyway.
      if (held > meter.fill + .12) {
        pressed = false
        level = 1
        state = 'release'
        clock = 0
      }
    } else if (state === 'release') {
      // Up out of the crouch: the arms lift, the feet leave the floor.
      const t = clock / releaseAt
      want = { crouch: 0, hands: lerp(1.25, 1.7, smoothstep(t, 0, 1)), hold: 1, hop: .13 * smoothstep(t, .2, 1) }
      ease = 40
      if (clock >= releaseAt) letGo()
    } else if (state === 'flight') {
      // Hold the follow-through, come down, and wait for the ball.
      const t = clock
      want = { crouch: .04 * smoothstep(t, .2, .4), hands: lerp(1.76, 1.15, smoothstep(t, .55, 1)),
        hold: 1 - smoothstep(t, .75, 1.15), hop: .13 * (1 - smoothstep(t, .05, .3)) }
      ease = 22
      if (!counted && t >= shot.settles) {
        counted = true
        roundCount(r, shot)
        const { worth } = rounds[r.kind]
        call(shot.call + (shot.made && r.streak >= 3 ? ' ' + r.streak + ' in a row.' : shot.made && worth > 1 ? ' +' + worth : ''))
        if (shot.made) {
          nets[0].net.userData.swing = shot.swish ? 1 : .7
          play('net')
        }
        tell()
      }
      // The next ball comes once this one is through, or well on its way out.
      if (counted && t >= Math.min(shot.time, shot.settles + (shot.made ? .75 : 1.05))) {
        if (r.done) finish()
        else {
          state = 'ready'
          clock = 0
        }
      }
    } else if (state === 'over') want = { crouch: 0, hands: 1.15, hold: 0, hop: 0 }
    for (const key of ['crouch', 'hands', 'hold', 'hop']) pose[key] = damp(pose[key], want[key], ease, dt)
    p.lift = { crouch: pose.crouch, hands: pose.hands, hold: pose.hold, hop: pose.hop, squeeze: 1 }
    // The ball in the paws, until it is let go.
    const holding = state === 'ready' || state === 'charge' || state === 'release'
    ball.mesh.visible = ball.shade.visible = holding && pose.hold > .7
    if (holding) {
      const [ahead, up] = inPaws(pose.hands, .46 * pose.crouch)
      const sin = Math.sin(p.yaw), cos = Math.cos(p.yaw)
      ball.mesh.position.set(p.x + sin * ahead, floor() + up + pose.hop, p.z - cos * ahead)
      shadow(ball)
    }
    return true
  }
  function shadow({ mesh, shade }) {
    const height = Math.max(0, mesh.position.y - floor() - basket.ball)
    shade.position.set(mesh.position.x, floor() + .02, mesh.position.z)
    shade.scale.setScalar(basket.ball * (1.05 + .3 * height))
    shade.material.opacity = .34 / (1 + .9 * height)
  }
  // Move what flies and swings, and set the view. Called once the tiger
  // has been posed, so that the camera here is the one the frame is drawn with.
  function view(cam, dt) {
    if (loose.flight && loose.mesh.visible) {
      loose.clock += dt
      // The knocks of the ball, as it reaches each.
      const { knocks } = loose.flight
      while (loose.heard < knocks.length && knocks[loose.heard][0] <= loose.clock) {
        const [, what, speed] = knocks[loose.heard++]
        play(what, speed / 6)
      }
      const [x, y, z] = loose.flight.at(loose.clock)
      const before = scratch.copy(loose.mesh.position)
      world(x, y, z, loose.mesh.position)
      const moved = before.distanceTo(loose.mesh.position)
      if (loose.clock > dt) loose.mesh.rotateOnWorldAxis(loose.spin, -Math.min(.9, moved / basket.ball * .55))
      shadow(loose)
      if (loose.clock >= loose.flight.time + .4) loose.mesh.visible = loose.shade.visible = false
    }
    for (const { net } of nets) {
      const swing = net.userData.swing
      if (swing > .002) {
        net.userData.swing = swing * Math.exp(-3.2 * dt)
        const wave = Math.sin(performance.now() * .024) * swing
        net.scale.set(1 - .12 * swing + .07 * wave, 1 + .3 * swing - .1 * wave, 1 - .12 * swing - .07 * wave)
      } else if (swing) {
        net.userData.swing = 0
        net.scale.set(1, 1, 1)
      }
    }
    if (callUntil && performance.now() > callUntil) call('')
    fill.style.width = (state === 'charge' ? meterAt(held) : state === 'release' ? level : 0) * 100 + '%'
    // Behind the shooter and a little to one side, high enough to see the
    // ring over its head. The view follows the ball a little way.
    place()
    const dx = hoop.x - spot.x, dz = hoop.z - spot.z, far = Math.hypot(dx, dz)
    const ux = dx / far, uz = dz / far, back = 6.2, high = 2.7, side = cam.aspect < 1 ? 1.1 : 1.8
    wantEye.set(spot.x - ux * back - uz * side, floor() + high, spot.z - uz * back + ux * side)
    // Looking down a little, so that the tiger stands clear above the panel
    // and the top of the ball's arc is still in the picture.
    wantAim.set(spot.x + ux * far * .5, floor() + high - (back + far * .5) * .2, spot.z + uz * far * .5)
    if (state === 'flight' && loose.mesh.visible) wantAim.lerp(loose.mesh.position, .25)
    if (!framed) {
      eye.copy(wantEye)
      aim.copy(wantAim)
      framed = true
    } else {
      eye.x = damp(eye.x, wantEye.x, 3.2, dt)
      eye.y = damp(eye.y, wantEye.y, 3.2, dt)
      eye.z = damp(eye.z, wantEye.z, 3.2, dt)
      aim.x = damp(aim.x, wantAim.x, 5, dt)
      aim.y = damp(aim.y, wantAim.y, 5, dt)
      aim.z = damp(aim.z, wantAim.z, 5, dt)
    }
    cam.position.copy(eye)
    cam.lookAt(aim)
    tiger.visible = true
  }

  return {
    start,
    stop,
    hold,
    step,
    view,
    // Let go of a held ball without shooting, as when the window loses focus.
    cancel() {
      if (state === 'charge') {
        state = 'ready'
        held = 0
      }
      pressed = false
    },
    // A longer lens than the walking view, to bring the basket closer.
    fov: (aspect) => (aspect < 1 ? 58 : 50),
    // Near enough to the court, on foot, to be asked to play.
    near: (x, z) => Math.hypot(x - pit.x, z - pit.z) < 19,
    get active() {
      return active
    },
    // What a page test can read of the game.
    get state() {
      return { active, phase: state, kind: r.kind, shot: r.shot, made: r.made, points: r.points, level: state === 'charge' ? meterAt(held) : level,
        stand: [...stand], last: shot && counted ? { made: shot.made, call: shot.call } : null, ball: loose.mesh.position.toArray() }
    },
  }
}
