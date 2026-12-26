import * as T from 'three'

// The year in the trees of central New Jersey, by day of the year. The
// dates are typical ones, not a record of any one year: leaves open through
// April, turn through October and are down by the end of November.
export const calendar = {
  leafOut: [98, 128], // 8 April to 8 May
  fresh: [128, 165], // the pale green of new leaves fades by mid-June
  turn: [270, 304], // 27 September to 31 October
  fall: [296, 332], // 23 October to 28 November
  blossom: [92, 99, 111, 121], // cherries and magnolias, early to late April
  spread: 9, // days by which one tree runs ahead of or behind the next
  late: 13, // oaks and beeches turn and drop this many days later
  held: .3, // and keep this share of their brown leaves until spring
  lateShare: .16,
  blossomShare: .38, // of the small trees
  small: 8.5, // metres: a tree below this may be a flowering one
}

// The day of the year at an instant, counted from 1 on New Year's Day,
// with the time of day as its fraction. Princeton keeps Eastern time, five
// hours behind; an hour of summer time moves no leaf.
export function yearDay(ms) {
  const eastern = ms - 5 * 3600000
  return (eastern - Date.UTC(new Date(eastern).getUTCFullYear(), 0, 1)) / 86400000 + 1
}

const ramp = (from, to, x) => {
  const t = Math.min(1, Math.max(0, (x - from) / (to - from)))
  return t * t * (3 - 2 * t)
}

// Snow, by day of the year, in a winter with more of it than most: a first
// fall a week before Christmas, a storm late in January and a deeper one a
// month after. The dates are likely ones, not a record of any one year.
export const winter = {
  falls: [[351, 4], [358, 5], [6, 5], [25, 9], [43, 5], [53, 11]], // the day a fall begins, and its inches
  spell: 1, // days that a fall lasts
  full: 3, // inches that cover a lawn
  load: 4, // inches that load every roof and branch
  hold: 9, // days until the last of a fall has gone from the roofs
  clears: [.82, .98], // how new the snow is as the walks and roads are cleared: done at the first, not begun at the second
  melt: .1, // inches lost in a day of deep winter
  settle: .05, // and this share of what lies as well
  thaw: [48, 70, 1.2], // 17 February to 11 March: the sun gains on the snow, to this many more inches a day
  settles: 24, // seconds for falling snow to whiten the campus
  melts: 14, // and for it to go when the weather turns
}
// The winter is worked out once, a quarter of a day at a time, from late
// October when nothing lies.
const fromDay = 300, perDay = 4
const sinceAutumn = (day) => (((day - fromDay) % 365) + 365) % 365
const winterTable = (() => {
  const w = winter, count = 365 * perDay + 1
  const depth = new Float32Array(count), fresh = new Float32Array(count)
  let lies = 0
  for (let i = 0; i < count; i++) {
    const t = i / perDay, day = ((fromDay + t - 1) % 365) + 1
    let falling = 0, newest = 0
    for (const [begins, inches] of w.falls) {
      const since = t - sinceAutumn(begins), share = Math.min(1, inches / w.load)
      if (since < 0) continue
      if (since < w.spell) falling += inches / w.spell
      newest = Math.max(newest, share * (since < w.spell ? since / w.spell : Math.max(0, 1 - (since - w.spell) / w.hold)))
    }
    depth[i] = lies
    fresh[i] = newest
    const melting = w.melt + w.thaw[2] * ramp(w.thaw[0], w.thaw[1], day <= fromDay ? day : 0) + w.settle * lies
    lies = Math.max(0, lies + (falling - melting) / perDay)
  }
  return { depth, fresh }
})()
// The snow on a day of the year.
//   depth  inches lying on open ground
//   lying  the share of a lawn that is under snow
//   fresh  how much of the last fall is still on the roofs and branches
export function snowpack(day) {
  const at = sinceAutumn(day) * perDay, i = Math.floor(at), mix = at - i
  const read = (table) => table[i] + (table[i + 1] - table[i]) * mix
  const depth = read(winterTable.depth)
  return { depth, lying: ramp(0, winter.full, depth), fresh: read(winterTable.fresh) }
}

