import * as T from 'three'
import { grainPixels, grainSize } from './grainPixels.js'

// Four tileable material channels, generated once. All scales are in metres.
// R exposed aggregate, G individual grass blades, B dust, A low-frequency wear.
let cache
export function grain(schedule) {
  if (cache) return cache
  // All four shaders can bind this same object as they compile. The
  // startup barrier waits for its pixel data before the first draw.
  cache = new T.DataTexture(schedule ? null : grainPixels(), grainSize, grainSize, T.RGBAFormat)
  cache.wrapS = cache.wrapT = T.RepeatWrapping
  cache.generateMipmaps = true
  cache.minFilter = T.LinearMipmapLinearFilter
  cache.magFilter = T.LinearFilter
  cache.anisotropy = 4
  if (schedule) schedule(cache, grainPixels)
  else cache.needsUpdate = true
  return cache
}

export const joints = `
float grout(vec2 p,float width){
 vec2 q=abs(fract(p+.5)-.5),dx=max(fwidth(p),vec2(.0001));
 vec2 result=(1.-smoothstep(vec2(0.),dx+width,q))*min(vec2(1.),vec2(width)/dx);
 return max(result.x,result.y);
}
`
