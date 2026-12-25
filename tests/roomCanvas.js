import { vi } from 'vitest'
export function stubRoomCanvas() {
  const context = {
    bezierCurveTo() {},
    createImageData: (w, h) => ({ data: new Uint8ClampedArray(4 * w * h) }),
    putImageData() {},
    drawImage() {},
    clearRect() {},
    createLinearGradient: () => ({ addColorStop() {} }),
    createRadialGradient: () => ({ addColorStop() {} }),
    save() {},
    restore() {},
    beginPath() {},
    arc() {},
    ellipse() {},
    stroke() {},
    lineTo() {},
    moveTo() {},
    fill() {},
    createPattern() {},
    fillRect() {},
    strokeRect() {},
    closePath() {},
    fillText() {},
    scale() {},
    translate() {},
    rotate() {},
  }
  vi.stubGlobal('document', {
    createElement() {
      const ctx = Object.create(context)
      ctx.canvas = { getContext: () => ctx }
      return ctx.canvas
    },
  })
}