// Shared by every crown, the ivy and the lawns.
export const season = { day: { value: 172 } }
// Shared by the ground, the roofs and the trees: how much snow lies, and how
// much of it is new. `storm` is what the weather has laid down, whatever the
// calendar says: snow that is falling now, or has just stopped.
export const snow = { lying: { value: 0 }, fresh: { value: 0 }, storm: { lying: 0, fresh: 0 } }
export function setSeason(ms) {
  season.day.value = yearDay(ms)
  const pack = snowpack(season.day.value)
  snow.lying.value = Math.max(pack.lying, snow.storm.lying)
  snow.fresh.value = Math.max(pack.fresh, snow.storm.fresh)
}
// The weather lays snow down and takes it away over some seconds, so that a
// storm can be watched as it settles. `want` is what the weather calls for.
export function settleSnow(want, seconds) {
  let moving = false
  for (const key of ['lying', 'fresh']) {
    const target = want?.[key] ?? 0, now = snow.storm[key]
    if (now === target) continue
    const step = seconds / (target > now ? winter.settles : winter.melts)
    snow.storm[key] = Math.abs(target - now) <= step ? target : now + Math.sign(target - now) * step
    moving = true
  }
  return moving
}
// Snow that has already settled, for a view that opens on it.
export function laySnow(want) {
  snow.storm.lying = want?.lying ?? 0
  snow.storm.fresh = want?.fresh ?? 0
}

// The state of one tree's leaves on a day. `ahead` is how many days the
// tree runs ahead of the calendar, and `late` marks an oak or a beech. The
// crowns work out the same thing for themselves as they are drawn.
//   cover    the share of the crown in leaf
//   turned   how far those leaves have taken their autumn colour
//   dry      how brown and dead they are
//   fresh    how new and pale they are
//   blossom  how far a flowering tree is in flower
export function foliage(day, ahead = 0, late = false) {
  const c = calendar, d = day + ahead, shift = late ? c.late : 0, held = late ? c.held : 0
  const out = ramp(...c.leafOut, d), fallen = ramp(c.fall[0] + shift, c.fall[1] + shift, d)
  return {
    cover: (out + held * (1 - out)) * (1 - fallen * (1 - held)),
    turned: ramp(c.turn[0] + shift, c.turn[1] + shift, d),
    dry: Math.max(fallen, 1 - out),
    fresh: out * (1 - ramp(...c.fresh, d)),
    blossom: ramp(c.blossom[0], c.blossom[1], d) * (1 - ramp(c.blossom[2], c.blossom[3], d)),
  }
}

// How much of the year's fallen leaves lie on the lawns, and how green the
// grass is. Leaves lie from late October until they are cleared in December.
// The grass is dormant from December to March and lush from May.
const litterDays = [calendar.fall[0], calendar.fall[0] + 14, calendar.fall[1] + 8, calendar.fall[1] + 30]
const greenDays = [70, 125, 325, 355]
export function lawn(day) {
  return {
    litter: ramp(litterDays[0], litterDays[1], day) * (1 - ramp(litterDays[2], litterDays[3], day)),
    green: ramp(greenDays[0], greenDays[1], day) * (1 - ramp(greenDays[2], greenDays[3], day)),
  }
}

// Colours are written as they look and handed to the shaders as light.
const light = (hex) => {
  const c = new T.Color(hex)
  return `vec3(${c.r.toFixed(4)},${c.g.toFixed(4)},${c.b.toFixed(4)})`
}
export const autumn = { gold: '#e6b02c', orange: '#de7a22', red: '#b93a26', russet: '#93592e', dry: '#7a5a3a' }
const f = (x) => x.toFixed(1)

// What every snowy surface shares: how much lies and how new it is, and the
// colour of snow. Fresh snow sends back nearly all the light that falls on
// it, a little more of the blue than of the red.
export const snowTone = '#e7ecf4'
export const snowPars = `
uniform float snowLying,snowFresh;
const vec3 snowColour=${light(snowTone)};
// Snow in full sun is brighter than a screen can show. Ease the brightest
// of it down towards a ceiling, so that a drift keeps its shape and its
// shadows under a high sun.
vec3 snowLit(vec3 lit){
  float bright=dot(lit,vec3(.2126,.7152,.0722));
  if(bright<=.66)return lit;
  return lit*(.66+.25*(1.-exp(-(bright-.66)/.25)))/bright;
}
// How open to the sky a spot is, where 'under' says how far it is beneath a
// roof or a crown, and how much of the open ground there is under snow.
// 'coarse' and 'patches' are the grain of the ground at two sizes. The
// lawns ask these, and so does a track left in the snow.
float snowOpen(vec4 patches,float under){
  return 1.-smoothstep(.3,.7,under+.3*(patches.b-.5));
}
float snowDeep(vec4 coarse,vec4 patches,float open){
  float drift=smoothstep(.28,.72,.6*coarse.a+.4*patches.a);
  return smoothstep(drift-.14,drift+.05,snowLying*1.1)*open;
}
`
export function snowUniforms(shader) {
  shader.uniforms.snowLying = snow.lying
  shader.uniforms.snowFresh = snow.fresh
}

