import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { stops, tour } from '../src/tour'

const campus = JSON.parse(readFileSync(new URL('../public/data/princeton/campus.json', import.meta.url)))

test('every tour stop stands on the map', () => {
  const names = new Set(campus.buildings.filter((b) => b.campus).map((b) => b.name))
  for (const [where, note, title] of stops) {
    expect(note.length).toBeGreaterThan(30)
    if (typeof where === 'string') expect(names.has(where), where).toBe(true)
    else {
      expect(title).toBeTruthy()
      expect(Math.abs(where[0])).toBeLessThan(1100)
      expect(Math.abs(where[1])).toBeLessThan(1100)
    }
  }
})

test('the tour numbers its stops in order and keeps the building entry', () => {
  const named = [...new Set(campus.buildings.filter((b) => b.campus && b.name).map((b) => b.name))]
    .map((name) => ({ name, x: 0, z: 0, area: 1 }))
  const route = tour(named)
  expect(route).toHaveLength(stops.length)
  expect(route.map((place) => place.stop)).toEqual(stops.map((_, i) => i))
  expect(route[0]).toBe(named.find((place) => place.name === 'Nassau Hall'))
  expect(route[0].of).toBe(stops.length)
  expect(route.find((place) => place.title === 'Lake Carnegie').note).toMatch(/1906/)
})
