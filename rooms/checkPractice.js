import { protocol } from '../src/together/protocol.js'

export default async function checkPractice(config) {
  const origin = config.projects[0].use.baseURL
  const response = await fetch(origin + '/_room/status', {
    headers: { Origin: origin },
    signal: AbortSignal.timeout(10000),
    redirect: 'error',
  })
  const status = response.ok && (await response.json())
  if (status.service !== 'campus-practice' || status.protocol !== protocol || !status.colo)
    throw Error('Start the configured Cloudflare gateway with npm run rooms:cloud')
  console.log('Cloudflare practice gateway confirmed at ' + status.colo + ' · ' + protocol)
}
