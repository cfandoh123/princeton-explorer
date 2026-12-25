import * as T from 'three'

// A narrow fan in chassis coordinates. Only the locally ridden cart casts
// light. Nearby occupied carts in a room still show their running lights.
const rays = 9
const reach = 10.5
const hit = new T.Vector3()
const lastPosition = new T.Vector3()
const lastRotation = new T.Quaternion()
let lastCart, expires
const stops = new Float32Array(rays)
const lamp = new T.Vector2()
export const lampUniforms = {
  cartLamp: { value: lamp },
  cartStops: { value: stops },
}

export function beam(cart, sight, now) {
  lamp.x = cart?.lights?.visible ? cart.headlight : 0
  if (!lamp.x || !sight) {
    lamp.x = 0
    lastCart = undefined
    return
  }
  // Orbiting a stopped vehicle leaves the beam on the same road. A
  // moving peer can pass in front of a shared cart at any time.
  now ??= performance.now()
  if (
    lastCart === cart &&
    !cart.occupied &&
    now < expires &&
    lastPosition.equals(cart.position) &&
    lastRotation.equals(cart.quaternion)
  )
    return
  lastCart = cart
  expires = now + 160
  lastPosition.copy(cart.position)
  lastRotation.copy(cart.quaternion)
  lamp.y = cart.name === 'grounds' ? 0 : 0.388
  // At most 9 × 17 checks of the same solid walls, vehicles and railings
  // as the camera. Stop just inside the face to light the near side.
  for (let i = 0; i < rays; i++) {
    const dir = (2 * i) / (rays - 1) - 1
    let d = 0.3
    for (; d < reach; d += 0.625) {
      hit
        .set(dir * (0.57 + 0.445 * d), 0.7 - 0.045 * d, -1.7 - d)
        .applyQuaternion(cart.quaternion)
        .add(cart.position)
      if (sight(hit.x, hit.z, hit.y)) break
    }
    stops[i] = Math.min(d, reach)
  }
}

export const lampShader = `
uniform vec2 cartLamp;
uniform float cartStops[${rays}];
vec3 drivingLight(vec3 local, vec3 surface) {
  float d = -local.z - 1.7;
  if (d < 0. || d > ${reach}) return vec3(0.);
  float across = local.x / (.57 + .445*d);
  if(abs(across) > 1.) return vec3(0.);
  float sector = (across * .5 + .5) * ${rays - 1}.;
  int i = min(${rays - 2}, int(sector));
  float end = mix(cartStops[i], cartStops[i+1], sector-float(i));
  float throwLight = (1. - smoothstep(end-.43, end+.48, d)) * (1. - smoothstep(1., ${reach}, d));
  float off = abs(local.x)-cartLamp.y;
  float cone = 1. - smoothstep(.18, 1., abs(off) / (.405+.445*d));
  cone *= 1. - smoothstep(.22+.06*d, .47+.2*d, abs(local.y-.76+.11*d));
  vec3 ray = vec3(-sign(local.x) * off, .76 - local.y, d);
  float lit = max(0.,dot(surface, ray) / max(.12, length(ray)));
  lit = min(.78,1.2*pow(lit,.68));
  return vec3(1.,.827,.521) * (2.48 * lit * cone * throwLight * cartLamp.x);
}
`
