import { expect, test } from 'vitest'
import { calendar, foliage, lawn, lawnSeason, season, seasonal, seasonPars, setSeason, yearDay } from '../src/season'

const eastern = (month, day, hour = 12, year = 2026) => Date.UTC(year, month - 1, day, hour + 5)

test('the day of the year is counted in Princeton, from 1 on New Year\'s Day', () => {
  expect(yearDay(eastern(1, 1, 0))).toBeCloseTo(1, 6)
  expect(yearDay(eastern(1, 1, 12))).toBeCloseTo(1.5, 6)
  expect(yearDay(eastern(7, 4, 12))).toBeCloseTo(185.5, 6)
  // Late on New Year's Eve in Princeton it is already January in Greenwich.
  expect(yearDay(eastern(12, 31, 23))).toBeCloseTo(365 + 23 / 24, 6)
  // A leap year runs one day longer.
  expect(yearDay(eastern(12, 31, 12, 2028))).toBeCloseTo(366.5, 6)
  expect(yearDay(eastern(1, 1, 0, 1900))).toBeCloseTo(1, 6)
  setSeason(eastern(10, 28, 15))
  expect(season.day.value).toBeCloseTo(301.625, 6)
})

test('the calendar runs in order through the year', () => {
  const c = calendar
  // Blossom comes just before the leaves and is over before they are all out.
  const order = [c.blossom[0], c.leafOut[0], c.blossom[1], c.blossom[2], c.blossom[3], c.leafOut[1], c.fresh[1], c.turn[0], c.fall[0], c.turn[1], c.fall[1]]
  expect(c.blossom[0]).toBeLessThan(c.leafOut[0])
  expect([...order].sort((a, b) => a - b)).toEqual(order)
  expect(c.fresh[0]).toBe(c.leafOut[1])
  // Even the latest oak is bare before the year is out, and nothing turns before midsummer.
  expect(c.fall[1] + c.late + c.spread).toBeLessThan(365)
  expect(c.turn[0] - c.spread).toBeGreaterThan(200)
})

test('a tree is bare in winter, opens in April, turns in October and is bare again by December', () => {
  expect(foliage(20)).toMatchObject({ cover: 0, turned: 0, dry: 1, fresh: 0, blossom: 0 })
  expect(foliage(200)).toMatchObject({ cover: 1, turned: 0, dry: 0, fresh: 0, blossom: 0 })
  // Mid-April: part open, pale, and the flowering trees in flower.
  const april = foliage(113)
  expect(april.cover).toBeGreaterThan(0.2)
  expect(april.cover).toBeLessThan(0.8)
  expect(april.fresh).toBeCloseTo(april.cover, 6)
  expect(foliage(105).blossom).toBe(1)
  expect(foliage(125).blossom).toBe(0)
  // Leaves keep opening and never close again before autumn.
  let last = 0
  for (let day = 90; day <= 135; day++) {
    const { cover } = foliage(day)
    expect(cover).toBeGreaterThanOrEqual(last)
    last = cover
  }
  expect(last).toBe(1)
  // New leaves lose their pale green by the middle of June.
  expect(foliage(130).fresh).toBeGreaterThan(0.9)
  expect(foliage(166).fresh).toBe(0)
  // The end of October: fully turned, and most leaves still on the tree.
  const peak = foliage(304)
  expect(peak.turned).toBe(1)
  expect(peak.cover).toBeGreaterThan(0.75)
  expect(foliage(285).turned).toBeGreaterThan(0.2)
  expect(foliage(285).cover).toBe(1)
  // They come down through November.
  last = 1
  for (let day = 290; day <= 340; day++) {
    const { cover, dry } = foliage(day)
    expect(cover).toBeLessThanOrEqual(last)
    expect(dry).toBeCloseTo(1 - cover, 6)
    last = cover
  }
  expect(last).toBe(0)
  for (let day = 1; day <= 366; day++)
    for (const value of Object.values(foliage(day, 0, day % 2 === 0))) {
      expect(value).toBeGreaterThanOrEqual(0)
      expect(value).toBeLessThanOrEqual(1)
    }
})

