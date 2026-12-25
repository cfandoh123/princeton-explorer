import * as T from 'three'
import { laid, layerCount, masonryPixels } from './masonryPixels.js'

// Set `size` before the first wall is drawn. Phones take the smaller
// pictures, and the lighter graphics levels leave out the relief. `made` is
// the size of the pictures once they exist.
export const surfaces = { size: 1024, made: 0, relief: { value: 1 } }

// One picture per kind of laid stone, brick, slate and paving, stacked.
// The graphics card keeps them sharp along a wall or a walk seen at a low
// angle, where a pattern worked out for each dot has to fade to a flat colour.
let cache
export function masonry() {
  if (cache) return cache
  const size = (surfaces.made = surfaces.size)
  cache = new T.DataArrayTexture(masonryPixels(size), size, size, layerCount)
  cache.format = T.RGBAFormat
  cache.type = T.UnsignedByteType
  cache.wrapS = cache.wrapT = T.RepeatWrapping
  cache.generateMipmaps = true
  cache.minFilter = T.LinearMipmapLinearFilter
  cache.magFilter = T.LinearFilter
  cache.anisotropy = size > 512 ? 8 : 4
  cache.needsUpdate = true
  return cache
}

// Where on a layer a point in metres falls, as shader text.
export const onLayer = (name, at) =>
  `vec3(${at}/vec2(${laid[name].width},${laid[name].height}),${laid[name].layer}.)`
export const depthOf = (name) => laid[name].depth.toFixed(4)

export const laidPars = `
uniform highp sampler2DArray masonry;
uniform float relief;
// Turn a surface to follow a height in metres, judged from how that height
// changes from one dot on screen to the next. p and n are as the eye sees them.
vec3 emboss(vec3 n,vec3 p,float h,float facing){
  vec3 sx=dFdx(p),sy=dFdy(p);
  vec3 r1=cross(sy,n),r2=cross(n,sx);
  float det=dot(sx,r1)*facing;
  vec3 grad=sign(det)*(dFdx(h)*r1+dFdy(h)*r2);
  // Seen edge-on, a small step would otherwise turn the surface right over.
  grad*=min(1.,1.3*abs(det)/max(length(grad),1e-12));
  return normalize(abs(det)*n-grad);
}
`

export function laidUniforms(shader) {
  shader.uniforms.masonry = { value: masonry() }
  shader.uniforms.relief = surfaces.relief
}
