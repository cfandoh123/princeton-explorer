import { $, dialog, modal, icon } from '../ui'
import { clock, planets, solar } from '../astro'
import { presets, weatherKind } from '../conditions'
import { chooseTarget, constellation, locate, makeAtlas, matches, stepClock } from './atlas.js'
import { finder, minimumField, power } from './finder.js'
import { observingTime } from './night.js'
import { nightChart } from './chart.js'
import './telescope.css'
import { place } from '../place.js'

const dateFormat = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
  timeZone: place.timezone,
})
const fmtField = (width) =>
  width >= 1
    ? width.toFixed(1) + '°'
    : width >= 1 / 60
      ? (width * 60).toFixed(1) + '′'
      : (width * 3600).toFixed(1) + '″'
const wide = 62
const compass = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW']
const credits = {
  Moon: 'Lunar surface · NASA / GSFC · LRO, LROC and LOLA',
  Jupiter: 'Dec 2025 clouds · NASA / ESA Hubble · OPAL / STScI',
  Mercury: 'MESSENGER mosaic · NASA / USGS',
  Mars: 'Viking color mosaic · NASA / USGS',
}
function summary(body) {
  const { az, alt } = locate(body.dir)
  const dir = compass[Math.round(az / 45) % 8]
  return [alt.toFixed(1) + '°', az.toFixed(1) + '° ' + dir]
}

