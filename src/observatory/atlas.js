import { Matrix3, Vector3 } from 'three'
import { Constellation, HelioVector, JupiterMoons, RotationAxis } from 'astronomy-engine'
import {
  bodyPosition,
  horizontal,
  localDateTime,
  planets,
  skyRotation,
  starVector,
} from '../astro.js'
import { starNames } from '../skyGuide.js'

export const rad = Math.PI / 180
const au = 149597870.7
// Equatorial radii, km. NASA/JPL planetary and satellite physical parameters.
const radii = {
  Moon: 1737.4,
  Mercury: 2440.53,
  Venus: 6051.8,
  Mars: 3396.19,
  Jupiter: 71492,
  Saturn: 60268,
  Uranus: 25559,
  Neptune: 24764,
}
const satellites = { Io: 1821.49, Europa: 1560.8, Ganymede: 2631.2, Callisto: 2410.3 }
const objects = ['Moon', ...planets, 'Uranus', 'Neptune']

export function locate(dir) {
  const yaw = Math.atan2(dir.x, -dir.z)
  const pitch = Math.atan2(dir.y, Math.hypot(dir.x, dir.z))
  return { az: (yaw / rad + 360) % 360, alt: pitch / rad, yaw, pitch }
}

const pole = new Vector3(...horizontal(0, 90))
const zenith = new Vector3(0, 1, 0)

// Upright in local or equatorial coordinates. The world axes are east, up, south.
export function frameAxes(dir, northUp = false) {
  const right = dir.clone().cross(northUp ? pole : zenith)
  if (right.lengthSq() < 1e-18) right.set(1, 0, 0)
  else right.normalize()
  const up = right.clone().cross(dir)
  return { right, up, dir, northUp }
}
export function sourceCoordinates(body, normal) {
  return {
    lon: Math.atan2(normal.dot(body.east), normal.dot(body.prime)) / rad,
    lat: Math.asin(Math.min(1, Math.max(-1, normal.dot(body.north)))) / rad,
  }
}
export function constellation(obj) {
  const [x, y, z] = obj.eq
  return Constellation(((Math.atan2(y, x) * 12) / Math.PI + 24) % 24, Math.asin(z) / rad).name
}

function toVector(v) {
  return new Vector3(v.x, v.y, v.z)
}

function jovianSatellites(when, turn, center) {
  // JupiterMoons returns offsets from Jupiter in J2000 AU at the Jovian
  // epoch. The observer receives this light tens of minutes later.
  const state = JupiterMoons(when)
  return Object.entries(satellites).map(([name, radius]) => {
    const offset = toVector(state[name.toLowerCase()]).applyMatrix3(turn).multiplyScalar(au)
    const p = offset.clone().add(center)
    const distance = p.length()
    return { name, dir: p.normalize(), distance, radius, offset }
  })
}

function planet(key, ms, turn) {
  const { eq, mag, distanceKm: distance } = bodyPosition(key, ms)
  const dir = new Vector3(...eq).applyMatrix3(turn).normalize()
  const radius = radii[key]
  const diameter = (2 * Math.asin(radius / distance) * 3600) / rad
  const when = new Date(ms - distance / 299.792458)
  // In the equatorial plane of the body, rotate the ascending node of
  // J2000 by the IAU spin. This includes diurnal parallax at the observer.
  const axis = RotationAxis(key, when)
  const alpha = axis.ra * 15 * rad
  const north = toVector(axis.north).applyMatrix3(turn)
  const prime = new Vector3(-Math.sin(alpha), Math.cos(alpha), 0)
    .applyMatrix3(turn)
    .applyAxisAngle(north, axis.spin * rad)
  const east = north.clone().cross(prime).normalize()
  const light = toVector(HelioVector(key, when)).applyMatrix3(turn).normalize().negate()
  const phase = (1 - dir.dot(light)) / 2
  const moons =
    key === 'Jupiter' ? jovianSatellites(when, turn, dir.clone().multiplyScalar(distance)) : []
  return {
    key,
    name: key,
    dir,
    eq,
    mag,
    diameter,
    distance,
    radius,
    light,
    north,
    prime,
    east,
    phase,
    moons,
  }
}

// This module is lazy. Only an open instrument needs the full catalogue in
// horizontal coordinates, including stars too dim for the outdoor renderer.
export function makeAtlas(stars) {
  const entries = stars.map((row) => ({
    key: row[3],
    name: starNames[row[3]] || 'HR ' + row[3],
    mag: row[2],
    bv: row[4] ?? 0.45,
    row,
  }))
  let vectors, reference
  function sky(ms) {
    if (!vectors || Math.abs(ms - reference) >= 86400000) {
      reference = ms
      vectors = entries.map((s) => starVector(s.row, ms))
    }
    const turn = new Matrix3().fromArray(skyRotation(ms))
    const map = new Map()
    for (const key of objects) map.set(key, planet(key, ms, turn))
    for (let i = 0; i < entries.length; i++) {
      const s = entries[i],
        eq = vectors[i]
      map.set(s.key, { ...s, eq, dir: new Vector3(...eq).applyMatrix3(turn) })
    }
    return map
  }
  return { sky }
}

export function matches(map, input) {
  const query = input.trim().toLowerCase()
  const hr = query.match(/^(?:hr\s*)?(\d+)$/)
  if (hr) {
    const star = map.get(Number(hr[1]))
    return star ? [star] : []
  }
  const rows = []
  for (const s of map.values()) {
    if (!(s.radius || starNames[s.key])) continue
    if (!s.name.toLowerCase().includes(query)) continue
    rows.push(s)
  }
  return rows.sort(
    (a, b) =>
      Number(b.dir.y > 0) - Number(a.dir.y > 0) ||
      Number(!!b.radius) - Number(!!a.radius) ||
      a.mag - b.mag ||
      a.name.localeCompare(b.name),
  )
}

export function chooseTarget(map) {
  const picks = matches(map, '')
  return picks.find((s) => s.dir.y > 0.28 && s.mag < 3 && s.phase !== 0) ?? picks[0]
}

export function stepClock(ms, hours) {
  const next = ms + hours * 3600000
  const year = Number(localDateTime(next).slice(0, 4))
  if (year >= 1900 && year <= 2100) return next
}
