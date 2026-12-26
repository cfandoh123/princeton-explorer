import { airflow, presets, weatherKind } from './conditions'
import { playbackDevice } from './audioOutput'

// Original filtered noise, generated only after opting in. No microphone,
// audio files or location access. The ear follows the virtual camera.
export function placement(ear, source, radius) {
  const dx = source.x - ear.x,
    dz = source.z - ear.z,
    dy = source.y - ear.y
  const range = Math.hypot(dx, dy, dz)
  const pan = (dx * Math.cos(ear.yaw) + dz * Math.sin(ear.yaw)) / Math.max(1, range)
  const fade = Math.max(0, 1 - range / radius)
  return { pan, gain: fade * fade * (3 - 2 * fade) }
}

// `snowy()` says how much snow is under the visitor's feet, 0 to 1.
export function soundscape(scene, options, snowy = () => 0) {
  const openOutput = playbackDevice()
  const fountains = scene.children.filter((m) => m.userData.jetRadius || m.userData.flowRadius)
  let ctx,
    connecting,
    bus,
    wind,
    spray,
    shower,
    steam,
    surface,
    buffer,
    enabled = false,
    unavailable = false
  let at, lastX, lastZ
  let attempt = 0
  let previous = -Infinity,
    lastStep = 0,
    pace = 0,
    side = 1,
    crunches = 0
  function bed(type, pitch, q, rate) {
    const loop = ctx.createBufferSource()
    loop.loop = true
    loop.buffer = buffer
    loop.playbackRate.value = rate
    const filter = ctx.createBiquadFilter()
    filter.type = type
    filter.frequency.value = pitch
    filter.Q.value = q
    const volume = ctx.createGain()
    volume.gain.value = 0
    const panner = ctx.createStereoPanner()
    loop.connect(filter).connect(volume).connect(panner).connect(bus)
    loop.start(0, rate)
    return (gain, pan = 0, hz = pitch) => {
      const time = ctx.currentTime
      volume.gain.setTargetAtTime(gain, time, 0.115)
      panner.pan.setTargetAtTime(pan, time, 0.09)
      filter.frequency.setTargetAtTime(hz, time, 0.115)
    }
  }
  function init() {
    const output = openOutput()
    ctx = output.ctx
    connecting = output.connecting
    const count = ctx.sampleRate * 3
    buffer = ctx.createBuffer(1, count, ctx.sampleRate)
    const samples = buffer.getChannelData(0)
    let seed = 811
    for (let i = 0; i < count; i++)
      samples[i] = (seed = (seed * 16807) % 2147483647) / 1073741824 - 1
    bus = ctx.createGain()
    bus.gain.value = 0.0001
    bus.connect(ctx.destination)
    wind = bed('lowpass', 430, 0.55, 0.79)
    spray = bed('bandpass', 1430, 0.64, 1.13)
    shower = bed('bandpass', 4200, 0.57, 0.95)
    steam = bed('highpass', 2600, 0.58, 1.04)
    surface = bed('lowpass', 140, 0.5, 0.71)
  }
  function tread(now, wet, snow = 0) {
    const sound = ctx.createBufferSource()
    sound.buffer = buffer
    const filter = ctx.createBiquadFilter()
    filter.type = 'lowpass'
    // Snow takes the knock out of a step.
    filter.frequency.setValueAtTime((680 + wet * 1400) * (1 - 0.45 * snow), ctx.currentTime)
    filter.frequency.exponentialRampToValueAtTime(112, ctx.currentTime + 0.105)
    const gain = ctx.createGain()
    gain.gain.value = 0.0001
    gain.gain.exponentialRampToValueAtTime(0.37 * (1 - 0.5 * snow), ctx.currentTime + 0.007)
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.148)
    const pan = ctx.createStereoPanner()
    pan.pan.value = 0.14 * side
    if (snow > 0.05) crunch(now, snow, pan)
    side = -side
    sound.connect(filter).connect(gain).connect(pan).connect(bus)
    sound.start(ctx.currentTime, (now * 0.001) % 2, 0.15)
  }
  // Snow gives under a foot and creaks as it packs: a longer and brighter
  // sound than a step, that rises as it goes, in grains.
  function crunch(now, depth, pan) {
    const time = ctx.currentTime, long = 0.25
    // No two steps are quite alike.
    const own = 0.85 + 0.3 * (((now * 0.618) % 1 + 1) % 1)
    const sound = ctx.createBufferSource()
    sound.buffer = buffer
    const filter = ctx.createBiquadFilter()
    filter.type = 'bandpass'
    filter.Q.value = 1.1
    filter.frequency.setValueAtTime(1050 * own, time)
    filter.frequency.exponentialRampToValueAtTime(2900 * own, time + 0.16)
    // The grains of it give one after another.
    const grains = ctx.createGain()
    grains.gain.value = 0.58
    const rattle = ctx.createOscillator()
    rattle.type = 'sawtooth'
    rattle.frequency.setValueAtTime(68 * own, time)
    rattle.frequency.exponentialRampToValueAtTime(30, time + long)
    const share = ctx.createGain()
    share.gain.value = 0.42
    rattle.connect(share).connect(grains.gain)
    const gain = ctx.createGain()
    gain.gain.setValueAtTime(0.0001, time)
    gain.gain.exponentialRampToValueAtTime(0.3 * depth, time + 0.014)
    gain.gain.exponentialRampToValueAtTime(0.15 * depth, time + 0.1)
    gain.gain.exponentialRampToValueAtTime(0.0001, time + long)
    sound.connect(filter).connect(grains).connect(gain).connect(pan)
    rattle.start(time)
    rattle.stop(time + long + 0.02)
    sound.start(time, (now * 0.00137) % 2, long + 0.02)
    crunches++
  }
  function pause() {
    attempt++
    at = undefined
    if (!ctx || !bus || ctx.state === 'closed') return
    bus.gain.cancelScheduledValues(ctx.currentTime)
    bus.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.008)
    ctx.suspend().catch(() => {})
  }
  async function resume() {
    if (!enabled || document.hidden) return
    const request = ++attempt
    try {
      if (!ctx || ctx.state === 'closed' || !surface) init()
      const [ready] = await Promise.all([connecting, ctx.resume()])
      if (request !== attempt) return
      if (ready === false) throw Error('Audio output unavailable')
      if (!enabled || document.hidden) return pause()
      bus.gain.setTargetAtTime(0.46, ctx.currentTime, 0.056)
      previous = -Infinity
      at = undefined
      pace = 0
    } catch {
      if (request !== attempt) return
      enabled = false
      unavailable = true
      if (ctx && ctx.state !== 'closed') ctx.close().catch(() => {})
      ctx = undefined
    }
  }
  function toggle() {
    enabled = !enabled
    unavailable = false
    return enabled ? resume() : pause()
  }
  function tick(now, cam, player, mode, walked, room) {
    if (!enabled || !ctx || ctx.state !== 'running' || document.hidden) return
    if (room) {
      walked = at === room.code ? Math.hypot(room.here.x - lastX, room.here.z - lastZ) : 0
      lastX = room.here.x
      lastZ = room.here.z
    }
    if (room?.code !== at || mode !== 0) pace = 0
    at = room?.code
    if (mode === 0 && walked > 0 && walked < 1.5) pace += walked
    if (now - previous < 50) return
    previous = now
    const { rain, wet: damp } = presets[weatherKind(options)]
    const windSpeed = airflow(now * 0.001, options.wind).strength
    if (pace >= 0.81 && now - lastStep > 174) {
      tread(now, room ? 0 : damp, room ? 0 : snowy())
      pace %= 0.81
      lastStep = now
    }
    const seat = room?.current.seating?.seat
    const ear = room
      ? { ...(seat ?? room.here), y: seat?.y ?? 1.66, yaw: player.yaw }
      : { ...cam.position, yaw: -cam.rotation.y }
    let loudest = { gain: 0, pan: 0 }
    if (!room)
      for (const m of fountains) {
        const direction = placement(
          ear,
          m.position,
          24 + (m.userData.jetRadius || m.userData.flowRadius),
        )
        if (direction.gain > loudest.gain) loudest = direction
      }
    spray(loudest.gain * 0.23, loudest.pan)
    const outside = room?.current.cafe ? 0.31 : room ? 0.13 : 1
    const strength = Math.min(1, windSpeed / 8)
    const broadband = 0.86 + 0.12 * Math.sin(now * 0.0037)
    wind(strength * 0.34 * outside, Math.sin(now * 0.00047) * 0.37, 220 + strength * 380)
    shower(rain * 0.109 * outside * broadband, 0, room ? 830 : 4200)
    surface(rain * 0.175 * outside)
  }
  document.addEventListener('visibilitychange', () => (document.hidden ? pause() : resume()))
  window.addEventListener('pagehide', pause)
  window.addEventListener('pageshow', resume)
  window.addEventListener('focus', resume)
  return {
    toggle,
    tick,
    get active() {
      return enabled
    },
    get failed() {
      return unavailable
    },
    // How many steps have crunched in snow.
    get crunches() {
      return crunches
    },
  }
}
