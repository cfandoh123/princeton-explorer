import { protocol, validID } from '../src/together/protocol.js'

// What the front door checks before a request reaches a room.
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

// A page served by this same local server.
export function loopback(request) {
  const url = new URL(request.url)
  return (
    ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname) &&
    request.headers.get('Origin') === url.origin
  )
}

// The sites that may use a deployed room server: a comma-separated list of
// origins, such as https://example.org. Nothing is allowed without one.
export function allowedOrigin(origin, list) {
  if (typeof origin !== 'string' || typeof list !== 'string') return false
  return list
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean)
    .includes(origin)
}

// The upgrade names the protocol, what the visitor wants and their keys.
export function handshake(header) {
  const [version, action, key, token, extra] = header?.split(/,\s*/) || []
  const returning = action === 'return' || action === 'owner'
  if (
    version !== protocol ||
    !['create', 'join', 'return', 'owner'].includes(action) ||
    !validID(key) ||
    extra !== undefined ||
    (returning ? !validID(token) : token !== undefined)
  )
    return
  return { action, key, token }
}
