import { expect, test } from 'vitest'
import { presets, selectWeather, visibilityInterval, weatherKind } from '../src/conditions'
import { laySnow, seasonal, setSeason, settleSnow, snow, snowPars, snowpack, snowTone, snowUniforms, winter } from '../src/season'
import { greeting, studentCount } from '../src/students'
import { changeEnvironment, environment } from '../rooms/clock.js'

const eastern = (month, day, hour = 12, year = 2026) => Date.UTC(year, month - 1, day, hour + 5)

test('snow lies from the week before Christmas until early March, and never in summer', () => {
  for (let day = 70; day <= 350; day += 2.5) expect(snowpack(day)).toEqual({ depth: 0, lying: 0, fresh: 0 })
  // Each fall is on the ground a day after it begins, less the little that settles.
  for (const [begins, inches] of winter.falls) {
    const gained = snowpack(begins + winter.spell).depth - snowpack(begins).depth
    expect(gained).toBeGreaterThan(inches * .85)
    expect(gained).toBeLessThanOrEqual(inches)
  }
  // From the first fall to the start of March the lawns are white, or mostly.
  for (let day = 352; day <= 365 + 62; day++) expect(snowpack(((day - 1) % 365) + 1).lying).toBeGreaterThan(.5)
  expect(snowpack(360).lying).toBe(1)
  // The deepest of it follows the storm late in February. A fortnight on it has gone.
  const depths = Array.from({ length: 365 }, (_, i) => snowpack(i + 1).depth)
  expect(Math.max(...depths)).toBe(snowpack(54).depth)
  expect(snowpack(54).depth).toBeGreaterThan(12)
  expect(snowpack(54).depth).toBeLessThan(16)
  expect(snowpack(66).lying).toBeGreaterThan(0)
  expect(snowpack(66).lying).toBeLessThan(.5)
  expect(snowpack(69).depth).toBe(0)
})

test('a fall is new on the roofs and branches for some days, and after that it is old snow', () => {
  const [begins, inches] = winter.falls[3]
  expect(inches).toBeGreaterThanOrEqual(winter.load)
  expect(snowpack(begins).fresh).toBeCloseTo(0, 5)
  expect(snowpack(begins + winter.spell / 2).fresh).toBeCloseTo(.5, 5)
  expect(snowpack(begins + winter.spell).fresh).toBeCloseTo(1, 5)
  expect(snowpack(begins + winter.spell + winter.hold / 2).fresh).toBeCloseTo(.5, 5)
  expect(snowpack(begins + winter.spell + winter.hold).fresh).toBeCloseTo(0, 5)
  // The lawns are still white then, though the branches are bare again.
  expect(snowpack(begins + winter.spell + winter.hold).lying).toBe(1)
})

test('the weather lays snow down whatever the date, and takes it away again', () => {
  const july = eastern(7, 10, 14)
  laySnow()
  setSeason(july)
  expect([snow.lying.value, snow.fresh.value]).toEqual([0, 0])
  // Falling snow whitens the campus over some seconds.
  const falling = presets.snow.snow
  expect(settleSnow(falling, winter.settles / 4)).toBe(true)
  expect(snow.storm).toEqual({ lying: .25, fresh: .25 })
  setSeason(july)
  expect([snow.lying.value, snow.fresh.value]).toEqual([.25, .25])
  for (let i = 0; i < 3; i++) expect(settleSnow(falling, winter.settles / 4)).toBe(true)
  expect(snow.storm).toEqual({ lying: 1, fresh: 1 })
  expect(settleSnow(falling, 1)).toBe(false)
  // When it stops, it stays on the ground and some comes off the branches.
  expect(settleSnow(presets.powder.snow, winter.melts)).toBe(true)
  expect(snow.storm).toEqual({ lying: 1, fresh: presets.powder.snow.fresh })
  // Any other weather melts it.
  expect(settleSnow(presets.fair.snow, winter.melts / 2)).toBe(true)
  expect(snow.storm.lying).toBeCloseTo(.5, 9)
  expect(settleSnow(presets.fair.snow, winter.melts)).toBe(true)
  expect(snow.storm).toEqual({ lying: 0, fresh: 0 })
  expect(settleSnow(presets.fair.snow, 1)).toBe(false)

  // In winter the calendar's snow stays, whatever the weather.
  setSeason(eastern(1, 20))
  expect(snow.lying.value).toBeGreaterThan(.9)
  expect(snow.fresh.value).toBe(0)
  // Snow that falls on old snow is new snow.
  laySnow(falling)
  setSeason(eastern(1, 20))
  expect([snow.lying.value, snow.fresh.value]).toEqual([1, 1])
  laySnow()
  setSeason(july)
  expect([snow.lying.value, snow.fresh.value]).toEqual([0, 0])
})

