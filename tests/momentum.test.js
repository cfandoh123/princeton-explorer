import { expect, test } from 'vitest'
import { roll, stopRolling } from '../src/momentum'

for (const cart of [false, true]) {
  const vehicle = cart ? 'cart' : 'bike'
  function simulate(hz, segments) {
    let distance = 0
    const p = {}
    for (const [seconds, gas, fast = false, braking = false] of segments)
      for (let i = 0; i < Math.round(seconds * hz); i++)
        distance += roll(p, 1 / hz, gas, fast, braking, cart)
    return { distance, speed: p.speed }
  }
  test(vehicle + ' eases into a ride and comes to a complete stop after release', () => {
    const p = {}
    const first = roll(p, 1 / 60, 1, false, false, cart)
    expect(first).toBeGreaterThan(0)
    expect(first).toBeLessThan(0.02)
    expect(p.speed).toBeLessThan(2)
    const { distance, speed } = simulate(60, [
      [2, 1],
      [2, 0],
    ])
    expect(speed).toBe(0)
    expect(distance).toBeCloseTo(22, 4)
  })
  test(vehicle + ' can coast, brake earlier, and stop before backing up', () => {
    const p = { speed: 11 }
    const coast = simulate(60, [
      [2, 1],
      [2, 0],
    ])
    const brake = simulate(60, [
      [2, 1],
      [2, 1, false, true],
    ])
    expect(brake.distance).toBeLessThan(coast.distance - 0.8)
    expect(brake.speed).toBe(0)
    for (let i = 0; i < 5; i++) expect(roll(p, 1 / 60, -1, false, false, cart)).toBeGreaterThan(0)
    for (let i = 0; i < 9; i++) roll(p, 1 / 60, -1, false, false, cart)
    expect(p.speed).toBe(0)
    for (let i = 0; i < 90; i++) roll(p, 1 / 60, -1, true, false, cart)
    expect(p.speed).toBeCloseTo(-5.5, 1)
    stopRolling(p)
    expect(roll(p, 0.16, 0, false, false, cart)).toBe(0)
    expect(p.speed).toBe(0)
  })
  test(
    vehicle +
      ' travels the same distance under release, reversal, sprint and braking at different refresh rates',
    () => {
      const journey = [
        [1, 1],
        [1, 1, true],
        [0.2, 0],
        [0.4, -1],
        [1, -1],
        [0.2, 1, false, true],
        [0.6, 0.35],
        [0.2, 1],
      ]
      const reference = simulate(120, journey)
      for (const hz of [10, 30, 60, 90]) {
        const result = simulate(hz, journey)
        expect(result.distance).toBeCloseTo(reference.distance, 3)
        expect(result.speed).toBeCloseTo(reference.speed, 3)
      }
    },
  )
  test(
    vehicle + ' braking beats a coast from the first frame to a full stop at sprint speed',
    () => {
      for (const speed of [5.5, 11, 22]) {
        const braked = { speed },
          released = { speed }
        let stop = 0,
          rollout = 0
        for (let i = 0; i < 90; i++) {
          stop += roll(braked, 1 / 60, 1, true, true, cart)
          rollout += roll(released, 1 / 60, 0, false, false, cart)
          expect(stop).toBeLessThan(rollout)
        }
        expect(braked.speed).toBe(0)
        expect(stop).toBeLessThan(rollout * 0.75)
      }
    },
  )
  test(
    vehicle + ' caps combined touch and keyboard input, and a partial joystick can creep',
    () => {
      const rider = { speed: 6.8 }
      expect(roll(rider, 0.16, -1, false, false, cart)).toBeGreaterThan(0)
      expect(rider.speed).toBe(0)
      expect(roll(rider, 0.01, 1, false, false, cart)).toBeGreaterThan(0)
      expect(roll({}, 1 / 120, 0.001, false, false, cart)).toBeGreaterThan(0)
      expect(simulate(30, [[3, 2, true]]).speed).toBe(22)
      expect(simulate(30, [[3, 0.17]]).speed).toBeCloseTo(1.87, 3)
      const p = { speed: 11 }
      expect(roll(p, 0, 0, false, true, cart)).toBe(0)
      expect(p.speed).toBe(11)
      expect(roll(p, 0.16, 0, false, true, cart)).toBeLessThan(1.15)
    },
  )
}
