import { poolShader } from './lighting'
import * as T from 'three'
import { grain } from './grain'
import { receiveBikeShadow } from './bikeShadow'
import { air, shelterPars } from './weather'
import { frame } from './place'
import { depthOf, laidPars, laidUniforms, onLayer, tileOf } from './masonry'
import { lawnSeason, season, seasonPars, snowPars, snowUniforms } from './season'

// Blend distant blocks into the atmosphere without hiding the skyline.
export function haze(shader) {
  shader.fragmentShader = shader.fragmentShader.replace(
    '#include <fog_fragment>',
    `
 #include <fog_fragment>
 #ifdef USE_FOG
 gl_FragColor.rgb=mix(gl_FragColor.rgb, fogColor, .30*smoothstep(105.,970.,vFogDepth));
 #endif`,
  )
}

// Snow on the country beyond the campus, which is too far off to tell a
// lawn from a road.
export function snowbound(shader) {
  snowUniforms(shader)
  shader.fragmentShader = snowPars + shader.fragmentShader.replace(
    '#include <color_fragment>',
    '#include <color_fragment>\n float farSnow=.92*smoothstep(.1,.7,snowLying);\n diffuseColor.rgb=mix(diffuseColor.rgb,snowColour,farSnow);',
  ).replace(
    '#include <opaque_fragment>',
    'outgoingLight=mix(outgoingLight,snowLit(outgoingLight),farSnow);\n#include <opaque_fragment>',
  )
}

