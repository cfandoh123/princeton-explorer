import { loopback, roomPath } from '../entry.js'

// This process serves the simulator locally. It has no room state. Only
// forward the handshake fields, never cookies or arbitrary request headers.
export default {
  async fetch(request, env) {
    const status = request.method === 'GET' && new URL(request.url).pathname === '/_room/status'
    const room = roomPath(request)
    if ((!status && !room) || !loopback(request)) return new Response(null, { status: 403 })
    const protocol = request.headers.get('Sec-WebSocket-Protocol')
    if (
      (!status && !protocol) ||
      !env.PRACTICE_GATE ||
      !/^princeton-explorer-rooms-practice\.[a-z0-9-]+\.workers\.dev$/.test(env.PRACTICE_HOST)
    )
      return new Response(null, { status: 503 })
    const endpoint = 'https://' + env.PRACTICE_HOST + '/_room/'
    const Authorization = 'Bearer ' + env.PRACTICE_GATE
    if (status) return fetch(endpoint + 'status', { redirect: 'manual', headers: { Authorization } })
    return fetch(endpoint + room, {
      redirect: 'manual',
      headers: {
        Authorization,
        Upgrade: 'websocket',
        'Sec-WebSocket-Protocol': protocol,
      },
    })
  },
}
