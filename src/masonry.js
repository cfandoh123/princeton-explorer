import * as T from 'three'
import { laid, layerCount, masonryPixels } from './masonryPixels.js'
import { growth, ivyPixels } from './ivyPixels.js'

// The stone, brick, slate and paving, and after them the ivy.
const layers = { ...laid, ...growth }

// Set `size` before the first wall is drawn. Phones take the smaller
// pictures, and the lighter graphics levels leave out the relief. `made` is
// the size of the pictures once they exist.
export const surfaces = { size: 1024, made: 0, relief: { value: 1 } }

// One picture per kind of laid stone, brick, slate and paving, and one of
// ivy, stacked.
// The graphics card keeps them sharp along a wall or a walk seen at a low
// angle, where a pattern worked out for each dot has to fade to a flat colour.
let cache
export function masonry() {
  if (cache) return cache
  const size = (surfaces.made = surfaces.size)
  const grown = Object.keys(growth).length, pixels = masonryPixels(size, grown)
  const from = growth.ivy.layer * size * size * 4
  ivyPixels(size, pixels.subarray(from, from + size * size * 4))
  cache = new T.DataArrayTexture(pixels, size, size, layerCount + grown)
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

// Where on a layer a point in metres falls, as shader text, and the size in
// metres of one repeat of that layer.
export const onLayer = (name, at) =>
  `vec3(${at}/vec2(${layers[name].width},${layers[name].height}),${layers[name].layer}.)`
export const tileOf = (name) => `vec2(${layers[name].width},${layers[name].height})`
export const depthOf = (name) => layers[name].depth.toFixed(4)

export const laidPars = `
uniform highp sampler2DArray masonry;
uniform float relief;
// How fast a layer's height climbs along and up it at a point, for each
// metre: read from the picture one pixel further on each way, so it is as
// smooth as the picture is. \`here\` is the height already read at the point.
vec2 climb(vec3 where,vec2 tile,float here){
  vec2 e=1./vec2(textureSize(masonry,0).xy);
  return vec2(texture(masonry,where+vec3(e.x,0.,0.)).a-here,
              texture(masonry,where+vec3(0.,e.y,0.)).a-here)/(e*tile);
}
// Turn a surface to follow a slope. \`at\` is where the point lies on the
// surface in metres and \`slope\` how fast its height climbs each way.
// p and n are as the eye sees them.
vec3 tilt(vec3 n,vec3 p,vec2 at,vec2 slope,float facing){
  vec3 q0=dFdx(p),q1=dFdy(p);
  vec2 s0=dFdx(at),s1=dFdy(at);
  vec3 a=cross(q1,n),b=cross(n,q0);
  vec3 along=a*s0.x+b*s1.x,up=a*s0.y+b*s1.y;
  float longest=max(dot(along,along),dot(up,up));
  if(longest==0.)return n;
  return normalize(n-facing*inversesqrt(longest)*(along*slope.x+up*slope.y));
}
`

export function laidUniforms(shader) {
  shader.uniforms.masonry = { value: masonry() }
  shader.uniforms.relief = surfaces.relief
}
