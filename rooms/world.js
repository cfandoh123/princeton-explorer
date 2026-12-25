import { environment, changeEnvironment } from './clock.js'

// What a room shares besides its visitors: the time of day and the weather.
export function createWorld(wall) {
  return environment(wall)
}

export function worldCommand(s, p, msg, now, wall) {
  if (msg.type === 'environment')
    return s.host === p.id && changeEnvironment(s.world, msg, now, wall)
  return false
}
