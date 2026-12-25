import * as T from 'three'
import { roomKit, painted, polishedFloor } from '../roomKit'
import { seating } from './seating'
import { plaster } from './parts'
import { kinds } from './kinds'

// A stable seed from a room's key, so its books and pictures never change.
function seedOf(key) {
  let n = 7
  for (const c of key) n = (n * 31 + c.charCodeAt(0)) % 2147483646
  return n + 1
}

// The double door every room is left by, under a lit sign.
function threshold({ box, panel, d }, base, leaf = '#6b4a36') {
  for (const side of [-1, 1]) {
    const x = side * .58
    box(x, base + 1.23, d - .06, 1.16, 2.46, .14, '#382e26')
    box(x, base + 1.21, d - .14, 1.065, 2.38, .05, leaf, 'wood')
    box(x, base + 1.65, d - .18, .77, 1, .04, '#27383b')
    box(x, base + 1, d - .24, .93, .065, .095, '#cec2a8', 'metal')
  }
  panel(0, base + 2.68, d - .15, .78, .27, painted(256, 88, (c) => {
    c.fillStyle = '#144a37'
    c.fillRect(0, 0, 256, 88)
    c.fillStyle = '#f0ffec'
    c.font = 'bold 68px sans-serif'
    c.textAlign = 'center'
    c.fillText('EXIT', 128, 69)
  }), Math.PI)
}

// Build one interior from its plan: four walls, a ceiling, a floor and
// whatever its kind of room puts inside. The door is in the middle of the
// near wall (+z) and the visitor starts just inside it, facing the far wall.
export function buildRoom(plan) {
  const { key, title, w, d, h, kind, floor = '#8a7a66', wall = plaster, ceiling = wall, carpet = false, warm = true, options = {} } = plan
  const pane = new T.MeshBasicMaterial()
  const kit = roomKit(seedOf(key), { finishes: { pane: () => pane } })
  const { box, scene, seats, random } = kit
  const k = { ...kit, key, w, d, h, wall }
  box(0, h / 2, d + .1, w * 2 + .4, h, .2, wall)
  box(0, h / 2, -d - .1, w * 2 + .4, h, .2, wall)
  for (const s of [-1, 1]) {
    box(s * (w + .1), h / 2, 0, .2, h, d * 2, wall)
    box(s * (w - .02), .075, 0, .05, .15, d * 2, '#4b4038')
  }
  box(0, h + .08, 0, w * 2, .16, d * 2, ceiling)
  const features = kinds[kind](k, options) ?? {}
  const rise = features.rise
  threshold(k, rise?.(d - .3, 0) ?? 0, options.door)
  kit.finish()
  const surface = polishedFloor(kit, -w, -d, 2 * w, 2 * d, {
    resolution: [768, 1024],
    reflectionSize: [320, 192],
    roughness: 2,
    color: carpet ? undefined : floor,
    paint(c) {
      if (carpet) {
        c.fillStyle = floor
        c.fillRect(-w, -d, 2 * w, 2 * d)
        for (let i = 0; i < 24000; i++) {
          c.fillStyle = i % 2 ? '#ffffff0e' : '#110f0f12'
          c.fillRect(random() * 2 * w - w, random() * 2 * d - d, .022, .038)
        }
      }
      features.paint?.(c)
      // The floor darkens a little where it meets the walls.
      for (let i = 0; i < 30; i++) {
        c.fillStyle = '#21141605'
        for (const s of [-1, 1]) {
          c.fillRect(s * w, -d, -s * (i + 1) * .023, 2 * d)
          c.fillRect(-w, s * d, 2 * w, -s * (i + 1) * .023)
        }
      }
    },
    light: `
      float side = exp(-coord.x*4.) + exp(-(1.-coord.x)*4.);
      vec3 lit = base * (vec3(.67,.595,.52) + daylight*(.24+side*.4));
      float reflection = ${(features.gloss ?? (carpet ? 0 : .1)).toFixed(3)} + .22*fresnel*fresnel;
    `,
  })
  const sky = new T.HemisphereLight(warm ? 0xffe9ca : 0xf6f8ff, 0xd0ad91)
  const sun = new T.DirectionalLight(0xffebd0)
  sun.position.set(-6, 6, -4)
  scene.add(sky, sun)
  scene.background = new T.Color('#bfccd4')
  return {
    key,
    title,
    scene,
    cam: new T.PerspectiveCamera(68, 1, .035, 90),
    // A narrow phone screen sees more of the room.
    fieldOfView: (aspect) => 68 + 14 * (1 - T.MathUtils.smoothstep(aspect, .42, 1.05)),
    exhibit: features.exhibit,
    activity: features.activity,
    seating: seating(seats),
    exit: d - .53,
    spawn: { x: 0, z: d - 1.2, yaw: 0, ...features.spawn },
    eyeHeight: (x, z) => (rise ? rise(z, x) : 0) + 1.66,
    blocked: (x, z) => Math.abs(x) > w - .35 || Math.abs(z) > d - .32 ||
      Boolean(features.blocked?.(x, z)) || kit.blocked(x, z),
    // Windows dim with the sky outside. The lamps keep a room usable at night.
    light(day, low, dir = [0, 1, 0]) {
      sky.intensity = 1.2 + day * .5
      sun.intensity = .62 + day * .9
      surface.update(day, low || carpet, dir)
      pane.color.setScalar(.1 + .9 * day)
      features.light?.(day)
    },
    dispose: kit.dispose,
  }
}
