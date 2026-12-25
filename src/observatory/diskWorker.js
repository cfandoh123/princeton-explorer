import { paintDisk } from './surface.js'

const textures = new Map()
self.onmessage = ({ data }) => {
  const { frame, size, id, map } = data
  if (map) textures.set(frame.name, map)
  const pixels = paintDisk(frame, size, textures.get(frame.name))
  self.postMessage({ pixels, size, id }, [pixels.buffer])
}
