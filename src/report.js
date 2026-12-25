// Princeton Explorer is a static page with no server of its own. A report
// opens as a prefilled issue in the project's repository, where the visitor
// writes what is wrong and can add a picture. Nothing is sent until they
// submit it there themselves.
const issues = 'https://github.com/cfandoh123/princeton-explorer/issues/new'

// A link that reopens the game on a view: #view=x,z,yaw,pitch,height,mode.
export function viewLink(base, p, mode) {
  const n = (value, digits = 1) => +value.toFixed(digits)
  const turn = Math.atan2(Math.sin(p.yaw), Math.cos(p.yaw))
  return (
    base + '#view=' + [n(p.x), n(p.z), n(turn, 2), n(p.pitch, 2), n(mode === 1 ? p.alt : 0), mode].join(',')
  )
}

// The nearest named place within reach, for the report's title.
export function nearestPlace(places, x, z, reach = 150) {
  let best, distance = reach
  for (const place of places) {
    const d = Math.hypot(place.x - x, place.z - z)
    if (d < distance) {
      distance = d
      best = place
    }
  }
  return best?.name
}

export function reportAddress({ place, link, clock, weather }) {
  const where = place || 'Princeton campus'
  const body = [
    'What looks wrong here, and what should it look like?',
    '',
    '',
    '',
    '---',
    'Place: ' + where,
    'View: ' + link,
    'Time in the game: ' + clock,
    'Weather: ' + weather,
    '',
    'A photograph or a source helps. Pictures can be dragged into this box.',
  ].join('\n')
  return issues + '?' + new URLSearchParams({ title: 'Fix: ' + where, body })
}
