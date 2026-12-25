// The first AudioContext can block input for the full time it takes to open
// the sound device. Start inside the gesture, then connect asynchronously
// where supported. Only the system default is used. No device enumeration.
export function playbackDevice() {
  let selectable = true

  async function connect(ctx) {
    try {
      await ctx.setSinkId('')
      return true
    } catch {
      // Embedded pages may disallow output selection. On the user's next
      // attempt leave device selection entirely to the browser.
      selectable = false
      await ctx.close().catch(() => {})
      return false
    }
  }

  return function open() {
    if (selectable && typeof AudioContext.prototype.setSinkId === 'function') {
      try {
        const ctx = new AudioContext({ sinkId: { type: 'none' } })
        return { ctx, connecting: ctx.sinkId?.type === 'none' ? connect(ctx) : null }
      } catch {
        // Some implementations only support the default constructor.
        selectable = false
      }
    }
    return { ctx: new AudioContext(), connecting: null }
  }
}
