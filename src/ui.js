import './ui.css'
import '@fontsource-variable/manrope'
import { isStreet } from './streets'
import { frame, place } from './place'

const paths = {
  telescope: 'M3 11 17 4l3 7-15 5zM17 4l-.6-1.4M20 11l.6 1.4M5 16l-2 1M12 14v7M11 15l-4 6M13 15l4 6',
  cloud: 'M7 17h11a4.5 4.5 0 1 0-.4-9A6 6 0 0 0 6.1 9.4 3.9 3.9 0 0 0 7 17ZM8 20l-.7 1.5M13 20l-.7 1.5M18 20l-.7 1.5',
  install: 'M12 3v12m-5-5 5 5 5-5M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4',
  walk: 'M14 5a1.65 1.65 0 1 1 0-3.3A1.65 1.65 0 1 1 14 5M5 12l1-4 6-1 3 4 4 1M12 7l-2 7 5 3 1 5M10 14l-2 4-4 3',
  fly: 'M21 3 3 10l7 3 3 8 8-18ZM10 13 21 3',
  bike: 'M9 16a4 4 0 1 1-8 0 4 4 0 1 1 8 0Zm14 0a4 4 0 1 1-8 0 4 4 0 1 1 8 0ZM5 16 10 8h6l-5 8H5m6 0L8 6H6m13 10L15 4h3',
  live: 'M14 12a2 2 0 1 1-4 0 2 2 0 1 1 4 0M8 8a6 6 0 0 0 0 8m8 0a6 6 0 0 0 0-8M5 5a10 10 0 0 0 0 14m14 0a10 10 0 0 0 0-14',
  sunset: 'M2 17h20M6 21h12M6 14a6 6 0 0 1 12 0M12 2v3M3 6l2 2m14 0 2-2M1 13h2m18 0h2',
  sun: 'M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0ZM12 1v2m0 18v2M1 12h2m18 0h2M4 4l1.6 1.6m12.8 12.8L20 20M4 20l1.6-1.6M18.4 5.6 20 4',
  music:
    'M9 18V6l11-3v13M9 18a3 2.6 0 1 1-6 0 3 2.6 0 1 1 6 0Zm11-2a3 2.6 0 1 1-6 0 3 2.6 0 1 1 6 0ZM9 10l11-3',
  gear: 'M10 2h4l.7 2.5 2.1 1.2 2.6-.6 2 3.5-1.8 1.8v3.2l1.8 1.8-2 3.5-2.6-.6-2.1 1.2L14 22h-4l-.7-2.5-2.1-1.2-2.6.6-2-3.5 1.8-1.8v-3.2L2.6 8.6l2-3.5 2.6.6 2.1-1.2L10 2ZM15.6 12a3.6 3.6 0 1 1-7.2 0 3.6 3.6 0 1 1 7.2 0Z',
  help: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM9 9a3 3 0 1 1 5 2.2Q12 12 12 14m0 3v.25',
  chat: 'M21 11a9 8 0 0 1-9 8 10 10 0 0 1-4-.8L3 21l1.4-5.6A8 8 0 0 1 3 11a9 8 0 0 1 18 0ZM8 11h.01M12 11h.01M16 11h.01',
  games:
    'M7 6h10q4 0 5 11-.1 5-6-1H8q-6 6-6 1Q3 6 7 6ZM6 11h4M8 9v4m7-1h.1m2.5-2h.1',
  close: 'M6 6 18 18M18 6 6 18',
  moon: 'M21 14A9 9 0 0 1 10 3a9 9 0 1 0 11 11Z',
  pin: 'M20 10Q20 15 12 22 4 15 4 10a8 8 0 1 1 16 0ZM15 10a3 3 0 1 1-6 0 3 3 0 1 1 6 0Z',
  map: 'M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3ZM9 3v15m6-12v15',
  arrow: 'M6 12h12m-5-5 5 5-5 5',
  down: 'M6 10l6 6 6-6',
}
export const icon = (k) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[k]}"/></svg>`
export const $ = (q) => document.querySelector(q)
export const dialog = $('dialog')
// Focus before the browser inserts the first character. When a dialog is
// replaced in place, keyboard focus can temporarily be on the document.
window.addEventListener('keydown', event => {
  if (!dialog.open || event.defaultPrevented || event.isComposing ||
      event.ctrlKey || event.metaKey || event.altKey ||
      event.key.length !== 1 || !event.key.trim()) return
  if (event.target.isContentEditable ||
      event.target.matches('textarea, select, input:not([type="checkbox"])')) return
  const fields = dialog.querySelectorAll('input[type="search"], input[type="text"], input:not([type]), textarea')
  for (const field of fields) {
    if (!field.disabled && !field.readOnly && field.getClientRects().length) {
      field.focus()
      break
    }
  }
})

