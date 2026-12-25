// Vite prepends revision, files, integrity, site and surveyBytes. Only touch caches belonging to this
// registration, even if another app lives on the same Pages origin.
const scope = self.registration.scope
const prefix = 'princeton-explorer:' + scope + ':'
const entry = new URL('index.html', scope).href
const urls = new Set(
  files.map((file) => (file === 'index.html' ? scope : new URL(file, scope).href)),
)
const hashed = new URL('assets/', scope).href
const data = new URL('data/', scope).href
const packed = new URL(site + 'heights.packed', scope).href
const raw = new URL(site + 'relief.bin', scope).href
const legacy = new URL(self.location.href).searchParams.has('raw')
const nameFor = (id) => prefix + id + (legacy ? ':raw' : '')
const snapshot = nameFor(revision)
const marker = scope + '.offline-edition'

async function missing(cache, keys) {
  const present = new Set((await cache.keys()).map((k) => k.url))
  return keys.filter((key) => !present.has(key))
}

// Safari 16 has service workers but no static Response.json().
function jsonRecord(value) {
  return new Response(JSON.stringify(value), { headers: { 'Content-Type': 'application/json' } })
}

// A cache name on its own is not proof of a successful installation.
// Only activated versions have a sequence number. Recheck every required
// URL before offering a saved copy or opening its document.
async function edition(name, verify = false) {
  if (typeof name !== 'string' || !name.startsWith(prefix)) return
  const record = await caches.match(marker, { cacheName: name })
  if (!record) return
  const saved = await record.json().catch(() => undefined)
  if (
    !Number.isSafeInteger(saved?.sequence) ||
    saved.sequence < 1 ||
    !/^[a-f0-9]{20}$/.test(saved.id) ||
    name !== nameFor(saved.id) ||
    !Array.isArray(saved.keys) ||
    !saved.keys.includes(scope) ||
    !saved.keys.every((key) => typeof key === 'string' && key.startsWith(scope))
  )
    return
  const listed = new Set(saved.keys)
  if (listed.has(raw) === listed.has(packed)) return
  if (
    name === snapshot &&
    ![...urls].every((key) => key === raw || key === packed || listed.has(key))
  )
    return
  if (verify) {
    const cache = await caches.open(name)
    if ((await missing(cache, saved.keys)).length) return
  }
  return saved
}

async function previous(verify = false) {
  const active = await edition(snapshot)
  if (!active) return (await earlierEditions()).last
  return edition(active?.previous, verify)
}

// Campus data aren't content-hashed filenames. Reuse the matching
// versioned navigation downloads, but cache them at stable, scoped keys.
async function saveData(cache, key) {
  const response = await fetch(key + '?v=' + revision, {
    cache: 'force-cache',
    integrity: integrity[key.slice(scope.length)],
  })
  if (!response.ok || response.headers.get('Content-Type')?.includes('text/html'))
    throw Error('Incomplete campus data')
  const check = key === packed || key === raw
  await cache.put(key, check ? response.clone() : response)
  return check ? response : undefined
}

async function saveSurvey(cache) {
  if (!legacy && typeof DecompressionStream !== 'undefined') {
    try {
      const response = await saveData(cache, packed)
      const unpacked = await new Response(
        response.body.pipeThrough(new DecompressionStream('gzip')),
      ).arrayBuffer()
      if (unpacked.byteLength === surveyBytes) return raw
    } catch {
      /* Older browsers can read the original survey. */
    }
  }
  const response = await saveData(cache, raw)
  if ((await response.arrayBuffer()).byteLength !== surveyBytes)
    throw Error('Incomplete terrain survey')
  return packed
}

function bundleRequest(url) {
  return new Request(url, {
    cache: url.startsWith(hashed) ? 'force-cache' : 'reload',
    integrity: integrity[url.slice(scope.length)],
    // Pages redirects index.html. Fetch the directory to avoid a cached
    // redirect that browsers reject as a navigation response.
    redirect: url === scope ? 'error' : 'follow',
  })
}
async function checkEntry(response) {
  if (!response?.ok || !(await response.text()).includes('data-release="' + revision + '"'))
    throw Error('Campus updated during install')
}

async function install() {
  if (await edition(snapshot, true)) return
  const cache = await caches.open(snapshot)
  try {
    const requests = [...urls].filter((url) => !url.startsWith(data)).map(bundleRequest)
    const survey = saveSurvey(cache)
    const results = await Promise.allSettled([
      cache.addAll(requests),
      survey,
      ...[...urls]
        .filter((u) => u.startsWith(data) && u !== raw && u !== packed)
        .map((u) => saveData(cache, u)),
    ])
    const error = results.find((r) => r.status === 'rejected')
    if (error) throw error.reason
    const unused = await survey
    await cache.delete(unused)
    await checkEntry(await cache.match(scope))
    const keys = [...urls].filter((key) => key !== unused)
    await cache.put(marker, jsonRecord({ id: revision, keys }))
  } catch (error) {
    await caches.delete(snapshot)
    throw error
  }
}

