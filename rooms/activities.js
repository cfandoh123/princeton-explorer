// The room advances on its own elapsed clock. A suspended tab can derive the
// current animation frame from a single snapshot, even midway through a shot.
import { relay } from '../src/rules/relay.js'
import { launch } from '../src/rules/flight.js'
import { meter, made } from '../src/rules/hoops.js'
import { press, puzzles, solved } from '../src/rules/stack.js'
import { wired } from '../src/rules/score.js'
import { bench, wavelengths, checkpoint } from '../src/rules/optics.js'
import { sprintPoint, sprintStart, sprintStep, sprintTap } from '../src/rules/sprint.js'
import { hunts, nearby } from '../src/rules/hunts.js'

const at = (v, n) => Number.isInteger(v) && v >= 0 && v < n
const startStack = (stage) => ({ stage, values: [...puzzles[stage].initial] })
const games = ['hunt', 'rocket', 'hoops', 'sprint']

export function createActivities() {
  return {
    board: [0, 0],
    stack: startStack(0),
    optics: { line: 0, travel: 0, stage: 0 },
    lights: 0,
    drop: null,
    quake: null,
    hunt: null,
    rocket: null,
    hoops: null,
    sprint: null,
    results: {},
  }
}

function finish(a, name, message) {
  const { id, start } = a[name]
  a[name] = null
  a.results[name] = { id, start, message }
  return true
}

function sprintAt(race, now) {
  // JSON snapshots represent the absence of a first tap as null.
  const state = { ...race.state, last: race.state.last ?? -Infinity }
  sprintStep(state, (now - race.start) / 1000 - 3 - state.time)
  return state
}

export function runnerPose(s, p, now) {
  const race = s.world.activities.sprint
  if (race?.id !== p.id) return
  return {
    ...p.pose,
    ...sprintPoint(sprintAt(race, now).distance),
    sitting: false,
    room: '',
    mode: 0,
  }
}

function finishRace(a, r) {
  const title = r.finish < 13 ? 'Under 13 seconds!' : 'Across the line'
  return finish(a, 'sprint', title + ' · ' + r.finish.toFixed(2) + ' s · ' + r.hits + ' on beat')
}

// Simultaneous starts compete for the same physical station. Different
// stations can be in use together. Decisions never depend on a client score.
export function activityAction(s, p, msg, now) {
  const a = s.world.activities
  const { action, game } = msg
  if (!p || p.until) return false
  const { id, pose } = p
  if (action === 'end') {
    if (
      !games.includes(game) ||
      a[game]?.id !== id ||
      (msg.start !== null && a[game].start !== msg.start)
    )
      return false
    a[game] = null
    return true
  }
  if (s.world.motion?.falls?.[id]) return false
  switch (action) {
    case 'start': {
      if (!pose || !games.includes(game) || a[game] || games.some((k) => a[k]?.id === id))
        return false
      const base = { id, start: now }
      if (game === 'rocket') {
        const { settings } = msg
        if (!Array.isArray(settings) || settings.length !== 3 || !settings.every((i) => at(i, 3)))
          return false
        const { track, peak } = launch(...settings)
        a.rocket = { ...base, settings: [...settings], peak, land: now + track.length * 10 }
      } else if (game === 'hoops') {
        if (pose.room !== '003' || pose.sitting) return false
        a.hoops = { ...base, count: 0, points: 0, ball: null }
      } else {
        if (pose.room || pose.mode !== 0 || pose.sitting) return false
        const point = game === 'hunt' ? { x: 35, z: 93 } : sprintPoint(0)
        if (Math.hypot(point.x - pose.x, point.z - pose.z) > 3) return false
        if (game === 'hunt')
          a.hunt = { ...base, spot: Math.floor(Math.random() * 3), carrying: false }
        else a.sprint = { ...base, state: { ...sprintStart(), last: null } }
      }
      return true
    }
    case 'stride': {
      const race = a.sprint
      if (race?.id !== id || race.start !== msg.start) return false
      const r = sprintAt(race, now)
      if (r.finish) return finishRace(a, r)
      const hit = sprintTap(r)
      if (hit === 'early')
        return finish(
          a,
          'sprint',
          'False start. Wait for Go, then tap as the dot reaches the middle.',
        )
      if (hit === 'repeat') return false
      race.state = r
      race.cue = hit
      return true
    }
    case 'shoot': {
      const h = a.hoops
      if (h?.id !== id || pose?.room !== '003' || h.start !== msg.start || h.ball || h.count >= 5)
        return false
      const power = meter((now - h.start) / 1000)
      h.ball = { start: now, power, swish: made(power) }
      return true
    }
    case 'board': {
      if (!at(msg.row, 2) || ![1, 2, 4, 8, 16, 32].includes(msg.bit)) return false
      a.board[msg.row] ^= msg.bit
      if (wired(...a.board)) a.results.board = { id, message: 'Scoreboard rewired!' }
      return true
    }
    case 'stack': {
      const { stage, values } = a.stack
      if (msg.stage !== stage) return false
      const won = solved(stage, values)
      if (msg.next === true) a.stack = startStack(won ? (stage + 1) % puzzles.length : stage)
      else {
        if (!at(msg.index, values.length) || won) return false
        a.stack.values = press(stage, values, msg.index)
        if (stage === 2 && solved(stage, a.stack.values))
          a.results.stack = { id, message: 'All houses unlocked!' }
      }
      return true
    }
    case 'optics': {
      const { line, travel } = msg
      if (!at(line, wavelengths.length) || !at(travel, 401)) return false
      let stage = line === a.optics.line ? a.optics.stage : 0
      if (msg.check) {
        if (stage === 2) {
          a.optics = { line, travel: 0, stage: 0 }
          return true
        }
        if (!checkpoint(stage, bench(wavelengths[line].nm, travel))) return false
        stage++
        if (stage === 2) a.results.optics = { id, message: 'Both fringes found' }
      }
      a.optics = { line, travel, stage }
      return true
    }
    case 'clue': {
      if (!at(msg.chapter, hunts.length) || !at(msg.index, hunts[msg.chapter].clues.length))
        return false
      const c = hunts[msg.chapter].clues[msg.index]
      if (!pose || pose.room || pose.mode === 1 || msg.choice !== c.right || !nearby(c, pose))
        return false
      a.results.clues = { id, message: 'Found ' + c.name }
      return true
    }
    case 'lights':
      a.lights = (a.lights + 1) % 3
      return true
    case 'pumpkin':
      if (a.drop !== null && now - a.drop < 4500) return false
      a.drop = now
      return true
    case 'quake':
      if (!at(msg.index, 3) || a.quake) return false
      a.quake = { id, start: now, index: msg.index }
      return true
    case 'endQuake':
      if (!a.quake || (a.quake.id !== id && id !== s.host)) return false
      a.quake = null
      return true
  }
  return false
}

