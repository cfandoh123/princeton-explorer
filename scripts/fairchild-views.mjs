export async function libraryApproaches({ page, go, outdoor, shot, night }) {
  await go('building-043')
  await page.evaluate(() => qa.photoMode(true))
  await page.addStyleTag({ content: '#hud{display:none!important}' })
  const frames = [
    ['racks', 29.2, 25.81, 3.09, -0.14],
    ['north', 29.68, 31.6, -0.151, -0.24],
    ['lane', 28.8, 26.8, 2.93, 0.014],
    ['steps', 28.5, 31.4, 2.91, 0.017],
    ['crossing', 28.2, 35.7, 2.96, -0.05],
    ['angle', 27.6, 28.2, 2.48, 0.263],
    ['front', 29.6, 39.27, 1.571, 0.28],
    ['name', 32.5, 36.5, 1.965, 0.214],
    ['door', 34.65, 39.27, 1.571, 0.033],
    ['lawn', 68.5, 39.3, -1.571, 0.304],
    ['east', 56.91, 39.3, -1.571, 0.214],
    ['pavers', 30.67, 34.41, -2.72, -0.286],
    ['garden', 31.4, 37.87, -1.78, -0.09],
    ['ramp', 35.98, 28.63, 3.12, -0.087],
    ['roof', 45.48, 39.27, 0, -1.553, 50],
    ['clerestory', 30.47, 18.61, 2.306, -0.347, 20],
    ['east-side', 57.4, 33.9, -2.531, 0.295],
    ['west-wide', 18.3, 23.8, 2.159, 0.205, 4.8],
    ['distant', 68.1, 64.8, -0.827, -0.28, 21],
  ]
  for (const [name, x, z, yaw, pitch, alt = 1.692] of frames) {
    await outdoor(x, z, yaw, pitch, alt)
    await shot('library-' + name)
  }
  await page.evaluate((t) => qa.fixed(t), night)
  for (const [name, x, z, yaw, pitch] of frames.filter(([key]) =>
    ['front', 'name', 'door'].includes(key),
  )) {
    await outdoor(x, z, yaw, pitch, 1.692)
    await shot('library-' + name + '-night')
  }
}

