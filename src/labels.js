import * as T from 'three'
import { $, dialog, icon, modal } from './ui'
import { dragControl } from './drag'
import { frame } from './place'
import './labels.css'

// The named places of the campus, one for each name. A college or a
// laboratory mapped as several footprints is labelled at its largest.
export function landmarks(data) {
  const byName = new Map()
  for (const o of data.buildings) {
    if (!o.name || !o.campus) continue
    const [l, t, r, d] = o.bounds
    const entry = { name: o.name, x: (l + r) / 2, z: (t + d) / 2, y: o.top, area: o.area, year: o.year, b: o }
    const current = byName.get(o.name)
    if (!current || current.area < entry.area) byName.set(o.name, entry)
  }
  return [...byName.values()].sort((a, b) => b.area - a.area)
}

// Floating names over the campus in flight, and a card for the nearest
// named building on the ground.
export function labels(list, jump) {
  const layer = $('#labels'), card = $('#card')
  const point = new T.Vector3(), eye = new T.Vector3()
  const pool = []
  let shownCard, last = -Infinity
  function button(i) {
    if (!pool[i]) {
      const el = document.createElement('button')
      el.hidden = true
      el.onclick = () => jump(el.landmark)
      layer.append(el)
      pool[i] = el
    }
    return pool[i]
  }
  // A tour stop stays on its card in any mode until the player leaves.
  card.onclick = (event) => {
    const step = event.target.closest('button')?.dataset.step
    if (step) jump.step(+step, shownCard?.note ? shownCard : undefined)
    else if (event.target.closest('[data-enter]') && shownCard) jump.enter?.(shownCard)
  }
  return function tick(now, cam, mode, show, p, stop) {
    if (now - last < 90) return
    last = now
    let used = 0
    if (show && mode === 1) {
      cam.getWorldPosition(eye)
      const w = innerWidth, h = innerHeight
      const placed = []
      const limit = w < 700 ? 6 : 12
      const candidates = []
      for (const place of list) {
        const distance = Math.hypot(place.x - eye.x, place.z - eye.z, place.y - eye.y)
        if (distance > 1500) continue
        // A large hall can be named from further away than a small one.
        candidates.push([distance / Math.sqrt(Math.max(120, place.area)), distance, place])
      }
      candidates.sort((a, b) => a[0] - b[0])
      for (const [, distance, place] of candidates) {
        if (used >= limit) break
        point.set(place.x, place.y + 5 + distance * .012, place.z).project(cam)
        if (point.z > 1 || Math.abs(point.x) > .94 || point.y > .8 || point.y < -.86) continue
        const x = (point.x + 1) * w / 2, y = (1 - point.y) * h / 2 - 34
        const wide = place.name.length * 6.6 + 34
        if (placed.some(([u, v, span]) => Math.abs(u - x) < (span + wide) / 2 + 8 && Math.abs(v - y) < 34)) continue
        placed.push([x, y, wide])
        const el = button(used++)
        if (el.landmark !== place) {
          el.landmark = place
          el.textContent = place.name
        }
        el.style.transform = `translate(-50%,-100%) translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`
        el.hidden = false
      }
    }
    for (let i = used; i < pool.length; i++) pool[i].hidden = true
    let near = stop
    if (!near && show && mode !== 1) {
      let best = 42
      for (const place of list) {
        const [l, t, r, d] = place.b.bounds
        const gap = Math.hypot(Math.max(l - p.x, 0, p.x - r), Math.max(t - p.z, 0, p.z - d))
        if (gap < best) {
          best = gap
          near = place
        }
      }
    }
    if (near !== shownCard) {
      shownCard = near
      card.innerHTML = near
        ? `<article><header>${icon('pin')}<h3>${near.title ?? near.name}</h3></header>${near.year ? `<p>Built ${near.year}</p>` : ''}${
          near.note ? `<p>${near.note}</p><footer><span>Tour stop ${near.stop + 1} of ${near.of}</span><button data-step="-1" aria-label="Previous stop">‹</button><button data-step="1" aria-label="Next stop">Next ›</button></footer>` : ''}${
          near.rooms ? `<footer><button data-enter>Go inside${near.rooms > 1 ? ' · ' + near.rooms + ' rooms' : ''}</button></footer>` : ''}</article>`
        : ''
    }
  }
}

