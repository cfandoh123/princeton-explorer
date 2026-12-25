import * as T from 'three'
import { solar, lunar, planets, bodyPosition, skyRotation, starVector } from './astro'
import { skyGuide } from './skyGuide'
import { air } from './weather'
import { presets, weatherKind } from './conditions'

export const skyOptions = {
  dark: false, clear: false, names: false, planets: false, lines: false,
  climate: 'fair', wind: 1.5,
}

// A single procedural cloud field masks the sky and everything plotted on it.
export const clouds = `
uniform bool clearSky;
uniform vec2 cloudShift;
uniform float overcast;
float hash(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float noise(vec2 p){
  vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
}
float cloud(vec3 r) {
  if(clearSky || r.y<.01) return 0.;
  vec2 p=r.xz/(r.y+.015)*vec2(1.6,1.7)+cloudShift;
  p+=vec2(noise(p*.61),noise(p*.9))*.77;
  return .44*noise(p)+.24*noise(p*2.14)+.15*noise(p*4.53)+.095*noise(p*10.2)+.053*noise(p*21.);
}
float cover(float f,float h){
  if(clearSky)return 0.;
  float clumps=smoothstep(.548-overcast*.35,.735-overcast*.32,f)*smoothstep(.02,.18,h);
  return mix(clumps,1.,smoothstep(.18,1.,overcast));
}
`
const visibility = clouds + `
uniform mat3 horizon;
uniform vec3 moon;
uniform float night,moonRadius;
float visibility(vec3 d){
  if(d.y<0. || distance(d,moon)<moonRadius) return 0.;
  return night*smoothstep(0.,.06,d.y)*(1.-cover(cloud(d),d.y));
}
`

const skyShader = clouds + `
uniform float day,dusk,night,moonRadius,moonlight;
uniform bool dark;
uniform mat3 horizon;
uniform vec3 sol,moon;
varying vec3 ray;
void main(){
  vec3 r=normalize(ray);
  float h=max(0.,r.y),s=max(dot(r,sol),0.);
  vec3 c=mix(vec3(.875,.929,.99),vec3(.146,.392,.68),pow(min(1.,h*1.18),.59));
  vec3 zenith=dark?vec3(.017,.024,.063):vec3(.045,.076,.16);
  vec3 glow=dark?vec3(.06,.08,.125):vec3(.27,.235,.255);
  vec3 sky=mix(zenith,glow,exp(-5.*h));
  float lunarDistance=distance(r,moon);
  sky+=moonlight*vec3(.13,.16,.22)*(.17+exp(-5.*lunarDistance));
  if(dark && night>.0){
    // ICRS north Galactic pole and Galactic centre (IAU Galactic axes).
    vec3 eq=r*horizon;
    float z=dot(eq,vec3(-.86766615,-.19807637,.45598378));
    float centre=dot(eq,vec3(-.05487556,-.87343709,-.48383502));
    vec2 p=vec2(eq.x+eq.z,eq.y-eq.z);
    float dust=.38+.46*noise(p*11.)+.22*noise(p*39.);
    float band=exp(-22.*z*z)*(.52+.48*centre*centre)+1.3*pow(max(centre,0.),12.);
    float rift=1.-.63*exp(-590.*pow(abs(z+.045*noise(p*6.)),2.));
    sky+=vec3(.078,.081,.095)*band*dust*rift*night*(1.-.85*moonlight)*smoothstep(.03,.24,h);
  }
  c=mix(sky,c,day);
  c=mix(c,vec3(1.,.52,.29),dusk*exp(-4.*h)*(.48+.48*s));
  float pixel=max(.00005,length(fwidth(r))*.42);
  float disk=1.-smoothstep(.00465-pixel,.00465+pixel,distance(r,sol));
  c+=vec3(1.,.79,.45)*pow(s,31.)*.45+vec3(.5,.43,.36)*pow(s,296.)+vec3(disk);
  vec3 m=(r-moon)/moonRadius;
  if(lunarDistance<moonRadius+pixel){
    vec3 n=normalize(m-moon*sqrt(max(0.,1.-dot(m,m))));
    float lit=smoothstep(-.045,.045,dot(n,sol));
    c=mix(c,vec3(1.,.98,.89),lit*(1.-smoothstep(moonRadius-pixel,moonRadius+pixel,lunarDistance)));
  }
  float f=cloud(r);
  vec3 nightCloud=dark?vec3(.021,.027,.041):vec3(.18,.17,.19);
  vec3 sunlit=vec3(.84,.855,.884)+vec3(.27,.21,.139)*smoothstep(.48,.81,f);
  // A low layer is brighter toward the horizon. Cloud gaps share the
  // very same moving coordinates as stars, labels and the Moon.
  vec3 storm=mix(vec3(.72,.78,.84),vec3(.38,.44,.53),h*.65);
  storm+=vec3(.32,.3,.32)*(f-.44)+dusk*vec3(.05,.01,-.02);
  sunlit=mix(sunlit,storm,overcast);
  nightCloud=mix(nightCloud,vec3(.132,.147,.185)+.124*(f-.4)*smoothstep(.01,.18,h),overcast);
  c=mix(c,mix(nightCloud+moonlight*.11,sunlit,day),cover(f,h)*mix(.96,1.,overcast));
  gl_FragColor=sRGBTransferEOTF(vec4(c,1.));
  #include <colorspace_fragment>
}`