// Eye-height checks for the two public entrances, the shelving and both
// directions through the reading room. Capture game geometry only.
export async function fairchildViews({ page, go, shot, pose, day, night }) {
  await page.addStyleTag({ content: '#hud {display:none !important}' })
  const left = -Math.PI / 2,
    right = -left
  const floors = {
    '043-b': [
      ['lower-lounge', 4.459, 3.489, 0.052, -0.308],
      ['lower-entry', 0, 3.46, 0, -0.038],
      ['lower-window', 7.85, 0.22, right, -0.034],
      ['lower-lawn', 11.816, 0.201, right, 0.12],
      ['lower-reverse', 11.71, 2.33, -1.286, -0.127],
      ['lower-screen', 6.882, 2.273, 2.213, -0.181],
      ['lower-aisle', 0, -6.874, -1.59, -0.051],
      ['lower-journals', -2.93, 14.815, Math.PI, -0.091],
      ['lower-study', -2.981, 6.041, -2.09, -0.123],
      ['lower-printer', -3.546, 1.397, -2.179, -0.211],
      ['lower-quiet', 0, -16.026, Math.PI, -0.092],
      ['lower-dusk', 7.85, 0.22, right, 0, night],
    ],
    '043-1': [
      ['entry', 5.89, 0, left],
      ['service', 1.25, -0.81, -1.947, -0.13],
      ['information', 0.017, 1.13, 0],
      ['checkout', -3.7, 0.23, 0.04],
      ['printer', 1.31, 0.16, 2.04, -0.19],
      ['entrance-east', 1.55, 0.004, right],
      ['entrance-west', -2.036, 0, left],
      ['lift', -3.41, 9.51, 2.522],
      ['main-stair', 0, 0.09, Math.PI],
      ['reference', 0, -5.915, 0, -0.123],
      ['mobile-board', -2.631, -2.389, -0.304, -0.182],
      ['quiet-booths', -1.239, -15.239, -0.927, -0.17],
      ['quiet-inside', -2.69, -16.47, -0.728, -0.187],
      ['puzzle', -5.363, -14.849, -0.089, -0.21],
    ],
    '043-2': [
      ['screen-231', 5.826, 9.148, 0, -0.165],
      ['screen-220', -6.318, 14.257, 0.185, -0.149],
      ['stacks', 0, 3.483, 0],
      ['aisle', 1.433, -8.749, right, -0.121],
      ['carrels', 5.348, -2.29, -0.03, -0.118],
      ['study-rooms', 2.73, 7.374, 2.55],
      ['room-231', 5.826, 9.148, 0, -0.249],
      ['silent', 0, 15.114, Math.PI, -0.165],
    ],
    '043': [
      ['meeting-doors', 3.31, -20.438, -1.644, -0.12],
      ['group-326', 2.52, -21.91, 0.668, -0.246],
      ['media-328', -6.956, -22.219, 1.165, -0.164],
      ['media-projector', -3.113, -21.739, 0, -0.131],
      ['from-stairs', 0, -9.81, Math.PI, 0.106],
      ['vault', 0, 8.7, 0, 0.156],
      ['table', 0.12, 3.13, -0.356, 0.168],
      ['window-table', -4.485, 4.251, -0.763, -0.308],
      ['north-carrels', 3.771, 8.87, 0.91, -0.292],
      ['window-reverse', -4.61, 1.328, -2.462, -0.26],
      ['blinds', -4.028, 2.477, -1.683, -0.128],
      ['landing', 0.031, -2.974, -0.021, -0.044],
      ['side', 0.13, -2.94, 1.633, 0.06],
      ['reverse', 0.1, -8.6, Math.PI, 0.095],
      ['copper', 0.214, -3.46, 1.95, -0.173],
      ['stairs-south', 0, -4.5, 0, 0.03],
      ['dusk', 0, 6.217, 0, 0.157, night],
    ],
  }
  for (const [key, views] of Object.entries(floors)) {
    await go('inside-' + key)
    await page.waitForFunction((key) => window.qa.rooms.current?.libraryKey === key, key, {
      timeout: 8000,
    })
    for (const [name, x, z, yaw, pitch, t = day] of views) {
      const blocked = await page.evaluate(
        ([x, z, t]) => {
          qa.fixed(t)
          return qa.rooms.current.blocked(x, z)
        },
        [x, z, t],
      )
      if (blocked) throw Error('Unavailable camera · ' + name)
      await pose(x, z, yaw, pitch)
      await shot('library-' + name)
    }
    await page.keyboard.press('Escape')
    await page.waitForSelector('body.room-view', { state: 'detached' })
  }
}

// First submitted draw after a real button click. Allow the idle queue to
// settle outside the west doorway between visits to all four floors.
export async function fairchildVisits({ page, go, settle }) {
  await go('at=35.84,39.27,1.57,-0.1,1.7,0')
  await settle(60)
  return page.evaluate(async () => {
    const frame = () => new Promise(requestAnimationFrame)
    const results = []
    const press = async (selector, inside) => {
      const button = document.querySelector(selector)
      if (!button || button.disabled || !button.offsetWidth)
        throw Error('Inactive library control ' + selector)
      await frame()
      const request = (qa.arrival = { indoor: inside, start: performance.now() })
      button.click()
      const click = performance.now() - request.start
      while (!request.after) {
        await frame()
        if (performance.now() - request.start > 5000) throw Error('No first draw ' + selector)
      }
      return {
        click: Math.round(click),
        draw: Math.round(request.after),
        programs: request.programs,
      }
    }
    const service = await press('#interact', true)
    for (const n of [2, 3, 0, 3, 2, 0, 2, 0, 3]) {
      await frame()
      document.querySelector('#libraryLevel').click()
      await frame()
      const move = await press('#libraryLevels button:nth-child(' + (n + 1) + ')', true)
      if (qa.rooms.current?.level !== n) throw Error('Wrong level ' + n)
      await frame()
      const exit = await press('#exitGym', false)
      let worst = 0,
        previous = await frame()
      for (let i = 0; i < 44; i++) {
        const now = await frame()
        worst = Math.max(worst, now - previous)
        previous = now
      }
      const returned = await press('#interact', true)
      if (qa.rooms.current.level !== 1) throw Error('Missed the service desk')
      results.push({
        floor: n,
        move,
        exit,
        worst: Math.round(worst),
        returned,
        memory: { ...qa.renderer.info.memory },
      })
    }
    return { service, results }
  })
}
