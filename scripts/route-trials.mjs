import { writeFile } from 'node:fs/promises'
import { campus } from '../src/wayfinding/grid.js'

export async function routeTrials(page, dir) {
  if (process.env.DETOURS === '1') await detours(page, dir)
  if (process.env.ROUTE_WALK === '1') await walkRoute(page, dir)
  const rows = []
  const origin = process.env.FROM ? process.env.FROM.split(',').map(Number) : [-11, 103]
  if (origin.length !== 2 || !origin.every(Number.isFinite)) throw Error('Use FROM=x,z')
  const indices =
    process.env.STOPS === 'all'
      ? await page.evaluate(() => qa.data.visits.map((_, i) => i))
      : process.env.STOPS?.split(',').map(Number) || [
          22, 24, 135, 0, 1, 10, 35, 38, 11, 14, 15, 16, 56, 46, 27, 55, 7, 34, 18, 115,
        ]
  await page.evaluate(async () => {
    qa.routing = await qa.engine(qa.data.paths)
  })
  // Add RANDOM_ROUTES=200 STOPS=all to a ROUTE_TRIALS=1 run of scripts/realism.mjs.
  // Repeat a failing query with FROM=x,z STOPS=i. Exclude the private terrace
  // from randomized requests but keep it in the fixed directory sweep.
  const count = Number(process.env.RANDOM_ROUTES ?? 0)
  if (!Number.isSafeInteger(count) || count < 0) throw Error('Use RANDOM_ROUTES=N')
  const trials = indices.map((i) => ({ i, from: origin }))
  if (count) {
    const random = await page.evaluate(
      ({ count, indices, campus }) => {
        // Independent seed avoids changing which routes run as the scene evolves.
        let seed = 131
        const pick = (n) => Math.floor(((seed = (seed * 16807) % 2147483647) / 2147483647) * n)
        const { links } = qa.routing
        const goals = indices.filter((i) => qa.approaches(qa.data.visits[i]).length)
        if (!goals.length) throw Error('No routable targets')
        const sampled = []
        for (let tries = 0; sampled.length < count && tries < count * 200; tries++) {
          const k = pick(links.length)
          if (!(links[k] & 15) || !(links[k] >> 4)) continue
          const from = [campus.x + (k % campus.width), campus.z + Math.floor(k / campus.width)]
          if (qa.walkBlocked(...from) || qa.bikeBlocked(...from, false)) continue
          sampled.push({ i: goals[pick(goals.length)], from })
        }
        if (sampled.length < count) throw Error('Insufficient open starts')
        return sampled
      },
      { count, indices, campus },
    )
    trials.push(...random)
  }
  for (const trial of trials) {
    const row = await page.evaluate(
      async ({ i, from, campus }) => {
        const { journey, approaches, ground, bikeBlocked, walkBlocked: blocked, routing, data } = qa
        const place = data.visits[i]
        const goals = approaches(place)

        const results = []
        for (const bike of [false, true]) {
          const t = performance.now()
          const repairs = []
          const probe = {
            links: routing.links,
            async search(start, end, useBike, excluded) {
              const points = await routing.search(start, end, useBike, excluded)
              repairs.push(
                excluded.map(([k]) => [
                  campus.x + (k % campus.width),
                  campus.z + Math.floor(k / campus.width),
                ]),
              )
              return points
            },
          }
          const path = await journey(probe, { ground, bikeBlocked, blocked }, from, goals, bike)
          const ms = Math.round(performance.now() - t)
          // Replay each leg separately, including bike turns and any walking finish.
          if (path) {
            const world = { ground, bikeBlocked, blocked }
            let previous = from
            for (const line of [path.line, path.finish]) {
              if (!line) continue
              const fits = qa.clearance(world, bike && line === path.line)
              let yaw
              if (Math.hypot(line[0][0] - previous[0], line[0][1] - previous[1]) > 0.001)
                throw Error('Discontinuous route from ' + from + ' to ' + i)
              for (const point of line.slice(1)) {
                if (!fits(previous, point, yaw))
                  throw Error(`Blocked ${bike ? 'ride' : 'walk'} from ${from} to ${i} at ${point}`)
                yaw = Math.atan2(point[0] - previous[0], previous[1] - point[1])
                previous = point
              }
            }
            const [x, z] = path.goal.position
            if (Math.hypot(previous[0] - x, previous[1] - z) > 0.001)
              throw Error('Missed destination from ' + from + ' to ' + i)
          }
          results.push({
            repairs,
            ms,
            path,
            contacts: goals.map(
              ({ position: [x, z] }) => !!(bike ? bikeBlocked(x, z, false) : blocked(x, z)),
            ),
          })
        }
        const atDoor = goals.map(({ position }) => qa.roomAt(...position))
        return { i, name: place.short, code: place.code, goals, atDoor, results, from }
      },
      { ...trial, campus },
    )
    rows.push(row)
    console.log(
      row.i,
      row.name,
      ...row.results.map(({ ms, path, contacts }) =>
        [ms, path ? Math.round(path.metres) : 'x', contacts.map(Number).join('')].join('/'),
      ),
    )
  }
  await writeFile(dir + '/routes.json', JSON.stringify(rows, null, 2))
  await page.evaluate(() => qa.routing.stop())
  if (process.env.ROOM_PATHS === '1') {
    const rooms = []
    for (const code of ['051', '052', '017', '032', '043-b', '043-1', '043-2', '043', '003', '074', '091']) {
      await page.evaluate((code) => qa.rooms.landmark(code), code)
      const checks = await page.evaluate(async (code) => {
        const { rooms, indoorTarget, roomPath } = qa
        const paths = []
        for (const pickup of code === '051' ? [false, true] : [false]) {
          const here = rooms.point
          const t = performance.now()
          const goal = indoorTarget(rooms.location().code, pickup, rooms.current.level)
          const result = roomPath(rooms.current, [here.x, here.z], goal)
          const ms = Math.round(performance.now() - t)
          let miss
          if (result) {
            for (const [x, z] of result.line.slice(1)) {
              const n = Math.ceil(Math.hypot(x - here.x, z - here.z) / 0.075)
              const dx = (x - here.x) / n,
                dz = (z - here.z) / n
              for (let i = 0; i < n; i++) rooms.walk(dx, dz)
              miss = Math.hypot(x - here.x, z - here.z)
              if (miss > 0.01) break
            }
          }
          paths.push({ result, ms, miss })
        }
        rooms.leave()
        return paths
      }, code)
      rooms.push({ code, checks })
      console.log(
        'Room',
        code,
        checks.map((c) => [c.result?.line.length, c.ms, c.miss?.toFixed(2)]),
      )
    }
    await writeFile(dir + '/room-paths.json', JSON.stringify(rooms, null, 2))
  }
}

