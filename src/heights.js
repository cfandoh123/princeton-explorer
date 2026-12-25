import { place, survey } from './place.js'
import { unpackHeights } from './heightPacking.js'

export { packHeights, unpackHeights } from './heightPacking.js'

export async function loadHeights(version = '') {
  const bytes = survey.width * survey.height * 2
  if (import.meta.env.PROD && typeof DecompressionStream !== 'undefined') {
    try {
      const res = await fetch(place.data + 'heights.packed' + version)
      if (res.ok) {
        const buf = await new Response(
          res.body.pipeThrough(new DecompressionStream('gzip')),
        ).arrayBuffer()
        if (buf.byteLength === bytes) return unpackHeights(new Uint8Array(buf), survey.width)
      }
    } catch {
      /* Older browsers can read the original survey. */
    }
  }
  const response = await fetch(place.data + 'relief.bin' + version)
  const buffer = await response.arrayBuffer()
  if (!response.ok || buffer.byteLength !== bytes) throw Error('Incomplete terrain survey')
  return new Int16Array(buffer)
}
