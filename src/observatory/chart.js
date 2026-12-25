import { clock, localDateTime, solar } from '../astro.js'
import { place } from '../place.js'
import { altitude, observingNight } from './night.js'

const minute = 60000
const hour = 60 * minute
const stamp = new Intl.DateTimeFormat('en-US', {
  timeZone: place.timezone,
  timeZoneName: 'short',
  hour: 'numeric',
  minute: '2-digit',
})
const width = 340
const x = (night, ms) => (width * (ms - night.start)) / (night.end - night.start)
const y = (alt) => 46 - (alt * 42) / 90

function plot({ points, start, end }) {
  const at = (t) => x({ start, end }, t).toFixed(2)
  const curve = points.map((p) => at(p.t) + ',' + y(p.alt).toFixed(2)).join(' ')
  const stops = points
    .map(({ t }) => {
      const sun = solar(t).elevation
      const color = sun > 5 ? '#475e76' : sun > 0 ? '#86685a' : sun > -6 ? '#3a405d' : '#071322'
      return `<stop offset="${((t - start) / (end - start)).toFixed(4)}" stop-color="${color}"/>`
    })
    .join('')
  // Tick marks follow real local hours. Noon-to-noon is not always 24 hours.
  const ticks = []
  for (let t = start; t <= end; t += hour) {
    const h = Number(localDateTime(t).slice(11, 13))
    if (h % 6) continue
    const align = t === start ? 'start' : t === end ? 'end' : 'middle'
    const label = ['Noon', '6 pm', 'Midnight', '6 am'][((h + 12) % 24) / 6]
    ticks.push(
      `<span style="left:${((t - start) * 100) / (end - start)}%" class="${align}">${label}</span>`,
    )
  }
  return `<svg viewBox="0 0 ${width} 92" preserveAspectRatio="none" aria-hidden="true">
  <defs><linearGradient id="dusk">${stops}</linearGradient>
  <clipPath id="above"><rect width="${width}" height="46"/></clipPath></defs>
  <rect width="${width}" height="92" fill="url(#dusk)"/>
  <path d="M0 46H${width}" stroke="#b2d2ef" opacity=".6" vector-effect="non-scaling-stroke"/>
  <polyline points="${curve}" fill="none" stroke="#c4d4e9" stroke-width="1.5" stroke-dasharray="3 4" vector-effect="non-scaling-stroke"/>
  <polyline points="${curve}" clip-path="url(#above)" fill="none" stroke="#ffbb82" stroke-width="2.25" vector-effect="non-scaling-stroke"/>
 </svg>
 <div class="night-hours" aria-hidden="true">${ticks.join('')}</div>`
}

// Keep one night's curve. Scrubbing updates only the readout and marker.
// Rebuild all 8,404 directions and the disk only on release or a key step.
export function nightChart(panel, seek, showTime, observing) {
  panel.innerHTML = `<div class="night-graph">
    <div id="altitudePlot"></div>
    <div id="nightMarker"></div>
    <input id="nightMinute" type="range" min="0" aria-label="Time on altitude chart">
   </div>
   <div id="nightEvents">
    <button id="nightRise"></button>
    <button id="nightBest"></button>
    <button id="nightSet"></button>
   </div>`
  const slider = panel.querySelector('input')
  const marker = panel.querySelector('#nightMarker')
  let night, object, detail, changed
  function event(id, label, t) {
    const button = panel.querySelector(id)
    button.innerHTML = `<span>${label}</span>${t === undefined ? '—' : clock(t)}`
    button.disabled = t === undefined
    button.title =
      t === undefined
        ? 'No crossing in this period'
        : localDateTime(t).slice(0, 10) + ' · ' + stamp.format(t)
    button.onclick = t === undefined ? null : () => seek(t)
  }
  function build(target, ms) {
    object = target
    night = observingNight(target, ms)
    const { start, end, best, rise, set, dark } = night
    panel.querySelector('#altitudePlot').innerHTML = plot(night)
    slider.max = (end - start) / minute - 1
    // Use the first and last whole minutes above the ideal horizon so the
    // corresponding jumps can aim the outdoor camera.
    const up = rise === undefined ? undefined : Math.ceil(rise / minute) * minute
    const down = set === undefined ? undefined : Math.floor(set / minute) * minute
    event(
      '#nightRise',
      night.doubleRise ? 'First rise' : 'Rise',
      up < end && altitude(target, up) > 0 ? up : rise,
    )
    event(
      '#nightSet',
      night.doubleSet ? 'First set' : 'Set',
      down >= start && altitude(target, down) > 0 ? down : set,
    )
    event(
      '#nightBest',
      dark ? 'Night high' : best === undefined ? 'Below all day' : 'Day high',
      best,
    )
  }
  function mark(t) {
    const alt = altitude(object, t)
    const value = alt.toFixed(1) + '°'
    marker.style.left = (x(night, t) / width) * 100 + '%'
    marker.style.setProperty('--height', (y(alt) / 92) * 100 + '%')
    slider.setAttribute(
      'aria-valuetext',
      localDateTime(t).slice(0, 10) + ' · ' + stamp.format(t) + ' · ' + value,
    )
    showTime(t, stamp.format(t))
    observing.textContent = value + ' · ' + detail + ' Times use the center at a level horizon.'
  }
  const time = () => night.start + slider.valueAsNumber * minute
  slider.oninput = () => {
    changed = true
    mark(time())
  }
  // A WebKit tap on the track can emit input and pointerup without change.
  // Mouse release may emit both. Commit a given preview only once.
  function commit() {
    if (!changed || !panel.isConnected) return
    changed = false
    seek(time())
  }
  slider.onchange = slider.onpointerup = slider.onpointercancel = slider.onblur = commit
  return function display(target, ms, telescopeOnly) {
    changed = false
    if (!night || target.key !== object.key || ms < night.start || ms >= night.end)
      build(target, ms)
    slider.value = Math.floor((ms - night.start) / minute)
    detail = telescopeOnly
      ? target.name + ' is telescope only.'
      : night.best === undefined
        ? 'Below the horizon throughout.'
        : !night.dark
          ? 'Only up in daylight or twilight.'
          : night.rise === undefined && night.set === undefined
            ? 'Above the horizon throughout.'
            : 'Drag the curve to change time.'
    mark(ms)
  }
}