export function modal(name, html, k = 'pin') {
  if (document.pointerLockElement) document.exitPointerLock()
  dialog.innerHTML = `<header>${icon(k)}<h2>${name}</h2><button aria-label="Close" id="close">${icon('close')}</button></header>${html}`
  $('#close').onclick = () => dialog.close()
  if (!dialog.open) dialog.showModal()
  dialog.scrollTop = 0
}
export function ui(actions) {
  $('#hud').innerHTML = `
 <div id="brand" class="glass"><svg width="40" height="40" viewBox="0 0 40 40" fill="none"><circle cx="20" cy="20" r="20" fill="#e77500"/><path d="M11 10h18v9c0 6-4 10-9 12-5-2-9-6-9-12Z" stroke="#fffaf0" stroke-width="2.4" stroke-linejoin="round"/><path d="M14 18l6 4 6-4" stroke="#fffaf0" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg><div>${place.title.split(' ')[0]} <small>${place.title.split(' ').slice(1).join(' ')}</small></div></div>
 <div id="compass"><div></div></div>
 <div id="tools" class="glass"><button id="time" title="Sky & time"></button><i></i><button id="music" aria-label="Toggle music" title="Music">${icon('music')}</button><button id="settings" aria-label="Settings" title="Menu · Esc">${icon('gear')}</button></div>
 <button id="mini" aria-label="Campus map"><canvas width="400" height="400"></canvas><b>N</b><kbd>M</kbd></button>
 <div id="modes" class="glass">${['Walk', 'Fly', 'Bike'].map((v, i) => `<button class="mode" data-mode="${i}">${icon(v.toLowerCase())}${v}<kbd>${i + 1}</kbd></button>`).join('')}</div>
 <div id="actions" class="glass"><button id="games" aria-label="Games" title="Games · G">${icon('games')}</button><button id="help" aria-label="Help" title="Help · H">${icon('help')}</button></div>
 <div id="labels"></div><div id="card"></div>
 <button id="interact" hidden></button>
 <div id="roomControls"><button id="exitRoom" class="glass">${icon('arrow')}<span>Exit to campus</span></button><div id="roomInfo" class="glass"><span id="roomType"></span></div></div>
 <div id="touch"><div id="stick"><div></div></div><div id="lift"><button>↑</button><button>↓</button></div></div>`
  for (let id in actions) $('#' + id).onclick = actions[id]
  const ruler = $('#compass div')
  for (let i = -12; i <= 12; i++) {
    const t = document.createElement('span')
    t.style.left = i * 57 + 'px'
    t.textContent = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][(i + 16) % 8]
    ruler.append(t)
  }
}
const left = frame.x - frame.half, top = frame.z - frame.half
function drawStreets(c, data, lineWidth = .85, detail = true) {
  c.fillStyle = '#c9dcb4'
  c.fillRect(left, top, frame.size, frame.size)
  const path = (p, color, w, holes) => {
    c.beginPath()
    if (w) p.forEach(([x, z]) => c.lineTo(x, z))
    else for (const ring of [p, ...(holes ?? [])]) {
      ring.forEach(([x, z], i) => (i ? c.lineTo(x, z) : c.moveTo(x, z)))
      c.closePath()
    }
    c.fillStyle = c.strokeStyle = color
    if (w) {
      c.lineWidth = w
      c.stroke()
    } else c.fill('evenodd')
  }
  const tones = { wood: '#a9c895', grass: '#b8d5a4', pitch: '#a4cf8f', lot: '#cfcabb', paved: '#e2dccb', water: '#62b6dc' }
  for (const kind of Object.keys(tones))
    for (const [p, k, , holes] of data.areas) if (k === kind) path(p, tones[kind], 0, holes)
  c.lineCap = c.lineJoin = 'round'
  if (detail) for (const [p, w, k] of data.paths) if (!isStreet(k)) path(p, '#f6efdc', w + .6)
  for (const [p, w, k] of data.paths) if (isStreet(k)) path(p, '#fffdf2', w + 1.4)
  for (let b of data.buildings) {
    c.beginPath()
    for (let ring of [b.p, ...b.holes]) {
      ring.forEach(([x, z], i) => (i ? c.lineTo(x, z) : c.moveTo(x, z)))
      c.closePath()
    }
    c.fillStyle = b.campus ? '#f3dcc0' : '#dad5c4'
    c.fill('evenodd')
    c.strokeStyle = b.campus ? '#a58868' : '#b9b3a9'
    c.lineWidth = lineWidth
    c.stroke()
  }
}

// One raster of the whole frame serves the minimap. An enlarged map
// redraws the vectors so paths and outlines stay sharp.
export function drawMap(data) {
  const map = document.createElement('canvas')
  map.width = map.height = 2560
  const c = map.getContext('2d')
  const scale = map.width / frame.size
  c.scale(scale, scale)
  c.translate(-left, -top)
  drawStreets(c, data)
  return (target, p, r, x = p.x, z = p.z, marks) => {
    let ctx = target.getContext('2d'),
      w = target.width,
      s = w / (2 * r)
    ctx.save()
    ctx.fillStyle = '#c9dcb4'
    ctx.fillRect(0, 0, w, target.height)
    ctx.translate(w / 2, target.height / 2)
    ctx.scale(s, s)
    ctx.translate(-x, -z)
    if (w > 800 && r < 420) {
      ctx.save()
      drawStreets(ctx, data, Math.min(.85, 3 / s), r < 900)
      ctx.restore()
    } else ctx.drawImage(map, left, top, frame.size, frame.size)
    marks?.(ctx, s)
    ctx.translate(p.x, p.z)
    ctx.rotate(p.yaw)
    ctx.scale(1 / s, 1 / s)
    ctx.beginPath()
    ctx.moveTo(0, -28)
    ctx.lineTo(21, 20)
    ctx.lineTo(0, 12)
    ctx.lineTo(-21, 20)
    ctx.closePath()
    ctx.fillStyle = '#e77500'
    ctx.strokeStyle = '#fff'
    ctx.lineJoin = 'round'
    ctx.lineWidth = 9
    ctx.stroke()
    ctx.fill()
    ctx.restore()
  }
}
