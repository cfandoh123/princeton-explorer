// Pure rasterization for the ground textures.

// Integrate subpixel coverage across the dominant axis, then project onto
// the edge normal. One metre either side of the edge maps to 128 +/- 127.
export function edgeDistances(mask,w, narrow = false, stride = 4) {
  const pixels = new Uint8Array(mask.length/stride).fill(255)
  const row = stride*w
  for (let i=2*row+3*stride-1; i<mask.length-2*row-2*stride; i+=stride) {
    const dx = 2*(mask[i+stride]-mask[i-stride])+mask[i+2*stride]-mask[i-2*stride]
    const dz = 2*(mask[i+row]-mask[i-row])+mask[i+2*row]-mask[i-2*row]
    const k = stride === 1 ? i : i>>2
    if (!dx && !dz) {
      pixels[k] = mask[i]>127 ? 1 : 255
      continue
    }
    const step = Math.abs(dx)>Math.abs(dz) ? stride : row
    // A narrow planting strip can have another boundary within a metre.
    // Use a shorter stencil and interpolate coverage at its tip.
    if (narrow) {
      const side = step === row ? stride : row
      const sum = j => mask[j-step]+mask[j]+mask[j+step]
      const a = sum(i-side), b = sum(i+side)
      const local = (a+2*sum(i)+b)/4
      const d = (1.5-local/255)*.5/Math.hypot(1,(b-a)/510)
      pixels[k] = Math.round(128+127*d)
      continue
    }
    // A single pixel difference saturates on diagonals. Integrate three
    // parallel scan lines to get the slope independently of pixel phase.
    const along = step === row ? stride : row
    const span = j => mask[j-2*step]+mask[j-step]+mask[j]+mask[j+step]+mask[j+2*step]
    const middle = span(i), a = span(i-along), b = span(i+along)
    const slope = (b-a)/510
    const coverage = Math.abs(a+b-2*middle)<120 ? (a+b+2*middle)/4 : middle
    const metres = (2.5-coverage/255)*.5/Math.hypot(1,slope)
    // Near tight bends a five-sample span can cross both edges. Coverage
    // at the center still determines which side of the curb this point is on.
    const distance = Math.round(127*Math.max(-1,Math.min(1,metres)))
    pixels[k] = 128+(mask[i]>127 ? Math.min(distance,-1) : Math.max(distance,1))
  }
  return pixels
}
