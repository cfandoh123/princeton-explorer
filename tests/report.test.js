import { expect, test } from 'vitest'
import { nearestPlace, reportAddress, viewLink } from '../src/report.js'

// The same pattern the game uses to open a link on a view.
const view = /^#view=(-?[\d.]+),(-?[\d.]+)(?:,(-?[\d.]+))?(?:,(-?[\d.]+))?(?:,(-?[\d.]+))?(?:,([012]))?$/

test('a view link carries the place, the direction and the way of travelling', () => {
  const base = 'https://example.org/play/'
  const flying = viewLink(base, { x: -282.04, z: -236.449, yaw: 7, pitch: -0.256, alt: 39.2 }, 1)
  expect(flying).toBe(base + '#view=-282,-236.4,0.72,-0.26,39.2,1')
  const walking = viewLink(base, { x: 10, z: 20, yaw: -0.5, pitch: 0.17, alt: 39 }, 0)
  expect(walking).toBe(base + '#view=10,20,-0.5,0.17,0,0')
  for (const link of [flying, walking]) expect(link.slice(base.length)).toMatch(view)
})

test('a report is titled with the nearest named place', () => {
  const places = [
    { name: 'Nassau Hall', x: -280, z: -300 },
    { name: 'University Chapel', x: -120, z: -230 },
  ]
  expect(nearestPlace(places, -282, -236)).toBe('Nassau Hall')
  expect(nearestPlace(places, -130, -240)).toBe('University Chapel')
  expect(nearestPlace(places, 900, 900)).toBeUndefined()
})

test('a report opens a prefilled issue and sends nothing itself', () => {
  const link = 'https://example.org/play/#view=-282,-236.4,0,0.1,0,0'
  const address = new URL(reportAddress({ place: 'Nassau Hall', link, clock: '2:30 PM', weather: 'Fair · calm' }))
  expect(address.origin + address.pathname).toMatch(/^https:\/\/github\.com\/[\w-]+\/princeton-explorer\/issues\/new$/)
  expect(address.searchParams.get('title')).toBe('Fix: Nassau Hall')
  const body = address.searchParams.get('body')
  for (const line of ['Place: Nassau Hall', 'View: ' + link, 'Time in the game: 2:30 PM', 'Weather: Fair · calm'])
    expect(body.split('\n')).toContain(line)
  expect(new URL(reportAddress({ link, clock: '', weather: '' })).searchParams.get('title')).toBe('Fix: Princeton campus')
})
