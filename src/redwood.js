// One needle spray shared by the conifers. Leave negative
// space at the outer twigs rather than cutting off full leafy clumps at
// the sides of a plane. The trunk and foliage use the same branch axes.
export function needles(ctx, rand) {
  const shades = [
    '#314537',
    '#455b46',
    '#52624a',
    '#6d7758',
    '#687e60',
    '#7f8b69',
    '#98a47e',
    '#adb287',
  ]
  ctx.lineCap = 'round'
  function stroke(x, y, u, v, w, color) {
    ctx.strokeStyle = color
    ctx.lineWidth = w
    ctx.beginPath()
    ctx.moveTo(x, y)
    ctx.lineTo(u, v)
    ctx.stroke()
  }
  const center = (t) => 256 + 6 * Math.sin(t * 7) - 4 * Math.cos(t * 13)
  let last = [center(0), 511]
  for (let j = 0; j <= 24; j++) {
    const t = j / 24,
      x = center(t),
      y = 493 - 436 * t
    stroke(...last, x, y, 1.7 + 6 * (1 - t), '#685445')
    last = [x, y]
    for (const side of [-1, 1]) {
      const length = (184 - 143 * t ** 2.2) * (0.64 + 0.44 * rand())
      const dx = side * length,
        dy = -length * (0.22 + 0.66 * rand())
      stroke(x, y, x + dx, y + dy, 1.8, '#5d5940')
      const twigs = 8 + Math.ceil(length / 12)
      for (let n = 0; n < twigs; n++) {
        const f = (n + 0.9 * rand()) / twigs
        const u = x + f * dx,
          v = y + f * dy
        const angle = side * (0.004 + rand() * 0.896 + (n % 2) * 1.39)
        const s = (14 + rand() * 49) * (1 - 0.61 * f) * Math.min(1, (v - 19) / 61)
        const a = s * Math.sin(angle),
          b = -s * Math.cos(angle)
        const tone = Math.min(6, Math.max(1, Math.floor(0.47 + f * 2 + t * 1.72 + 3 * rand())))
        stroke(u, v, u + a, v + b, 1.61, shades[tone - 1])
        for (let k = 0; k < 22; k++) {
          const p = rand(),
            r = angle + (k % 2 ? -1 : 1) * (0.49 + rand() * 0.96)
          const U = u + p * a,
            V = v + p * b
          const l = (3.9 + rand() * 11) * (1 - 0.33 * p)
          stroke(
            U,
            V,
            U + l * Math.sin(r),
            V - l * Math.cos(r),
            1.18 + rand() * 1.53,
            shades[tone + Math.floor(rand() * 3) - 1],
          )
        }
      }
    }
  }
  return ctx.canvas
}

// Stagger both azimuth and height to avoid repeated horizontal rings.
export function redwoodLimb(i) {
  const f = i / 73
  const phase = Math.sin(i * 45.37 + 0.332),
    lean = Math.cos(i * 31.791 - 0.24)
  const y = 0.289 + 0.674 * f + (0.008 + 0.003 * lean) * phase
  const angle = i * 2.4 + 0.312 * phase
  const length = (0.024 + 0.173 * (1 - f) ** 0.836) * (1 + 0.186 * lean + 0.088 * phase)
  const rise = f * 0.41 - 0.196 + (i % 7 === 2 ? -0.14 : 0.128 * phase)
  const tx = Math.sin(angle),
    tz = Math.cos(angle)
  return {
    x: tx * length,
    z: tz * length,
    y,
    lift: rise * length,
    width: length * (0.654 + 0.104 * phase),
    f,
    tx,
    tz,
    lean,
  }
}