export function openTelescope({ stars, instant, options, back, aim, key }) {
  const catalog = makeAtlas(stars)
  let ms = observingTime(instant),
    sky = catalog.sky(ms),
    target = sky.get(key) ?? chooseTarget(sky)
  let fov = power(target)
  modal(
    place.town + ' telescope',
    `
   <div id="scope">
    <div id="scopeStage">
     <div class="scope-controls">
       <button id="fieldWide" aria-label="Wide field">Finder</button>
       <button id="fieldTight" aria-label="Center and zoom">Eyepiece</button>
       <button id="scopeLabels" aria-pressed="true">Labels</button>
       <button id="scopeNorth" aria-pressed="false" title="Rotate to celestial north">North up</button>
     </div>
     <canvas id="eyepiece" width="490" height="490" aria-label="Star field"></canvas>
     <div class="scope-controls" id="lensControl">
       <button id="lensOut" aria-label="Zoom out">−</button>
       <input type="range" id="lens" min="0" max="1000" aria-label="Zoom">
       <button id="lensIn" aria-label="Zoom in">+</button>
     </div>
    </div>
    <aside id="scopeDetails">
     <div id="scopeSearch">
       <input type="search" id="objectName" placeholder="Name or HR number" aria-label="Find star, planet or Moon" aria-controls="scopeMatches" autocomplete="off" spellcheck="false">
       <div id="scopeMatches" hidden></div>
     </div>
     <div id="favorites">${['Moon', 'Jupiter', 'Saturn', 'Sirius'].map((name, i) => `<button data-object="${i === 3 ? 2491 : name}">${name}</button>`).join('')}</div>
     <div class="scope-heading">
       <h3 id="targetName" aria-live="polite"></h3>
       <span id="targetGroup"></span>
     </div>
     <dl id="coordinates"></dl>
     <div id="night" hidden></div>
     <div class="scope-controls" id="scopeTime">
       <button aria-label="One hour earlier" id="scopeEarlier">−1 h</button>
       <time></time>
       <button aria-label="One hour later" id="scopeLater">+1 h</button>
     </div>
     <p id="observing"></p>
     <div class="scope-actions">
      <button id="showNight" aria-pressed="false" aria-controls="night">When to look</button>
      <button id="pointSky" class="primary">${icon('fly')} View from campus</button>
     </div>
    </aside>
    <footer>
      <button id="returnSky">Sky &amp; time</button>
      <span id="scopeCaption"></span>
    </footer>
   </div>`,
    'telescope',
  )
  const host = $('#scope'),
    canvas = $('#eyepiece'),
    lens = $('#lens'),
    names = $('#scopeLabels'),
    north = $('#scopeNorth')
  const search = $('#objectName'),
    results = $('#scopeMatches')
  const scene = finder(canvas, refresh)
  let scheduled = 0,
    closed = false
  function refresh() {
    if (closed || scheduled) return
    scheduled = requestAnimationFrame(() => {
      scheduled = 0
      scene.draw({
        target,
        sky,
        fov,
        labels: names.ariaPressed === 'true',
        northUp: north.ariaPressed === 'true',
        ms,
      })
      const info = $('#scopeCaption')
      if (!info) return
      info.textContent =
        canvas.dataset.state === 'drawing'
          ? 'Rendering the surface…'
          : canvas.dataset.state === 'limited'
            ? 'Surface map unavailable. Showing phase only.'
            : (credits[target.key] ??
              (target.radius
                ? 'Apparent scale · Illustrative colors and cloud bands'
                : 'Yale Bright Star Catalogue · Points enlarged for visibility'))
    })
  }
  function field(next) {
    const minField = minimumField(target)
    fov = Math.max(minField, Math.min(96, next))
    canvas.dataset.state = 'drawing'
    lens.value = (1000 * Math.log(96 / fov)) / Math.log(96 / minField)
    lens.setAttribute('aria-valuetext', fmtField(fov) + ' field of view')
    $('#fieldWidth').textContent = fmtField(fov)
    $('#fieldTight').ariaPressed = String(Math.abs(fov - power(target)) < 1e-7)
    $('#fieldWide').ariaPressed = String(fov === wide)
    $('#lensIn').disabled = fov <= minField
    $('#lensOut').disabled = fov >= 96
    refresh()
  }
  const night = $('#night')
  const toggle = $('#showNight')
  let chart
  function showTime(instant, label) {
    const time = $('#scopeTime time')
    time.dateTime = new Date(instant).toISOString()
    time.innerHTML = label + '<br>' + dateFormat.format(instant)
  }
  toggle.onclick = () => {
    night.hidden = !night.hidden
    $('#coordinates').hidden = !night.hidden
    toggle.ariaPressed = String(!night.hidden)
    toggle.textContent = night.hidden ? 'When to look' : 'Coordinates'
    update()
  }
  function update() {
    const [alt, az] = summary(target)
    const title = $('#targetName')
    title.textContent = target.name
    $('#targetGroup').textContent = constellation(target)
    canvas.setAttribute('aria-label', target.name + ' · Choose a plotted object or zoom')
    const facts = [
      ['Altitude', alt],
      ['Azimuth', az],
      ['Magnitude', target.mag.toFixed(2)],
      ['Field', ''],
    ]
    if (target.radius) {
      const distance =
        target.key === 'Moon'
          ? Math.round(target.distance).toLocaleString('en-US') + ' km'
          : (target.distance / 149597870.7).toFixed(3) + ' au'
      facts.push(['Distance', distance], ['Illuminated', (target.phase * 100).toFixed(1) + '%'])
    } else {
      facts.push(
        ['Catalog', 'HR ' + target.key],
        ['Color index', target.row[4] == null ? 'Unknown' : target.bv.toFixed(2) + ' B−V'],
      )
    }
    $('#coordinates').innerHTML = facts
      .map(
        ([k, v]) =>
          `<div><dt>${k}</dt><dd${k === 'Field' ? ' id="fieldWidth"' : ''}>${v}</dd></div>`,
      )
      .join('')
    showTime(ms, clock(ms) + ' PT')
    $('#scopeEarlier').disabled = stepClock(ms, -1) === undefined
    $('#scopeLater').disabled = stepClock(ms, 1) === undefined
    const sun = solar(ms).elevation,
      clouds = presets[weatherKind(options)].cloud
    const below = target.dir.y <= 0
    const telescopeOnly = !!target.radius && target.key !== 'Moon' && !planets.includes(target.key)
    let note = telescopeOnly
      ? (below ? 'Below the horizon. ' : '') + target.name + ' is only shown in the telescope.'
      : below
        ? 'Below the horizon. Open When to look to check other times.'
        : clouds > 0.8
          ? 'Overcast on campus. This is a clear-sky preview.'
          : sun > -6
            ? 'Daylight or twilight. The finder shows an ideal dark sky.'
            : target.dir.y < 0.17
              ? 'Low in the sky. Hills or buildings may block the view.'
              : target.mag > 5
                ? 'Faint in ' + place.town + '. Try Dark sky in the clock menu.'
                : 'Above the horizon. Local clouds and buildings may obscure it.'
    if (target.key === 'Jupiter') note += ' Zoom out to see the Galilean moons.'
    else if (!target.radius) note += ' Select another point to follow it.'
    const observing = $('#observing')
    if (night.hidden) observing.textContent = note
    else {
      chart ??= nightChart(night, seek, showTime, observing)
      chart(target, ms, telescopeOnly)
    }
    $('#pointSky').disabled = below || telescopeOnly
    $('#pointSky').title =
      below || telescopeOnly ? note : 'Fly above campus and pause the clock at this time'
    for (const button of host.querySelectorAll('[data-object]'))
      button.ariaPressed = String(button.textContent === target.name)
    field(fov)
  }
  function hideSearch() {
    search.value = ''
    search.blur()
    results.hidden = true
  }
  function select(item, zoom) {
    target = item
    if (zoom) fov = power(target)
    hideSearch()
    update()
  }
  function move(hours) {
    seek(stepClock(ms, hours))
  }
  function seek(next) {
    if (next === undefined || closed) return
    ms = next
    sky = catalog.sky(ms)
    select(sky.get(target.key), false)
  }
  function suggest() {
    const rows = matches(sky, search.value)
    results.replaceChildren()
    results.hidden = false
    if (!rows.length) results.textContent = 'Try a name or a number like HR 2491.'
    for (const row of rows) {
      const button = document.createElement('button')
      button.textContent = row.name
      const label = document.createElement('span')
      label.textContent = summary(row)[0]
      button.append(label)
      button.onclick = () => select(row, true)
      results.append(button)
    }
    results.scrollTop = 0
  }
  search.oninput = search.onfocus = suggest
  search.onkeydown = (event) => {
    if (event.key === 'Escape' && !results.hidden) {
      event.preventDefault()
      hideSearch()
    }
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      results.querySelector('button')?.focus()
    }
    if (event.key === 'Enter') {
      event.preventDefault()
      results.querySelector('button')?.click()
    }
  }
  results.onkeydown = (event) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      const next = event.target.nextElementSibling ?? results.firstElementChild
      next?.focus()
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault()
      const previous = event.target.previousElementSibling ?? search
      previous.focus()
    }
    if (event.key === 'Escape') {
      event.preventDefault()
      hideSearch()
    }
  }
  host.onpointerdown = (event) => {
    if (!event.target.closest('#scopeSearch')) results.hidden = true
  }
  host.onfocusin = (event) => {
    if (!event.target.closest('#scopeSearch')) results.hidden = true
  }
  for (const button of host.querySelectorAll('[data-object]')) {
    const value = button.dataset.object
    button.onclick = () => select(sky.get(Number(value) || value), true)
  }
  canvas.onclick = (e) => {
    const id = scene.hit(e)
    if (!id) return
    if (id === target.key) field(fov > power(target) * 1.25 ? power(target) : wide)
    else select(sky.get(id), false)
  }
  canvas.onwheel = (e) => {
    e.preventDefault()
    field(fov * Math.exp(Math.min(1, Math.max(-1, e.deltaY * 0.0025))))
  }
  let pinchStart
  function pinch(event) {
    const [a, b] = event.targetTouches
    if (!b) {
      pinchStart = undefined
      return
    }
    if (event.cancelable) event.preventDefault()
    const span = Math.max(1, Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY))
    if (!pinchStart) pinchStart = fov * span
    else field(pinchStart / span)
  }
  for (const event of ['touchstart', 'touchmove', 'touchend', 'touchcancel'])
    canvas.addEventListener(event, pinch, { passive: false })
  lens.oninput = () => field(96 * (minimumField(target) / 96) ** (lens.valueAsNumber / 1000))
  $('#lensOut').onclick = () => field(fov * 2)
  $('#lensIn').onclick = () => field(fov / 2)
  $('#fieldWide').onclick = () => field(wide)
  $('#fieldTight').onclick = () => field(power(target))
  for (const control of [names, north])
    control.onclick = () => {
      control.ariaPressed = String(control.ariaPressed !== 'true')
      canvas.dataset.state = 'drawing'
      refresh()
    }
  $('#scopeEarlier').onclick = () => move(-1)
  $('#scopeLater').onclick = () => move(1)
  $('#pointSky').onclick = () => {
    if (!$('#pointSky').disabled) aim(ms, locate(target.dir), target.key)
  }
  $('#returnSky').onclick = back
  const resize = new ResizeObserver(refresh)
  resize.observe(canvas)
  // Other game menus reuse this same dialog element without closing it.
  const lifetime = new MutationObserver(() => {
    if (!dialog.open || !host.isConnected) dispose()
  })
  lifetime.observe(dialog, { childList: true, attributes: true, attributeFilter: ['open'] })
  function dispose() {
    if (closed) return
    closed = true
    lifetime.disconnect()
    resize.disconnect()
    cancelAnimationFrame(scheduled)
    scene.dispose()
    host.remove()
  }
  update()
}