// Move well outside the current line and wait for the normal frame loop
// to notice. Check both ends of the replacement and renderer disposal.
async function detours(page, dir) {
  const rows = await page.evaluate(async () => {
    const { p, navigation, scene, data } = qa
    qa.setMode(0)
    const start = { x: 145, z: 13 }
    Object.assign(p, start)
    const place = data.visits.find((v) => v.code === '051')
    const initial = await navigation.plan(place, false, new AbortController().signal)
    if (!initial) throw Error('Missing first route')
    navigation.start(initial, true)
    const checks = []
    const strips = () => scene.children.filter((mesh) => mesh.name === 'Simulator directions')
    for (const [x, z] of [
      [-11, 103],
      [-172, 404.5],
      [55.1, 39.27],
      [145, 13],
    ]) {
      if (qa.walkBlocked(x, z)) throw Error('Blocked detour origin')
      let disposed = 0
      const previous = navigation.active.original
      const [old] = strips()
      for (const item of [old.material.map, old.geometry, old.material])
        item.addEventListener('dispose', () => disposed++)
      Object.assign(p, { x, z })
      const begin = performance.now()
      let after
      do {
        await new Promise(requestAnimationFrame)
        after = navigation.active?.original
        if (performance.now() - begin > 10000) throw Error('Detour timed out at ' + [x, z])
      } while (!after || after === previous)
      const [u, v] = after.line[0]
      if (
        Math.hypot(x - u, z - v) > 0.01 ||
        after.place !== place ||
        disposed !== 3 ||
        strips().length !== 1
      )
        throw Error('Stale route at ' + [x, z, u, v, disposed, strips().length])
      checks.push({
        x,
        z,
        ms: Math.round(performance.now() - begin),
        metres: after.metres,
        disposed,
      })
    }
    navigation.stop()
    if (strips().length) throw Error('Line survived explicit stop')
    return checks
  })
  await writeFile(dir + '/detours.json', JSON.stringify(rows, null, 2))
}

