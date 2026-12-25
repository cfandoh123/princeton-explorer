import { playbackDevice } from './audioOutput'

// Original eight-bar loop. Schedule ahead on the audio clock.
export function soundtrack(button) {
  const openOutput = playbackDevice()
  let ctx,
    connecting,
    bus,
    timer,
    beat = 0,
    when
  const voices = new Set()
  const chords = [
    [50, 57, 61, 66],
    [47, 54, 57, 62],
    [43, 50, 54, 59],
    [45, 52, 59, 61],
    [42, 49, 57, 61],
    [47, 54, 62, 66],
    [43, 50, 57, 59],
    [45, 52, 56, 62],
  ]
  const lead = [
    78, 0, 76, 73, 0, 69, 73, 0, 74, 0, 0, 73, 71, 0, 69, 0, 66, 0, 71, 0, 74,
    73, 71, 0, 69, 0, 73, 0, 76, 0, 0, 0,
  ]
  function note(n, time, len, gain, type = 'sine') {
    const osc = ctx.createOscillator(),
      g = ctx.createGain()
    osc.type = type
    osc.frequency.value = 440 * 2 ** ((n - 69) / 12)
    osc.connect(g).connect(bus)
    g.gain.setValueAtTime(0.00001, time)
    g.gain.exponentialRampToValueAtTime(gain, time + 0.035)
    g.gain.exponentialRampToValueAtTime(0.00001, time + len)
    voices.add(osc)
    osc.onended = () => voices.delete(osc)
    osc.start(time)
    osc.stop(time + len + 0.03)
  }
  function fill() {
    if (when < ctx.currentTime) when = ctx.currentTime + 0.05
    while (when < ctx.currentTime + 0.8) {
      const c = chords[Math.floor(beat / 8) % 8],
        k = beat % 8
      if (k === 0 || k === 4) note(c[0] - 12, when, 2, 0.16)
      if (!k) c.forEach((n) => note(n, when, 4, 0.035, 'triangle'))
      note(c[[0, 1, 2, 3, 1, 3, 2, 1][k]] + 12, when, 1.1, 0.043)
      let n = lead[beat % 32]
      if (n) {
        note(n, when, 1.8, 0.068)
        note(n + 12, when, 0.31, 0.015)
        note(n, when + 0.51, 1.2, 0.018)
      }
      beat++
      when += 60 / 84 / 2
    }
  }
  let enabled = false
  function playback(type) {
    try {
      if (navigator.audioSession) navigator.audioSession.type = type
    } catch {
      // Playback category selection is optional on older WebKit builds.
    }
  }
  function sync() {
    const playing = enabled && !connecting && ctx?.state === 'running'
    if (playing && !timer) {
      bus.gain.setTargetAtTime(0.54, ctx.currentTime, 0.08)
      when = ctx.currentTime + 0.06
      fill()
      timer = setInterval(fill, 220)
    } else if (!playing && timer) {
      clearInterval(timer)
      timer = null
      // Silence queued voices before the next sequence starts at +60 ms.
      bus.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.008)
      for (const voice of voices) voice.stop(ctx.currentTime + 0.05)
      voices.clear()
    }
    button.classList.toggle('on', playing)
    button.setAttribute('aria-pressed', String(playing))
  }
  function stop() {
    enabled = false
    sync()
    playback('auto')
  }
  function resume() {
    if (!enabled || document.hidden || ctx.state === 'running') return
    ctx.resume().then(sync, () => {
      if (ctx.state !== 'running') stop()
    })
  }
  button.onclick = () => {
    if (timer || (enabled && connecting)) return stop()
    playback('playback')
    try {
      if (!ctx || ctx.state === 'closed') {
        const output = openOutput()
        ctx = output.ctx
        connecting = output.connecting
        connecting?.then(ready => {
          if (ctx !== output.ctx) return
          connecting = null
          if (ready) sync()
          else stop()
        })
        bus = ctx.createGain()
        bus.gain.value = 0.54
        bus.connect(ctx.destination)
        ctx.onstatechange = sync
      }
      enabled = true
      resume()
      sync()
    } catch {
      stop()
    }
  }
  window.addEventListener('pageshow', resume)
  window.addEventListener('focus', resume)
  document.addEventListener('visibilitychange', resume)
  sync()
}
