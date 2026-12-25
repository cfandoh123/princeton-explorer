import { protocol, parseInvite, closeMessage } from './protocol.js'
import { forget, remember } from './owned.js'

export function invitation(hash) {
  return hash.startsWith('#invite=') ? parseInvite(hash.slice(8)) : undefined
}
// server is the origin of the room server, which need not be this page's.
export function connect(server, { room, key, ownerKey }, create, receive, change, closed) {
  let socket,
    heartbeat,
    timer,
    watchdog,
    token,
    lastReply,
    sentAt,
    deadline,
    command = 0,
    attempts = 0,
    finished = false
  function stopTimers() {
    clearInterval(heartbeat)
    clearTimeout(timer)
    clearTimeout(watchdog)
  }
  function wake() {
    if (!document.hidden && socket?.readyState === WebSocket.OPEN) {
      // Give a backgrounded tab a full interval to receive a reply after resuming.
      lastReply = performance.now()
      socket.send(JSON.stringify({ type: 'resync' }))
    }
  }
  function end(reason) {
    if (finished) return
    finished = true
    stopTimers()
    window.removeEventListener('pagehide', leave)
    window.removeEventListener('online', online)
    window.removeEventListener('offline', offline)
    document.removeEventListener('visibilitychange', wake)
    closed(reason)
  }
  function send(data) {
    if (finished || socket?.readyState !== WebSocket.OPEN || socket.bufferedAmount > 16384)
      return false
    socket.send(JSON.stringify({ ...data, command: ++command }))
    return true
  }
  function leave() {
    send({ type: 'leave' })
    end()
    socket?.close(4000, 'Left the room')
  }
  function offline() {
    if (finished || !token) return
    if (socket.readyState === WebSocket.OPEN) socket.close(4010, 'Offline')
    change('Offline. Waiting to reconnect…')
  }
  function online() {
    if (!deadline || finished || socket?.readyState === WebSocket.CONNECTING) return
    clearTimeout(timer)
    timer = setTimeout(open, 0)
  }
  function open() {
    if (finished) return
    if (deadline && Date.now() >= deadline) return end(closeMessage(4011))
    if (navigator.onLine === false) {
      if (!token) {
        // Let begin() assign its connection before the close callback clears it.
        queueMicrotask(() => end('Offline. Connect to the internet and try again.'))
        return
      }
      change('Offline. Waiting to reconnect…')
      timer = setTimeout(open, Math.max(0, deadline - Date.now()))
      return
    }
    const url = new URL('/_room/' + room, server)
    url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:'
    const action = token ? 'return' : create ? 'create' : ownerKey ? 'owner' : 'join'
    const current = (socket = new WebSocket(url, [
      protocol,
      action,
      key,
      ...(token ? [token] : ownerKey ? [ownerKey] : []),
    ]))
    change(token ? 'Reconnecting…' : 'Connecting…')
    watchdog = setTimeout(
      () => {
        current.close(4010, 'No reply')
        if (deadline && Date.now() >= deadline) end(closeMessage(4011))
      },
      deadline ? Math.min(8000, deadline - Date.now()) : 8000,
    )
    current.onmessage = (e) => {
      if (current !== socket || finished) return
      lastReply = performance.now()
      if (e.data === 'pong') return
      const message = JSON.parse(e.data)
      if (message.type === 'clock' && sentAt !== undefined) {
        const roundTrip = lastReply - sentAt
        if (roundTrip < 2000) message.delay = roundTrip / 2
        sentAt = undefined
      }
      if (message.type === 'joined') {
        stopTimers()
        deadline = undefined
        token = message.token
        if (message.moveFrames) current.send('move-frames')
        attempts = 0
        const ping = () => {
          sentAt = performance.now()
          current.send('ping')
        }
        ping()
        heartbeat = setInterval(() => {
          if (current.readyState !== WebSocket.OPEN) return
          if (performance.now() - lastReply > 24000 && !document.hidden)
            current.close(4010, 'No reply')
          else ping()
        }, 8000)
        const owner = !!message.ownerKey
        const saved = owner && remember({ room, key }, message.ownerKey)
        receive({ type: 'joined', id: message.id, owner, saved })
      } else receive(message)
    }
    current.onclose = (e) => {
      if (finished || current !== socket) return
      stopTimers()
      if (e.code === 4004) forget(room)
      const message = closeMessage(e.code)
      if (message) return end(message)
      if (!token) return end('Room unavailable. Check your connection and reload the page.')
      deadline ??= Date.now() + 45000
      const remaining = deadline - Date.now()
      if (remaining <= 0) return end(closeMessage(4011))
      change(navigator.onLine === false ? 'Offline. Waiting to reconnect…' : 'Reconnecting…')
      timer = setTimeout(open, Math.min(remaining, 5000, 600 * 2 ** attempts++))
    }
  }
  document.addEventListener('visibilitychange', wake)
  window.addEventListener('online', online)
  window.addEventListener('offline', offline)
  window.addEventListener('pagehide', leave)
  open()
  return { send, leave }
}
