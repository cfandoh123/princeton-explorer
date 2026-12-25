// Run beside the loopback room server. Never pass room links to a reporter.
import { chromium, webkit, expect } from '@playwright/test'
import { mkdir } from 'node:fs/promises'
import { protocol, parseInvite } from '../src/together/protocol.js'

const apple = process.argv.includes('--webkit')
const size = process.argv.includes('--pair') || apple ? 2 : 8
const pictures = process.env.SNAPSHOTS || '.cache/rooms/frames'
await mkdir(pictures, { recursive: true })
const browser = await (apple ? webkit : chromium).launch(
  apple
    ? {}
    : {
        executablePath: process.env.CHROME_PATH,
        args: [
          '--enable-gpu',
          '--disable-background-timer-throttling',
          '--disable-renderer-backgrounding',
          '--disable-backgrounding-occluded-windows',
        ],
      },
)
const root = 'http://127.0.0.1:4201/'
const btn = (p, name) => p.getByRole('button', { name, exact: true })
const pages = []
let errors = 0
let stage = 'initialization'
async function visitor(i) {
  const phone = i % 2 === 1
  const p = await browser.newPage({
    viewport: phone ? { width: 390, height: 844 } : { width: 1280, height: 760 },
    hasTouch: phone,
    isMobile: phone,
    deviceScaleFactor: 1,
    serviceWorkers: 'block',
  })
  pages.push(p)
  p.setDefaultTimeout(70000)
  p.on('pageerror', () => {
    errors++
  })
  await p.addInitScript(() => {
    localStorage.setItem('princeton.quality', 'low')
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        writeText: async (text) => {
          window.testInvite = text
        },
      },
    })
    const Native = WebSocket
    const bytes = new TextEncoder()
    window.stats = { rx: 0, tx: 0, joins: 0, moves: 0, lost: 0 }
    window.addEventListener('webglcontextlost', () => stats.lost++, true)
    window.WebSocket = class extends Native {
      constructor(...args) {
        super(...args)
        if (!this.url.includes('/_room/')) return
        window.currentRoom = this
        this.addEventListener('message', (e) => {
          stats.rx += bytes.encode(e.data).length
          const msg = JSON.parse(e.data)
          if (msg.type === 'joined') stats.joins++
          if (msg.type === 'moves') stats.moves += msg.moves.length
          if (msg.type === 'move') stats.moves++
        })
      }
      send(raw) {
        stats.tx += bytes.encode(raw).length
        return super.send(raw)
      }
    }
  })
  await p.goto(root + '#carts', { waitUntil: 'domcontentloaded' })
  await expect(p.locator('#loading')).toHaveCount(0, { timeout: 90000 })
  await expect(btn(p, 'Play together')).toBeVisible({ timeout: 20000 })
  const info = await p.evaluate(() => {
    const gl = document.createElement('canvas').getContext('webgl2')
    const ext = gl?.getExtension('WEBGL_debug_renderer_info')
    const renderer = ext
      ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)
      : gl?.getParameter(gl.RENDERER)
    gl?.getExtension('WEBGL_lose_context')?.loseContext()
    return { renderer, width: innerWidth, height: innerHeight }
  })
  console.log('context', i, info)
  if (!apple && (!info.renderer || /swiftshader|llvmpipe|software/i.test(info.renderer)))
    throw Error('No hardware acceleration')
  return p
}
async function capture(p, name) {
  await p.screenshot({
    path: pictures + '/' + (apple ? 'webkit' : size) + '-' + name + '.jpg',
    quality: 88,
  })
}
async function measure(p, label) {
  await p.bringToFront()
  await p.keyboard.down('ArrowRight')
  try {
    await p.waitForTimeout(2400)
    const result = await p.evaluate(async () => {
      const base = { ...stats }
      const frame = () => new Promise((resolve) => requestAnimationFrame(resolve))
      const samples = []
      const start = await frame()
      let prev = start
      while (prev - start < 10000) {
        const t = await frame()
        samples.push(t - prev)
        prev = t
      }
      samples.sort((a, b) => a - b)
      const quant = (q) => +samples[Math.floor(samples.length * q)].toFixed(2)
      const sec = (prev - start) / 1000
      return {
        frames: samples.length,
        p50: quant(0.5),
        p95: quant(0.95),
        fps: +(samples.length / sec).toFixed(1),
        rxBps: Math.round((stats.rx - base.rx) / sec),
        txBps: Math.round((stats.tx - base.tx) / sec),
        moves: stats.moves - base.moves,
        hidden: document.hidden,
        lost: stats.lost,
      }
    })
    console.log(label, JSON.stringify(result))
    if (result.hidden || result.lost || !result.frames) throw Error('Invalid frame sample')
    return result
  } finally {
    await p.keyboard.up('ArrowRight')
  }
}
let host
// Compare like for like with a single GPU view. The other seven peers run
// the wire protocol in a blank same-origin page and rotate at ten Hz.
async function control(index) {
  const device = index ? 'phone' : 'desktop'
  stage = 'control ' + device
  host = await visitor(index)
  await measure(host, 'control solo ' + device)
  await btn(host, 'Play together').click()
  await btn(host, 'Create private room').click()
  await btn(host, 'Copy invitation').click()
  const invite = parseInvite(new URL(await host.evaluate(() => window.testInvite)).hash.slice(8))
  if (!invite) throw Error('Missing invitation')
  await host.keyboard.press('Escape')
  const simulation = await browser.newPage({ serviceWorkers: 'block' })
  await simulation.goto(root + 'sw.js')
  await simulation.evaluate(
    async ({ invite, protocol }) => {
      const url = 'ws://127.0.0.1:4201/_room/' + invite.room
      window.peers = []
      for (let i = 0; i < 7; i++) {
        const ws = new WebSocket(url, [protocol, 'join', invite.key])
        window.peers.push(ws)
        await new Promise((resolve, reject) => {
          const timer = setTimeout(() => reject(Error('Admission timeout')), 12000)
          ws.onmessage = (event) => {
            const m = JSON.parse(event.data)
            if (m.type === 'joined') {
              if (m.moveFrames) ws.send('move-frames')
              clearTimeout(timer)
              resolve()
            }
          }
        })
        let seq = 0
        const interval = setInterval(() => {
          if (ws.readyState !== 1) return clearInterval(interval)
          ws.send(
            JSON.stringify({
              type: 'move',
              seq: ++seq,
              pose: { room: '', x: 162 + i * 2, z: -111, y: 3, yaw: seq / 6, pitch: 0, mode: 0 },
            }),
          )
        }, 100)
        ws.onclose = (e) => {
          ws.code = e.code
        }
      }
    },
    { invite, protocol },
  )
  await expect(host.locator('#together')).toHaveAttribute('data-count', '8')
  const measured = await measure(host, 'control eight ' + device)
  if (errors || !measured.moves) throw Error('Missing peer movement')
  await btn(host, 'Play together').click()
  host.once('dialog', (d) => d.accept())
  await btn(host, 'Delete world').click()
  await simulation.waitForFunction(() => window.peers.every((p) => p.code === 4004))
  await simulation.close()
  await host.close()
}