// What the crowns and the ivy share: the calendar, and a little noise.
export const seasonPars = `
uniform float yearDay;
float seasonHash(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
float seasonNoise(vec2 p){
  vec2 i=floor(p),f=fract(p);
  f=f*f*(3.-2.*f);
  return mix(mix(seasonHash(i),seasonHash(i+vec2(1.,0.)),f.x),
             mix(seasonHash(i+vec2(0.,1.)),seasonHash(i+vec2(1.,1.)),f.x),f.y);
}
// One tree's leaves on its own day of the year: the share of the crown in
// leaf, how far it has turned, how dry it is and how fresh.
vec4 leafState(float day,float late){
  float shift=late*${f(calendar.late)},held=late*${calendar.held};
  float leafOut=smoothstep(${f(calendar.leafOut[0])},${f(calendar.leafOut[1])},day);
  float fallen=smoothstep(${f(calendar.fall[0])}+shift,${f(calendar.fall[1])}+shift,day);
  return vec4((leafOut+held*(1.-leafOut))*(1.-fallen*(1.-held)),
              smoothstep(${f(calendar.turn[0])}+shift,${f(calendar.turn[1])}+shift,day),
              max(fallen,1.-leafOut),
              leafOut*(1.-smoothstep(${f(calendar.fresh[0])},${f(calendar.fresh[1])},day)));
}
// The colour a turned leaf takes: gold, orange, red or russet by the tree.
vec3 autumnHue(float pick,float late){
  vec3 hue=pick<.3 ? ${light(autumn.gold)} : pick<.55 ? ${light(autumn.orange)} : pick<.76 ? ${light(autumn.red)} : ${light(autumn.russet)};
  return mix(hue,${light(autumn.russet)},late);
}
`

// From the last pale leaf of spring to the first turned one of autumn every
// tree is simply green, whichever way it runs against the calendar.
const summer = [calendar.fresh[1] + calendar.spread, calendar.turn[0] - calendar.spread]
const bark = light('#5a524a')

// The lawns through the year: straw-coloured while the grass is dormant,
// and strewn with fallen leaves in autumn, thick where they drift. Expects
// base, metres, dist, lawnMask, water, patches and coarse from the ground.
export const lawnSeason = `
   float lawnGreen=smoothstep(${f(greenDays[0])},${f(greenDays[1])},yearDay)*(1.-smoothstep(${f(greenDays[2])},${f(greenDays[3])},yearDay));
   base=mix(base,dot(base,vec3(.3,.6,.1))*vec3(1.34,1.1,.6),.52*lawnMask*(1.-lawnGreen));
   float litter=smoothstep(${f(litterDays[0])},${f(litterDays[1])},yearDay)*(1.-smoothstep(${f(litterDays[2])},${f(litterDays[3])},yearDay));
   if(litter>0.){
     // Swept from the walks, left on the grass, deepest where they drift.
     float drift=litter*(.06+.8*smoothstep(.38,.74,.6*patches.a+.4*coarse.r))*mix(.2,1.,lawnMask)*(1.-water);
     // Too far to tell one leaf from the next, the lawn takes their share of colour.
     float near=1.-smoothstep(10.,42.,dist);
     base=mix(base,${light('#9a6a34')}*.55,.5*drift*(1.-near));
     // Two scatterings, one over the other and turned against it, so that
     // the leaves do not line up.
     for(int k=0;k<2;k++){
       vec2 spot=k==0 ? metres*6.7 : mat2(.8,-.6,.6,.8)*metres*5.3+17.;
       vec2 id=floor(spot)+float(k)*71.;
       float pick=seasonHash(id),size=.75+.5*seasonHash(id+2.9);
       vec2 at=fract(spot)-.5-.42*(vec2(seasonHash(id+7.3),seasonHash(id+3.1))-.5);
       float way=6.283*seasonHash(id+11.7);
       at=mat2(cos(way),-sin(way),sin(way),cos(way))*at;
       float oval=1.-smoothstep(.55,1.,length(at*vec2(3.3,5.4)/size));
       vec3 fallen=mix(autumnHue(seasonHash(id+5.5),0.),${light(autumn.dry)},.3)*(.45+.6*seasonHash(id+9.1));
       base=mix(base,fallen,step(pick,drift)*oval*near);
     }
   }
`

