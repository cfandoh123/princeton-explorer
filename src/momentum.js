// Ground vehicles use the simulator's existing 11 m/s cruise speed. Limit
// backing up to half that speed for lining up on a landing or in a bay.
export const cruise = 11
const reverse = cruise / 2

export function stopRolling(p) {
  p.speed = 0
  p.reverseHold = 0
  p.pedalSpeed = 0
  p.pedalling = false
  p.braking = false
}

// Integrate the response exactly over the frame. A press of a given length
// covers the same ground at 30 and 120 Hz, including the short coast afterwards.
// Return signed travel so steering, impacts and wheels all use the same step.
export function roll(p, dt, input, fast, brake, cart) {
  if (!(dt > 0)) return 0
  const gas = Math.max(-1, Math.min(1, input))
  const target = gas * (gas < 0 ? reverse : fast ? cruise * 2 : cruise)
  const tau = cart ? 0.2 : 0.16
  let speed = p.speed ?? 0
  let distance = 0
  p.braking = !!brake || speed * target < 0 || p.reverseHold * gas > 0
  if (brake || speed * target < 0) {
    // Pull back to slow down. A brief pause at rest distinguishes braking
    // from backing up, also when the touch stick crosses its center.
    // Keep the natural drag even at sprint speed. A constant deceleration
    // on its own let the brake carry the player further than a coast.
    const force = 35
    const stop = tau * Math.log1p(Math.abs(speed) / (force * tau))
    const time = Math.min(dt, stop)
    const drag = Math.sign(speed) * force
    const next = dt >= stop ? 0 : speed + (speed + drag * tau) * Math.expm1(-time / tau)
    distance = (speed - next - drag * time) * tau
    p.speed = speed = next
    dt -= time
    p.reverseHold = 0
    if (brake || speed) return distance
    p.reverseHold = 0.13 * Math.sign(gas)
  }
  if (p.reverseHold * gas > 0) {
    const wait = Math.min(dt, Math.abs(p.reverseHold))
    dt -= wait
    p.reverseHold -= wait * Math.sign(gas)
  } else p.reverseHold = 0
  if (!dt || speed === target) {
    p.speed = speed
    return distance + dt * speed
  }

  // Both acceleration and drag follow the same curve. Over a complete
  // press and release, the easing distance and the coasting distance match.
  const next = target + (speed - target) * Math.exp(-dt / tau)
  // End the coast rather than redrawing forever for a sub-centimetre tail.
  const epsilon = target ? Math.abs(target) * 1e-6 : 0.04
  p.speed = Math.abs(next - target) < epsilon ? target : next
  return distance + target * dt + (speed - p.speed) * tau
}
