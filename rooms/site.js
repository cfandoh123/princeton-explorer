import { CampusRoom as Room } from './worker.js'
import { admitCreation } from './admission.js'

// Accessible through the Pages binding only. No public Worker routes.
export default { fetch: () => new Response(null, { status: 404 }) }

export class CampusRoom extends Room {
  fetch(request) {
    if (request.method === 'POST' && new URL(request.url).pathname === '/reserve') {
      const allowed = admitCreation(this.ctx.storage.kv, Date.now())
      return new Response(null, { status: allowed ? 204 : 429 })
    }
    return super.fetch(request)
  }
}
