import record from '../public/data/princeton/place.json'
import grid from '../public/data/princeton/relief.json'

// The site this build renders. scripts/place.py is the source for the origin,
// bounds and scale. scripts/relief.py writes the one-metre survey grid.
// Scene axes: x east, z south, y up, in metres from the origin.
const [lat, lon] = record.origin
const [metresPerLon, metresPerLat] = record.scale

export const place = {
  key: record.name,
  title: 'Princeton Explorer',
  town: 'Princeton',
  zone: 'Eastern time',
  timezone: record.timezone,
  lat,
  lon,
  data: './data/' + record.name + '/',
  // Where a visitor lands on foot: Cannon Green, facing Nassau Hall. Then
  // the opening flight view, looking north-west across the campus.
  start: { x: -282, z: -236, yaw: 0 },
  overview: { x: 150, z: 330, yaw: -0.42, alt: 150, pitch: -0.5 },
}

export function local(latitude, longitude) {
  return [(longitude - lon) * metresPerLon, (lat - latitude) * metresPerLat]
}

// One-metre heights, rows north to south. Elevation 0 is the origin's.
export const survey = {
  x0: grid.x0,
  z0: grid.z0,
  width: grid.width,
  height: grid.height,
  x1: grid.x0 + grid.width - 1,
  z1: grid.z0 + grid.height - 1,
  datum: grid.origin,
}

// One square holds every ground texture: the painted plan, lamp light and
// planting mask. It is the smallest multiple of 64 m that covers the survey.
const size = Math.ceil(Math.max(grid.width, grid.height) / 64) * 64
export const frame = {
  x: (survey.x0 + survey.x1) / 2,
  z: (survey.z0 + survey.z1) / 2,
  size,
  half: size / 2,
}
export const inFrame = (x, z, pad = 0) =>
  Math.abs(x - frame.x) < frame.half - pad && Math.abs(z - frame.z) < frame.half - pad
export const inSurvey = (x, z, pad = 0) =>
  x > survey.x0 + pad && x < survey.x1 - pad && z > survey.z0 + pad && z < survey.z1 - pad
// GLSL for a world position's coordinates in the frame's textures.
export const frameUV = `(.5+(point.xz-vec2(${frame.x.toFixed(1)},${frame.z.toFixed(1)}))*vec2(${1 / size},${-1 / size}))`
