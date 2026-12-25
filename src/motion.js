// Dimensions of the rendered bicycle, in metres. The middle sample covers
// the rider and handlebars. The other two track the front and rear tyres.
export const axle = .598
export const tyreRadius = .365
export const groundStride = .12
const riser = .24, shortDrop = .65

// Probe the leading edge of the camera on short increments. This keeps a
// late frame from carrying a flight through a canopy or an open arcade.
export function flightElevation(eye, delta, obstructed) {
  if (!delta) return eye
  const lead = delta > 0 ? .25 : -1
  const n = Math.ceil(Math.abs(delta) / groundStride)
  let clear = eye
  // A mode switch or map jump can start inside the edge of an object.
  // Let the camera leave that overlap before enforcing the next boundary.
  // A link or a sideways step above a thin overhang can put the lower
  // probe below the obstruction. Track the eye independently so either
  // probe can exit its initial overlap without masking a later contact.
  let escaping = obstructed(eye + lead)
  let eyeOverlap = obstructed(eye)
  for (let i = 1; i <= n; i++) {
    const y = eye + delta * i / n
    if (!obstructed(y + lead)) escaping = false
    else if (!escaping) break
    if (!obstructed(y)) eyeOverlap = false
    else if (!eyeOverlap) break
    clear = y
  }
  return clear
}

// Compare consecutive supports, not the terrain below a staircase. This
// permits individual treads but never lets the player climb a retaining wall.
export function passableStep(from, to) {
  return to - from <= riser && from - to <= shortDrop
}

export function startDrop(p, from, to) {
  if (from - to > riser && !p.fall) p.fall = { y: from, velocity: 0 }
}

export function supportedHeight(p, floor, dt) {
  const fall = p.fall
  if (!fall) return floor
  fall.y -= (fall.velocity + 4.905 * dt) * dt
  fall.velocity += 9.81 * dt
  if (fall.y > floor) return fall.y
  p.fall = undefined
  return floor
}

// Each wheel leaves a kerb at a different instant. Follow the fall of the
// actual contact patches, including if the rider stops between the edges.
function trackDrops(p, last, next) {
  if (last.front - next.front > riser || last.rear - next.rear > riser) {
    const wheels = p.wheels ??= { front: {}, rear: {} }
    startDrop(wheels.front, last.front, next.front)
    startDrop(wheels.rear, last.rear, next.rear)
  }
}

function wheelHeights(x, z, yaw, ground, blocked, previous) {
  const u = Math.sin(yaw) * axle, v = -Math.cos(yaw) * axle
  const center = ground(x, z)
  const front = ground(x + u, z + v), rear = ground(x - u, z - v)
  if (Math.abs(front - center) > shortDrop || Math.abs(rear - center) > shortDrop ||
      // A 1.196 m wheelbase can span five 192 mm treads plus the
      // grade adjustment at the foot of a stair.
      Math.abs(front - rear) > 1.06) return null
  if (previous) {
    if (!passableStep(previous.center, center)) return null
    // A wheel dangling over a curb can be pulled back onto the supported
    // side. The same curb remains impassable from the lower level.
    if (!passableStep(previous.front, front) && front > center + riser) return null
    if (!passableStep(previous.rear, rear) && rear > center + riser) return null
  }
  if (blocked(x, z, false, previous?.x, previous?.z) ||
      blocked(x + u, z + v, true, previous?.x + previous?.u, previous?.z + previous?.v) ||
      blocked(x - u, z - v, true, previous?.x - previous?.u, previous?.z - previous?.v))
    return null
  return { x, z, u, v, front, rear, center }
}

export function canRide(x, z, yaw, ground, blocked) {
  return !!wheelHeights(x, z, yaw, ground, blocked)
}

// Bound both the axle arc and the travel per trial, even during a long
// frame. An obstructed turn still permits backing straight out, and a
// blocked forward move still permits steering on the landing.
export function ride(p, turn, distance, ground, blocked) {
  const count = Math.ceil(Math.max(Math.abs(turn) * axle, Math.abs(distance)) / groundStride)
  if (!count) return true
  let complete = true
  const u = Math.sin(p.yaw) * axle, v = -Math.cos(p.yaw) * axle
  let last = {
    x: p.x, z: p.z, u, v,
    front: ground(p.x + u, p.z + v), rear: ground(p.x - u, p.z - v), center: ground(p.x, p.z)
  }
  for (let i = 0; i < count; i++) {
    let changed = false
    if (turn) {
      const yaw = p.yaw + turn / count
      const next = wheelHeights(p.x, p.z, yaw, ground, blocked, last)
      if (next) {
        trackDrops(p, last, next)
        p.yaw = yaw
        last = next
        changed = true
      }
    }
    if (distance) {
      const x = p.x + Math.sin(p.yaw) * distance / count
      const z = p.z - Math.cos(p.yaw) * distance / count
      const next = wheelHeights(x, z, p.yaw, ground, blocked, last)
      if (next) {
        trackDrops(p, last, next)
        p.x = x
        p.z = z
        last = next
        changed = true
      } else complete = false
    }
    if (!changed) break
  }
  return complete
}
