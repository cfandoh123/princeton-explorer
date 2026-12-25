import { roomPath } from '../../rooms/entry.js'
import { roomSite } from '../../src/together/availability.js'
import { protocol, validID } from '../../src/together/protocol.js'

// Only public site worlds are accessible from Pages. Keep practice separate.
export async function onRequestGet({ request, env }) {
  const url = new URL(request.url)
  const rooms = env.SITE_ROOMS
  if (!roomSite(url.origin) || !rooms || url.search) return new Response(null, { status: 404 })
  if (url.pathname === '/_room/status') return rooms.getByName('status').fetch(url.href)
  const room = roomPath(request)
  const header = request.headers.get('Sec-WebSocket-Protocol')
  const [version, action, key, token, extra] = header?.split(/,\s*/) || []
  const returning = action === 'return' || action === 'owner'
  if (
    !room ||
    request.headers.get('Origin') !== url.origin ||
    version !== protocol ||
    !validID(key) ||
    extra !== undefined ||
    (returning ? !validID(token) : token !== undefined || !['create', 'join'].includes(action))
  )
    return new Response(null, { status: 403 })

  if (action === 'create') {
    const reserve = await rooms
      .getByName('admission')
      .fetch(url.origin + '/reserve', { method: 'POST' })
    if (!reserve.ok) return new Response(null, { status: reserve.status })
  }
  return rooms.getByName(room).fetch(url.href, {
    headers: { Upgrade: 'websocket', 'Sec-WebSocket-Protocol': header },
  })
}
