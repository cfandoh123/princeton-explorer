// Keep the player's clear standing position while moving the eye to a chair.
// A step can then stand up without testing the middle of the chair for collisions.
export function seating(seats) {
  let seat
  function stand() {
    seat = undefined
  }
  return {
    get seat() {
      return seat
    },
    seats,
    stand,
    action({ x, z }) {
      if (seat) return ['Stand up', stand]
      let nearest,
        distance = 1.3
      for (const candidate of seats) {
        const gap = Math.hypot(x - candidate.x, z - candidate.z)
        if (gap < distance) {
          if (candidate.approach) {
            const [left, near, right, far] = candidate.approach
            if (x < left || x > right || z < near || z > far) continue
          }
          nearest = candidate
          distance = gap
        }
      }
      if (nearest)
        return [
          'Sit down',
          () => {
            seat = nearest
          },
          nearest,
        ]
    },
  }
}

// Resolve through the active room's real seating layout. Never invoke another
// interaction (such as placing an order) when a former chair has moved.
export function restoreSeat(seating, here, expected) {
  if (!seating || !expected) return
  const option = seating.action(here, performance.now())
  if (!option || !option[0].startsWith('Sit ')) return
  option[1]()
  const seat = seating.seat
  if (seat && Math.hypot(seat.x - expected.x, seat.z - expected.z) > 1e-5) seating.stand()
}
