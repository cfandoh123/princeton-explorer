import * as T from 'three'

// The brightest parts of the picture spill a soft light over what is around
// them, as they do in an eye or a camera: a lit window at night, pale stone
// in full sun. The picture is halved again and again, each smaller copy a
// little more blurred, and the copies are then added back from the smallest
// up. The lighter graphics levels use fewer copies, and phones none.
export const glowSteps = { balanced: 4, high: 5, maximum: 6 }

// The size of each copy, from half the picture down. A copy is never
// smaller than a few dots, however small the window.
export function glowSizes(width, height, steps) {
  const sizes = []
  for (let i = 0; i < steps; i++) {
    width = Math.max(2, Math.ceil(width / 2))
    height = Math.max(2, Math.ceil(height / 2))
    sizes.push([width, height])
  }
  return sizes
}

// What counts as bright depends on the hour. By day only pale stone in full
// sun and white cloud qualify. After dark a lit window is the brightest
// thing in view, though far dimmer than daylight. Returns the brightness
// where the glow starts and where it is complete; `night` runs from 0 to 1.
export function glowRange(night) {
  const t = Math.min(1, Math.max(0, night))
  return [0.6 - 0.5 * t, 1.05 - 0.6 * t]
}

// How strongly the bright parts glow: gently by day, more among the lamps
// and lit windows of the night.
export const glowStrength = (night) => 0.3 + 0.5 * Math.min(1, Math.max(0, night))

const vertex = 'varying vec2 at;void main(){at=uv;gl_Position=vec4(position.xy,0.,1.);}'
const pass = (fragmentShader, uniforms) =>
  new T.ShaderMaterial({ uniforms, vertexShader: vertex, fragmentShader, depthTest: false, depthWrite: false })

export function glow(renderer) {
  const camera = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1)
  const quad = new T.Mesh(new T.PlaneGeometry(2, 2))
  quad.frustumCulled = false
  // Only the brightest parts take part. `texel` is one dot of the picture
  // being read, and `range` is where the glow starts and is complete.
  const bright = pass(`
    uniform sampler2D map;uniform vec2 texel,range;varying vec2 at;
    void main(){
      vec3 c=.25*(texture2D(map,at+texel*vec2(-.5,-.5)).rgb+texture2D(map,at+texel*vec2(.5,-.5)).rgb
        +texture2D(map,at+texel*vec2(-.5,.5)).rgb+texture2D(map,at+texel*vec2(.5,.5)).rgb);
      gl_FragColor=vec4(c*smoothstep(range.x,range.y,max(c.r,max(c.g,c.b))),1.);
    }`, { map: { value: null }, texel: { value: new T.Vector2() }, range: { value: new T.Vector2() } })
  const smaller = pass(`
    uniform sampler2D map;uniform vec2 texel;varying vec2 at;
    void main(){
      vec3 c=4.*texture2D(map,at).rgb+texture2D(map,at-texel).rgb+texture2D(map,at+texel).rgb
        +texture2D(map,at+vec2(texel.x,-texel.y)).rgb+texture2D(map,at+vec2(-texel.x,texel.y)).rgb;
      gl_FragColor=vec4(c/8.,1.);
    }`, { map: { value: null }, texel: { value: new T.Vector2() } })
  // Spread a small copy over the next larger one and add that one in.
  const larger = pass(`
    uniform sampler2D map,sharper;uniform vec2 texel;varying vec2 at;
    void main(){
      vec3 c=texture2D(map,at+texel*vec2(-1.,0.)).rgb+texture2D(map,at+texel*vec2(1.,0.)).rgb
        +texture2D(map,at+texel*vec2(0.,-1.)).rgb+texture2D(map,at+texel*vec2(0.,1.)).rgb
        +2.*(texture2D(map,at+texel*vec2(-.5,-.5)).rgb+texture2D(map,at+texel*vec2(.5,-.5)).rgb
        +texture2D(map,at+texel*vec2(-.5,.5)).rgb+texture2D(map,at+texel*vec2(.5,.5)).rgb);
      gl_FragColor=vec4(texture2D(sharper,at).rgb+c/12.,1.);
    }`, { map: { value: null }, sharper: { value: null }, texel: { value: new T.Vector2() } })
  // Faint light needs finer steps than the screen's own 256. Where the
  // graphics card cannot draw into such a picture, the screen's steps do.
  const fine = renderer.extensions.has('EXT_color_buffer_float') ||
    renderer.extensions.has('EXT_color_buffer_half_float')
  let down = [], up = [], key = ''
  function clear() {
    for (const target of [...down, ...up]) target.dispose()
    down = []
    up = []
    key = ''
  }
  function make([width, height]) {
    return new T.WebGLRenderTarget(width, height, {
      type: fine ? T.HalfFloatType : T.UnsignedByteType,
      colorSpace: fine ? T.NoColorSpace : T.SRGBColorSpace,
      depthBuffer: false,
    })
  }
  function draw(material, target) {
    quad.material = material
    renderer.setRenderTarget(target)
    renderer.render(quad, camera)
  }
  // Returns the glow of `picture`, to be added to it, or null for no glow.
  function render(picture, width, height, steps, night = 0) {
    if (!steps) return clear(), null
    const sizes = glowSizes(width, height, steps)
    if (key !== sizes.join()) {
      clear()
      key = sizes.join()
      down = sizes.map(make)
      up = sizes.slice(0, -1).map(make)
    }
    const previous = renderer.getRenderTarget()
    try {
      bright.uniforms.map.value = picture
      bright.uniforms.texel.value.set(1 / width, 1 / height)
      bright.uniforms.range.value.fromArray(glowRange(night))
      draw(bright, down[0])
      for (let i = 1; i < steps; i++) {
        smaller.uniforms.map.value = down[i - 1].texture
        smaller.uniforms.texel.value.set(1 / down[i - 1].width, 1 / down[i - 1].height)
        draw(smaller, down[i])
      }
      let last = down[steps - 1]
      for (let i = steps - 2; i >= 0; i--) {
        larger.uniforms.map.value = last.texture
        larger.uniforms.sharper.value = down[i].texture
        larger.uniforms.texel.value.set(1 / last.width, 1 / last.height)
        draw(larger, up[i])
        last = up[i]
      }
      return last.texture
    } finally {
      renderer.setRenderTarget(previous)
    }
  }
  render.materials = [bright, smaller, larger]
  render.dispose = clear
  return render
}
