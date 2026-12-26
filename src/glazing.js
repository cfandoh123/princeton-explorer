import { grain, joints } from './grain'
import { depthOf, laidPars, laidUniforms, onLayer, tileOf } from './masonry'
import { receiveBikeShadow } from './bikeShadow'
import { snowPars, snowUniforms } from './season'
import * as T from 'three'

// Synthetic panorama for distant reflections. Generated on startup without photos.
function skyline() {
  let a = document.createElement('canvas')
  a.width = 2048
  a.height = 512
  const g = a.getContext('2d')
  let seed = 245
  function rnd() {
    seed = (seed * 16807) % 2147483647
    return seed / 2147483647
  }
  const sky = g.createLinearGradient(0, 0, 0, 512)
  for (const [s, c] of [
    [0, '#4e87ab'],
    [0.27, '#9dcee5'],
    [0.45, '#e1edf1'],
    [0.5, '#dadabf'],
    [0.56, '#86927e'],
    [0.75, '#64766c'],
    [1, '#aa9f8f'],
  ])
    sky.addColorStop(s, c)
  g.fillStyle = sky
  g.fillRect(0, 0, 2048, 512)
  for (let x = 0; x < 2048; x += 30) {
    const h = 16 + rnd() * 9
    g.fillStyle = '#6c828c'
    g.fillRect(x, 256 - h, 31, h)
  }
  for (let x = 20; x < 2048; x += 145 + rnd() * 160) {
    let h = 32 + rnd() * 64,
      w = 64 + rnd() * 150
    g.fillStyle = rnd() < 0.5 ? '#ddc69f' : '#999282'
    g.fillRect(x, 256 - h, w, h)
    g.fillStyle = '#454b43'
    for (let u = 6; u < w - 6; u += 11)
      for (let y = 248 - h + 16; y < 248; y += 15) g.fillRect(x + u, y, 6, 9)
  }
  for (let i = 0; i < 97; i++) {
    let x = rnd() * 2048,
      y = 224 - rnd() * 54,
      r = 11 + rnd() * 33
    g.fillStyle = '#483b27'
    g.fillRect(x - 2, y, 4, 269 - y)
    for (let j = 0; j < 402; j++) {
      const t = rnd() * 6.283,
        d = Math.sqrt(rnd()) * r
      g.fillStyle = ['#243f37', '#425634', '#3d4f34', '#64743b', '#20372d'][
        j % 5
      ]
      g.beginPath()
      g.arc(x + Math.sin(t) * d, y + Math.cos(t) * d, rnd() * 2.9 + 1, 0, 6.29)
      g.fill()
    }
  }
  // Soften the hard horizon of the reflected lawn with a second, lower
  // layer of garden foliage. Keep it independent of the tree layout seed.
  for (let i=0;i<380;i++){
    const x=rnd()*2048, y=257+12*Math.sin(x*.025)
    g.fillStyle=['#36483d','#516247','#667558','#425543'][i%4]
    g.beginPath()
    g.ellipse(x,y,6+22*rnd(),4+12*rnd(),0,0,Math.PI*2)
    g.fill()
  }
  const map = new T.CanvasTexture(a)
  map.wrapS = T.RepeatWrapping
  map.colorSpace = T.SRGBColorSpace
  return map
}
const surface = new Set([
  '#40505a', '#526070', '#405253',
  '#405155',
  '#626565',
  '#374955',
  '#526357', '#405b65', // Behind sunshades
  '#384447',
  '#282d30',
  '#27343b', // Windows and entry glazing
  '#688399', '#2e4044',
  '#26383e', '#304047', '#38454a', '#384b51', '#63777d', '#79898c',
  '#415c6b',
  '#527483',
  '#466875',
  '#4e7783',
  '#374449',
  '#364543',
  '#276c71',
  '#567691',
  '#797966',
  '#68899c',
  '#315565',
  '#344454',
  '#42525c',
  '#4f6470',
  '#384a53',
  '#243440',
  '#517383',
  '#3c5b64',
  '#28424b',
])
const finishes = new Map([...surface].map((c) => [c, 1]))
for (const c of [
  '#874e3e', '#744638', '#9e6050', '#855142', '#915848', '#804437', '#a56550', '#935443', '#9f6251',
  '#ab683c',
  '#bf8052',
  '#be875f',
  '#a9774d',
  '#915435',
  '#a66a41',
  '#bf8959',
  '#a77850',
])
  finishes.set(c, 2)
for (const c of [
  '#817d72',
  '#333738',
  '#989894',
  '#e8e9e7',
  '#a7b3b7',
  '#f3f6f4',
  '#343537',
  '#303b40',
  '#a2a6a1',
  '#b1b6b4',
])
  finishes.set(c, 3)
for (const c of [
  '#6f685d',
  '#a69c84',
  '#787369',
  '#746659',
  '#8d8575',
  '#b0aaa2',
  '#615e55',
])
  finishes.set(c, 4)