// Rehearse the actual Red Door route through the controller. A separate
// run in routeTrials probes clearances directly, without animated walkers.
async function walkRoute(page, dir) {
  const shot = async (name) => {
    await page.waitForTimeout(190)
    await page.screenshot({ path: dir + '/' + name + '.jpg', quality: 94 })
  }
  await page.evaluate(() => {
    qa.setMode(0)
    qa.p.pitch = -0.21
    qa.driving = true
  })
  await page.click('#mini')
  await page.locator('#routeModes button', { hasText: 'Walk' }).click()
  await page.fill('#search', 'red door')
  await page.locator('#stops button').first().click()
  await page.waitForSelector('#startTrip')
  await shot('door-plan')
  await page.click('#startTrip')
  await page.waitForSelector('#directions')
  const follow = async (name) => {
    await page.evaluate(() => {
      const [a, b] = qa.navigation.active.line
      qa.p.yaw = Math.atan2(b[0] - a[0], a[1] - b[1])
    })
    await shot(name)
    const steps = await page.evaluate(async () => {
      const arrival = qa.navigation.active.goal.position
      const { navigation, rooms, p, keys } = qa
      const checks = []
      for (const [x, z] of navigation.active.line.slice(1)) {
        for (let count = 0; ; count++) {
          const here = rooms.point && rooms.inside ? rooms.point : p
          const d = Math.hypot(here.x - x, here.z - z)
          if (d < 0.066) break
          if (count >= 470)
            throw Error('Blocked on route: ' + JSON.stringify([here.x, here.z, x, z]))
          p.yaw = Math.atan2(x - here.x, here.z - z)
          keys.KeyW = true
          await new Promise(requestAnimationFrame)
          keys.KeyW = false
          if (count % 15 === 0) checks.push([here.x, here.z, navigation.active?.metres])
        }
      }
      return { arrival, checks }
    })
    await writeFile(dir + '/' + name + '.json', JSON.stringify(steps))
    await shot(name + '-arrival')
    await page.evaluate(() => {
      if (qa.navigation.active?.goal.face !== undefined) qa.p.yaw = qa.navigation.active.goal.face
      qa.p.pitch = qa.rooms.inside ? -0.23 : 0.04
    })
    await shot(name + '-facing')
  }
  await follow('approach')
  await page.locator('#interact', { hasText: 'Enter Red Door' }).click({ timeout: 3000 })
  await page.waitForSelector('.room-view')
  await page.waitForFunction(() => qa.navigation.active?.indoor)
  await follow('queue')
  await page.locator('#interact', { hasText: 'Order at the register' }).click({ timeout: 3000 })
  await page.click('#withPastry')
  await page.waitForFunction(() => qa.navigation.active?.goal.name === 'Pickup counter')
  await follow('collection')
  await page.locator('#interact', { hasText: 'Pick up espresso' }).click({ timeout: 10000 })
  await page.waitForSelector('#directions', { state: 'hidden', timeout: 3000 })
  await page.click('#exitGym')
  await page.evaluate(() => {
    qa.driving = false
  })
  await shot('return')
}

export async function tripViews(page, dir) {
  const shots = {}
  async function shot(name) {
    await page.waitForTimeout(280)
    shots[name] = await page.evaluate(() => {
      const c = qa.rooms.inside ? qa.rooms.current.cam : qa.cam
      return {
        position: c.position.toArray(),
        quaternion: c.quaternion.toArray(),
        verticalFov: c.fov,
      }
    })
    await page.screenshot({ path: dir + '/' + name + '.jpg', quality: 94 })
  }
  await page.click('#mini')
  const supported = await page.locator('#routeModes').count()
  await shot('directory')
  if (supported) await page.locator('#routeModes button', { hasText: 'Walk' }).click()
  await page.fill('#search', 'red door')
  if (supported) {
    await page.locator('#stops button').first().click()
    await page.waitForSelector('#startTrip')
  }
  await shot('plan')
  if (supported) await page.click('#startTrip')
  else await page.keyboard.press('Escape')
  await page.evaluate(() => (location.hash = 'inside-051'))
  await page.waitForSelector('body.room-view')
  if (supported) {
    await page.click('#roomMap')
    await page.locator('#routeModes button', { hasText: 'Walk' }).click()
    await page.fill('#search', 'red door')
    await page.locator('#stops button').first().click()
    await page.click('#startTrip')
  }
  await page.evaluate(() => Object.assign(qa.p, { yaw: 0, pitch: -0.24 }))
  await shot('inside-line')
  await writeFile(dir + '/cameras.json', JSON.stringify(shots, null, 2))
}
