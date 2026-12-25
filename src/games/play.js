import { $, modal, dialog, icon } from '../ui'
import './games.css'
import { basket, freeThrow, made, meter } from './hoops'
import {
  bonfireDrop, bonfireStart, course, crewPhase, crewPull, crewStart, crewStep, kick, kicks, posts, split, swing, tiers, trail,
  trailRead,
} from './rules'

// The five games, in the order of the list. Each note is a sentence about
// the place it is played, kept to what is widely recorded.
export const games = [
  { key: 'hoops', title: 'Free throws', where: 'Jadwin Gymnasium', goal: 'Five shots from the line',
    note: 'The basketball floor of Jadwin Gymnasium has been Carril Court since 2009, named for the coach Pete Carril.' },
  { key: 'crew', title: 'Crew sprint', where: 'Lake Carnegie', goal: 'Pull on the catch for 200 metres',
    note: 'Lake Carnegie was made for rowing. Andrew Carnegie paid for it, and it opened in December 1906.' },
  { key: 'bonfire', title: 'Bonfire', where: 'Cannon Green', goal: 'Stack ten tiers and light it',
    note: 'When the football team beats both Harvard and Yale in one season, a bonfire is built on Cannon Green.' },
  { key: 'kick', title: 'Field goal', where: 'Princeton Stadium', goal: 'Three kicks, each from further out',
    note: 'Princeton Stadium opened in 1998 on the ground where Palmer Stadium had stood.' },
  { key: 'trail', title: 'Tiger trail', where: 'Across the campus', goal: 'Eight clues, eight buildings',
    note: 'A walk from the front of the campus down to the lake.' },
]

const store = (key, value) => {
  try {
    if (value === undefined) return localStorage.getItem('princeton.game.' + key)
    localStorage.setItem('princeton.game.' + key, value)
  } catch { /* A private tab keeps nothing, and the games still play. */ }
  return null
}
const clockTime = (seconds) => Math.floor(seconds / 60) + ':' + (seconds % 60).toFixed(1).padStart(4, '0')

// Where on the campus two of the games are offered to someone walking by.
const green = [-270, -246]

