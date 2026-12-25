// Offline collision survey for the local room worker. Run from the checkout
// after changing campus solids, footways or bench placement. No renderer or
// source photos ship with the Worker.
import { build, preview } from 'vite'
import { chromium } from 'playwright'
import { writeFile } from 'node:fs/promises'

const outDir = '.cache/room-motion'
const hooks = {
  name: 'room-motion-survey',
  enforce: 'pre',
  transform(code, file) {
    if (file.endsWith('/src/fleming.js'))
      return code.replace('const site = {', 'const site = window.gunSite = {')
    if (file.endsWith('/src/walkers.js'))
      return code.replace(
        'const shifts = campusShifts(people, routes)',
        '$&; window.population = {people, shifts}',
      )
    if (file.endsWith('/src/main.js'))
      return (
        `
        import { catalog as bakeCatalog, interior as bakeInterior } from './interiors'
        import { gymPlan as bakeGym } from './braunCourt'
        import { libraryFloors as bakeFloors } from './fairchildPlan'
      ` +
        code.replace(
          'const crew = cannonCrew',
          `
        window.field = { ground, wet, buildingAt, obstruction, data, roofAt, bakeCatalog, bakeInterior, bakeGym, bakeFloors }
        await new Promise(() => {})
        const crew = cannonCrew`,
        )
      )
  },
}
await build({ logLevel: 'error', plugins: [hooks], build: { outDir } })
const server = await preview({ build: { outDir }, preview: { host: '127.0.0.1', port: 43977 } })
try {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--enable-unsafe-swiftshader'] })
  try {
    const page = await browser.newPage({ viewport: { width: 400, height: 310 } })
    page.on('pageerror', (e) => console.error(e.message))
    await page.goto(server.resolvedUrls.local[0], { waitUntil: 'domcontentloaded' })
    await page.waitForFunction(() => !!window.field, null, { timeout: 90000 })
    const data = await page.evaluate(() => {
      const { people, shifts } = window.population
      const { ground } = window.field
      const { drop, y } = window.gunSite
      const routes = people.map(({ id, name, size, speed, phase }) => ({
        id,
        name,
        size,
        speed,
        phase,
        paths: shifts.map((list) => {
          const { x, z, dx, dz, length } = list[id]
          return { x, z, dx, dz, length, moved: list[id] !== people[id] }
        }),
      }))
      const benches = [...ground.benches, ...ground.chairs].map(({ x, z, y }) => [x, z, y])
      return { routes, drop, y, benches }
    })
    if (!data.routes.length || !data.benches.length || !data.drop)
      throw Error('Incomplete motion data')
    console.log(
      'NPCs',
      data.routes.length,
      'benches',
      data.benches.length,
      'cannon',
      data.y,
      data.drop,
    )
    const bits = await page.evaluate(() => {
      const { ground, wet, buildingAt, obstruction } = window.field
      const solid = (x, z) => !!obstruction(buildingAt, wet, ground, x, z)
      const mask = new Uint8Array((2000 * 2304) / 8)
      const heights = new Uint8Array(501 * 577)
      for (let j = 0; j <= 576; j++)
        for (let i = 0; i <= 500; i++)
          heights[j * 501 + i] = Math.max(
            0,
            Math.min(255, Math.round(ground(i * 2 - 500, j * 2 - 576) * 3 + 128)),
          )
      // Mark half-metre cells whose four corners are all impassable.
      // Favor playability along obstacle edges, where the client does
      // exact swept collision with the full geometry.
      let prev = new Uint8Array(2001),
        row = new Uint8Array(2001)
      for (let j = 0; j <= 2304; j++) {
        for (let i = 0; i <= 2000; i++) {
          row[i] = solid(i / 2 - 500, j / 2 - 576)
          if (i && j && row[i] && prev[i] && row[i - 1] && prev[i - 1]) {
            const bit = (j - 1) * 2000 + i - 1
            mask[bit >> 3] |= 1 << (bit & 7)
          }
        }
        ;[prev, row] = [row, prev]
      }
      // Run lengths as base-128 varints followed by one byte of value.
      function pack(bytes) {
        let raw = ''
        for (let i = 0; i < bytes.length; ) {
          const v = bytes[i++]
          let run = 1
          while (i < bytes.length && bytes[i] === v) {
            i++
            run++
          }
          while (run > 127) {
            raw += String.fromCharCode((run & 127) | 128)
            run >>= 7
          }
          raw += String.fromCharCode(run, v)
        }
        return btoa(raw)
      }
      const { data, roofAt, bakeCatalog, bakeInterior, bakeGym, bakeFloors } = window.field
      const roofs = new Uint8Array(1000 * 1152)
      function height(x, z) {
        const h = ground(x, z)
        const b = buildingAt(x, z, h + 1.5)
        return b ? Math.max(0, Math.floor(roofAt(b, x, z, h + 1.5) - h)) : 0
      }
      for (let j = 0; j < 1152; j++)
        for (let i = 0; i < 1000; i++) {
          const x = i - 500,
            z = j - 576
          const h = height(x, z)
          if (h)
            roofs[j * 1000 + i] = Math.min(
              h,
              height(x + 1, z),
              height(x, z + 1),
              height(x + 1, z + 1),
            )
        }
      // Mirror the catalog and floor keys in places.js, including repeated codes.
      const list = bakeCatalog(data.roomFootprints, data.visits)
      const ramo = list.find((item) => item.code === '077' && item.visit)
      const roomKeys = new Map()
      for (const item of list) {
        const key = item === ramo ? 'ramo' : (item.variant ?? item.code)
        roomKeys.set(
          key && /^[a-zA-Z0-9-]+$/.test(key) && !roomKeys.has(key) ? key : 'building-' + item.id,
          item,
        )
      }
      const library = roomKeys.get('043')
      if (library) for (const { key, level } of bakeFloors) roomKeys.set(key, { ...library, level })
      const interiors = {}
      const layouts = []
      for (const [key, item] of roomKeys) {
        const model = key === '003' ? bakeGym() : bakeInterior(item)
        if (!model) continue // Exterior-only footprints retain IDs without room collisions.
        const cells = new Uint8Array((256 * 256) / 8)
        let top = new Uint8Array(257),
          bottom = new Uint8Array(257)
        for (let j = 0; j <= 256; j++) {
          for (let i = 0; i <= 256; i++) {
            bottom[i] = !!model.blocked(i / 4 - 32, j / 4 - 32)
            if (i && j && bottom[i] && top[i] && bottom[i - 1] && top[i - 1]) {
              const bit = (j - 1) * 256 + i - 1
              cells[bit >> 3] |= 1 << (bit & 7)
            }
          }
          ;[top, bottom] = [bottom, top]
        }
        model.dispose?.()
        const packed = pack(cells)
        let index = layouts.indexOf(packed)
        if (index === -1) index = layouts.push(packed) - 1
        interiors[key] = index
      }
      return { mask: pack(mask), heights: pack(heights), roofs: pack(roofs), interiors, layouts }
    })
    await writeFile('rooms/playfield.json', JSON.stringify({ ...data, ...bits }) + '\n')
  } finally {
    await browser.close()
  }
} finally {
  await server.close()
}