// The whole map in a dialog. Drag to pan, scroll or use the buttons to
// zoom, click a spot to fly there, or search for a building by name.
export function openMap(draw, list, p, jump, route = [], marks) {
  modal(
    'Campus map',
    `<div id="plan"><canvas width="1400" height="1400"></canvas><b>↑ N</b><div><button aria-label="Zoom in">+</button><button aria-label="Zoom out">−</button></div></div>
     <form id="find"><input type="search" placeholder="Find a building" list="placeNames" autocomplete="off"><datalist id="placeNames">${list
       .map((place) => `<option value="${place.name.replace(/"/g, '&quot;')}">`).join('')}</datalist><button>Go</button></form>
     <p>Click the map to fly to that spot.</p>
     ${route.length ? `<details id="tour"><summary>Campus tour · ${route.length} stops</summary><ol>${route
       .map((place) => `<li><button data-stop="${place.stop}">${place.title}</button></li>`).join('')}</ol></details>` : ''}`,
    'map',
  )
  const canvas = $('#plan canvas')
  let x = p.x, z = p.z, r = 320
  const clampView = () => {
    r = Math.min(frame.half, Math.max(60, r))
    x = Math.min(frame.x + frame.half - r, Math.max(frame.x - frame.half + r, x))
    z = Math.min(frame.z + frame.half - r, Math.max(frame.z - frame.half + r, z))
  }
  let queued = false
  function paint() {
    if (queued) return
    queued = true
    requestAnimationFrame(() => {
      queued = false
      if (!canvas.isConnected) return
      clampView()
      draw(canvas, p, r, x, z, (ctx, s) => {
        marks?.(ctx, s)
        if (r > 520) return
        ctx.font = `600 ${12.5 / s}px Manrope Variable, sans-serif`
        ctx.textAlign = 'center'
        ctx.lineWidth = 3.2 / s
        ctx.strokeStyle = '#fffdf5'
        ctx.fillStyle = '#3d3226'
        ctx.lineJoin = 'round'
        const limit = r < 200 ? 0 : r < 340 ? 900 : 2600
        for (const place of list) {
          if (place.area < limit || Math.abs(place.x - x) > r || Math.abs(place.z - z) > r) continue
          ctx.strokeText(place.name, place.x, place.z)
          ctx.fillText(place.name, place.x, place.z)
        }
      })
    })
  }
  paint()
  let moved = 0
  dragControl(canvas, (event, dx, dy) => {
    const scale = (2 * r) / canvas.clientWidth
    moved += Math.abs(dx) + Math.abs(dy)
    x -= dx * scale
    z -= dy * scale
    paint()
  }, () => {
    moved = 0
  }, (event) => {
    if (event?.type !== 'pointerup' || moved >= 5) return
    const bounds = canvas.getBoundingClientRect(), scale = (2 * r) / bounds.width
    jump({ x: x + (event.clientX - bounds.left - bounds.width / 2) * scale,
      z: z + (event.clientY - bounds.top - bounds.height / 2) * scale })
  })
  canvas.addEventListener('wheel', (event) => {
    event.preventDefault()
    r *= Math.exp(event.deltaY * .0016)
    paint()
  }, { passive: false })
  dialog.querySelectorAll('#plan div button').forEach((el, i) => {
    el.onclick = () => {
      r *= i ? 1.45 : .69
      paint()
    }
  })
  if (route.length) $('#tour').onclick = (event) => {
    const stop = event.target.closest('button')?.dataset.stop
    if (stop !== undefined) jump(route[+stop])
  }
  $('#find').onsubmit = (event) => {
    event.preventDefault()
    const input = $('#find input'), text = input.value.trim().toLowerCase()
    if (!text) return
    const match = list.find((place) => place.name.toLowerCase() === text) ??
      list.find((place) => place.name.toLowerCase().includes(text))
    if (match) return jump(match)
    input.setCustomValidity('No building on the map has that name.')
    input.reportValidity()
    input.oninput = () => input.setCustomValidity('')
  }
}
