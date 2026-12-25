import { protocol, service } from './protocol.js'

// Where this build finds its rooms. A local rooms build serves them itself.
// A public build names its room server when it is built, and stays solo
// without one.
const loopback = (hostname) => ['localhost', '127.0.0.1', '[::1]'].includes(hostname)
export function roomServer(location, mode, address) {
  if (mode === 'rooms') return loopback(location.hostname) ? location.origin : undefined
  if (typeof address !== 'string' || !address) return
  try {
    const url = new URL(address)
    if (url.protocol !== 'https:' || url.pathname !== '/' || url.search || url.hash) return
    return url.origin
  } catch {
    /* A badly formed address leaves this build solo. */
  }
}

// Never send an invitation or cookies when checking that a server is there.
async function probe(server, mismatch) {
  try {
    const response = await fetch(server + '/_room/status', {
      cache: 'no-store',
      credentials: 'omit',
      redirect: 'error',
      referrerPolicy: 'no-referrer',
      signal: AbortSignal.timeout(3500),
    })
    if (response.status >= 500 || response.status === 408 || response.status === 429) return null
    if (!response.ok || !response.headers.get('content-type')?.includes('application/json'))
      return false
    const status = await response.json()
    if (status.service === service && status.protocol !== protocol) mismatch?.()
    return status.service === service && status.protocol === protocol
  } catch {
    return null
  }
}

// A missing or incompatible server keeps this visit solo. Only passing
// failures retry, with at most one timer or request at a time.
export async function waitForRooms(server, events = window, mismatch) {
  let delay = 2000
  for (;;) {
    const ready = await probe(server, mismatch)
    if (ready !== null) return ready
    await new Promise((resolve) => {
      function resume() {
        clearTimeout(timer)
        events.removeEventListener('online', resume)
        resolve()
      }
      const timer = setTimeout(resume, delay)
      events.addEventListener('online', resume)
    })
    delay = Math.min(delay * 4, 120000)
  }
}
