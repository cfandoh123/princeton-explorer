import { diskFrame, paintDisk } from './surface.js'
import albedo from './moon.webp'
import relief from './relief.webp'
import jupiter from './jupiter.webp'
import mercury from './mercury.webp'
import mars from './mars.webp'

const sources = {
  Moon: [albedo, relief],
  Mercury: [mercury],
  Mars: [mars],
  Jupiter: [jupiter],
}

// Maps are local static assets. Reading them in this thread also
// supports browsers without OffscreenCanvas or a worker image decoder.
async function readMaps(urls, signal) {
  const canvas = document.createElement('canvas')
  const context = canvas.getContext('2d', { willReadFrequently: true })
  async function read(url) {
    const image = new Image()
    signal.throwIfAborted()
    const stop = () => image.removeAttribute('src')
    signal.addEventListener('abort', stop)
    try {
      image.src = url
      await image.decode()
    } finally {
      signal.removeEventListener('abort', stop)
    }
    canvas.width = image.width
    canvas.height = image.height
    context.drawImage(image, 0, 0)
    return context.getImageData(0, 0, image.width, image.height).data
  }
  const [color, terrain] = await Promise.all(urls.map(read))
  return { width: canvas.width, height: canvas.height, albedo: color, terrain }
}

export function optics(redraw) {
  let worker,
    dead = false,
    serial = 0,
    latest,
    active
  const textures = new Map()
  const image = document.createElement('canvas')
  const preview = document.createElement('canvas')
  const requests = new AbortController()
  let key = '',
    previewKey = ''
  function paint(canvas, pixels, size) {
    canvas.width = canvas.height = size
    canvas.getContext('2d').putImageData(new ImageData(pixels, size, size), 0, 0)
  }
  function present({ pixels, size, id }) {
    if (dead || active?.id !== id) return
    const job = active
    active = undefined
    if (id === latest.id) {
      paint(image, pixels, size)
      key = job.key
      redraw()
    } else pump()
  }
  function fallback() {
    worker?.terminate()
    worker = null
    // A failed worker might hold transferred maps. Decode again on demand.
    active = undefined
    for (const [key, entry] of textures) if (entry.sent) textures.delete(key)
    pump()
  }
  try {
    worker = new Worker(new URL('./diskWorker.js', import.meta.url), { type: 'module' })
    worker.onmessage = ({ data }) => present(data)
    worker.onerror = (event) => {
      event.preventDefault()
      fallback()
    }
  } catch {
    worker = null
  }
  async function prepare(name) {
    const entry = { pending: true }
    textures.set(name, entry)
    try {
      entry.map = await readMaps(sources[name], requests.signal)
    } catch {
      entry.failed = true
    }
    entry.pending = false
    pump()
  }
  function pump() {
    if (dead || active || !latest) return
    if (key === latest.key && image.width >= (worker ? latest.size : Math.min(384, latest.size))) return
    const { id, size, frame } = latest
    const entry = textures.get(frame.name)
    // Keep the painter available for other planets, even on a slow or
    // interrupted connection. At most one decode per body per session.
    if (sources[frame.name] && !entry) {
      prepare(frame.name)
      return
    }
    if (entry?.pending) return
    const map = entry?.map
    active = latest
    if (worker) {
      try {
        const transfer = map ? [map.albedo.buffer] : []
        if (map?.terrain) transfer.push(map.terrain.buffer)
        worker.postMessage({ id, size, frame, map }, transfer)
        if (map) {
          entry.sent = true
          entry.map = undefined
        }
      } catch {
        fallback()
      }
    } else {
      const n = Math.min(384, size)
      present({ id, pixels: paintDisk(frame, n, map), size: n })
    }
  }
  return {
    // Keep one finished disk and at most one pending request. Zooming
    // rescales the existing artwork without dispatching a new job.
    request(body, axes, time, size) {
      const keyNext = body.key + '@' + time + (axes.northUp ? 'N' : '')
      if (latest?.key !== keyNext || size > latest.size) {
        latest = { id: ++serial, key: keyNext, size, frame: diskFrame(body, axes) }
        pump()
      }
      return key === keyNext ? image : undefined
    },
    // A small phase-correct disk stays visible even when offline map
    // decoding is slow. It never waits on, or replaces, the worker result.
    preview() {
      if (previewKey !== latest.key) {
        paint(preview, paintDisk(latest.frame, 80), 80)
        previewKey = latest.key
      }
      return preview
    },
    failed(name) {
      return textures.get(name)?.failed
    },
    release() {
      dead = true
      requests.abort()
      worker?.terminate()
      image.width = image.height = 1
      preview.width = preview.height = 1
      active = latest = worker = undefined
      textures.clear()
    },
  }
}
