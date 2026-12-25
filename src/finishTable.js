import * as T from 'three'

const width = 256

// Campus masonry, fittings and windows repeat millions of identical finishes.
// Store the exact three linear half floats and signed lamp value once. Glass has
// its own per-corner flags and stays on the geometry.
export function finishTable() {
  const byLamp = new Map()
  let data = new Uint16Array(4 * 32768),
    count = 0
  function attribute(colors, lamps) {
    let indices = new Uint16Array(lamps.length)
    let entry
    for (let i = 0, j = 0; i < lamps.length; i++, j += 3) {
      // Most walls use one paint for a long run of adjacent triangles.
      if (
        !i ||
        colors[j] !== colors[j - 3] ||
        colors[j + 1] !== colors[j - 2] ||
        colors[j + 2] !== colors[j - 1] ||
        lamps[i] !== lamps[i - 1]
      ) {
        const r = T.DataUtils.toHalfFloat(colors[j])
        const g = T.DataUtils.toHalfFloat(colors[j + 1])
        const b = T.DataUtils.toHalfFloat(colors[j + 2])
        // Three unsigned 16-bit patterns fit exactly in a JS number.
        const key = r * 4294967296 + g * 65536 + b
        const light = lamps[i]
        let shades = byLamp.get(light)
        if (!shades) byLamp.set(light, (shades = new Map()))
        entry = shades.get(key)
        if (entry === undefined) {
          entry = count++
          shades.set(key, entry)
          const k = 4 * entry
          if (k === data.length) {
            const grown = new Uint16Array(2 * data.length)
            grown.set(data)
            data = grown
          }
          data[k] = r
          data[k + 1] = g
          data[k + 2] = b
          data[k + 3] = light
        }
        // WebGL reads this as a float attribute. Only widen a district
        // that actually references an entry past the 16-bit limit.
        if (entry > 65535 && indices.BYTES_PER_ELEMENT === 2) indices = new Float32Array(indices)
      }
      indices[i] = entry
    }
    return new T.BufferAttribute(indices, 1)
  }
  function texture() {
    const height = Math.max(1, Math.ceil(count / width))
    const map = new T.DataTexture(
      data.slice(0, 4 * width * height),
      width,
      height,
      T.RGBAFormat,
      T.HalfFloatType,
    )
    map.needsUpdate = true
    return map
  }
  return { attribute, texture }
}

export function finishShader(shader, map) {
  shader.uniforms.finishes = map
  shader.vertexShader =
    'attribute float finish; uniform highp sampler2D finishes; varying float glow;\n' +
    shader.vertexShader.replace(
      '#include <color_vertex>',
      `int id = int(finish);
       vec4 tint = texelFetch(finishes, ivec2(id % ${width}, id / ${width}), 0);
       vColor = vec4(tint.rgb, 1.);
       glow = tint.a;`,
    )
}
