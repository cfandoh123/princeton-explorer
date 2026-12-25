import * as T from 'three'
import { expect, test, vi } from 'vitest'
import { marketViews } from '../scripts/market-views.mjs'
import { roomReference } from '../scripts/room-reference.mjs'

test('render references retain world positions, tints and bottom-up wood pixels', () => {
  const scene = new T.Scene()
  const shell = new T.Group()
  scene.add(shell)
  shell.position.x = 4
  const map = new T.DataTexture(new Uint8Array([255, 0, 0, 255, 0, 255, 0, 255]), 1, 2)
  map.repeat.y = 3
  map.updateMatrix()
  const wood = new T.MeshBasicMaterial({ map, color: new T.Color(0.8, 0.7, 0.6) })
  const parts = new T.InstancedMesh(new T.PlaneGeometry(), wood, 2)
  parts.setMatrixAt(0, new T.Matrix4().makeTranslation(2, 1, 3))
  parts.setMatrixAt(1, new T.Matrix4().makeTranslation(3, 0, 2))
  shell.add(parts)
  const hidden = new T.Group()
  hidden.visible = false
  hidden.add(new T.Mesh(new T.BoxGeometry(), wood))
  scene.add(hidden)
  const mirror = new T.Mesh(
    new T.PlaneGeometry(),
    new T.ShaderMaterial({ uniforms: { sun: { value: new T.Vector3(1, 2, 3) } } }),
  )
  mirror.isReflector = true
  scene.add(mirror)
  const current = { scene, cam: new T.PerspectiveCamera() }
  current.cam.zoom = 2
  const putImageData = vi.fn()
  const context = { putImageData, createImageData: () => ({ data: new Uint8Array(8) }) }
  const skyOptions = { clear: false, climate: 'fair' }
  vi.stubGlobal('window', { qa: { rooms: { current }, clock: 0, skyOptions } })
  vi.stubGlobal('document', {
    createElement: () => ({ getContext: () => context, toDataURL: () => 'png' }),
  })
  try {
    const view = roomReference()
    expect(view.sun).toEqual([1, 2, 3])
    expect(view.fov).toBeCloseTo(26.25, 1)
    expect(view.meshes).toHaveLength(1)
    const [mesh] = view.meshes
    expect(mesh.transparent).toBe(false)
    wood.transparent = true
    wood.opacity = 0.35
    expect(roomReference().meshes[0]).toMatchObject({ transparent: true, opacity: 0.35 })
    wood.transparent = false
    wood.alphaTest = 0.5
    expect(roomReference().meshes[0]).toMatchObject({ transparent: false, opacity: 0.35 })
    expect(mesh.matrices.slice(12, 15)).toEqual([6, 1, 3])
    expect(mesh.matrices.slice(28, 31)).toEqual([7, 0, 2])
    expect(mesh.colors).toEqual([0.8, 0.7, 0.6, 0.8, 0.7, 0.6])
    expect(mesh.normal).toEqual(Array.from(parts.geometry.attributes.normal.array))
    expect(Math.max(...mesh.uv)).toBe(3)
    expect(Math.max(...parts.geometry.attributes.uv.array)).toBe(1)
    expect([...putImageData.mock.calls[0][0].data]).toEqual([0, 255, 0, 255, 255, 0, 0, 255])
    skyOptions.climate = 'marine'
    expect(roomReference).toThrow('WEATHER=fair')
  } finally {
    vi.unstubAllGlobals()
  }
})

test('the market fixture exports the requested interior and rejects a missing camera', async () => {
  let view
  const images = []
  const noop = () => {}
  const mobile = {
    page: { addStyleTag: noop, evaluate: noop, waitForSelector: noop, setViewportSize: noop },
    go: noop,
    pose: noop,
    outdoor: noop,
    mobile: true,
    shot(name) {
      view = name
    },
    exportScene() {
      images.push(view)
    },
  }
  try {
    vi.stubEnv('EXPORT_SCENE', '1')
    await marketViews(mobile)
    vi.stubEnv('EXPORT_SCENE', 'winter')
    await expect(marketViews(mobile)).rejects.toThrow('No interior camera "winter"')
    await marketViews({ ...mobile, mobile: false })
    expect(images).toEqual(['table', 'winter'])
  } finally {
    vi.unstubAllEnvs()
  }
})
