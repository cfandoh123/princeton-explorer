import { protocol } from '../src/together/protocol.js'
import { serveRoom } from './entry.js'
export { CampusRoom } from './worker.js'

// This separate entry point has no asset binding, local fallback or public
// room creation. Authenticate the gateway before looking up a Durable Object.
export default {
  fetch(request, env) {
    if (
      !env.PRACTICE_GATE ||
      request.headers.get('Authorization') !== 'Bearer ' + env.PRACTICE_GATE
    )
      return new Response(null, { status: 403 })
    if (request.method === 'GET' && new URL(request.url).pathname === '/_room/status') {
      return Response.json(
        { service: 'campus-practice', protocol, colo: request.cf?.colo },
        { headers: { 'Cache-Control': 'no-store' } },
      )
    }
    const headers = new Headers(request.headers)
    headers.delete('Authorization')
    return serveRoom(new Request(request, { headers }), env)
  },
}