// A broadleaved crown through the year. `bare` holds two measures of the
// same spray: red where a leaf lies and green where a twig runs. The same
// text serves the picture drawn on screen and the one that casts the
// crown's shadow, which has no colour: `tinted` says which it is.
export function seasonal(shader, bare, tinted = true) {
  shader.uniforms.yearDay = season.day
  shader.uniforms.bareMap = { value: bare }
  snowUniforms(shader)
  shader.vertexShader =
    'varying vec4 treeSeed;\n' +
    shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      #ifdef USE_INSTANCING
        // Three numbers that belong to this tree alone, from where it stands,
        // and its height.
        vec2 stands=instanceMatrix[3].xz;
        treeSeed=vec4(fract(sin(vec3(dot(stands,vec2(12.9898,78.233)),dot(stands,vec2(39.346,11.135)),dot(stands,vec2(73.156,52.235))))*43758.5453),
                      length(instanceMatrix[1].xyz));
      #else
        treeSeed=vec4(.5,.5,.5,12.);
      #endif`,
    )
  shader.fragmentShader =
    'varying vec4 treeSeed; uniform sampler2D bareMap;\n' +
    seasonPars +
    snowPars +
    shader.fragmentShader.replace(
      '#include <map_fragment>',
      `
      vec4 crownTexel=texture2D(map,vMapUv);
      // New snow lies along every limb and twig for a day or two.
      float laden=smoothstep(.6,.9,snowFresh);
      if(yearDay<${f(summer[0])}||yearDay>${f(summer[1])}){
        vec2 measure=texture2D(bareMap,vMapUv).rg;
        // How many of the picture's pixels one dot on screen covers.
        float dots=max(length(dFdx(vMapUv)),length(dFdy(vMapUv)))*512.;
        float late=step(${(1 - calendar.lateShare).toFixed(2)},treeSeed.y);
        vec4 state=leafState(yearDay+${f(calendar.spread)}*(2.*treeSeed.x-1.),late);
        // Leaves come and go a cluster at a time.
        float cluster=seasonNoise(vMapUv*8.5+treeSeed.xy*31.);
        float mottle=seasonNoise(vMapUv*23.+treeSeed.yz*17.);
        // A small tree may be a cherry or a magnolia, in flower before its leaves.
        float flowering=step(treeSeed.w,${f(calendar.small)})*step(treeSeed.y,${calendar.blossomShare});
        float petals=flowering*smoothstep(${f(calendar.blossom[0])},${f(calendar.blossom[1])},yearDay)*(1.-smoothstep(${f(calendar.blossom[2])},${f(calendar.blossom[3])},yearDay));
        float leaf=smoothstep(.2,.7,measure.r);
        float shade=dot(crownTexel.rgb,vec3(.3,.6,.1));
        if(cluster<state.x){
          vec3 green=mix(crownTexel.rgb,vec3(.34,.6,.06)*(.25+4.6*shade),.78*state.w);
          float turned=clamp(state.y*1.75-.75*mottle,0.,1.);
          vec3 hue=mix(autumnHue(treeSeed.z,late),${light(autumn.gold)},.45*mottle*(1.-late));
          vec3 colour=mix(green,hue*(.2+5.2*shade),turned);
          colour=mix(colour,${light(autumn.dry)}*(.25+4.2*shade),smoothstep(.35,1.,state.z)*max(turned,1.-state.w));
          crownTexel.rgb=mix(crownTexel.rgb,colour,leaf);
        }else if(cluster<.92*petals){
          vec3 petal=mix(vec3(.9,.56,.66),vec3(.93,.9,.84),step(.5,fract(treeSeed.z*7.)));
          crownTexel.rgb=mix(crownTexel.rgb,petal*(.5+2.6*shade),leaf);
        }else{
          // No leaf here: the bare twigs. Close to, they are cut out cleanly.
          // Far off, where a twig is thinner than a dot, the right share of
          // dots is kept instead, so a winter crown stays a haze of twigs.
          float fine=smoothstep(.7,2.2,dots);
          float dither=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
          // Under snow a twig is half as thick again.
          float twig=measure.g*(1.+.55*laden);
          crownTexel=vec4(${bark}*(.75+.5*mottle),mix(twig,alphaTest+1.15*twig-dither,fine));
        }
      }
      ${tinted ? `if(laden>0.){
        // It frosts the whole crown, a little more of it here than there,
        // and is white whatever the tint of the tree under it.
        float heap=seasonNoise(vMapUv*5.+treeSeed.xy*29.);
        vec3 white=snowColour*min(1.,1.1*dot(vColor.rgb,vec3(.3333)))/max(vColor.rgb,vec3(.05));
        crownTexel.rgb=mix(crownTexel.rgb,white,laden*(.4+.32*heap));
      }` : ''}
      diffuseColor*=crownTexel;
      `,
    )
}
