// Vertical angles for a normal landscape viewport. Portrait framing opens
// gradually so a doorway and both sides of a narrow walk stay in view.
export function fieldOfView(mode, aspect, firstPerson = false) {
  const narrow = Math.min(1, Math.max(0, (1.3 - aspect) / 0.84))
  const angle = firstPerson && mode !== 1 ? (mode === 2 ? 72 : 66) : [58, 54, 61][mode]
  return angle + narrow * 12
}

// Snap inward against obstructions. Ease out with a frame-rate independent
// response, regardless of whether motion comes from steering or translation.
export function recoverReach(previous, limit, dt) {
  return previous < limit && dt > 0 ? limit - (limit - previous) * Math.exp(-8 * dt) : limit
}

// Include a margin for the two corners of the camera's near plane. Its
// center can clear a column while the side of the frame is still inside.
export function sweptCamera(obstacle, angle, aspect) {
  const width = Math.max(0.13, Math.min(0.29, 0.128 * aspect))
  const dx = width * Math.cos(angle),
    dz = width * Math.sin(angle)
  return (x, z, y) => obstacle(x, z, y) || obstacle(x + dx, z + dz, y) || obstacle(x - dx, z - dz, y)
}
