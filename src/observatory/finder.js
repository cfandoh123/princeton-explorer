import { figures, starNames } from '../skyGuide.js'
import { frameAxes, rad } from './atlas.js'
import { optics } from './optics.js'

const tau = 2 * Math.PI
const centered = (edge, n) => Math.hypot(edge.x, edge.y) < n
export function power(target) {
  if (!target.radius) return 21
  const width = target.diameter / 3600
  return target.key === 'Saturn' ? width * 3.5 : target.key === 'Jupiter' ? width * 2 : width * 1.42
}

// Limit digital zoom before a single blurred patch fills the entire view.
export function minimumField(target) {
  return target.radius ? (target.diameter / 3600) * (target.key === 'Saturn' ? 1.24 : 0.8) : 0.7
}

// The same upright gnomonic projection as the outdoor perspective camera.
// Field width is the true angular diameter, not a magnification estimate.
export function project(axes, v, focal) {
  const depth = v.dot(axes.dir)
  if (depth <= 0) return
  return { x: (focal * v.dot(axes.right)) / depth, y: (-focal * v.dot(axes.up)) / depth, depth }
}

export function finder(canvas, refresh) {
  const ctx = canvas.getContext('2d')
  let cache,
    points = [],
    size = 0
  function mark(x, y, r, color) {
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.arc(x, y, r, 0, tau)
    ctx.fill()
  }
  function trace(x, y, r, color) {
    ctx.beginPath()
    ctx.arc(x, y, r, 0, tau)
    ctx.strokeStyle = color
    ctx.stroke()
  }
  function star(s, x, y, scale) {
    const { mag, bv } = s
    const radius = Math.max(0.55, 2.36 - 0.32 * mag) * scale
    const color = s.radius
      ? '#ffe6b5'
      : bv < 0.04
        ? '#c7dbff'
        : bv < 0.55
          ? '#f5f9ff'
          : bv < 1.15
            ? '#fff3d6'
            : '#ffc590'
    if (mag < 2.5) {
      ctx.globalAlpha = 0.14
      mark(x, y, radius * 2.1, color)
      ctx.globalAlpha = 0.045
      mark(x, y, radius * 3.65, color)
    }
    ctx.globalAlpha = Math.min(1, Math.max(0.49, 1.41 - mag * 0.14))
    mark(x, y, radius, color)
    ctx.globalAlpha = 1
  }
  function draw({ target, sky, fov, labels, northUp, ms }) {
    size = canvas.clientWidth
    if (!size) return
    const pixels = Math.round(Math.min(1080, size * Math.min(2, devicePixelRatio)))
    if (canvas.width !== pixels) canvas.width = canvas.height = pixels
    const d = pixels / size,
      r = size / 2,
      edge = r - 5,
      focal = edge / Math.tan((fov * rad) / 2)
    const axes = frameAxes(target.dir, northUp)
    const plot = (v) => project(axes, v, focal)
    const hits = [],
      captions = [],
      occupied = []
    ctx.setTransform(d, 0, 0, d, pixels / 2, pixels / 2)
    ctx.clearRect(-r, -r, size, size)
    ctx.save()
    ctx.beginPath()
    ctx.arc(0, 0, edge, 0, tau)
    ctx.clip()
    const bg = ctx.createRadialGradient(0, -r * 0.18, 0, 0, 0, r)
    bg.addColorStop(0, '#0b1729')
    bg.addColorStop(1, '#030810')
    ctx.fillStyle = bg
    ctx.fillRect(-r, -r, size, size)
    if (labels && fov > 7) {
      ctx.strokeStyle = '#8dbdff44'
      ctx.lineWidth = 0.85
      ctx.beginPath()
      for (const paths of Object.values(figures))
        for (const path of paths) {
          let connect = false
          for (const id of path) {
            const p = plot(sky.get(id).dir)
            if (p && p.depth > 0.28) {
              if (connect) ctx.lineTo(p.x, p.y)
              else ctx.moveTo(p.x, p.y)
              connect = true
            } else connect = false
          }
        }
      ctx.stroke()
    }
    const cutoff = Math.cos(fov * rad * 0.5)
    for (const s of sky.values()) {
      if (s.radius || s.dir.dot(axes.dir) < cutoff) continue
      const p = plot(s.dir)
      if (!p || !centered(p, edge)) continue
      star(s, p.x, p.y, target === s ? 1.38 : 1)
      hits.push({ ...p, key: s.key })
      if (s !== target && starNames[s.key]) captions.push({ ...p, name: s.name, priority: s.mag })
    }
    let pending = false
    let markRadius = 0
    for (const body of sky.values()) {
      if (!body.radius) continue
      const p = plot(body.dir)
      if (!p) continue
      const radius = (focal * Math.tan((body.diameter * rad) / 7200)) / p.depth
      const span = body.key === 'Saturn' ? 2.32 : 1.004
      const outer = radius * span
      const moons = body.moons.map((m) => ({ ...m, ...plot(m.dir) }))
      for (const m of moons) {
        if (radius < 2 || !centered(m, edge)) continue
        if (m.distance > body.distance && Math.hypot(m.x - p.x, m.y - p.y) < radius) continue
        const dot = Math.max(1.15, (radius * m.radius) / body.radius)
        const paint = () => mark(m.x, m.y, dot, '#e0cea9')
        if (m.distance > body.distance) paint()
        else m.paint = paint
        captions.push({ x: m.x, y: m.y, name: m.name, priority: -6 })
      }
      if (centered(p, edge + outer)) {
        hits.push({ ...p, key: body.key, radius: outer })
        const selected = body === target
        if (selected) markRadius = outer
        if (selected && outer >= 3) {
          cache ??= optics(refresh)
          const disk = cache.request(
            body,
            axes,
            ms,
            body.key === 'Moon' ? Math.min(900, pixels) : Math.min(556, pixels),
          )
          ctx.drawImage(disk ?? cache.preview(), p.x - outer, p.y - outer, 2 * outer, 2 * outer)
          pending = !disk
        } else {
          if (outer >= 3) mark(p.x, p.y, radius, '#a9aeb0')
          else star(body, p.x, p.y, 1)
          if (!selected) captions.push({ ...p, name: body.name, priority: -7 })
        }
      }
      for (const m of moons) m.paint?.()
    }
    // The finder can preview both halves of the sky. Shade every object
    // below the horizon consistently, even during a partial moonrise.
    const horizon = (focal * axes.dir.y) / Math.hypot(axes.right.y, axes.up.y)
    if (Math.abs(horizon) < edge) {
      ctx.save()
      ctx.rotate(Math.atan2(axes.right.y, axes.up.y))
      ctx.fillStyle = '#2e364467'
      ctx.fillRect(-r, horizon, size, size)
      ctx.fillStyle = '#94a6b7'
      ctx.fillRect(-r, horizon, size, 1)
      if (labels && !northUp) {
        ctx.font = '11px system-ui'
        ctx.textAlign = 'center'
        ctx.fillText('Horizon', 0, horizon + 16)
      }
      ctx.restore()
    }
    canvas.dataset.target = target.key
    canvas.dataset.state = pending ? 'drawing' : cache?.failed(target.key) ? 'limited' : 'ready'
    if (labels) {
      ctx.font = '500 11px system-ui'
      ctx.textAlign = 'left'
      if (markRadius > 9) occupied.push([-markRadius, -markRadius, markRadius, markRadius])
      for (const p of captions.sort((a, b) => a.priority - b.priority)) {
        const w = ctx.measureText(p.name).width
        for (const [x, y] of [
          [p.x + 7, p.y - 6],
          [p.x - w - 7, p.y - 6],
          [p.x + 7, p.y + 13],
          [p.x - w - 7, p.y + 13],
        ]) {
          if (Math.hypot(Math.max(Math.abs(x), Math.abs(x + w)), Math.abs(y - 4) + 8) > edge - 4)
            continue
          if (occupied.some(([a, b, c, d]) => x < c && x + w > a && y - 10 < d && y + 2 > b))
            continue
          occupied.push([x - 5, y - 12, x + w + 4, y + 4])
          ctx.fillStyle = p.priority <= -6 ? '#fde4b4' : '#bdcfe5'
          ctx.fillText(p.name, x, y)
          break
        }
      }
    }
    if (markRadius < 9) {
      ctx.strokeStyle = '#ffb274'
      ctx.lineWidth = 1.35
      for (let i = 0; i < 4; i++) {
        ctx.beginPath()
        ctx.moveTo(0, -11)
        ctx.lineTo(0, -20)
        ctx.stroke()
        ctx.rotate(tau / 4)
      }
    }
    ctx.restore()
    ctx.lineWidth = 1
    trace(0, 0, edge + 0.5, '#6990ad99')
    trace(0, 0, r - 1, '#bed7e120')
    points = hits
  }
  return {
    draw,
    hit(event) {
      const box = canvas.getBoundingClientRect()
      const x = event.clientX - box.left - size / 2,
        y = event.clientY - box.top - size / 2
      let best = event.pointerType === 'touch' ? 21 : 14,
        key
      for (const p of points) {
        const distance = Math.max(0, Math.hypot(x - p.x, y - p.y) - (p.radius ?? 0))
        if (p.radius >= 3 && !distance) return p.key
        if (distance < best) {
          best = distance
          key = p.key
        }
      }
      return key
    },
    dispose() {
      cache?.release()
      canvas.width = canvas.height = 1
      points = []
    },
  }
}
