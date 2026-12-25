import { presets, selectWeather, weatherKind } from './conditions'
import { $, dialog, modal } from './ui'

export function weatherSummary(options, ambient) {
  return [presets[weatherKind(options)].name, ambient.active ? 'Sound on' : '']
    .filter(Boolean)
    .join(' · ')
}

export function weatherPanel(options, ambient, redraw, back) {
  const kind = weatherKind(options)
  modal(
    'Weather &amp; sound',
    `
    <section id="weather">
      <div class="conditions" role="group" aria-label="Weather">
        ${Object.entries(presets)
          .map(
            ([key, { name }]) =>
              `<button data-weather="${key}" aria-pressed="${kind === key}">${name}</button>`,
          )
          .join('')}
      </div>
      <label for="wind">Wind <output for="wind">${options.wind} m/s</output></label>
      <input id="wind" type="range" min="0" max="9" step=".5" value="${options.wind}">
      <button id="ambience" aria-pressed="${ambient.active}">Campus sounds <span></span></button>
      <p class="sky-note">Listen for fountains, footsteps and the espresso machine. Music has its own switch.</p>
      <p class="sky-note">Simulated weather works offline. Live sync changes the clock only.</p>
      <footer><button id="skyBack">Sky &amp; time</button><button class="primary" id="applyWeather">Done</button></footer>
    </section>`,
    'cloud',
  )
  const buttons = dialog.querySelectorAll('[data-weather]')
  for (const btn of buttons)
    btn.onclick = () => {
      selectWeather(options, btn.dataset.weather)
      for (const b of buttons) b.setAttribute('aria-pressed', b === btn)
      redraw()
    }
  $('#wind').oninput = ({ target }) => {
    options.wind = target.valueAsNumber
    $('#weather output').value = options.wind + ' m/s'
    redraw()
  }
  const audio = $('#ambience')
  function update() {
    audio.setAttribute('aria-pressed', ambient.active)
    audio.lastElementChild.textContent = ambient.failed
      ? 'Unavailable'
      : ambient.active
        ? 'On'
        : 'Off'
  }
  update()
  audio.onclick = async () => {
    const result = ambient.toggle()
    update()
    await result
    update()
  }
  $('#skyBack').onclick = back
  $('#applyWeather').onclick = () => dialog.close()
}
