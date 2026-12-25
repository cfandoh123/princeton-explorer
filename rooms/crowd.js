// Eight visitors with no page behind them, for a test and for a long run.
// This function runs inside a browser page, so it stands alone: it takes
// everything it needs as one argument and imports nothing.
//
// Each visitor wanders on foot at a walking pace. Every few seconds one of
// them drops its link and returns. At the end everyone stops, and every
// visitor's picture of the room must match where each of the others said
// they stopped.
export async function crowd({ version, seconds, origin = location.origin }) {
  // A long run can watch its progress through a function the page exposes.
  const report = globalThis.crowdReport
  const url = origin.replace(/^http/, 'ws') + '/_room/' + crypto.randomUUID()
  const key = crypto.randomUUID()
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
  const clients = []
  const closes = []
  let retries = 0
  async function until(predicate, what, limit = 8000) {
    const deadline = performance.now() + limit
    while (!predicate()) {
      if (performance.now() > deadline) throw Error('Timed out waiting for ' + what)
      await wait(20)
    }
  }
  // Like the page, try again when the room is not ready: it refuses a
  // return while it is still closing that visitor's last link.
  async function open(c, action, extra = []) {
    const deadline = performance.now() + 8000
    for (;;) {
      const ws = new WebSocket(url, [version, action, key, ...extra])
      let closed
      c.ws = ws
      c.state = null
      ws.onmessage = (e) => {
        const m = JSON.parse(e.data)
        c.received++
        if (m.type === 'joined') Object.assign(c, { id: m.id, token: m.token, ownerKey: m.ownerKey ?? c.ownerKey })
        else if (m.type === 'state') {
          if (!c.state || m.revision >= c.state.revision) c.state = m
        } else if (m.type === 'world') {
          if (c.state.revision + 1 !== m.revision) c.gaps++
          c.state.revision = m.revision
          Object.assign(c.state.world, m.changes)
        } else if (m.type === 'move' || m.type === 'moves') {
          for (const move of m.moves ?? [m]) {
            const player = c.state?.players.find((v) => v.id === move.id)
            if (player) player.pose = move.pose
          }
        } else if (m.type === 'correct') {
          c.corrected++
          Object.assign(c.at, { x: m.pose.x, z: m.pose.z })
        }
      }
      ws.onclose = (e) => {
        closed = e.code
        closes.push(e.code)
      }
      while (!c.state && closed === undefined && performance.now() < deadline) await wait(20)
      if (c.state) return
      if (performance.now() >= deadline)
        throw Error('Timed out waiting for a place in the room. Last close: ' + closed)
      retries++
      await wait(250)
    }
  }
  function send(c, msg) {
    if (c.ws.readyState === WebSocket.OPEN) c.ws.send(JSON.stringify(msg))
  }
  function step(c, jump = false) {
    const pose = { room: '', mode: 0, y: 0, pitch: 0, sitting: false, ...c.at }
    pose.x = Math.round(pose.x * 100) / 100
    pose.z = Math.round(pose.z * 100) / 100
    pose.yaw = Math.round(pose.yaw * 100) / 100
    c.said = pose
    send(c, { type: 'move', seq: ++c.seq, pose, jump })
  }
  for (let slot = 0; slot < 8; slot++) {
    const c = { seq: 0, received: 0, gaps: 0, corrected: 0, returns: 0 }
    c.at = { x: -282 + slot * 3, z: -236, yaw: slot }
    clients.push(c)
    await open(c, slot ? 'join' : 'create')
    step(c, true)
  }
  // A ninth visitor finds the room full, and a wrong key finds nothing.
  const refused = []
  for (const [action, secret] of [['join', key], ['join', crypto.randomUUID()]]) {
    const ws = new WebSocket(url, [version, action, secret])
    const code = await new Promise((resolve) => {
      ws.onclose = (e) => resolve(e.code)
    })
    refused.push(code)
  }
  const started = performance.now()
  let ticks = 0
  let lastReturn = started
  let lastReport = started
  while (performance.now() - started < seconds * 1000) {
    await wait(100)
    ticks++
    for (const c of clients) {
      if (c.ws.readyState !== WebSocket.OPEN) continue
      // About four metres a second, turning a little each step.
      c.at.yaw += (Math.random() - 0.5) * 0.6
      c.at.x += Math.sin(c.at.yaw) * 0.4
      c.at.z -= Math.cos(c.at.yaw) * 0.4
      if (Math.hypot(c.at.x + 270, c.at.z + 236) > 90) c.at.yaw += Math.PI
      step(c)
    }
    const now = performance.now()
    if (now - lastReturn > 7000) {
      lastReturn = now
      // One guest loses its link and comes back with its ticket.
      const c = clients[1 + Math.floor(Math.random() * 7)]
      c.ws.close()
      await wait(300)
      await open(c, 'return', [c.token])
      c.returns++
      step(c, true)
    }
    if (report && now - lastReport > 60000) {
      lastReport = now
      report({ minutes: Math.round((now - started) / 60000), ticks, received: clients.map((c) => c.received) })
    }
  }
  // Everyone stops. Let the last positions arrive, including the slower
  // updates sent to visitors far apart.
  for (const c of clients) step(c)
  await wait(1500)
  for (const c of clients) send(c, { type: 'resync' })
  await wait(700)
  let worst = 0
  let missing = 0
  for (const viewer of clients)
    for (const other of clients) {
      if (viewer === other) continue
      const seen = viewer.state.players.find((v) => v.id === other.id)?.pose
      if (!seen) missing++
      else worst = Math.max(worst, Math.hypot(seen.x - other.said.x, seen.z - other.said.z))
    }
  const revisions = new Set(clients.map((c) => c.state.revision))
  const result = {
    seconds: Math.round((performance.now() - started) / 1000),
    ticks,
    members: clients.map((c) => c.state.players.filter((v) => !v.away).length),
    worst,
    missing,
    revisions: revisions.size,
    gaps: clients.reduce((n, c) => n + c.gaps, 0),
    corrected: clients.reduce((n, c) => n + c.corrected, 0),
    returns: clients.reduce((n, c) => n + c.returns, 0),
    retries,
    refused,
  }
  // The owner deletes the room, which closes every link with 4004.
  send(clients[0], { type: 'delete' })
  await until(() => clients.every((c) => c.ws.readyState === WebSocket.CLOSED), 'the room to close')
  result.deleted = closes.filter((code) => code === 4004).length
  return result
}
