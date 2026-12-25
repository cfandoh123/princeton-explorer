import { $, modal, dialog } from './ui'
import { transferBytes } from './frameStats'
import { profiles } from './quality'
import { editions } from './install'
import './diagnostics.css'

function status(saved, release, note, action) {
  action.hidden = true
  const url = new URL(location.href)
  const requested = url.searchParams.get('restore')
  const earlier = saved?.previous && release === saved.previous
  if (earlier && !saved.current) {
    note.textContent =
      'Viewing the previous copy. The current copy is incomplete. Reopen online to update.'
    return
  }
  if (!saved?.current && !saved?.previous) {
    note.textContent = saved?.repairable
      ? 'The offline copy is incomplete. Repair it while online.'
      : 'No complete local copy confirmed. Reopen online to save the campus.'
    return
  }
  let text = earlier ? 'Viewing the previous copy in this tab.' : 'This edition is saved offline.'
  if (!saved.current)
    text = 'The current copy is incomplete. An earlier edition is still available.'
  if (requested && !earlier) text = 'Saved copy unavailable. The current edition is open.'
  if (saved.waiting)
    text += ' An update is waiting for the other campus windows and this one to close.'
  note.textContent = text
  if (!earlier && !saved.previous) return
  action.hidden = false
  action.textContent = earlier ? 'Return to current version' : 'Open previous version'
  action.onclick = () => {
    if (earlier) url.searchParams.delete('restore')
    else url.searchParams.set('restore', saved.previous)
    if (url.href === location.href) location.reload()
    else location.assign(url.href)
  }
}

export function diagnostics({
  stats,
  startup,
  contextLosses,
  graphics,
  renderer,
  release,
  localRooms,
  settings,
}) {
  const mode = profiles[graphics.level].name
  const sample = stats.report()
  const memory = renderer.info.memory
  const canvas = renderer.domElement
  const bytes = transferBytes(
    performance.getEntriesByType('resource'),
    new URL('.', location.href).href,
  )
  const ms = (v) => v.toFixed(1) + ' ms'
  const rows = [
    ['Edition', release?.slice(0, 8) || 'Development'],
    ['Graphics', (graphics.choice === 'auto' ? 'Auto · ' : '') + mode],
    ['Render size', canvas.width + ' × ' + canvas.height],
    ['Startup', (startup / 1000).toFixed(2) + ' s'],
    ['Resource transfer', (bytes / 1e6).toFixed(2) + ' MB'],
    ['Geometry / textures', memory.geometries + ' / ' + memory.textures],
    ['WebGL interruptions', String(contextLosses)],
  ]
  if (sample.frames)
    rows.push(
      ['Moving frames', String(sample.frames)],
      ['Median / 95th percentile', ms(sample.median) + ' / ' + ms(sample.p95)],
      ['Frames over 50 ms', String(sample.stalls)],
      ['Median draw calls', String(sample.calls)],
      ['Median triangles', sample.triangles.toLocaleString('en-US')],
    )
  modal(
    'Performance',
    `
 <section id="local-stats">
  <dl>${rows.map(([key, value]) => '<dt>' + key + '</dt><dd>' + value + '</dd>').join('')}</dl>
  <p>${sample.frames ? 'Only recent movement counts. The slowest 5% of frames take about the 95th percentile time or longer.' : 'Walk or turn for a few seconds to sample moving frames.'} Transfer counts page resources reported by the browser. Cached files can count as zero.</p>
  <div><button id="copy-stats">Copy numbers</button><button id="clear-stats">Clear sample</button></div>
  <p id="stats-note" role="status">Kept in memory in this tab. Nothing is sent.</p>
  <h3>Offline copies</h3><p id="save-status" role="status">Checking this browser…</p>
  <button id="repair-campus" hidden>Repair offline copy</button>
  <button id="restore-campus" hidden></button>
  <button id="back-settings">← Settings</button>
 </section>`,
    'gear',
  )
  const info = $('#stats-note')
  $('#copy-stats').onclick = async () => {
    const text = rows.map((row) => row.join('  ')).join('\n')
    try {
      await navigator.clipboard.writeText(text)
      info.textContent = 'Numbers copied. Paste them wherever you choose.'
    } catch {
      const field = document.createElement('textarea')
      field.readOnly = true
      field.setAttribute('aria-label', 'Performance numbers to copy')
      field.value = text
      info.replaceChildren(field)
      field.select()
    }
  }
  $('#clear-stats').onclick = () => {
    stats.reset()
    diagnostics({
      stats,
      startup,
      contextLosses,
      graphics,
      renderer,
      release,
      localRooms,
      settings,
    })
    $('#stats-note').textContent = 'Sample cleared. Close this panel and move to measure again.'
  }
  $('#back-settings').onclick = settings
  const note = $('#save-status'),
    action = $('#restore-campus')
  if (localRooms || !import.meta.env.PROD) {
    note.textContent = 'Offline copies are available in the installed solo build.'
    return
  }
  const repair = $('#repair-campus')
  function show(saved) {
    if (!dialog.open || !note.isConnected) return
    status(saved, release, note, action)
    repair.hidden = !saved?.repairable
  }
  repair.onclick = async () => {
    repair.disabled = true
    note.textContent = 'Checking for missing files…'
    const saved = await editions(true)
    repair.disabled = false
    if (saved?.current) show(saved)
    else
      note.textContent =
        'Repair unavailable. Check your connection or reopen online after closing all campus tabs.'
  }
  editions().then(show)
}
