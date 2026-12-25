// A tick can contain a move from every other player. Keep individual moves
// for older clients and flush before any non-movement event to preserve order.
export class MoveFrames {
  enabled = new WeakSet()
  pending = new Map()

  send(socket, event) {
    if (socket?.readyState !== WebSocket.OPEN) return
    if (this.collecting && event.type === 'move' && !event.jump && this.enabled.has(socket)) {
      if (!this.pending.has(socket)) this.pending.set(socket, [])
      this.pending.get(socket).push(event)
      return
    }
    this.flush(socket)
    socket.send(JSON.stringify(event))
  }

  flush(socket) {
    const moves = this.pending.get(socket)
    if (!moves) return
    this.pending.delete(socket)
    if (socket.readyState === WebSocket.OPEN)
      socket.send(JSON.stringify(moves.length === 1 ? moves[0] : { type: 'moves', moves }))
  }

  collect(fn) {
    this.collecting = true
    try {
      fn()
    } finally {
      this.collecting = false
      for (const socket of this.pending.keys()) this.flush(socket)
    }
  }
}
