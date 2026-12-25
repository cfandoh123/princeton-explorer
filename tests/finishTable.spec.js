import { expect, test } from '@playwright/test'
import { DataUtils } from 'three'
import { finishShader, finishTable } from '../src/finishTable.js'

test('the WebGL finish lookup preserves colour and signed light across texture rows', async ({
  page,
}) => {
  const table = finishTable()
  const count = 257,
    colors = new Float32Array(3 * count),
    lamps = new Uint16Array(count)
  for (let i = 0; i < 255; i++) colors[i * 3 + 2] = i / 256
  colors.set([1, 0, 0, 0, 1, 0], 3 * 255)
  lamps.set([DataUtils.toHalfFloat(-1.25), DataUtils.toHalfFloat(2.4)], 255)
  const ids = table.attribute(colors, lamps).array.slice(255)
  const map = table.texture()
  const shader = {
    uniforms: {},
    vertexShader: `
    out vec4 vColor;
    void main(){
      #include <color_vertex>
      gl_Position=vec4(float(gl_VertexID)-.5,0.,0.,1.);
      gl_PointSize=1.;
    }`,
  }
  finishShader(shader, { value: map })
  const actual = await page.evaluate(
    ({ source, image, ids }) => {
      const canvas = document.createElement('canvas')
      canvas.width = 2
      canvas.height = 1
      const gl = canvas.getContext('webgl2', { antialias: false })
      const program = gl.createProgram()
      function attach(type, code) {
        const stage = gl.createShader(type)
        gl.shaderSource(stage, '#version 300 es\n' + code)
        gl.compileShader(stage)
        if (!gl.getShaderParameter(stage, gl.COMPILE_STATUS))
          throw Error(gl.getShaderInfoLog(stage))
        gl.attachShader(program, stage)
      }
      attach(gl.VERTEX_SHADER, '#define attribute in\n#define varying out\n' + source)
      attach(
        gl.FRAGMENT_SHADER,
        `
      precision highp float;
      in vec4 vColor;
      in float glow;
      out vec4 pixel;
      void main(){
        float expected = mix(-1.25, 2.4, vColor.g);
        // One half-float step at the brighter of the two values.
        pixel = vec4(vColor.rg, abs(glow - expected) < .002 ? 1. : 0., 1.);
      }`,
      )
      gl.linkProgram(program)
      if (!gl.getProgramParameter(program, gl.LINK_STATUS))
        throw Error(gl.getProgramInfoLog(program))
      gl.useProgram(program)
      gl.bindTexture(gl.TEXTURE_2D, gl.createTexture())
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST)
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.RGBA16F,
        image.width,
        image.height,
        0,
        gl.RGBA,
        gl.HALF_FLOAT,
        image.data,
      )
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
      gl.bufferData(gl.ARRAY_BUFFER, ids, gl.STATIC_DRAW)
      const location = gl.getAttribLocation(program, 'finish')
      gl.enableVertexAttribArray(location)
      gl.vertexAttribPointer(location, 1, gl.UNSIGNED_SHORT, false, 0, 0)
      gl.drawArrays(gl.POINTS, 0, 2)
      const out = new Uint8Array(8)
      gl.readPixels(0, 0, 2, 1, gl.RGBA, gl.UNSIGNED_BYTE, out)
      return Array.from(out)
    },
    { source: shader.vertexShader, image: shader.uniforms.finishes.value.image, ids },
  )
  expect(actual).toEqual([255, 0, 255, 255, 0, 255, 255, 255])
})
