import { validID } from '../src/together/protocol.js'

export function roomPath(request) {
  const url = new URL(request.url)
  if (
    request.method !== 'GET' ||
    url.search ||
    request.headers.get('Upgrade')?.toLowerCase() !== 'websocket'
  )
    return
  const name = url.pathname.slice('/_room/'.length)
  if (validID(name) && url.pathname === '/_room/' + name) return name
}

export function loopback(request) {
  const url = new URL(request.url)
  return (
    ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname) &&
    request.headers.get('Origin') === url.origin
  )
}

export function serveRoom(request, env) {
  const room = roomPath(request)
  if (!room) return new Response(null, { status: 404 })
  return env.ROOMS.getByName(room).fetch(request)
}