test('one tree runs ahead of the next, and oaks turn late and keep some leaves', () => {
  const day = 290
  expect(foliage(day, calendar.spread).turned).toBeGreaterThan(foliage(day).turned)
  expect(foliage(day, -calendar.spread).turned).toBeLessThan(foliage(day).turned)
  expect(foliage(day, 0, true).turned).toBeLessThan(foliage(day).turned)
  // Mid-November: an oak holds more than a maple.
  expect(foliage(320, 0, true).cover).toBeGreaterThan(foliage(320).cover + 0.2)
  // Through the winter it keeps its share of brown leaves.
  for (const winter of [350, 20, 80]) {
    expect(foliage(winter, 0, true).cover).toBeCloseTo(calendar.held, 6)
    expect(foliage(winter, 0, true).dry).toBe(1)
  }
  expect(foliage(135, 0, true)).toMatchObject({ cover: 1, dry: 0 })
})

test('leaves lie on the lawns in autumn, and the grass rests in winter', () => {
  expect(lawn(200)).toEqual({ litter: 0, green: 1 })
  expect(lawn(20)).toEqual({ litter: 0, green: 0 })
  expect(lawn(290).litter).toBe(0)
  expect(lawn(315).litter).toBe(1)
  expect(lawn(335).litter).toBe(1)
  expect(lawn(363).litter).toBe(0)
  expect(lawn(100).green).toBeGreaterThan(0)
  expect(lawn(100).green).toBeLessThan(1)
  // Leaves start to lie when they start to fall.
  expect(lawn(calendar.fall[0]).litter).toBe(0)
  expect(lawn(calendar.fall[0] + 5).litter).toBeGreaterThan(0)
})

test('the shaders are given the same calendar', () => {
  const c = calendar
  expect(seasonPars).toContain(`smoothstep(${c.leafOut[0]}.0,${c.leafOut[1]}.0,day)`)
  expect(seasonPars).toContain(`smoothstep(${c.fall[0]}.0+shift,${c.fall[1]}.0+shift,day)`)
  expect(seasonPars).toContain(`smoothstep(${c.turn[0]}.0+shift,${c.turn[1]}.0+shift,day)`)
  expect(seasonPars).toContain(`shift=late*${c.late}.0,held=late*${c.held}`)
  expect(lawnSeason).toContain(`smoothstep(${c.fall[0]}.0,${c.fall[0] + 14}.0,yearDay)`)

  const bare = {}
  const shader = {
    uniforms: {},
    vertexShader: 'void main(){\n#include <begin_vertex>\n}',
    fragmentShader: 'void main(){\n#include <map_fragment>\n#include <alphatest_fragment>\n}',
  }
  seasonal(shader, bare)
  expect(shader.uniforms.yearDay).toBe(season.day)
  expect(shader.uniforms.bareMap.value).toBe(bare)
  expect(shader.vertexShader).toContain('varying vec4 treeSeed;')
  expect(shader.vertexShader).toContain('#include <begin_vertex>')
  expect(shader.fragmentShader).not.toContain('#include <map_fragment>')
  expect(shader.fragmentShader).toContain('#include <alphatest_fragment>')
  // In high summer a crown is drawn as it always was, at no extra cost.
  const from = c.fresh[1] + c.spread, to = c.turn[0] - c.spread
  expect(shader.fragmentShader).toContain(`if(yearDay<${from}.0||yearDay>${to}.0){`)
  for (let day = from; day <= to; day++)
    for (const ahead of [-c.spread, c.spread])
      expect(foliage(day, ahead)).toMatchObject({ cover: 1, turned: 0, dry: 0, fresh: 0, blossom: 0 })
  // The share of late trees and of flowering ones.
  expect(shader.fragmentShader).toContain(`step(${(1 - c.lateShare).toFixed(2)},treeSeed.y)`)
  expect(shader.fragmentShader).toContain(`step(treeSeed.y,${c.blossomShare})`)
})