async function rendered() {
  stage = 'solo desktop'
  host = await visitor(0)
  if (size === 8) await measure(host, 'solo desktop')
  stage = 'solo phone'
  const guest = await visitor(1)
  if (size === 8) await measure(guest, 'solo phone')
  stage = 'host'
  await btn(host, 'Play together').click()
  await btn(host, 'Create private room').click()
  await btn(host, 'Copy invitation').click()
  const invite = await host.evaluate(() => window.testInvite)
  if (!invite?.startsWith(root + '#invite=')) throw Error('Invite unavailable')
  await host.keyboard.press('Escape')
  for (let i = 1; i < size; i++) {
    stage = 'join ' + i
    const p = i === 1 ? guest : await visitor(i)
    await p.evaluate((hash) => (location.hash = hash), new URL(invite).hash)
    if (i % 2) await btn(p, 'Join room').tap()
    else await btn(p, 'Join room').click()
    await expect(p.locator('#together')).toHaveAttribute('data-count', String(i + 1), {
      timeout: 25000,
    })
    await p.keyboard.press('Escape')
  }
  stage = 'convergence'
  if (browser.contexts().length !== size) throw Error('Expected isolated contexts')
  await Promise.all(
    pages.map((p) =>
      expect(p.locator('#together')).toHaveAttribute('data-count', String(size), {
        timeout: 30000,
      }),
    ),
  )
  await btn(host, 'Play together').click()
  await expect(host.locator('.room-player')).toHaveCount(size)
  await capture(host, 'roster')
  await host.keyboard.press('Escape')
  await btn(guest, 'Play together').tap()
  await capture(guest, 'portrait')
  await guest.setViewportSize({ width: 844, height: 390 })
  await capture(guest, 'landscape')
  await guest.setViewportSize({ width: 390, height: 844 })
  await guest.keyboard.press('Escape')
  stage = 'motion'
  // The roster and map pause movement. Turn both cameras after dismissing
  // those panels so a stationary host still sends a pose to a later guest.
  for (const p of [host, guest]) {
    await p.bringToFront()
    await p.keyboard.down('ArrowRight')
    try {
      await p.waitForTimeout(1400)
    } finally {
      await p.keyboard.up('ArrowRight')
    }
  }
  await Promise.all(pages.map((p) => p.waitForFunction(() => stats.moves > 0)))
  for (const p of pages.slice(2)) await p.keyboard.down('ArrowRight')
  if (size === 8) {
    await measure(host, 'eight desktop')
    await measure(guest, 'eight phone')
  }
  for (const p of pages.slice(2)) await p.keyboard.up('ArrowRight')
  await host.keyboard.press('m')
  await expect(host.locator('#atlas .team-pin').first()).toBeVisible({ timeout: 12000 })
  await capture(host, 'map')
  await host.keyboard.press('Escape')
  stage = 'reconnect'
  await guest.evaluate(() => window.currentRoom.close(4010))
  await guest.waitForFunction(() => stats.joins === 2)
  await Promise.all(
    pages.map((p) =>
      expect(p.locator('#together')).toHaveAttribute('data-count', String(size), {
        timeout: 30000,
      }),
    ),
  )
  const end = await Promise.all(pages.map((p) => p.evaluate(() => window.stats)))
  console.log('convergence', JSON.stringify({ contexts: pages.length, errors, end }))
  if (errors || end.some((s) => s.lost || !s.moves)) throw Error('Check motion and page errors')
  stage = 'delete'
  await btn(host, 'Play together').click()
  host.once('dialog', (d) => d.accept())
  await btn(host, 'Delete world').click()
  await expect(host.locator('#room-panel')).toContainText('deleted', { timeout: 15000 })
  for (const p of pages)
    await expect(p.locator('#together[data-count]')).toHaveCount(0, { timeout: 25000 })
  console.log('deleted and verified', size)
}
try {
  if (process.argv.includes('--control')) {
    await control(0)
    await control(1)
  } else await rendered()
} catch (error) {
  // Playwright URL diagnostics can contain invitation fragments.
  console.error('Failed at', stage, error.name, 'page errors', errors)
  process.exitCode = 1
} finally {
  if (host && !host.isClosed()) {
    await host
      .evaluate(async () => {
        const ws = window.currentRoom
        if (ws?.readyState !== 1) return
        const done = new Promise((resolve) => ws.addEventListener('close', resolve, { once: true }))
        ws.send(JSON.stringify({ type: 'delete' }))
        await Promise.race([done, new Promise((r) => setTimeout(r, 5000))])
      })
      .catch(() => {})
  }
  await browser.close()
}
