import * as T from 'three'
import { grain } from './grain'
import { frame, frameUV } from './place'
import { snow, snowPars, winter } from './season'
import { air, shelterPars } from './weather'

// Tracks in the snow: the paw prints of whoever walks over it, and the line
// that a bicycle's tyres leave. Each is a small sheet laid on the ground
// that darkens the snow under it, so that a track takes the light of the
// hour as the snow does. A track shows only where the snow lies: the sheet
// asks the same grain the same questions as the lawns do.
export const marks = {
  limit: 1600, // tracks kept: the oldest goes when another is made
  paw: [.58, .7], // metres across and along the sheet of one print and the snow scuffed round it
  tyre: .1, // metres across a tyre's line
  piece: .5, // metres of that line laid at a time
  leap: 4, // further than this in one go is not a ride
  appears: .2, // seconds for a print to show as the paw comes off it
  fills: 150, // seconds for falling snow to fill a track
  softens: 2400, // and for the wind and the sun to soften one when none falls
  far: [40, 70], // metres over which a track is lost to the eye
}

const ramp = (a, b, x) => Math.min(1, Math.max(0, (x - a) / (b - a)))
// How much snow is under a foot: 0 for none, 1 for a full covering. `kind`
// is 'lawn' for ground that keeps its snow, and 'hard' for a walk or a road,
// which is covered while it falls and cleared within the day.
export function underfoot(kind, lying, fresh) {
  if (kind !== 'lawn' && kind !== 'hard') return 0
  const cover = ramp(.15, .6, lying)
  return kind === 'hard' ? cover * ramp(winter.clears[0], winter.clears[1], fresh) : cover
}

// Where each track is kept: a ring of places, written round and round.
export function ring(limit) {
  let made = 0
  return {
    next: () => made++ % limit,
    get count() {
      return Math.min(made, limit)
    },
    clear() {
      made = 0
    },
  }
}

const vertex = `
attribute vec4 mark;
uniform vec3 sunward;
varying vec2 at,sunAcross;
varying vec3 point;
varying vec4 kind;
void main(){
  kind=mark;
  // Metres across and along the sheet, from its middle. Ahead is positive.
  vec3 across=instanceMatrix[0].xyz,back=instanceMatrix[2].xyz;
  at=(uv*2.-1.)*.5*vec2(length(across),length(back));
  // Where the sun stands, as the sheet lies.
  sunAcross=vec2(dot(sunward,normalize(across)),-dot(sunward,normalize(back)));
  vec4 world=modelMatrix*instanceMatrix*vec4(position,1.);
  point=world.xyz;
  gl_Position=projectionMatrix*viewMatrix*world;
}`
const fragment = `
${snowPars}
${shelterPars}
uniform sampler2D grain;
uniform vec3 sunward;
uniform float airTime,fillClock,overcast;
varying vec2 at,sunAcross;
varying vec3 point;
varying vec4 kind;
// How far a spot is outside a round shape, in metres. Inside is negative.
float blob(vec2 m,vec2 centre,vec2 radius){
  return (length((m-centre)/radius)-1.)*min(radius.x,radius.y);
}
// How deep the snow is pressed at a spot, 0 to 1. A paw leaves a pad and
// four toes ahead of it, turned out a little. A tyre leaves its tread.
float pressed(vec2 m){
  if(kind.x==0.){
    float across=1.-smoothstep(.45,1.,abs(m.x)/${(marks.tyre / 2).toFixed(4)});
    return across*(.74+.26*step(.5,fract(m.y*15.)));
  }
  float turn=.13*kind.x;
  m=vec2(m.x*cos(turn)-m.y*sin(turn),m.x*sin(turn)+m.y*cos(turn));
  float d=blob(m,vec2(0.,-.058),vec2(.08,.084));
  m.x=abs(m.x);
  d=min(d,blob(m,vec2(.032,.08),vec2(.027,.041)));
  d=min(d,blob(m,vec2(.088,.038),vec2(.026,.039)));
  return 1.-smoothstep(-.012,.01,d);
}
void main(){
  // The grain of the ground here, read before anything is left undrawn.
  vec2 metres=${frameUV}*${frame.size}.;
  vec4 coarse=texture2D(grain,metres*.0207),patches=texture2D(grain,metres*.139);
  float fine=texture2D(grain,metres*.74).a;
  float show=1.-smoothstep(${marks.far[0]}.,${marks.far[1]}.,distance(cameraPosition,point));
  // A print shows as the paw comes off it. Snow fills it, or time softens it.
  show*=smoothstep(0.,${marks.appears},airTime-kind.y)*(1.-smoothstep(.55,1.,fillClock-kind.z));
  if(show<.004) discard;
  // The snow here, as the ground itself works it out.
  show*=snowDeep(coarse,patches,snowOpen(patches,sheltered(point)));
  // On a walk or a road there is nothing to tread in once it is cleared.
  show*=mix(1.,smoothstep(${winter.clears[0]},${winter.clears[1]},snowFresh),kind.w);
  float sunk=pressed(at);
  // The side of the hollow that faces the sun is bright. The side under
  // the sun is in its own shadow.
  float sunny=smoothstep(.02,.2,sunward.y)*(1.-.85*overcast);
  vec2 toSun=sunAcross/max(.2,length(sunAcross))*.018;
  float relief=(pressed(at+toSun)-pressed(at-toSun))*sunny;
  // Its shadow is the blue of the sky, or the grey of the cloud.
  vec3 shadow=mix(vec3(.4,.5,.76),vec3(.52,.56,.64),overcast);
  vec3 tone=mix(vec3(1.),shadow,(.6+.4*sunny)*sunk)*(1.+.5*relief);
  // A paw scuffs the snow round its print as it comes down and goes.
  if(kind.x!=0.){
    float scuff=1.-smoothstep(.09,.27,length(vec2(at.x,(at.y+.03)*.8)));
    tone*=1.-.16*scuff*(1.-sunk)*(.45+1.1*fine);
  }
  tone=mix(vec3(1.),tone,show);
  // What is already drawn is multiplied by the colour and the alpha together.
  gl_FragColor=vec4(clamp(tone,.25,1.25)-.25,.25);
}`

