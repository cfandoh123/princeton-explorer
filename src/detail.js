import { poolShader } from './lighting'
import * as T from 'three'
import { grain } from './grain'
import { receiveBikeShadow } from './bikeShadow'
import { air } from './weather'
import { frame } from './place'
import { depthOf, laidPars, laidUniforms, onLayer, tileOf } from './masonry'
import { lawnSeason, season, seasonPars } from './season'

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

// The painted plan gives each square metre its colour. The shader recovers
// what the colour means: lawn is green, paving is warm, a road is neutral
// grey and water is blue. It then adds grain, a crisp lawn edge, rain and
// lamp light.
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
    s.vertexShader = 'varying vec3 terrainPoint;\n' + s.vertexShader.replace(
      '#include <begin_vertex>', '#include <begin_vertex>\nterrainPoint=position;')
    s.fragmentShader = poolShader + laidPars + seasonPars +
      'uniform bool wetPass; uniform sampler2D rainField; uniform vec3 tile,skylight,sunward; uniform float damp,airTime,rainfall;\n' +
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
   // Recover a crisp grass/paving boundary from the antialiased plan.
   if(base.g>base.b&&base.r>base.b&&base.g>.145&&base.r<.82){
     float offset=(texture2D(planting,vMapUv).r*255.-128.)/127.;
     float blur=clamp(dist*.0009,.009,.09);
     float blade=1.-smoothstep(-blur,blur,offset);
     float edge=1.-smoothstep(.24,.72,abs(offset));
     base=mix(base,mix(vec3(.62,.57,.48),vec3(.211,.314,.089),blade),edge*sharp);
     pavement=mix(pavement,1.-blade,sharp);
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
   if(damp>0.){
     float hard=hardMask*max(.72,pavement);
     // Suppress wet highlights under canopies. Blend four nearest texels
     // explicitly so phones do not require linearly filtered float data.
     float exposure=damp;
     vec2 cell=(terrainPoint.xz-tile.xy)*tile.z;
     float edge=max(abs(cell.x-.5),abs(cell.y-.5));
     if(edge<.48){
       vec2 ij=cell/tile.z-.5;
       vec2 o=(floor(ij)+.5)*tile.z;
       vec2 jump=vec2(tile.z,0.);
       vec4 heights=vec4(texture2D(rainField,o).r,texture2D(rainField,o+jump.xy).r,
                         texture2D(rainField,o+jump.yx).r,texture2D(rainField,o+jump.xx).r);
       vec4 covered=smoothstep(.75,1.35,heights-terrainPoint.y);
       vec2 w=fract(ij);
       vec2 pair=mix(covered.xz,covered.yw,w.x);
       exposure*=1.-.96*mix(pair.x,pair.y,w.y)*(1.-smoothstep(.34,.48,edge));
     }
     film=exposure*hard*sharp;
     base*=1.-exposure*(.094+.215*hard);
   }
   film=max(film,water*.8);
   diffuseColor.rgb=base;
  `,
      ).replace('#include <normal_fragment_maps>', `
        #include <normal_fragment_maps>
        // Flags stand a little proud of their joints, and a lawn is tufted:
        // each tuft leans its own way.
        if(relief>0.){
          vec2 slope=flagged*${depthOf('flags')}*climb(${onLayer('flags', 'metres')},${tileOf('flags')},flag.a)
            +lawnMask*sharp*.3*(vec2(flecks.b,patches.b)-.5);
          normal=tilt(normal,-vViewPosition,metres,relief*slope,faceDirection);
        }
      `).replace('#include <opaque_fragment>', `
        float pool=poolLight(terrainPoint);
        outgoingLight+=night*pool*diffuseColor.rgb*poolColor(terrainPoint);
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
