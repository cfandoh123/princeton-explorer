// An east-west difference fits in one byte on most of campus. Keep both
// bytes in separate planes so gzip compresses the high bytes cheaply.
export function packHeights(samples) {
  const n = samples.length,
    bytes = new Uint8Array(2 * n)
  for (let i = 0; i < n; i++) {
    const diff = samples[i] - (i ? samples[i - 1] : 0)
    bytes[i] = diff
    bytes[i + n] = diff >> 8
  }
  return bytes
}
export function unpackHeights(bytes) {
  const n = bytes.length / 2,
    out = new Int16Array(n)
  let y = 0
  for (let i = 0; i < n; i++) {
    y = (y + (bytes[i] | (bytes[i + n] << 8))) & 65535
    out[i] = y
  }
  return out
}