const pointShader = visibility + `
attribute float mag, bv, planet;
uniform float limit,time,ratio,moonlight;
varying vec3 tint;
varying float bright;
void main(){
  vec3 d=horizon*position;
  float altitude=max(.025,d.y);
  float extinction=.22*(1./altitude-1.);
  float glare=3.*moonlight*exp(-6.*distance(d,moon));
  float apparent=mag+extinction+glare;
  bright=(1.-smoothstep(limit-.6,limit+.45,apparent))*visibility(d);
  float phase=position.x*389.+position.z*191.;
  float scintillation=sin(time*4.1+phase)+.5*sin(time*9.3+phase*2.6);
  bright*=1.+(1.-planet)*(.027+.055*(1.-altitude))*scintillation;
  bright*=clamp(1.-.11*apparent,.23,1.);
  tint=mix(vec3(.69,.81,1.),vec3(1.,.985,.96),smoothstep(-.35,.52,bv));
  tint=mix(tint,vec3(1.,.64,.41),smoothstep(.52,1.95,bv));
  gl_PointSize=max(2.,ratio*clamp(5.5-.51*apparent,2.,9.));
  gl_Position=projectionMatrix*viewMatrix*vec4(cameraPosition+d*29000.,1.);
}`

export function atmosphere(scene, sun, ambient, stars, renderer) {
  const U = {
    overcast: air.overcast, cloudShift: air.cloudShift,
    day: { value: 1 }, night: { value: 0 }, dusk: { value: 0 },
    clearSky: { value: false }, dark: { value: false },
    time: { value: 0 }, ratio: { value: 1 }, limit: { value: 4 },
    moonRadius: { value: .0045 }, moonlight: { value: 0 },
    sol: { value: new T.Vector3() }, moon: { value: new T.Vector3() },
    horizon: { value: new T.Matrix3() }, viewport: { value: new T.Vector2() },
  }
  const dome = new T.Mesh(
    new T.SphereGeometry(32000, 32, 20),
    new T.ShaderMaterial({
      side: T.BackSide, depthWrite: false, uniforms: U,
      vertexShader: `varying vec3 ray;
        void main(){ray=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: skyShader,
    }),
  )
  dome.renderOrder = 100
  scene.add(dome)
  const geometry = new T.BufferGeometry()
  const count = stars.length + planets.length
  const positions = new T.BufferAttribute(new Float32Array(count * 3), 3)
  const mags = new T.BufferAttribute(new Float32Array(count), 1)
  const bv = new T.BufferAttribute(new Float32Array(count), 1)
  const planet = new T.BufferAttribute(new Float32Array(count), 1)
  stars.forEach((star, i) => {
    mags.setX(i, star[2])
    bv.setX(i, star[4] ?? .45)
  })
  // Approximate B-V colours, in planet order.
  bv.array.set([.91, .82, 1.36, .82, 1.03], stars.length)
  planet.array.fill(1, stars.length)
  geometry.setAttribute('position', positions)
  geometry.setAttribute('mag', mags)
  geometry.setAttribute('bv', bv)
  geometry.setAttribute('planet', planet)
  const points = new T.Points(geometry, new T.ShaderMaterial({
    uniforms: U, transparent: true, depthWrite: false,
    vertexShader: pointShader,
    fragmentShader: `
      varying vec3 tint;
      varying float bright;
      void main(){
        vec2 d=gl_PointCoord-.5;
        float r=dot(d,d);
        gl_FragColor=vec4(tint,bright*(exp(-19.*r)+.19*exp(-10.*r)));
      }`,
  }))
  points.renderOrder = 102
  points.frustumCulled = false
  scene.add(points)
  const guide = skyGuide(scene, U, visibility, stars, positions, planets)
  const anchor = new T.Vector3(1e6, 0, 0)
  let shadowTime = 0, motionTime = -Infinity, planetTime = -Infinity
  let moonTime = -Infinity, phase
  return function update(ms, cam, hideGuide = false) {
    const { dir, elevation: h } = solar(ms)
    const config = presets[weatherKind(skyOptions)]
    dome.position.copy(cam.position)
    U.sol.value.fromArray(dir)
    if (Math.abs(ms - moonTime) >= 1000) {
      moonTime = ms
      const moon = lunar(ms)
      phase = moon.phase
      U.moon.value.fromArray(moon.dir)
      U.moonRadius.value = moon.radius
    }
    const day = (U.day.value = T.MathUtils.smoothstep(h, -9, 10))
    const night = (U.night.value = 1 - T.MathUtils.smoothstep(h, -13, -2))
    const moonlight = (U.moonlight.value = phase ** 2 * night *
      T.MathUtils.smoothstep(U.moon.value.y, 0, .65))
    U.clearSky.value = skyOptions.clear
    U.dark.value = skyOptions.dark
    U.dusk.value = Math.exp(-(h * h) / 60)
    sun.intensity = config.sunlight * 4.25 * T.MathUtils.smoothstep(h, -1, 19)
    sun.color.set(0xffae76).lerp(new T.Color(0xfff3e3), T.MathUtils.smoothstep(h, 0, 28))
    ambient.intensity = .85 + day * .63 + moonlight * .22
    ambient.intensity *= 1 + day * (config.ambient - 1)
    ambient.color.set(0x7394d8).lerp(new T.Color(0xc4dcff), day)
    ambient.groundColor.set(0x454679).lerp(new T.Color(0xcbbca8), day)
    scene.fog.color.set(skyOptions.dark ? 0x111831 : 0x26375e).lerp(new T.Color(0xb6d0ed), day)
    scene.fog.density = config.haze
    if (config.cloud) scene.fog.color.lerp(
      new T.Color(0x22262f).lerp(new T.Color(0xb8c6d6), day), config.cloud)
    air.skylight.value.copy(scene.fog.color)
    air.sunward.value.copy(U.sol.value)
    // A high flight sees a much wider shadow map. Keep its center stable
    // instead of rebuilding all casters every half second at sprint speed.
    const step = Math.min(64, 20 + Math.max(0, cam.position.y - 18) * 0.75)
    if (anchor.distanceTo(cam.position) > step || Math.abs(ms - shadowTime) > 45000) {
      anchor.copy(cam.position)
      shadowTime = ms
      const radius = T.MathUtils.clamp(77 + Math.max(0, cam.position.y - 12) * 2.15, 77, 288)
      Object.assign(sun.shadow.camera, { left: -radius, right: radius, top: radius, bottom: -radius })
      sun.shadow.camera.updateProjectionMatrix()
      sun.target.position.set(anchor.x, 0, anchor.z)
      sun.position.copy(sun.target.position).addScaledVector(U.sol.value, 300)
      renderer.shadowMap.needsUpdate = true
    }
    points.visible = night > 0
    if (points.visible) {
      U.horizon.value.fromArray(skyRotation(ms))
      U.limit.value = (skyOptions.dark ? 6.5 : 4) - moonlight * 1.65 - 7 * (1 - night)
      U.ratio.value = renderer.getPixelRatio()
      U.time.value = performance.now() / 1000
      renderer.getSize(U.viewport.value)
      if (Math.abs(ms - motionTime) > 86400000) {
        motionTime = ms
        stars.forEach((star, i) => positions.setXYZ(i, ...starVector(star, ms)))
        positions.needsUpdate = true
      }
      if (Math.abs(ms - planetTime) > 60000) {
        planetTime = ms
        planets.forEach((name, i) => {
          const { eq, mag } = bodyPosition(name, ms)
          positions.setXYZ(stars.length + i, ...eq)
          mags.setX(stars.length + i, mag)
        })
        positions.needsUpdate = mags.needsUpdate = true
      }
    }
    guide(cam, skyOptions, points.visible && !hideGuide, mags.array)
    return points.visible
  }
}
