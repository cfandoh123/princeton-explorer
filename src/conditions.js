// Art-directed local weather, independent of the sky clock and the network.
// Haze is a density in the existing exponential distance fog.
export const presets = {
  fair: {
    name: 'Scattered clouds',
    cloud: 0,
    rain: 0,
    wet: 0,
    haze: 0.000062,
    sunlight: 1,
    ambient: 1,
  },
  clear: { name: 'Clear', cloud: 0, rain: 0, wet: 0, haze: 0.000045, sunlight: 1, ambient: 1 },
  marine: {
    name: 'Overcast',
    cloud: 0.94,
    rain: 0,
    wet: 0.1,
    haze: 0.00128,
    sunlight: 0.074,
    ambient: 1.47,
  },
  rain: { name: 'Rain', cloud: 1, rain: 1, wet: 1, haze: 0.00158, sunlight: 0.042, ambient: 1.22 },
  after: {
    name: 'After rain',
    cloud: 0.24,
    rain: 0,
    wet: 0.85,
    haze: 0.00015,
    sunlight: 0.85,
    ambient: 1.06,
  },
  // Snow falls from a low grey sky that hides everything a few hundred
  // metres off, and lies on all it lands on. Afterwards the sky clears, the
  // walks are shovelled and the snow stays.
  snow: {
    name: 'Snow',
    cloud: 1,
    rain: 0,
    wet: 0.3,
    haze: 0.0032,
    sunlight: 0.05,
    ambient: 1.55,
    snowfall: 1,
    snow: { lying: 1, fresh: 1 },
  },
  powder: {
    name: 'After snow',
    cloud: 0.12,
    rain: 0,
    wet: 0.2,
    haze: 0.00007,
    sunlight: 1,
    ambient: 1,
    snow: { lying: 1, fresh: 0.8 },
  },
}

export const weatherKind = (options) =>
  options.clear ? 'clear' : Object.hasOwn(presets, options.climate) ? options.climate : 'fair'
export function selectWeather(options, key) {
  if (!Object.hasOwn(presets, key)) return
  options.clear = key === 'clear'
  options.climate = options.clear ? 'fair' : key
}

// One flow drives the cloud field, rainfall, crowns and wind sound.
// World units are metres. The stream travels to the east and slightly north.
export function airflow(seconds, speed) {
  const v = Number.isFinite(speed) ? Math.min(9, Math.max(0, speed)) : 0
  const gust = 1 + 0.17 * Math.sin(seconds * 0.72) + 0.08 * Math.sin(seconds * 1.49)
  return { x: v * gust * 0.94, z: -v * gust * 0.34, strength: v * gust }
}

export function visibilityInterval(config, wind, low, busy = false) {
  // Reduce animation cadence while the GPU recovers. Rain and snow still fall.
  const falling = config.rain || config.snowfall
  if (busy) return falling ? (low ? 166 : 125) : Infinity
  if (falling) return low ? 65 : 33
  if (!wind) return Infinity
  return low ? 440 : 160
}