// `ground(x, z)` is the height of the ground, and `where(x, z)` the kind of
// ground a foot finds at a spot: 'lawn', 'hard', or nothing where no snow
// can lie.
export function snowTracks(scene, ground, where) {
  const geometry = new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2)
  const detail = new T.InstancedBufferAttribute(new Float32Array(marks.limit * 4), 4)
  detail.setUsage(T.DynamicDrawUsage)
  geometry.setAttribute('mark', detail)
  const clock = { value: 0 }
  const material = new T.ShaderMaterial({
    uniforms: { ...air, grain: { value: grain() }, snowLying: snow.lying, snowFresh: snow.fresh, fillClock: clock },
    vertexShader: vertex,
    fragmentShader: fragment,
    transparent: true,
    depthWrite: false,
    // Multiply what lies under the sheet: by less than one in the hollow,
    // by more on its sunlit side.
    blending: T.CustomBlending,
    blendEquation: T.AddEquation,
    blendSrc: T.DstColorFactor,
    blendDst: T.SrcAlphaFactor,
    blendSrcAlpha: T.ZeroFactor,
    blendDstAlpha: T.OneFactor,
    // Above the paint of a playing field, which is itself drawn a step
    // nearer the eye than the ground.
    polygonOffset: true,
    polygonOffsetFactor: -10,
    polygonOffsetUnits: -20,
  })
  const mesh = new T.InstancedMesh(geometry, material, marks.limit)
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
  mesh.count = 0
  mesh.frustumCulled = false
  mesh.renderOrder = 2
  mesh.name = 'Tracks in the snow'
  scene.add(mesh)

  const places = ring(marks.limit)
  const matrix = new T.Matrix4(), up = new T.Vector3(), ahead = new T.Vector3(), side = new T.Vector3()
  let newest = -Infinity
  // Lay one sheet: across and along are its size, and `heading` is the way
  // its front points, as a compass bearing in radians.
  function lay(x, y, z, heading, across, along, shape, hard, born) {
    // The lie of the ground. A kerb or a step is not a slope.
    const reach = .2
    let east = (ground(x + reach, z) - ground(x - reach, z)) / (2 * reach)
    let south = (ground(x, z + reach) - ground(x, z - reach)) / (2 * reach)
    if (!(Math.hypot(east, south) < .6)) east = south = 0
    up.set(-east, 1, -south).normalize()
    ahead.set(Math.sin(heading), 0, -Math.cos(heading))
    ahead.addScaledVector(up, -ahead.dot(up)).normalize()
    side.crossVectors(ahead, up)
    matrix.makeBasis(side.multiplyScalar(across), up, ahead.multiplyScalar(-along)).setPosition(x, y + .012, z)
    const i = places.next()
    matrix.toArray(mesh.instanceMatrix.array, i * 16)
    detail.setXYZW(i, shape, born, clock.value, hard)
    mesh.instanceMatrix.addUpdateRange(i * 16, 16)
    mesh.instanceMatrix.needsUpdate = true
    detail.addUpdateRange(i * 4, 4)
    detail.needsUpdate = true
    mesh.count = places.count
    newest = air.airTime.value
  }
  // Whether a track can be left at a spot: 0 on a lawn, 1 on hard ground,
  // and -1 where there is not the snow for it.
  function takes(x, z) {
    const kind = where(x, z)
    if (underfoot(kind, snow.lying.value, snow.fresh.value) < .3) return -1
    return kind === 'hard' ? 1 : 0
  }
  // Whoever leaves tracks has a source of their own, which remembers where
  // their wheel last was. Turn `active` off while they are indoors.
  function source() {
    let last = null
    const self = {
      active: true,
      // A paw comes off the ground at a spot, having stood there.
      step(foot, x, y, z, heading) {
        last = null
        if (!self.active) return
        const hard = takes(x, z)
        if (hard >= 0) lay(x, y, z, heading, marks.paw[0], marks.paw[1], foot < 0 ? -1 : 1, hard, air.airTime.value)
      },
      // A rear wheel is at a spot. Its line is laid a piece at a time.
      roll(x, y, z) {
        if (!self.active || !last) {
          last = self.active ? [x, y, z] : null
          return
        }
        const east = x - last[0], south = z - last[2], far = Math.hypot(east, south)
        if (far < marks.piece) return
        if (far <= marks.leap) {
          const mx = (x + last[0]) / 2, mz = (z + last[2]) / 2, hard = takes(mx, mz)
          if (hard >= 0) lay(mx, (y + last[1]) / 2, mz, Math.atan2(east, -south), marks.tyre, far + .03, 0, hard, -1e4)
        }
        last = [x, y, z]
      },
    }
    return self
  }
  return {
    mesh,
    source,
    get count() {
      return places.count
    },
    get clock() {
      return clock.value
    },
    clear() {
      places.clear()
      mesh.count = 0
    },
    // Each frame: `seconds` of the campus's own time have passed, and snow
    // is `falling` or not. Says whether the picture must be drawn again.
    update(seconds, falling) {
      if (!places.count) return false
      if (snow.lying.value < .02) {
        this.clear()
        return true
      }
      clock.value += Math.abs(seconds) / (falling ? marks.fills : marks.softens)
      return air.airTime.value - newest < marks.appears + .1
    },
  }
}
