// Runs in the benchmark page. A local Cycles renderer can use the same
// camera, lamp direction and instanced geometry as the WebGL comparison.
// This function must remain self-contained for Playwright's page.evaluate.
export function roomReference() {
  const { cam, scene } = window.qa.rooms.current
  // The overcast floor shader substitutes a vertical light for direct sun.
  // A daylight comparison needs the actual direction in room coordinates.
  const { clear, climate } = window.qa.skyOptions
  if (!clear && climate !== 'fair')
    throw new Error('Use WEATHER=fair or clear for the Cycles comparison')
  // Browser-painted signs put the first scanline at the top. Three.js
  // DataTexture starts at the bottom unless the upload flips the rows.
  function png(map) {
    if (!map?.image) return
    const image = map.image
    if (image.toDataURL && map.flipY) return image.toDataURL()
    const { width, height, data } = image
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')
    if (map.isDataTexture) {
      const stride = width * 4
      if (data.BYTES_PER_ELEMENT !== 1 || data.length !== stride * height)
        throw new Error('Reference export expects RGBA bytes')
      const pixels = ctx.createImageData(width, height)
      for (let y = 0; y < height; y++) {
        const start = (map.flipY ? y : height - 1 - y) * stride
        pixels.data.set(data.subarray(start, start + stride), y * stride)
      }
      ctx.putImageData(pixels, 0, 0)
    } else {
      if (!map.flipY) ctx.setTransform(1, 0, 0, -1, 0, height)
      ctx.drawImage(image, 0, 0)
    }
    return canvas.toDataURL()
  }
  const meshes = []
  scene.updateMatrixWorld()
  scene.traverse((obj) => {
    if (!obj.isMesh || obj.isReflector || (obj.isInstancedMesh && !obj.count)) return
    // The matte floor stands in for the reflection pass. Skip hidden
    // order props and the RGBA contact decals. Cycles casts its own shadows.
    if (obj.name !== 'Red Door · matte floor') {
      for (let part = obj; part; part = part.parent) if (!part.visible) return
    }
    const g = obj.geometry,
      m = obj.material
    if (g.attributes.color?.itemSize === 4 && m.transparent) return
    const { start, count } = g.drawRange
    const index = g.index?.array ?? Array.from({ length: g.attributes.position.count }, (_, i) => i)
    const matrices = [],
      colors = []
    if (obj.isInstancedMesh) {
      const matrix = obj.matrixWorld.clone(),
        tint = m.color.clone()
      for (let i = 0; i < obj.count; i++) {
        obj.getMatrixAt(i, matrix)
        matrix.premultiply(obj.matrixWorld).toArray(matrices, i * 16)
        if (obj.instanceColor) {
          obj.getColorAt(i, tint)
          tint.multiply(m.color).toArray(colors, i * 3)
        } else m.color.toArray(colors, i * 3)
      }
    } else {
      obj.matrixWorld.toArray(matrices)
      m.color.toArray(colors)
    }
    const uv = g.attributes.uv?.clone()
    if (uv && m.map) uv.applyMatrix3(m.map.matrix)
    meshes.push({
      name: obj.name,
      position: Array.from(g.attributes.position.array),
      normal:
        !m.flatShading && g.attributes.normal ? Array.from(g.attributes.normal.array) : undefined,
      uv: Array.from(uv?.array ?? new Float32Array(g.attributes.position.count * 2)),
      index: Array.from(index.slice(start, start + count)),
      matrices,
      colors,
      vertexColors:
        m.vertexColors && g.attributes.color ? Array.from(g.attributes.color.array) : undefined,
      colorSpace: m.map?.colorSpace,
      transparent: m.transparent,
      opacity: m.transparent || m.alphaTest ? m.opacity : 1,
      alphaTest: m.alphaTest,
      map: png(m.map),
    })
  })
  const floor = scene.children.find((o) => o.isReflector)
  const sun = floor?.material.uniforms.sun?.value
  return {
    camera: cam.matrixWorld.toArray(),
    fov: cam.getEffectiveFOV(),
    aspect: cam.aspect,
    time: new Date(window.qa.clock).toISOString(),
    sun: sun?.toArray(),
    meshes,
  }
}