// Take over only after a complete release has been verified.
self.addEventListener('install', (event) => event.waitUntil(install().then(() => self.skipWaiting())))
async function earlierEditions() {
  const others = (await caches.keys()).filter((key) => key.startsWith(prefix) && key !== snapshot)
  const versions = await Promise.all(others.map((key) => edition(key, true)))
  const last = versions.filter(Boolean).sort((a, b) => b.sequence - a.sequence)[0]
  return { others, last }
}
async function markActive(cache, last) {
  // The active worker has the original manifest even if the browser
  // evicts the metadata entry alone. Identify the survey we stored.
  const unused = legacy || (await cache.match(raw)) ? packed : raw
  const current = {
    id: revision,
    keys: [...urls].filter((key) => key !== unused),
    sequence: (last?.sequence || 0) + 1,
    previous: last && nameFor(last.id),
  }
  await cache.put(marker, jsonRecord(current))
  return current
}
async function activate() {
  const cache = await caches.open(snapshot)
  const { others, last } = await earlierEditions()
  const current = await markActive(cache, last)
  await Promise.all(
    others.filter((key) => key !== current.previous).map((key) => caches.delete(key)),
  )
  await self.clients.claim()
}
self.addEventListener('activate', (event) => event.waitUntil(activate()))

// A browser can evict an individual file without changing the worker.
// Repair only missing, manifest-listed files from the active release.
// Never clear the existing copy if a request fails or the host has moved on.
async function repair() {
  const saved = await edition(snapshot)
  if (!saved) return
  const cache = await caches.open(snapshot)
  const lost = await missing(cache, saved.keys)
  if (lost.includes(scope)) {
    const response = await fetch(bundleRequest(scope))
    await checkEntry(response.clone())
    await cache.put(scope, response)
  }
  await cache.addAll(lost.filter((key) => key !== scope && urls.has(key)).map(bundleRequest))
}

async function reportEditions(fix) {
  if (!(await edition(snapshot)))
    await markActive(await caches.open(snapshot), (await earlierEditions()).last)
  if (fix) await repair().catch(() => {})
  const [current, prior] = await Promise.all([edition(snapshot, true), previous(true)])
  return {
    current: current?.id,
    previous: prior?.id,
    repairable: !current,
    waiting: !!self.registration.waiting,
  }
}
self.addEventListener('message', (event) => {
  const fix = event.data === 'campus-repair'
  if ((!fix && event.data !== 'campus-editions') || !event.ports[0]) return
  if (fix && !event.source?.url.startsWith(scope)) return
  const port = event.ports[0]
  event.waitUntil(
    reportEditions(fix)
      .then((state) => port.postMessage(state))
      .catch(() => port.postMessage({})),
  )
})

async function recoverEntry() {
  // Never start a newer document under an older worker. The prior
  // version has its own data and chunks and can repair this one.
  const prior = await previous(true)
  if (prior) {
    const page = await caches.match(scope, { cacheName: nameFor(prior.id) })
    if (page) return page
  }
  try {
    const response = await fetch(bundleRequest(scope))
    await checkEntry(response.clone())
    const cache = await caches.open(snapshot)
    await cache.put(scope, response.clone()).catch(() => {})
    return response
  } catch {
    return new Response(
      'This copy of Princeton Explorer is incomplete. Close all campus tabs and reopen online to update.',
      {
        status: 503,
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      },
    )
  }
}
async function serve(request, key, restore, version) {
  let name = snapshot
  if (key === scope && restore) {
    const prior = await previous(true)
    if (prior && (restore === 'previous' || restore === prior.id)) name = nameFor(prior.id)
  } else if (key.startsWith(data) && /^[a-f0-9]{20}$/.test(version) && version !== revision) {
    const prior = await previous()
    // Never combine two surveys in the same document.
    if (prior?.id !== version) return Response.error()
    name = nameFor(prior.id)
  } else if (!urls.has(key)) {
    // A saved edition may have its own Vite chunks. Shared URLs within
    // assets/ are content-hashed, so an identical file can use either copy.
    const prior = await previous()
    if (!prior?.keys.includes(key)) return fetch(request)
    name = nameFor(prior.id)
  }
  const hit = await caches.match(key, { cacheName: name })
  if (hit) return hit
  if (key === scope) return recoverEntry()
  if (key.startsWith(hashed) && name === snapshot) {
    // The current cache may have lost a shared chunk while a complete
    // previous edition remains available offline. Match the exact hash.
    const prior = await previous()
    if (prior?.keys.includes(key)) {
      const shared = await caches.match(key, { cacheName: nameFor(prior.id) })
      if (shared) return shared
    }
  }
  if (key === packed && (legacy || (await edition(name))?.keys.includes(raw)))
    return new Response(null, { status: 204 })
  if (name !== snapshot) return Response.error()
  // A site may already serve the next release at this stable URL.
  return fetch(request, { integrity: integrity[key.slice(scope.length)] })
}
self.addEventListener('fetch', (event) => {
  const request = event.request
  if (request.method !== 'GET' || request.headers.has('range')) return
  const url = new URL(request.url)
  const restore = url.searchParams.get('restore')
  const version = url.searchParams.get('v')
  url.search = url.hash = ''
  const key = url.href === entry ? scope : url.href
  if (!urls.has(key) && !key.startsWith(hashed)) return
  event.respondWith(serve(request, key, restore, version))
})
