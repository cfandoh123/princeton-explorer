export const meter = (t) => 1 - Math.abs(1 - (t % 2))
const speed = (power) => 4.2 + power * 2.6

// Preserve the original timing window independently of the bounce animation.
export const made = (power) => Math.abs(1.78 + speed(power) - 4.905 - 3.05) < 0.24
export const basket = { height: 3.048, radius: 0.241, ball: 0.122, glass: 0.381, wire: 0.0115 }
const g = 9.81
const glass = basket.glass - basket.ball - 0.011

// Generate the 1.3 s flight once on release. Fixed substeps keep rebounds
// independent of refresh rate, including a second contact after the rim.
function miss(power, vx) {
  const rate = 480,
    end = 744 // 1.3 seconds plus the longest allowed final frame
  const path = new Float32Array((end + 1) * 3)
  let x = 0,
    y = 1.78,
    z = 5,
    vy = speed(power),
    vz = -5
  for (let i = 0; i <= end; i++) {
    // A centered bank shot can go in even outside the game's orange zone.
    // For these misses aim to one side at release, preserving the drop,
    // backboard contact and a clear path past the hanging net.
    if (y > 2.62 && y < basket.height && Math.hypot(x, z) < 0.235 && vx === 0) return
    path[3 * i] = x
    path[3 * i + 1] = y
    path[3 * i + 2] = z
    x += vx / rate
    z += vz / rate
    y += (vy - (0.5 * g) / rate) / rate
    vy -= g / rate
    if (y < basket.ball) {
      vy = Math.abs(vy) * 0.76
      y = basket.ball
    }
    if (z < -glass && vz < 0 && y >= 2.743 - basket.ball && y <= 3.811 + basket.ball) {
      z = -glass
      vz *= -0.72
    }
    // Separation from the nearest point on the circular iron.
    const radius = Math.hypot(x, z),
      dy = y - basket.height,
      dr = radius - basket.radius
    const d = Math.hypot(dy, dr)
    const penetration = basket.ball + basket.wire - d
    if (penetration <= 0) continue
    const nx = (dr * x) / (d * radius),
      ny = dy / d,
      nz = (dr * z) / (d * radius)
    const impulse = -1.63 * Math.min(0, nx * vx + ny * vy + nz * vz)
    x += nx * penetration
    y += ny * penetration
    z = Math.max(-glass, z + nz * penetration)
    vx += nx * impulse
    vy += ny * impulse
    vz += nz * impulse
  }
  return (t) => {
    const i = Math.min(end, Math.max(0, t * rate))
    const lo = Math.min(end - 1, Math.floor(i)),
      f = i - lo
    const read = (k) => path[lo * 3 + k] * (1 - f) + path[(lo + 1) * 3 + k] * f
    return [read(0), read(1), read(2)]
  }
}

export function freeThrow(power) {
  if (!made(power)) return miss(power, 0) ?? miss(power, power < 0.76 ? -0.47 : 0.47)
  // Carry the ball through the center on the way down. The shallowest
  // swish needs a steep enough descent to clear the front iron.
  const v = 6.176 + (power - 0.76) * 0.46
  const crossing = (v + Math.sqrt(v * v - 2 * g * (basket.height - 1.78))) / g
  return (t) => {
    const depth = t < crossing ? 5 * (1 - t / crossing) : 0
    return [0, Math.max(basket.ball, 1.78 + v * t - (g * t * t) / 2), depth]
  }
}
export const shot = (power, t) => freeThrow(power)(t)