test('the shaders share one account of the snow', () => {
  const shader = { uniforms: {} }
  snowUniforms(shader)
  expect(shader.uniforms.snowLying).toBe(snow.lying)
  expect(shader.uniforms.snowFresh).toBe(snow.fresh)
  expect(snowPars).toContain('uniform float snowLying,snowFresh;')
  expect(snowTone).toMatch(/^#[0-9a-f]{6}$/)
  // A crown is whitened on screen by the tint of its tree. The picture that
  // casts its shadow has no tint to read.
  const crown = (tinted) => {
    const made = {
      uniforms: {},
      vertexShader: 'void main(){\n#include <begin_vertex>\n}',
      fragmentShader: 'void main(){\n#include <map_fragment>\n#include <alphatest_fragment>\n}',
    }
    seasonal(made, {}, tinted)
    return made
  }
  expect(crown(true).fragmentShader).toContain('vColor')
  expect(crown(false).fragmentShader).not.toContain('vColor')
  expect(crown(false).fragmentShader).toContain('snowFresh')
  expect(crown(false).uniforms.snowFresh).toBe(snow.fresh)
})

test('snow and the day after it are weathers like any other', () => {
  expect(presets.snow.snowfall).toBe(1)
  expect(presets.snow.rain).toBe(0)
  expect(presets.snow.snow).toEqual({ lying: 1, fresh: 1 })
  expect(presets.powder.snowfall).toBeUndefined()
  expect(presets.powder.snow.lying).toBe(1)
  // Only these two lay snow down. Every other weather leaves it to the calendar.
  expect(Object.keys(presets).filter((key) => presets[key].snow)).toEqual(['snow', 'powder'])
  for (const [key, preset] of Object.entries(presets)) {
    expect(preset.name, key).toBeTruthy()
    for (const field of ['cloud', 'rain', 'wet', 'haze', 'sunlight', 'ambient']) expect(Number.isFinite(preset[field]), key + ' ' + field).toBe(true)
  }
  const options = { clear: true, climate: 'fair' }
  selectWeather(options, 'snow')
  expect(options).toEqual({ clear: false, climate: 'snow' })
  expect(weatherKind(options)).toBe('snow')
  selectWeather(options, 'powder')
  expect(weatherKind(options)).toBe('powder')
  selectWeather(options, 'blizzard')
  expect(weatherKind(options)).toBe('powder')

  // Falling snow is drawn as often as rain, wind or no wind.
  for (const low of [false, true]) for (const busy of [false, true])
    expect(visibilityInterval(presets.snow, 0, low, busy)).toBe(visibilityInterval(presets.rain, 0, low, busy))
  expect(visibilityInterval(presets.powder, 0, false)).toBe(Infinity)

  // A shared room takes them as it takes rain.
  const world = environment(eastern(1, 27))
  expect(changeEnvironment(world, { action: 'weather', kind: 'snow', wind: 2 }, 1000)).toBe(true)
  expect(world.climate.kind).toBe('snow')
  expect(changeEnvironment(world, { action: 'weather', kind: 'powder', wind: 0 }, 2000)).toBe(true)
  expect(world.climate.kind).toBe('powder')
})

test('some students have something to say about the snow', () => {
  const said = (weather) => {
    const lines = new Set()
    for (let id = 0; id < studentCount; id++) for (let visit = 0; visit < 6; visit++) lines.add(greeting(id, visit, weather))
    return lines
  }
  const usual = said()
  const snowing = [...said('snow')].filter((line) => !usual.has(line))
  const after = [...said('powder')].filter((line) => !usual.has(line))
  expect(snowing).toHaveLength(1)
  expect(snowing[0]).toMatch(/sledding/)
  expect(after).toHaveLength(1)
  expect(after[0]).toMatch(/snowman on Cannon Green/)
})