// Dark solar-control glazing and deep blue solar glass.
finishes.set('#223353',7)
finishes.set('#182c50',5)
finishes.set('#243046',5)
finishes.set('#333842',5)
finishes.set('#494b4e',5)
// Glazing recessed below timber galleries.
finishes.set('#232323',17)
finishes.set('#262727',17)
finishes.set('#242625',18)
finishes.set('#ed832c',19)
finishes.set('#29262a',5) // Bronze-framed glass doors.
finishes.set('#794837',6)
// Through-glass views into a furnished room and smooth rainscreen panels.
finishes.set('#92babc',8)
finishes.set('#f8f7f2',9)
finishes.set('#f9f3da',10)
// Coarse, exposed aggregate and cast bronze.
finishes.set('#d5c3a3', 11)
for (const c of [
  '#576365', '#48565a', '#424e56', '#2b4040', '#566466',
  '#716e6b', '#42504c', '#59726b', '#608178',
]) finishes.set(c, 12)
// Recessed, varnished door leaves.
finishes.set('#54302a', 13)
finishes.set('#6c4236', 13)
finishes.set('#a46746',15) // Brick planter walls.
finishes.set('#96704d',16) // Dry mulch in the raised beds.
// Burnished metal on the historic carriage.
for (const c of ['#8f5440','#653a30','#b6805e','#5a4639','#766458']) finishes.set(c, 14)
// Princeton. Each material is a few tones of one stone, brick or coating,
// and a finish that the shader below textures. src/walls.js and the
// landmark modules draw only from these.
const rubble = 20, slate = 21, ashlar = 22, brick = 15, cast = 4, metal = 3, plain = 0
const stock = (finish, ...tones) => {
  for (const tone of tones) if (finish) finishes.set(tone, finish)
  return tones
}
export const masonry = {
  // Coursed rubble: the grey-brown argillite of the Gothic dormitories,
  // bluestone, warmer fieldstone, Nassau Hall's ochre sandstone, brownstone
  // and pale grey marble or granite laid as rubble.
  argillite: stock(rubble, '#858074', '#7d796f', '#8c8677', '#79766d', '#908a7c', '#827c70'),
  bluestone: stock(rubble, '#7b7f80', '#74797b', '#84888a'),
  fieldstone: stock(rubble, '#938a78', '#8a8272', '#9b917d'),
  sandstone: stock(rubble, '#a58f68', '#9c8661', '#ac966f'),
  brownstone: stock(rubble, '#7e5d4b', '#765543', '#866552'),
  greystone: stock(rubble, '#9a9a94', '#92928c', '#a3a39c'),
  // Dressed stone in even courses.
  limestone: stock(ashlar, '#cfc6b1', '#c5bba5', '#bbb19b'),
  chapelstone: stock(ashlar, '#a9a08c', '#a19884', '#b1a893'),
  marble: stock(ashlar, '#e2dfd5', '#dcd9cf'),
  granite: stock(ashlar, '#8f867b', '#877e73'),
  // Brick, by colour.
  redbrick: stock(brick, '#8e4a37', '#96523c', '#874434', '#9c5a43'),
  brownbrick: stock(brick, '#785243', '#70493b', '#805a4a'),
  orangebrick: stock(brick, '#a8623f', '#b06a45'),
  buffbrick: stock(brick, '#b39c7c', '#aa9373', '#bba585'),
  greybrick: stock(brick, '#8b8780', '#827e77', '#94908a'),
  // Concrete, cast panels and coatings.
  concrete: stock(cast, '#c9c4b8', '#bdb8ac', '#d2cdc2'),
  precast: stock(plain, '#dcd7ca', '#d3cec1'),
  stucco: stock(plain, '#e4dcc8', '#d9d0bb', '#ece5d3'),
  ochre: stock(plain, '#d9c27a', '#d3bb70'),
  white: stock(plain, '#f1eee6', '#eeeae0'),
  metal: stock(metal, '#a7b3b7', '#b1b6b4', '#a2a6a1'),
  darkmetal: stock(metal, '#5c6165', '#53585c'),
  clapboard: stock(plain, '#e6e1d5', '#d9d3c3', '#c9ccc7', '#e3d9b8', '#b9c0bd', '#d5c9b6', '#a9b0a6', '#efe9dc'),
  shopfront: stock(plain, '#b9b0a0', '#a65f47', '#d8d2c4', '#8a8f8c', '#c3b79f'),
}
export const roofing = {
  slate: stock(slate, '#565a60', '#4e545c', '#5f6164', '#525a58', '#66605f'),
  greenslate: stock(slate, '#5a645c', '#525c56', '#626a60'),
  redslate: stock(slate, '#6b5753', '#63504d'),
  shingle: stock(slate, '#55514d', '#4b4a4c', '#5d554c', '#63605b', '#4f5653'),
  copper: stock(plain, '#6e9c8a', '#679583', '#76a391'),
  metalroof: stock(metal, '#8e9496', '#858b8d'),
  membrane: stock(plain, '#a9a7a2', '#9c9a95', '#b3b0a9'),
}
export const glassTones = ['#384447', '#374955', '#27343b', '#304047', '#415c6b']
// Windows with glazing bars, which the shader draws over the glass. Old
// leaded lights in small quarries on the Gothic halls, and painted sashes
// of six or twelve panes on Georgian halls, houses and shops.
const leaded = 23, sashed = 24, ivy = 25
// Ivy on a wall. Its leaves are drawn by the shader from a picture of their own.
export const ivyTones = stock(ivy, '#4d6e3c', '#47673b', '#557641')
export const isIvy = (value) => (value & 31) === ivy
export const leadedTones = stock(leaded, '#2f3b3b', '#33413f', '#2a3537', '#36423e', '#2c393d')
export const sashTones = stock(sashed, '#384548', '#374a56', '#27353c', '#304148', '#415d6c')
export function isWindow(value) {
  const pane = value & 31
  return pane === 1 || pane === 5 || pane === 6 || pane === 7 || pane === 17 || pane === 18 ||
    pane === leaded || pane === sashed
}
export const reflects = (color) => finishes.get(color) || 0
let panorama
export function environment() {
  return (panorama ??= skyline())
}
// How much of a dot `span` wide, centred `at`, lies within `thick` of a
// line at zero. A bar thinner than a dot then takes its true share of it
// and fades evenly with distance.
const barPars = `
vec2 lineShare(vec2 at,vec2 thick,vec2 span){
  return clamp((min(at+.5*span,thick)-max(at-.5*span,-thick))/span,0.,1.);
}
`
export function glazing(shader) {
  receiveBikeShadow(shader, 'pointOnWall')
  shader.uniforms.grain = { value: grain() }
  shader.uniforms.environmentStrip = { value: environment() }
  laidUniforms(shader)
  snowUniforms(shader)
  const io = 'varying float pane; varying float leading; varying vec3 pointOnWall; varying vec3 sash;\n'
  shader.vertexShader =
    io +
    'attribute float glazing;\n' +
    shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
       pane=mod(glazing,32.);
       // Leaded and sashed windows are ordinary glass under their bars.
       leading=pane>22.5&&pane<24.5 ? pane-22. : 0.;
       if(leading>.5)pane=1.;
       sash=mod(floor(glazing/vec3(64.,128.,32.)),2.);
       pointOnWall=position;`,
    ).replace(
      '#include <shadowmap_vertex>',
      `
      #include <shadowmap_vertex>
      #if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
        // Batch vertices are in world space. Roof triangles may wind either
        // way, but a shadow lookup must move toward the sun-facing surface.
        // Match the bias to the projected filter footprint as the sun lowers
        // and the orthographic shadow map widens in flight. The wide shadow
        // picture has coarser dots and needs a taller lift.
        if(abs(normal.y)>.56){
          for(int k=0;k<NUM_DIR_LIGHT_SHADOWS;k++){
            mat3 light=mat3(directionalShadowMatrix[k]);
            float scale=length(vec3(light[0].x,light[1].x,light[2].x));
            vec3 projected=light*normal;
            float slope=length(projected.xy)/scale;
            float texel=1./(scale*directionalLightShadows[k].shadowMapSize.x);
            float lift=min(max(.48,1.5*texel),1.9*slope*texel);
            vDirectionalShadowCoord[k].xyz+=projected*(
              lift*sign(normal.y)-directionalLightShadows[k].shadowNormalBias);
          }
        }
      #endif`,
    )
  shader.fragmentShader =
    io +
    joints +
    laidPars +
    barPars +
    snowPars +
    'uniform sampler2D grain,environmentStrip;\n' +
    shader.fragmentShader.replace(
      '#include <normal_fragment_maps>',
      `#include <normal_fragment_maps>
 // The wall as built, before any relief turns it.
 vec3 worldN=normalize(normal*mat3(viewMatrix));
 float dist=length(vViewPosition);
 float detail=1.-smoothstep(24.,105.,dist);
 // Metres along the wall and up it, whatever the wall's bearing.
 vec2 bearing=abs(worldN.y)<.74 ? normalize(vec2(-worldN.z,worldN.x)+vec2(1e-5,0.)) : vec2(.933,.97);
 vec2 wall=vec2(dot(pointOnWall.xz,bearing),pointOnWall.y);
 vec2 st=mix(wall,pointOnWall.xz,step(.74,abs(worldN.y)));
 // Snow lies on whatever faces the sky: roofs, ledges, sills, battlements
 // and steps. A level surface keeps it as long as the lawns do. A pitched
 // roof sheds it, the steeper the sooner, and it goes in patches.
 float snowLie=0.,frozen=0.;
 if((snowFresh>0.||snowLying>0.)&&worldN.y>.2&&pane<24.5){
   float level=smoothstep(.86,.97,worldN.y);
   float holds=mix(snowFresh,max(snowFresh,snowLying),level);
   float grip=worldN.y+.34*(texture2D(grain,pointOnWall.xz*.043).a-.5)+.14*(texture2D(grain,pointOnWall.xz*.31).a-.5);
   float least=1.05-.75*holds;
   snowLie=smoothstep(least-.07,least+.07,grip)*min(1.,holds*5.);
   // Still water is drawn as a sheet of glass. It freezes, and the wind
   // sweeps the ice bare in places.
   if(pane>.5&&pane<1.5&&level>.5){
     frozen=smoothstep(0.,.35,snowLying);
     float bare=.6*texture2D(grain,pointOnWall.xz*.0061).a+.4*texture2D(grain,pointOnWall.xz*.0207).a;
     snowLie*=smoothstep(.42,.56,bare);
   }
 }
 // Laid stone, brick and slate each read their own baked picture: which
 // one, where on it, how large one repeat is and how far its faces stand out.
 vec3 lay=vec3(st,-1.);
 vec2 run=st,tile=vec2(1.);
 float deep=0.;
 if(pane>24.5){
   lay=${onLayer('ivy', 'st')};
   tile=${tileOf('ivy')};
   deep=${depthOf('ivy')};
 }else if(pane>21.5){
   lay=${onLayer('ashlar', 'st')};
   tile=${tileOf('ashlar')};
   deep=${depthOf('ashlar')};
 }else if(pane>20.5){
   // Along the eaves and down the slope, whichever way the roof faces.
   vec2 slope=worldN.xz/max(.001,length(worldN.xz));
   if(dot(slope,slope)<.5)slope=vec2(0.,1.);
   vec2 roof=vec2(dot(pointOnWall.xz,vec2(slope.y,-slope.x)),
                  dot(pointOnWall.xz,slope)/max(.4,abs(worldN.y)));
   run=roof;
   lay=${onLayer('slate', 'roof')};
   tile=${tileOf('slate')};
   deep=${depthOf('slate')};
 }else if(pane>19.5){
   lay=${onLayer('rubble', 'st')};
   tile=${tileOf('rubble')};
   deep=${depthOf('rubble')};
 }else if(pane>14.5&&pane<15.5){
   lay=${onLayer('brick', 'st')};
   tile=${tileOf('brick')};
   deep=${depthOf('brick')};
 }
 vec4 block=texture(masonry,vec3(lay.xy,max(lay.z,0.)));
 float tone=2.*block.r-1.004,warm=2.*block.g-1.004;
 // Snow buries the courses of a roof.
 if(lay.z>-.5&&relief>0.)
   normal=tilt(normal,-vViewPosition,run,relief*deep*(1.-snowLie)*climb(lay,tile,block.a),faceDirection);
`,
    ).replace(
      '#include <opaque_fragment>',
      `
 vec3 eyeRay=normalize(pointOnWall-cameraPosition);
 vec4 weather=texture2D(grain,st*.109);
 vec4 tiny=texture2D(grain,st*.758);
 float fresnel=1.-clamp(abs(dot(eyeRay,worldN)),0.,1.);
 if(pane>24.5){
   // Ivy. A plant is one sheet that knows its own width and height, as a
   // window does. It is widest at its foot and narrows as it climbs, its
   // outline wanders, and at the very edge it ends leaf by leaf.
   vec2 span=vec2(fwidth(wall.x),fwidth(wall.y))/max(fwidth(sash.xy),vec2(1e-6));
   float across=2.*sash.x-1.;
   float thin=texture2D(grain,wall*.29).a;
   // Shoots climb ahead of the rest in some places and lag in others.
   float shoots=texture2D(grain,vec2(wall.x*.37,wall.y*.045)).a;
   float crown=min(1.,pow(max(0.,1.-across*across),.45)*(.42+.82*shoots));
   // How far inside the plant this spot lies, in metres.
   float edge=min((crown-sash.y)*span.y,(1.-abs(across))*.5*span.x)-.5*thin;
   // Where the leaves are thin the wall shows between them.
   float gap=step(.9,block.b)*step(block.a,.02);
   if(edge<0.||(edge<.09&&block.a<.5)||(gap>.5&&thin>.55))discard;
   outgoingLight*=(1.+.5*tone)*(1.+warm*vec3(.3,.07,-.14));
   outgoingLight*=1.-.6*block.b;
   // Waxy leaves catch a little of the sky.
   outgoingLight+=vec3(.02,.026,.03)*pow(fresnel,2.)*(1.-lamps)*(1.-block.b);
 }else if(pane>21.5){
   // Dressed stone in even courses, each block a little lighter or darker
   // than the next, with fine joints.
   outgoingLight*=1.+detail*(.3*(tiny.r-.5)+.2*(tiny.a-.5))+.2*(weather.a-.5);
   outgoingLight*=(1.+.17*tone)*(1.+warm*vec3(.045,.008,-.05));
   outgoingLight*=1.-.34*block.b;
 }else if(pane>20.5){
   // Slates of uneven width, each with its own tint, lying on the course
   // below and shading it.
   outgoingLight*=1.+.42*tone+.3*(texture2D(grain,pointOnWall.xz*.021).r-.5);
   outgoingLight*=1.+warm*vec3(.13,-.02,-.08);
   outgoingLight*=1.-.55*block.b;
 }else if(pane>19.5){
   // Rock-faced stone in courses of uneven height. Most blocks are the
   // wall's own colour and some are blue-grey, buff or rust. A stone with
   // a strong colour of its own, such as brownstone, varies less.
   float strongest=max(vColor.r,max(vColor.g,vColor.b));
   float plain=1.-smoothstep(.3,.6,(strongest-min(vColor.r,min(vColor.g,vColor.b)))/max(.04,strongest));
   outgoingLight*=1.+detail*(.46*(tiny.r-.5)+.3*(tiny.a-.5))+.26*(weather.a-.5);
   outgoingLight*=(1.+.32*tone)*(1.+warm*mix(.35,1.,plain)*vec3(.2,.03,-.17));
   // Lime mortar, paler than any of the stone.
   outgoingLight=mix(outgoingLight,
     outgoingLight*(.4+.6*vec3(.58,.55,.47)/max(vColor.rgb,vec3(.04))),.85*block.b);
 }else if(pane>18.5){
   // The orange cloth transmits warm daylight to its shaded underside.
   // Follow the visible normal on these open, double-sided canopies.
   float underside=smoothstep(.2,.85,-worldN.y);
   outgoingLight+=vColor.rgb*vec3(.32,.077,.035)*underside*(1.-lamps);
   outgoingLight*=1.+.13*detail*(tiny.a-.5);
 }else if(pane>16.5){
   // An upward ray hits the overhang, with diffuse amber light on
   // the soffit. Keep the lower part of the reflected courtyard.
   vec3 ray=reflect(eyeRay,worldN);
   vec2 uv=vec2(.5+atan(ray.z,ray.x)*.159155,.48+.73*ray.y);
   // A broad reflection in the shaded glass. The lowest mip here
   // merges individual windows in the distant panorama.
   vec3 court=textureLod(environmentStrip,uv,3.38+1.64*(1.-detail)).rgb;
   vec3 roof=vec3(.129,.081,.041)*(.76+.24*weather.g);
   vec3 glass=mix(court*vec3(.085,.099,.108),roof*.58,smoothstep(.07,.61,ray.y));
   float blinds=.7+.3*cos(116.*wall.y)*(1.-smoothstep(.012,.038,fwidth(wall.y)));
   float curtain=step(17.5,pane)*(.84+.16*detail);
   outgoingLight=vColor.rgb*.61+glass*(.66+1.32*fresnel*fresnel)*(1.-.92*lamps);
   outgoingLight+=curtain*blinds*vec3(.028,.025,.021)*(1.-lamps);
   outgoingLight+=lamps*max(0.,glow)*vec3(.84,.49,.20);
 }else if(pane>15.5){
   outgoingLight*=1.+detail*(.63*(tiny.r-.5)+.72*(tiny.a-.5)+.52*(weather.r-.5));
 }else if(pane>14.5){
   // Brick, each a little different from the next.
   outgoingLight*=(1.+.3*tone+.28*(tiny.a-.5))*(1.+warm*vec3(.07,0.,-.06));
   // Pale mortar, whatever the colour of the brick.
   vec3 mortar=outgoingLight*(.45+.55*vec3(.5,.47,.41)/max(vColor.rgb,vec3(.04)));
   outgoingLight=mix(outgoingLight,mortar,.8*block.b);
 }else if(pane>13.5){
   vec3 ray=reflect(eyeRay,worldN);
   vec2 uv=vec2(.5+atan(ray.z,ray.x)*.159155,.5+.78*ray.y);
   vec3 sheen=texture2D(environmentStrip,uv,3.).rgb;
   float edge=pow(fresnel,3.);
   float shine=pow(max(0.,ray.y),8.);
   outgoingLight*=.48+.36*(tiny.a-.5)+.55*(weather.r-.5);
   outgoingLight+=sheen*vec3(.89,.774,.76)*(.048+.26*edge+.187*shine)*(1.-.94*lamps);
   outgoingLight+=vec3(.72,.81,1.)*(.164*shine)*(1.-lamps);
 }else if(pane>12.5){
   vec4 fibres=texture2D(grain,st*vec2(.76,.086)+.004*weather.a);
   float veins=.27*(fibres.a-.5)+.48*(fibres.r-.5);
   vec3 r=reflect(eyeRay,worldN);
   // Soft reflection of the bright portal across the vestibule.
   float center=pointOnWall.x<216.?199.14:235.1;
   vec2 portal=pointOnWall.xy-vec2(center,.33)+r.xy*3.8/max(.1,-r.z);
   vec2 blur=smoothstep(vec2(.25,1.05),vec2(1.66,2.57),abs(portal+.18*veins));
   float sheen=(1.-blur.x)*(1.-blur.y)*smoothstep(.1,.66,-r.z)+.029;
   outgoingLight*=1.+veins*detail;
   outgoingLight+=vec3(.55,.58,.66)*(.107*sheen+.081*pow(fresnel,3.))*(1.-.95*lamps);
 }else if(pane>11.5){
   vec4 patina=texture2D(grain,st*vec2(.972,.631));
   vec4 tool=texture2D(grain,st*vec2(.347,.171)+.006*patina.aa);
   float pits=clamp(.8*(tool.r-.5)+.95*(patina.r-.5)+.75*(patina.a-.5),-.47,.58);
   float oxide=smoothstep(.41,.7,tool.a+.18*pits);
   outgoingLight*=1.+detail*pits;
   outgoingLight+=outgoingLight*vec3(-.23,.092,.115)*oxide;
   outgoingLight+=vec3(.62,.72,.93)*(.072*fresnel+.036*max(0.,pits))*(1.-lamps);
 }else if(pane>10.5){
   // Embedded stones are millimetres across. Mipmaps filter out the
   // grain beyond the apron and leave a much broader mottling.
   vec4 stone=texture2D(grain,st*.223);
   float aggregate=1.13*(stone.r-.5)+.35*(tiny.r-.5)+.23*(stone.a-.5);
   outgoingLight*=1.+clamp(aggregate*detail+.22*(weather.a-.5),-.48,.42);
 }else if(pane>9.5){
   outgoingLight=vec3(1.44,1.34,1.06);
 }else if(pane>8.5){
   outgoingLight*=1.+(.1*(weather.a-.5)+.045*(tiny.r-.5))*detail;
 }else if((pane>.5&&pane<1.5)||pane>4.5){
   // The light that falls on this wall, for bars drawn over the glass.
   vec3 daylight=shaded/max(vColor.rgb,vec3(.03));
   vec3 r=reflect(eyeRay,worldN);
   vec2 id=floor(wall/vec2(1.73,3.86));
   vec3 variation=texture2D(grain,(id+.5)/512.).rgb;
   vec2 coord=vec2(.5+atan(r.z,r.x)*.159155,.50+.91*r.y);
   coord.x+=dot(pointOnWall.xz,vec2(.0019,.0012));
   coord.y+=min(.18,max(0.,pointOnWall.y)*.0078);
   coord+=.0021*(variation.gb-.5)+vec2(.0017,.0021)*sin(wall*vec2(3.8,2.1));
   // Glazing bars. A square window knows its own width and height from
   // how fast its corner marks change beside the wall's metres. The bars
   // lie on a grid whose lines fall at whole numbers.
   bool leadwork=leading>.5&&leading<1.5,framed=sash.z>.5,barred=false;
   vec2 size=vec2(fwidth(wall.x),fwidth(wall.y))/max(fwidth(sash.xy),vec2(1e-6));
   vec2 grid=vec2(0.),thick=vec2(0.);
   if(leadwork&&!framed){
     // An arched light: diamond quarries, set out on the wall itself.
     grid=vec2(wall.x/.11+wall.y/.16,wall.x/.11-wall.y/.16);
     thick=vec2(.05);
     barred=true;
   }else if(leadwork){
     // A square light: upright quarries, a whole number each way.
     vec2 count=max(vec2(2.,3.),floor(size/vec2(.13,.19)+.5));
     grid=sash.xy*count;
     thick=.0045*count/size;
     barred=true;
   }else if(leading>1.5&&framed&&size.x<1.7&&size.y<3.8){
     // Two sashes of small panes. A shopfront is too large to be one.
     vec2 count=vec2(clamp(floor(size.x/.29+.5),2.,4.),2.*clamp(floor(size.y/.72+.5),1.,4.));
     grid=sash.xy*count;
     thick=.011*count/size;
     barred=true;
   }
   vec2 across=max(fwidth(grid),vec2(1e-5));
   if(leadwork&&barred){
     // Old glass: every quarry leans its own way and mirrors another
     // part of the sky, until the quarries are too small to tell apart.
     vec2 lean=textureLod(grain,(floor(grid)+.5)/512.,0.).rg-.5;
     coord+=.045*lean*(1.-smoothstep(.25,.7,max(across.x,across.y)));
   }
   vec3 reflected=texture2D(environmentStrip,coord,1.55).rgb;
   vec2 roomRay=vec2(dot(eyeRay.xz,worldN.zx*vec2(1.,-1.)),eyeRay.y);
   vec2 room=wall+roomRay*(1.85+.7*variation.b);
   float ceiling=fract(room.y*.256);
   float interior=smoothstep(.04,.24,ceiling)*(1.-smoothstep(.815,.96,ceiling));
   float blind=step(.72,variation.b)*step(.27+variation.g*.44,fract(wall.y*.26));
   // Window blinds are only resolvable at sidewalk distances. Fade to
   // their average coverage before the pitch drops below two pixels.
   float slats=.5+.5*cos(93.*wall.y)*(1.-smoothstep(.016,.034,fwidth(wall.y)));
   vec3 insideRoom=outgoingLight*(.25+.42*interior);
   insideRoom+=(1.-lamps)*vec3(.093,.082,.071)*blind*(.83+.17*slats)*detail;
   float vertical=step(.977,fract(room.x*.296));
   insideRoom*=1.-.66*vertical*detail;
   float lightstrip=step(.953,fract(room.y*.26))*step(.32,fract(room.x*.37));
   insideRoom+=(1.-lamps)*vec3(.154,.139,.114)*lightstrip*step(.51,variation.b)*detail;
   float strength=.22+.054*variation.b+.53*pow(fresnel,2.);
   if(opacity<.8)strength+=.22;
   // Small leaded quarries mirror less of the sky than a sheet of plate glass.
   if(leadwork)strength*=.58;
   outgoingLight=insideRoom*(1.-.53*fresnel)+reflected*strength*vec3(.81,.956,1.04)*(1.-.965*lamps);
   outgoingLight+=vec3(.05,.066,.074)*pow(fresnel,3.5)*(1.-lamps);
   if(pane>7.5){
     outgoingLight=(reflected*vec3(.74,.935,.93)+vec3(.012,.031,.034))*(1.-.91*lamps);
   }else if(pane>6.5){
     vec3 tint=vec3(.009,.021,.067)+insideRoom*.075;
     outgoingLight=tint*(1.-.91*lamps)+reflected*vec3(.056,.097,.19)*(.83+1.7*fresnel*fresnel)*(1.-.97*lamps);
   }else if(pane>5.5){
     // Bronze screen over top-floor glazing.
     vec2 lattice=vec2(wall.x+wall.y,wall.x-wall.y)*4.5;
     outgoingLight=mix(outgoingLight,vColor.rgb*(1.-.91*lamps),.38)
       *mix(.88,.46+1.8*grout(lattice,.105),detail);
   }else if(pane>4.5){
     outgoingLight=vColor.rgb*(1.-.81*lamps)+reflected*vec3(.081,.112,.16)*(.85+1.6*fresnel*fresnel)*(1.-.95*lamps);
   }
   if(barred){
     vec2 bar=lineShare(abs(fract(grid+.5)-.5),thick,across);
     float bars=max(bar.x,bar.y);
     if(!leadwork){
       // The sash frame all round, and the rail where the two sashes meet.
       float px=max(fwidth(wall.x),fwidth(wall.y));
       vec2 inward=min(sash.xy,1.-sash.xy)*size;
       float rim=min(inward.x,inward.y);
       bars=max(bars,clamp((min(rim+.5*px,.045)-max(rim-.5*px,0.))/px,0.,1.));
       bars=max(bars,lineShare(vec2(abs(sash.y-.5)*size.y),vec2(.022),vec2(px)).x);
     }
     // Lead is nearly black. Sashes are painted off-white.
     vec3 paint=leadwork ? vec3(.045,.047,.05) : vec3(.74,.72,.66);
     outgoingLight=mix(outgoingLight,daylight*paint,bars);
   }
   if(framed&&size.x<4.&&size.y<5.){
     // Glass sits back from the face of the wall: the head of the opening
     // shades its top, and the jambs a little of each side.
     float head=(1.-sash.y)*size.y,jamb=min(sash.x,1.-sash.x)*size.x;
     outgoingLight*=1.-.4*(1.-smoothstep(0.,.12,head))-.16*(1.-smoothstep(0.,.05,jamb));
   }
   // Apply room light after the tint, which replaces the diffuse shading.
   if(pane>4.5) outgoingLight+=lamps*max(0.,glow)*vec3(.84,.49,.20);
   if(opacity<.8)diffuseColor.a=min(.91,opacity+fresnel*.39);
   if(pane>7.5) diffuseColor.a=gl_FrontFacing
     ? mix(.36-.225*lamps+.47*fresnel*fresnel,1.,smoothstep(40.,72.,dist)) : 0.;
   if(glow<-.5){
     vec3 cell=floor(pointOnWall/vec3(3.1,3.85,3.1));
     float roomSeed=fract(sin(dot(cell,vec3(17.19,73.21,41.37)))*43758.545);
     outgoingLight+=lamps*step(.61,roomSeed)*roomSeed*vec3(.84,.49,.20);
   }
 }else{
   float fine=tiny.r-.5;
   float weathering=(weather.a-.5)*.128+(weather.r-.5)*.28;
   float surface=1.+weathering+.57*fine;
   // Tiled sloping roofs, with separate courses and a per-tile tint.
   if(worldN.y>.56&&vColor.r>2.05*vColor.g){
     // Follow the eaves even on a rotated lot. Use horizontal courses for
     // a level cap, where there is no projected normal to normalize.
     vec2 slope=worldN.xz/max(.001,length(worldN.xz));
     if(dot(slope,slope)<.5)slope=vec2(0.,1.);
     vec2 roof=vec2(dot(pointOnWall.xz,vec2(slope.y,-slope.x)),
                    dot(pointOnWall.xz,slope)/max(.56,worldN.y));
     vec2 cell=roof*vec2(4.9,2.77);
     float tile=texture2D(grain,(floor(cell)+.5)/512.).b-.5;
     // Fade courses before they become subpixel stripes at a grazing angle.
     vec2 footprint=fwidth(cell);
     float ridge=cos(cell.x*6.283)*(1.-smoothstep(.22,.5,footprint.x));
     float courses=1.-smoothstep(.25,.75,max(footprint.x,footprint.y));
     surface*=1.+(.225*ridge+courses*(-.41*grout(cell,.034)+.3*tile))*(1.-smoothstep(29.,92.,dist));
     // Larger patches of weathering survive the flight camera's mip levels.
     surface*=1.+.38*(texture2D(grain,pointOnWall.xz*.023).r-.5);
   }else if(pane>1.5&&pane<2.5){
     vec4 fibers=texture2D(grain,vec2(st.x*.89,st.y*.057)+.002*weather.a);
     surface+=.41*(fibers.a-.5)+.37*(fibers.r-.5);
     surface-=grout(st*vec2(7.,.19),.038)*.36;
   }else if(pane>2.5&&pane<3.5){
     // Zinc and aluminium battens pick up cool sky light at grazing angles.
     outgoingLight+=(.02+.088*fresnel)*vec3(.67,.81,.97)*(1.-lamps);
   }else if(pane>3.5){
     surface+=.66*(weather.a-.5)+.26*(tiny.r-.5);
     surface+=.105*sin(32.*st.x+21.*st.y+weather.a*8.);
   }else if(vColor.r>.28&&abs(worldN.y)<.1){
     vec2 joint=st/vec2(2.48,1.24);
     vec4 wash=texture2D(grain,vec2(st.x*.43,st.y*.025));
     // Large white cast panels have joints. Warm plaster on the historic
     // buildings is continuous, with softer streaking under the cornice.
     float castPanel=1.-smoothstep(.06,.18,vColor.r-vColor.b);
     surface-=.155*castPanel*grout(joint,.003)*detail;
     surface+=(.13+.07*castPanel)*(wash.a-.5)+.105*(wash.r-.5);
   }else if(vColor.r>.19 && abs(worldN.y)>.99){
     surface-=.12*grout(st/1.87,.004)*(1.-smoothstep(12.,40.,dist));
   }
   outgoingLight*=mix(1.,surface,.45+.55*detail);
   if(glow < -1.)outgoingLight+=lamps*(-glow-1.)*diffuseColor.rgb*vec3(.853,.976,1.039);
   if(lamps>0. && worldN.y>.5 && glow<=0.)
     outgoingLight+=lamps*poolLight(pointOnWall)*diffuseColor.rgb*poolColor(pointOnWall);
 }
 // Contact shadow under the lintel and at both jambs, with a thin,
 // sky-facing glazing bead. Fade it before the sash is subpixel.
 if(sash.z>.5 && abs(worldN.y)<.25){
   vec2 fw=fwidth(sash.xy);
   vec2 edge=min(sash.xy,1.-sash.xy);
   float visible=1.-smoothstep(.026,.105,max(fw.x,fw.y));
   float clearance=min(edge.x,sash.y);
   float jamb=smoothstep(.009,.094,clearance);
   float head=smoothstep(.018,.17,1.-sash.y);
   float bead=1.-smoothstep(.006,.022+fw.y,abs(sash.y-.018));
   outgoingLight*=mix(1.,(.66+.34*jamb)*(.55+.45*head),visible);
   outgoingLight+=visible*bead*vec3(.072,.086,.095)*(1.-.85*lamps);
 }
 if(snowLie>0.||frozen>0.){
   // The light that falls here, whatever lies under the snow.
   vec3 falls=shaded/max(vColor.rgb,vec3(.03));
   if(lamps>0.)falls+=lamps*poolLight(pointOnWall)*poolColor(pointOnWall);
   // Ice is grey and dull, and keeps a little of the sky in it.
   outgoingLight=mix(outgoingLight,falls*vec3(.47,.53,.58)*(.85+.3*weather.g)+.12*outgoingLight,.85*frozen);
   outgoingLight=mix(outgoingLight,snowLit(falls*snowColour)*(1.+.06*(tiny.a-.5)+.05*(weather.a-.5)),snowLie);
 }
 #include <opaque_fragment>
`,
    )
}