export function gamesUI({ gap, buildings, announce }) {
  let frame, stopGame, found = 0, walking = false
  const stadium = buildings.find((b) => b.campus && b.name === 'Princeton Stadium')
  const targets = trail.map((stop) => buildings.filter((b) => b.campus && b.name === stop.at))
  const saved = (store('trail') || '').split(':')
  walking = saved[0] === '1'
  found = trailRead(saved[1])
  const keep = () => store('trail', (walking ? '1' : '0') + ':' + found)
  const chip = document.createElement('button')
  chip.id = 'trail'
  chip.className = 'glass'
  $('#hud').append(chip)
  chip.onclick = () => open('trail')
  function badge() {
    chip.hidden = !walking
    chip.innerHTML = icon('games') + '<span>Tiger trail · clue ' + Math.min(trail.length, found + 1) + ' of ' + trail.length + '</span>'
  }
  badge()

  // Put a canvas, a line of status and one large button in the dialog, and
  // run draw every frame until the dialog closes. press handles a tap of
  // the button, the Space bar or Enter.
  function stage(game, extra, press, draw) {
    stop()
    modal(game.title, `<canvas id="gameView" width="720" height="440" aria-hidden="true"></canvas>${extra}
      <p id="gameStatus" role="status"></p><button id="gameAct" class="primary"></button>`, 'games')
    document.body.classList.add('gaming')
    const canvas = $('#gameView'), c = canvas.getContext('2d'), act = $('#gameAct')
    let last = performance.now(), fired = -Infinity, pointer = false
    const fire = () => {
      const now = performance.now()
      if (now - fired < 90) return
      fired = now
      press()
    }
    act.onpointerdown = (event) => {
      event.preventDefault()
      pointer = true
      fire()
    }
    act.onclick = () => {
      if (pointer) pointer = false
      else fire()
    }
    const down = (event) => {
      if ((event.code !== 'Space' && event.code !== 'Enter') || event.repeat || event.target.closest?.('#close, a')) return
      event.preventDefault()
      fire()
    }
    const up = (event) => {
      if (event.code === 'Space') event.preventDefault()
    }
    dialog.addEventListener('keydown', down)
    dialog.addEventListener('keyup', up)
    const tick = (now) => {
      if (!dialog.open || !canvas.isConnected) return stop()
      const dt = Math.min(.1, (now - last) / 1000)
      last = now
      c.setTransform(2, 0, 0, 2, 0, 0)
      draw(c, dt, now / 1000)
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    stopGame = () => {
      cancelAnimationFrame(frame)
      dialog.removeEventListener('keydown', down)
      dialog.removeEventListener('keyup', up)
      dialog.removeEventListener('close', stop)
      document.body.classList.remove('gaming')
      stopGame = undefined
    }
    dialog.addEventListener('close', stop)
    act.focus({ preventScroll: true })
    return { status: (text) => { if ($('#gameStatus').textContent !== text) $('#gameStatus').textContent = text },
      label: (text) => { if (act.textContent !== text) act.textContent = text }, canvas }
  }
  function stop() {
    stopGame?.()
  }
  const best = (key, value, lower) => {
    const before = Number(store(key))
    const better = !before || (lower ? value < before : value > before)
    if (better) store(key, String(value))
    return better && before ? ' A new best.' : ''
  }

  // ---- Free throws ----
  function hoops(game) {
    let shots = 0, makes = 0, phase = 'aim', clock = 0, power = 0, path, result = ''
    const scale = 46, floor = 200, hoop = 300
    const view = stage(game, '<div class="meter"><b></b></div>', () => {
      if (phase === 'aim') {
        power = meter(clock * 1.15)
        path = freeThrow(power)
        phase = 'flight'
        clock = 0
      } else if (phase === 'done') {
        shots = makes = 0
        phase = 'aim'
        clock = 0
        result = ''
      }
    }, (c, dt) => {
      clock += dt
      if (phase === 'flight' && clock > 1.75) {
        shots++
        if (made(power)) makes++
        result = made(power) ? 'Good!' : power < .667 ? 'Short.' : 'Long.'
        phase = shots === 5 ? 'done' : 'aim'
        clock = 0
        if (phase === 'done') result = makes + ' of 5.' + best('hoops', makes) + (makes === 5 ? ' Nothing but net.' : '')
      }
      $('.meter b').style.left = (phase === 'aim' ? meter(clock * 1.15) : power) * 100 + '%'
      view.status(phase === 'done' ? result : 'Shot ' + Math.min(5, shots + 1) + ' of 5 · ' + makes + ' made' + (result && phase === 'aim' ? ' · ' + result : ''))
      view.label(phase === 'done' ? 'Shoot again' : phase === 'aim' ? 'Shoot' : '…')
      // The court from the side: the shooter on the left, the basket on the right.
      c.fillStyle = '#20303c'
      c.fillRect(0, 0, 360, 220)
      c.fillStyle = '#c18c50'
      c.fillRect(0, floor, 360, 20)
      c.fillStyle = '#e77500'
      c.fillRect(hoop - 5.8 * scale, floor, 5.8 * scale + 30, 3)
      const x = (depth) => hoop - depth * scale, y = (height) => floor - height * scale
      c.fillStyle = '#9ba1a6'
      c.fillRect(x(-1.35), y(3.3), 6, 3.3 * scale)
      c.fillRect(x(-.4), y(3.36), 1.35 * scale - 18, 5)
      c.fillStyle = '#eef4f6'
      c.fillRect(x(-basket.glass), y(4.05), 4, 1.07 * scale)
      c.strokeStyle = '#e0521a'
      c.lineWidth = 3
      c.beginPath()
      c.moveTo(x(basket.radius), y(basket.height))
      c.lineTo(x(-basket.radius - .1), y(basket.height))
      c.stroke()
      c.strokeStyle = '#f3f1ea'
      c.lineWidth = 1
      for (let i = 0; i <= 4; i++) {
        c.beginPath()
        c.moveTo(x(basket.radius - i * basket.radius / 2), y(basket.height))
        c.lineTo(x(basket.radius * .6 - i * basket.radius * .3), y(basket.height - .42))
        c.stroke()
      }
      // The shooter, in orange and black.
      const sx = x(5.25)
      c.fillStyle = '#1c1c20'
      c.fillRect(sx - 5, y(.9), 10, .9 * scale)
      c.fillStyle = '#e77500'
      c.fillRect(sx - 7, y(1.55), 14, .68 * scale)
      c.beginPath()
      c.arc(sx, y(1.72), 7, 0, 7)
      c.fill()
      const [, by, bz] = phase === 'flight' ? path(Math.min(clock, 1.3)) : [0, 1.78, 5]
      c.fillStyle = '#e0762a'
      c.beginPath()
      c.arc(x(bz), y(by), basket.ball * scale, 0, 7)
      c.fill()
      c.strokeStyle = '#3a240f'
      c.stroke()
    })
  }

  // ---- Crew sprint ----
  function crew(game) {
    let r = crewStart(), call = ''
    const view = stage(game, '<div class="catch"><i></i></div>', () => {
      if (r.finish !== undefined) {
        r = crewStart()
        call = ''
        return
      }
      const pull = crewPull(r)
      call = pull === 'on' ? 'On the catch' : pull === 'off' ? 'Off the beat' : pull === 'early' ? 'Wait for the start' : call
    }, (c, dt) => {
      crewStep(r, dt)
      const phase = crewPhase(r.time)
      $('.catch i').style.left = (((phase + .5) % 1) * 100) + '%'
      if (r.finish !== undefined) {
        view.status(course + ' m in ' + clockTime(r.finish) + ' · ' + r.hits + ' of ' + r.strokes + ' strokes on the catch.' + best('crew', +r.finish.toFixed(1), true))
        view.label('Row again')
      } else if (r.time < 0) {
        view.status(r.time > -.05 ? 'Row!' : 'Attention… ' + Math.ceil(-r.time))
        view.label('Pull')
      } else {
        view.status(Math.floor(r.distance) + ' m · ' + clockTime(r.time) + ' · ' + split(r.speed) + ' /500 m' + (call ? ' · ' + call : ''))
        view.label('Pull')
      }
      // The lake from above: the shell runs to the right past the buoys.
      c.fillStyle = '#2d6f8f'
      c.fillRect(0, 0, 360, 220)
      c.fillStyle = '#3f7f52'
      c.fillRect(0, 0, 360, 26)
      c.fillRect(0, 194, 360, 26)
      const scale = 9, shift = (r.distance * scale) % 90
      c.fillStyle = '#ffffff22'
      for (let i = -1; i < 6; i++) for (const row of [60, 160]) c.fillRect(i * 90 - shift + 20, row, 34, 2)
      for (let m = 0; m <= course; m += 50) {
        const x = 150 + (m - r.distance) * scale
        if (x < -20 || x > 380) continue
        c.fillStyle = m === course ? '#e7c400' : '#e77500'
        for (const row of [40, 180]) {
          c.beginPath()
          c.arc(x, row, 4, 0, 7)
          c.fill()
        }
        if (m === course) c.fillRect(x - 1, 40, 2, 140)
        c.fillStyle = '#ffffffcc'
        c.font = '600 9px Manrope Variable, sans-serif'
        c.fillText(m + ' m', x + 7, 36)
      }
      // Eight oars sweep from the catch to the finish and feather back.
      const drive = phase < .4 ? phase / .4 : 1 - (phase - .4) / .6
      const angle = .75 - drive * 1.4
      c.strokeStyle = '#f3f1ea'
      c.lineWidth = 2
      for (let i = 0; i < 8; i++) {
        const x = 118 + i * 9, side = i % 2 ? 1 : -1
        c.beginPath()
        c.moveTo(x, 110)
        c.lineTo(x + Math.sin(angle) * 26, 110 + side * Math.cos(angle) * 26)
        c.stroke()
        c.fillStyle = '#e77500'
        c.fillRect(x + Math.sin(angle) * 26 - 3, 110 + side * Math.cos(angle) * 26 - 2, 6, 4)
      }
      c.fillStyle = '#f3f1ea'
      c.beginPath()
      c.moveTo(96, 110)
      c.quadraticCurveTo(150, 102, 210, 110)
      c.quadraticCurveTo(150, 118, 96, 110)
      c.fill()
      c.fillStyle = '#1c1c20'
      for (let i = 0; i < 8; i++) c.fillRect(116 + i * 9, 108, 4, 4)
      c.fillStyle = '#e77500'
      c.fillRect(108, 108, 4, 4)
      // Form: one pip for each good stroke in a row, up to five.
      for (let i = 0; i < 5; i++) {
        c.fillStyle = i < r.form ? '#ffb24a' : '#ffffff33'
        c.fillRect(12 + i * 12, 204, 9, 6)
      }
    })
  }

  // ---- Bonfire ----
  function bonfire(game) {
    let s = bonfireStart(), clock = 0, call = '', fallen = 0
    const view = stage(game, '', () => {
      if (s.done) {
        s = bonfireStart()
        clock = fallen = 0
        call = ''
        return
      }
      const x = swing(clock, s.stack.length)
      const result = bonfireDrop(s, x)
      call = result === 'perfect' ? 'Square on.' : result === 'placed' ? '' : call
      if (result === 'miss') {
        fallen = x
        call = 'It missed the stack. ' + (s.stack.length - 1) + ' of ' + tiers + ' tiers.' + best('bonfire', s.stack.length - 1)
      }
      if (result === 'lit') call = 'The bonfire is lit!' + best('bonfire', tiers) + (s.perfect >= 5 ? ' ' + s.perfect + ' tiers square on.' : '')
      clock = 0
    }, (c, dt, now) => {
      clock += dt
      view.status(s.done ? call : 'Tier ' + s.stack.length + ' of ' + tiers + (call ? ' · ' + call : ''))
      view.label(s.done ? 'Build again' : 'Set it down')
      // Dusk on the green.
      const sky = c.createLinearGradient(0, 0, 0, 200)
      sky.addColorStop(0, '#1b2440')
      sky.addColorStop(1, '#c9673a')
      c.fillStyle = sky
      c.fillRect(0, 0, 360, 220)
      c.fillStyle = '#263a2a'
      c.fillRect(0, 196, 360, 24)
      const tall = 15, unit = 78, x = (v) => 180 + v * unit, y = (i) => 196 - (i + 1) * tall
      s.stack.forEach((tier, i) => {
        c.fillStyle = i % 2 ? '#8a5a34' : '#a06a3c'
        c.fillRect(x(tier.x - tier.w / 2), y(i), tier.w * unit, tall - 2)
        c.fillStyle = '#5b3a22'
        for (let u = 0; u < tier.w * unit; u += 9) c.fillRect(x(tier.x - tier.w / 2) + u, y(i), 2, tall - 2)
      })
      const top = s.stack.at(-1)
      if (!s.done) {
        const at = swing(clock, s.stack.length)
        // How far off square the tier is now, for anything that cannot see the canvas.
        view.canvas.dataset.offset = (at - top.x).toFixed(3)
        c.fillStyle = '#c98a4a'
        c.fillRect(x(at - top.w / 2), y(s.stack.length) - 8, top.w * unit, tall - 2)
        c.strokeStyle = '#ffffff55'
        c.beginPath()
        c.moveTo(x(at), 0)
        c.lineTo(x(at), y(s.stack.length) - 8)
        c.stroke()
      } else if (!s.lit) {
        // The tier that missed lies on the grass.
        c.fillStyle = '#c98a4a'
        c.fillRect(x(fallen - top.w / 2), 196 - tall + Math.min(0, clock * 60 - 30), top.w * unit, tall - 2)
      } else {
        // Flames climb the stack.
        for (let i = 0; i < 26; i++) {
          // Spread the flames over the whole stack, the tallest at the top.
          const u = ((i * 61) % 26) / 26 - .5, lick = (Math.sin(now * (5 + i % 4) + i) + 1) / 2
          const tier = (i * 5 + 3) % s.stack.length
          const base = y(tier), size = 12 + lick * 20 + tier * 1.6
          c.fillStyle = ['#ffd24a', '#ff9a2a', '#ff5a1a'][i % 3] + 'cc'
          c.beginPath()
          const at = x(top.x + u * top.w * 1.1)
          c.moveTo(at - size * .3, base + tall)
          c.quadraticCurveTo(at, base - size * 1.6, at + size * .3, base + tall)
          c.fill()
        }
      }
    })
  }

  // ---- Field goal ----
  function fieldGoal(game) {
    let n = 0, makes = 0, phase = 'aim', clock = 0, aim = 0, power = 0, wind = 0, shot, call = ''
    const gust = () => +(((Math.random() * 2 - 1) * 1.6).toFixed(1))
    wind = gust()
    const sweep = (t) => Math.sin(t * 2.6)
    const view = stage(game, '<div class="aim"><b></b></div><div class="meter kick"><b></b></div>', () => {
      if (phase === 'aim') {
        aim = sweep(clock)
        phase = 'power'
        clock = 0
      } else if (phase === 'power') {
        power = meter(clock * 1.25)
        shot = kick(aim, power, kicks[n], wind)
        phase = 'flight'
        clock = 0
      } else if (phase === 'done') {
        n = makes = 0
        phase = 'aim'
        clock = 0
        call = ''
        wind = gust()
      }
    }, (c, dt) => {
      clock += dt
      if (phase === 'flight' && clock > shot.time + 1.1) {
        if (shot.good) makes++
        call = shot.call
        n++
        phase = n === kicks.length ? 'done' : 'aim'
        clock = 0
        if (phase === 'done') call = shot.call + ' ' + makes + ' of ' + kicks.length + '.' + best('kick', makes)
        else wind = gust()
      }
      $('.aim b').style.left = ((phase === 'aim' ? sweep(clock) : aim) + 1) * 50 + '%'
      $('.meter.kick b').style.left = (phase === 'power' ? meter(clock * 1.25) : phase === 'aim' ? 0 : power) * 100 + '%'
      const yards = kicks[Math.min(n, kicks.length - 1)]
      view.status(phase === 'done' ? call : yards + ' yards · wind ' + (wind ? (wind > 0 ? '→ ' : '← ') + Math.abs(wind).toFixed(1) : 'calm') +
        (phase === 'flight' && clock > shot.time ? ' · ' + shot.call : call && phase === 'aim' ? ' · ' + call : ''))
      view.label(phase === 'done' ? 'Kick again' : phase === 'aim' ? 'Set the aim' : phase === 'power' ? 'Kick' : '…')
      // The field from behind the kicker.
      const far = yards * .9144, focal = 215, eye = 1.6, back = 7, horizon = 112
      const px = (across, depth) => 180 + across * focal / (depth + back)
      const py = (height, depth) => horizon + (eye - height) * focal / (depth + back)
      c.fillStyle = '#7fb2d8'
      c.fillRect(0, 0, 360, horizon)
      c.fillStyle = '#5a6672'
      c.fillRect(0, horizon - 26, 360, 26)
      c.fillStyle = '#e77500'
      for (let i = 0; i < 360; i += 12) c.fillRect(i, horizon - 22 + (i % 24 ? 0 : 6), 8, 3)
      c.fillStyle = '#2f7d3a'
      c.fillRect(0, horizon, 360, 220 - horizon)
      c.strokeStyle = '#ffffff99'
      c.lineWidth = 1
      for (let d = 4.572; d < far + 10; d += 4.572) {
        c.beginPath()
        c.moveTo(px(-24, d), py(0, d))
        c.lineTo(px(24, d), py(0, d))
        c.stroke()
      }
      // The posts.
      c.strokeStyle = '#ffe14a'
      c.lineWidth = Math.max(1.5, 60 / (far + back))
      c.beginPath()
      c.moveTo(px(0, far), py(0, far))
      c.lineTo(px(0, far), py(posts.bar, far))
      c.moveTo(px(-posts.wide / 2, far), py(posts.bar, far))
      c.lineTo(px(posts.wide / 2, far), py(posts.bar, far))
      for (const s of [-1, 1]) {
        c.moveTo(px(s * posts.wide / 2, far), py(posts.bar, far))
        c.lineTo(px(s * posts.wide / 2, far), py(posts.bar + 9, far))
      }
      c.stroke()
      const ball = phase === 'flight' ? shot.at(Math.min(clock, shot.time)) : { forward: 0, height: 0, across: 0 }
      const size = Math.max(1.6, .16 * focal / (ball.forward + back))
      c.fillStyle = '#6b3a1c'
      c.beginPath()
      c.ellipse(px(ball.across, ball.forward), py(ball.height + .14, ball.forward), size * .7, size, 0, 0, 7)
      c.fill()
    })
  }

  // ---- Tiger trail ----
  function trailCard(game, message) {
    stop()
    const done = found >= trail.length
    const list = trail.slice(0, found).map((stop) => '<li>' + stop.at + '</li>').join('')
    modal(game.title, `${message ? '<p class="welcome">' + message + '</p>' : ''}
      ${done ? '<p>You have walked the whole trail, from Nassau Hall to the lake.</p>'
        : walking ? '<p class="clue"><small>Clue ' + (found + 1) + ' of ' + trail.length + '</small>' + trail[found].clue + '</p><p class="hint">Go there on foot or by bike. Flying over does not count.</p>'
          : '<p>' + game.note + ' Each clue describes a building. Go to it to find the next.</p>'}
      ${list ? '<ol class="found">' + list + '</ol>' : ''}
      <p id="gameStatus" role="status">${done ? 'Trail complete.' : walking ? found + ' of ' + trail.length + ' found' : ''}</p>
      <button id="gameAct" class="primary">${done ? 'Walk it again' : walking ? 'Keep walking' : 'Start the trail'}</button>
      ${walking && !done ? '<button id="gameQuit">Give up the trail</button>' : ''}`, 'games')
    $('#gameAct').onclick = () => {
      if (done) found = 0
      const starting = done || !walking
      walking = true
      keep()
      badge()
      if (starting) trailCard(game)
      else dialog.close()
    }
    if ($('#gameQuit')) $('#gameQuit').onclick = () => {
      walking = false
      found = 0
      keep()
      badge()
      dialog.close()
    }
  }

  const screens = { hoops, crew, bonfire, kick: fieldGoal, trail: trailCard }
  function open(key) {
    const game = games.find((item) => item.key === key)
    if (game) screens[key](game)
  }
  function browse() {
    stop()
    modal('Games', games.map((game) =>
      `<button class="game" data-game="${game.key}"><span><b>${game.title}</b> · ${game.where}<small>${game.goal}</small></span>${icon('arrow')}</button>`).join('') +
      '<p class="hint">Each game is also offered at its place on the campus.</p>', 'games')
    dialog.querySelectorAll('[data-game]').forEach((el) => {
      el.onclick = () => intro(el.dataset.game)
    })
  }
  // The story of a game and the way to play it, before it starts.
  function intro(key) {
    const game = games.find((item) => item.key === key)
    if (!game) return
    if (key === 'trail') return trailCard(game)
    const how = {
      hoops: 'Stop the marker in the orange band to make the shot.',
      crew: 'Pull each time the marker crosses the middle. Good strokes in a row build speed.',
      bonfire: 'Set each swinging tier down on the one below. What overhangs is lost.',
      kick: 'Stop the aim, then stop the power in the orange band. Mind the wind, and do not overhit.',
    }[key]
    modal(game.title, `<p>${game.note}</p><p>${how}</p><p class="hint">Tap the button, or press Space.</p>
      <button id="gameAct" class="primary">Play</button>`, 'games')
    $('#gameAct').onclick = () => open(key)
    $('#gameAct').focus({ preventScroll: true })
  }
  return {
    list: games,
    browse,
    open,
    intro,
    get playing() {
      return !!stopGame
    },
    // A game within reach of someone on foot: the label for the button, and what it does.
    offer(x, z, onFoot) {
      if (!onFoot) return
      if (Math.hypot(x - green[0], z - green[1]) < 9) return ['Build the bonfire', () => intro('bonfire')]
      if (stadium && gap(stadium.p, x, z) < 7) return ['Kick a field goal', () => intro('kick')]
    },
    // Follow the trail: arriving on the ground at the building of the clue finds it.
    arrive(x, z, grounded) {
      if (!walking || !grounded || found >= trail.length || dialog.open) return
      if (!targets[found].some((b) => gap(b.p, x, z) < 22)) return
      const name = trail[found].at
      found++
      if (found >= trail.length) walking = false
      keep()
      badge()
      announce?.()
      trailCard(games[4], 'You found ' + name + '.')
      return name
    },
    get trail() {
      return { walking, found }
    },
  }
}
