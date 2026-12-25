import { writeFile } from 'node:fs/promises'

// Observe a stationary fleet, leave its original shadow behind the chase
// camera and return to exactly the same view after parking.
export async function cartViews({ page, dir, go, outdoor, shot, day, night, hold, frameSample }) {
  const views = {}
  const bays = await page.evaluate(() => {
    const { fleet } = qa
    return fleet.models.map((cart, i) => {
      const p = {}
      fleet.enter(cart, p)
      const { x, z, yaw } = p
      let clear = 0
      while (
        clear <= 5 &&
        !fleet.blocked(x + clear * Math.sin(yaw), z - clear * Math.cos(yaw), yaw)
      )
        clear += 0.125
      fleet.leave(p)
      return {
        i,
        x,
        z,
        yaw,
        clear: clear - 0.125,
        exit: [p.x, p.z],
        free:
          !fleet.parked(p.x, p.z) && !qa.obstruction(qa.buildingAt, qa.wet, qa.ground, p.x, p.z),
      }
    })
  })
  const record = async (name) => {
    await shot(name)
    views[name] = await page.evaluate(() => ({
      ...qa.last,
      position: [qa.p.x, qa.p.z, qa.p.yaw],
      cart: qa.fleet.active?.position.toArray(),
      arm: qa.p.arm,
      closeView: qa.p.closeView,
    }))
  }
  await go('carts')
  await page.evaluate((t) => {
    qa.photoMode(true)
    qa.fixed(t)
  }, day)
  for (const [name, x, z, yaw, pitch, h] of [
    ['service-side', 164.9, -109, 1.57, -0.13, 1.52],
    ['service-cab', 165.41, -107.31, 1.07, -0.13, 1.58],
    ['service-front', 166.52, -104.7, 0.43, -0.11, 1.52],
    ['service-rear', 166.9, -112.39, 2.7, -0.12, 1.56],
    ['grounds-front', 165.6, -117.31, 2.24, -0.085, 1.4],
    ['ladder', 31.09, -211.8, -1.013, -0.19, 1.82],
    ['chen', -155.62, -261.94, 0.9, -0.245, 2.51],
    ['moore', 17.78, -210.4, 1.468, -0.23, 3.48],
    ['bbb', -42.89, -70.74, -0.06, -0.15, 1.91],
    ['arms', -140.95, 94.24, -0.78, -0.36, 3.35],
    ['service-dusk', 166.52, -104.7, 0.43, -0.11, 1.52],
  ]) {
    if (name === 'service-dusk') await page.evaluate((t) => qa.fixed(t), night)
    await outdoor(x, z, yaw, pitch, h)
    await record(name)
  }
  await page.evaluate((t) => {
    qa.photoMode(false)
    qa.fixed(t)
  }, day)
  await go('bike')
  await go('carts')
  await page.locator('#interact').click({ timeout: 8000 })
  await page.waitForFunction(() => qa.fleet.active != null)
  await page.evaluate(async () => {
    for (let i = 0; i < 32; i++) await new Promise(requestAnimationFrame)
  })
  await record('driver-view')
  await page.evaluate(() => (qa.keys.Space = true))
  await record('brake-day')
  await page.evaluate(() => (qa.keys.Space = false))
  await page.evaluate(() => (qa.p.z -= 1.91))
  await record('close-view')
  await page.evaluate((t) => qa.fixed(t), night)
  await record('close-night')
  await page.evaluate((t) => qa.fixed(t), day)
  await page.evaluate(() => Object.assign(qa.p, { z: -109, arm: undefined }))
  await page.evaluate(() => qa.photoMode(true))
  for (const [name, yaw] of [
    ['drive', 0],
    ['seat', -1.57],
    ['windscreen', -2.69],
    ['top', 0],
  ]) {
    await page.evaluate(
      ({ yaw, name }) =>
        Object.assign(qa.p, { orbit: yaw, pitch: name === 'top' ? -0.69 : 0.06, arm: undefined }),
      { yaw, name },
    )
    await record(name)
  }
  await page.evaluate((t) => qa.fixed(t), night)
  for (const [name, orbit] of [
    ['drive-night', 0],
    ['headlights', -2.79],
  ]) {
    await page.evaluate(
      (yaw) => Object.assign(qa.p, { orbit: yaw, pitch: -0.18, arm: undefined }),
      orbit,
    )
    await record(name)
  }
  await page.evaluate(() =>
    Object.assign(qa.p, { x: 157, z: -113, orbit: 0, pitch: -0.24, arm: undefined }),
  )
  await record('night-road')
  await page.evaluate(() => (qa.keys.Space = true))
  await record('brake-night')
  await page.evaluate(() => (qa.keys.Space = false))
  const rolling = await hold('w', 60)
  await record('night-passing')
  await page.evaluate((t) => qa.fixed(t), day)
  await page.evaluate(() =>
    Object.assign(qa.p, {
      x: 168.5,
      z: -109,
      yaw: Math.PI,
      orbit: 0,
      pitch: -0.35,
      arm: undefined,
    }),
  )
  await record('departure')
  const movement = await hold('w', 18)
  await record('drive-off')
  if (views['drive-off'].position[1] - views.departure.position[1] < 1.3)
    throw Error('Cart stayed in the original bay')
  await page.evaluate(() => qa.setMode(0))
  await outdoor(166.9, -112.39, 2.7, -0.12, 1.56)
  await record('old-bay')
  await outdoor(165.52, -105.7, 1.57, -0.15, 1.62)
  await record('parked')
  await writeFile(
    dir + '/carts.json',
    JSON.stringify(
      { bays, views, drive: frameSample(movement, 'drive'), night: frameSample(rolling, 'night') },
      null,
      2,
    ),
  )
  for (const bay of bays) {
    if (!bay.free || bay.clear < 3) throw Error('Blocked parking bay ' + JSON.stringify(bay))
  }
}