// The painted plan gives each square metre its colour. The shader recovers
// what the colour means: lawn is green, paving is warm, a road is neutral
// grey and water is blue. It then adds grain, a crisp lawn edge, rain, snow
// and lamp light.
export function soil(map, planting, poolsMap, nightLight) {
  const mat = new T.MeshLambertMaterial({ map })
  mat.onBeforeCompile = (s) => {
    haze(s)
    receiveBikeShadow(s, 'terrainPoint')
    for (const key of ['wetPass', 'airTime', 'rainField', 'tile', 'rainfall', 'damp', 'skylight', 'sunward'])
      s.uniforms[key] = air[key]
    s.uniforms.poolsMap = poolsMap
    s.uniforms.night = nightLight
    s.uniforms.planting = { value: planting }
    s.uniforms.grain = { value: grain() }
    laidUniforms(s)
    s.uniforms.yearDay = season.day
    snowUniforms(s)
    s.vertexShader = 'varying vec3 terrainPoint;\n' + s.vertexShader.replace(
      '#include <begin_vertex>', '#include <begin_vertex>\nterrainPoint=position;')
    s.fragmentShader = poolShader + laidPars + seasonPars + snowPars + shelterPars +
      'uniform bool wetPass; uniform vec3 skylight,sunward; uniform float damp,airTime,rainfall;\n' +
      'varying vec3 terrainPoint; uniform sampler2D planting, grain; uniform float night;\n' +
      s.fragmentShader.replace(
        '#include <map_fragment>',
        `
   #include <map_fragment>
   vec2 metres=vMapUv*${frame.size}.;
   vec4 coarse=texture2D(grain,metres*.0207);
   vec4 patches=texture2D(grain,metres*.139);
   vec4 flecks=texture2D(grain,metres*.74);
   float dist=length(vViewPosition);
   float pavement=smoothstep(.018,.13,diffuseColor.r-diffuseColor.b);
   vec3 base=diffuseColor.rgb;
   float sharp=1.-smoothstep(25.,150.,dist);
   // How near the edge of a lawn this is, and on which side of it.
   float verge=0.,turfSide=0.;
   // Recover a crisp grass/paving boundary from the antialiased plan.
   if(base.g>base.b&&base.r>base.b&&base.g>.145&&base.r<.82){
     float offset=(texture2D(planting,vMapUv).r*255.-128.)/127.;
     float blur=clamp(dist*.0009,.009,.09);
     float blade=1.-smoothstep(-blur,blur,offset);
     float edge=1.-smoothstep(.24,.72,abs(offset));
     base=mix(base,mix(vec3(.62,.57,.48),vec3(.211,.314,.089),blade),edge*sharp);
     pavement=mix(pavement,1.-blade,sharp);
     verge=edge*sharp;
     turfSide=blade;
   }
   float lawnMask=smoothstep(.012,.078,base.g-base.r)*(1.-smoothstep(-.01,.045,base.b-base.g));
   float water=smoothstep(.03,.12,base.b-base.r)*smoothstep(-.03,.03,base.b-base.g);
   float hardMask=(1.-lawnMask)*(1.-water);
   float weather=coarse.a-.5;
   // Bluestone flags on the walks, each its own shade of blue-grey or buff,
   // with dark joints. Roads and car parks keep a finer aggregate.
   vec4 flag=texture(masonry,${onLayer('flags', 'metres')});
   float flagged=pavement*hardMask;
   base*=1.+hardMask*(.4*(flecks.r-.5)*sharp+.11*weather);
   // The plan paints every walk a pale cream. Bluestone is darker and cooler.
   base*=mix(vec3(1.),vec3(.74,.79,.86)*(1.+.24*(2.*flag.r-1.004))*(1.+(2.*flag.g-1.004)*vec3(.1,.02,-.09))*(1.-.5*flag.b),flagged);
   float blades=1.+.96*(flecks.g-.5)+.61*(patches.g-.5)+.42*(patches.a-.5)+.37*(coarse.a-.5);
   vec3 grassColor=vec3(.78,.795,.715)*blades;
   grassColor+=vec3(.24,.075,-.09)*weather;
   base*=mix(vec3(1.),grassColor,lawnMask);
${lawnSeason}   // Still water takes its colour from the sky above it.
   base=mix(base,base*(.55+.25*patches.a)+skylight*.16,water);
   // Wet paving is darker underfoot, with a broken sky reflection at
   // grazing angles. No sheen over lawns.
   float film=0.;
   // Neither rain nor snow reaches the ground under a roof.
   float under=damp>0.||snowLying>0. ? sheltered(terrainPoint) : 0.;
   if(damp>0.){
     float hard=hardMask*max(.72,pavement);
     // Suppress wet highlights under canopies.
     float exposure=damp*(1.-.96*under);
     film=exposure*hard*sharp;
     base*=1.-exposure*(.094+.215*hard);
   }
   film=max(film,water*.8);
   // Snow. It lies deep on the lawns and in patches where it is thin. Walks
   // and roads are covered while it falls and cleared within a day, to wet
   // paving with a little left behind. Still water freezes under it.
   float snowHere=0.;
   if(snowLying>0.){
     float open=1.-smoothstep(.3,.7,under+.3*(patches.b-.5));
     float drift=smoothstep(.28,.72,.6*coarse.a+.4*patches.a);
     float deep=smoothstep(drift-.14,drift+.05,snowLying*1.1)*open;
     // How far the shovels and the ploughs have got.
     float cleared=1.-smoothstep(.82,.98,snowFresh);
     // What they leave: packed patches on a walk, slush along a road.
     float left=mix(.4*smoothstep(.58,.8,.5*coarse.a+.5*patches.a),.55*smoothstep(.56,.8,patches.a),pavement);
     // The wind sweeps the ice bare in places.
     float swept=smoothstep(.42,.56,.6*texture2D(grain,metres*.0061).a+.4*coarse.a);
     // While it falls a walk is trodden, and shows through.
     snowHere=deep*(lawnMask+hardMask*mix(.82,left,cleared)+water*swept);
     float frozen=water*smoothstep(0.,.35,snowLying);
     base=mix(base,vec3(.47,.53,.58)*(.82+.3*patches.g),.85*frozen);
     // Cleared paving is wet, and darker for it.
     base*=1.-.2*cleared*hardMask*open*min(1.,snowLying*2.);
     vec3 lain=snowColour*(1.+.06*(patches.a-.5)+.05*(coarse.a-.5));
     // Packed underfoot or churned by wheels, it is greyer.
     lain*=mix(1.,mix(.72,.88,pavement),hardMask);
     // What was shovelled off a walk is heaped along its edge.
     lain*=1.+.05*verge*turfSide*cleared;
     base=mix(base,lain,snowHere);
     film*=(1.-snowHere)*(1.-.75*frozen);
   }
   diffuseColor.rgb=base;
  `,
      ).replace('#include <normal_fragment_maps>', `
        #include <normal_fragment_maps>
        // Flags stand a little proud of their joints, and a lawn is tufted:
        // each tuft leans its own way.
        if(relief>0.){
          vec2 slope=flagged*${depthOf('flags')}*climb(${onLayer('flags', 'metres')},${tileOf('flags')},flag.a)
            +lawnMask*sharp*.3*(vec2(flecks.b,patches.b)-.5);
          // Snow buries the joints and the tufts, and lies in soft drifts.
          slope=slope*(1.-snowHere)+snowHere*sharp*.1*(vec2(patches.a,coarse.a)-.5);
          normal=tilt(normal,-vViewPosition,metres,relief*slope,faceDirection);
        }
      `).replace('#include <opaque_fragment>', `
        float pool=poolLight(terrainPoint);
        outgoingLight+=night*pool*diffuseColor.rgb*poolColor(terrainPoint);
        // Its drifts still show at noon, when all of it is as bright as it can be.
        outgoingLight=mix(outgoingLight,snowLit(outgoingLight)*(1.+.07*(coarse.a-.5)+.04*(patches.a-.5)),snowHere);
        if(snowHere>.01&&sharp>0.){
          // New snow glints back at a low sun, a crystal here and there.
          vec3 toEye=normalize(cameraPosition-terrainPoint);
          float catches=pow(max(0.,dot(reflect(-toEye,vec3(0.,1.,0.)),sunward)),9.);
          float sunlit=smoothstep(.03,.25,dot(reflectedLight.directDiffuse,vec3(.333)));
          outgoingLight+=vec3(.9,.94,1.)*.9*snowHere*sharp*sunlit*catches*smoothstep(.86,.97,flecks.b);
        }
        float coat=0.;
        if(film>.001){
          vec3 eye=normalize(cameraPosition-terrainPoint);
          vec3 reflected=vec3(-eye.x,abs(eye.y),-eye.z);
          float rim=pow(1.-smoothstep(.01,.92,reflected.y),2.);
          float puddle=smoothstep(.35,.69,.63*patches.r+.37*coarse.a);
          float wet=film*mix(.17+.83*puddle,1.,water);
          float openSky=1.;
          for(int index=1;index<=4;index++){
            float reach=float(index*index);
            vec3 p=terrainPoint+reflected*reach;
            vec2 cell=(p.xz-tile.xy)*tile.z;
            if(all(greaterThan(cell,vec2(0.)))&&all(lessThan(cell,vec2(1.)))){
              float height=texture2D(rainField,cell).r;
              openSky*=smoothstep(-.4,.4+reach*.12,p.y+.22-height);
            }
          }
          coat=wet*(.055+.46*rim);
          vec3 glint=skylight*(.18+.82*openSky);
          float spark=pow(max(0.,dot(reflected,sunward)),110.);
          glint+=vec3(1.,.75,.5)*openSky*(1.-rainfall)*spark*.55;
          float rough=.73+.24*flecks.b+.16*patches.a;
          outgoingLight=mix(outgoingLight,glint*rough,coat*(wetPass?.57:1.));
          if(rainfall>0.){
            float scatter=sin(airTime*17.+flecks.a*34.);
            outgoingLight+=wet*rainfall*.032*max(0.,scatter)*smoothstep(.64,.82,flecks.g);
          }
        }
        #include <opaque_fragment>
        if(wetPass)gl_FragColor.a=1.-coat;
      `)
  }
  return mat
}
