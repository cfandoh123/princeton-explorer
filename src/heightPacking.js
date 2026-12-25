// The ground is close to a tilted plane over any one metre, so a sample is
// guessed from its west, north and north-west neighbours and only the miss is
// kept. Misses are small and fall either side of zero, so they are folded to
// 0, 1, 2… (0, -1, 1, -2…) and their two bytes go in separate planes, where
// gzip packs the nearly empty high plane to almost nothing. Nothing is lost:
// unpacking returns every sample exactly.
export function packHeights(samples, width = samples.length) {
  const n = samples.length,
    bytes = new Uint8Array(2 * n)
  for (let i = 0, x = 0; i < n; i++, x = x + 1 === width ? 0 : x + 1) {
    const miss = ((samples[i] - guess(samples, i, x, width)) << 16) >> 16
    const folded = ((miss << 1) ^ (miss >> 15)) & 65535
    bytes[i] = folded
    bytes[i + n] = folded >> 8
  }
  return bytes
}
export function unpackHeights(bytes, width = bytes.length / 2) {
  const n = bytes.length / 2,
    out = new Int16Array(n)
  for (let i = 0, x = 0; i < n; i++, x = x + 1 === width ? 0 : x + 1) {
    const folded = bytes[i] | (bytes[i + n] << 8)
    // Storing into sixteen bits wraps the sum the same way packing did.
    out[i] = guess(out, i, x, width) + ((folded >>> 1) ^ -(folded & 1))
  }
  return out
}
function guess(samples, i, x, width) {
  if (i < width) return x ? samples[i - 1] : 0
  if (!x) return samples[i - width]
  return samples[i - 1] + samples[i - width] - samples[i - width - 1]
}
