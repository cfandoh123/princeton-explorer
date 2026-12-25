// Split campus-sized triangle lists at whole faces, preserving corner offsets.
export const batchCorners = 3 * 65536

// A resolved promise alone keeps the browser inside the same task.
// WebKit adds delay to consecutive timers. Give each caller a one-shot
// channel so cancelled routes and startup work can never share a resolver.
export function yieldTask() {
  if (globalThis.scheduler?.yield) return globalThis.scheduler.yield()
  return new Promise((resolve) => {
    const { port1, port2 } = new MessageChannel()
    port1.onmessage = () => {
      port1.close()
      port2.close()
      resolve()
    }
    port2.postMessage(0)
  })
}

// The survey tools need the same geometry and route order synchronously.
// The browser can let input and painting run between completed chunks.
export function complete(steps) {
  let next
  do next = steps.next()
  while (!next.done)
  return next.value
}

export async function assemble(steps, pause, clock = () => performance.now()) {
  let since = clock()
  for (;;) {
    const next = steps.next()
    if (next.done) return next.value
    if (clock() - since >= 32) {
      await pause()
      since = clock()
    }
  }
}