export function tickActivities(s, now) {
  const a = s.world.activities
  let changed = false
  if (a.quake && now - a.quake.start >= 40000) {
    a.quake = null
    changed = true
  }
  if (a.drop !== null && now - a.drop >= 10000) {
    a.drop = null
    changed = true
  }
  if (a.rocket && now >= a.rocket.land) {
    const { peak } = a.rocket
    changed = finish(
      a,
      'rocket',
      (peak >= 120 ? 'Target reached! ' : 'Try another preset. ') +
        'Peak ' +
        peak.toFixed(1) +
        ' m',
    )
  }
  if (a.sprint) {
    const r = sprintAt(a.sprint, now)
    if (r.finish) changed = finishRace(a, r)
    else if (r.time > 60) changed = finish(a, 'sprint', 'Race timed out.')
  }
  if (a.hoops) {
    const h = a.hoops
    if (h.ball && now - h.ball.start >= 1300) {
      h.points += Number(h.ball.swish)
      h.count++
      h.ball = null
      if (h.count === 5)
        finish(
          a,
          'hoops',
          (h.points >= 3 ? 'Victory! ' : 'Keep practicing. ') + h.points + ' of 5 baskets',
        )
      changed = true
    } else if (now - h.start > 120000) changed = finish(a, 'hoops', 'Practice ended.')
  }
  if (a.hunt) {
    const h = a.hunt
    const pose = s.players.find((p) => p.id === h.id)?.pose
    if (!pose || pose.room || pose.mode !== 0 || pose.sitting)
      changed = finish(a, 'hunt', 'Return to Olive Walk on foot.')
    else {
      const elapsed = (now - h.start) / 1000
      const outcome = relay({ ...h, elapsed, until: 120 - elapsed }, pose.x, pose.z)
      if (outcome.result) changed = finish(a, 'hunt', outcome.result)
      else if (outcome.carrying !== h.carrying) {
        h.carrying = true
        changed = true
      }
    }
  }
  return changed
}

export function activityJump(s, p, now) {
  const a = s.world.activities
  for (const name of ['hunt', 'sprint', 'hoops']) {
    if (a[name]?.id === p.id) return finish(a, name, 'Activity ended after changing locations.')
  }
  return false
}

export function releaseActivities(s, p, now) {
  // Launched rockets, lights and seismic waves continue even after departure.
  return activityJump(s, p, now)
}
