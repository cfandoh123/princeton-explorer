// Capture the one-use browser prompt even while the campus is loading.
let offer
let installed = matchMedia('(display-mode: standalone)').matches || navigator.standalone
let offline = 'Saving campus…'

window.addEventListener('beforeinstallprompt', event => {
  event.preventDefault()
  offer = event
  refresh()
})
window.addEventListener('appinstalled', () => {
  installed = true
  offer = null
  refresh()
})

function refresh() {
  const button = document.querySelector('#install')
  if (!button) return
  button.disabled = !!installed
  button.querySelector('span').textContent = installed ? 'App installed' : 'Install app'
  button.querySelector('small').textContent = offline
}

function activated(worker) {
  return new Promise((resolve, reject) => {
    const changed = () => {
      if (worker.state === 'activated') resolve()
      if (worker.state === 'redundant') reject()
    }
    worker.addEventListener('statechange', changed)
    changed()
  })
}

// Check on entry, even if another window is keeping the old app open.
// Once play has started, let the visitor choose when to leave the scene.
export async function checkForUpdate() {
  const service = navigator.serviceWorker
  if (!service) return
  let controller = service.controller
  service.addEventListener('controllerchange', () => {
    const previous = controller
    controller = service.controller
    if (!previous || !controller || previous === controller) return
    if (document.querySelector('#loading')) return location.reload()
    if (document.querySelector('#campusUpdate')) return
    const button = document.createElement('button')
    button.id = 'campusUpdate'
    button.textContent = 'Update ready · Reload'
    button.onclick = () => location.reload()
    document.body.append(button)
  })

  async function check() {
    if (!service.controller || !navigator.onLine) return
    try {
      const registration = await service.getRegistration('./')
      if (!registration) return
      if (!registration.installing) await registration.update()
      const next = registration.installing || registration.waiting
      if (next) await activated(next)
    } catch {
      // Offline, or the new snapshot failed. Keep the current campus.
    }
  }
  window.addEventListener('online', check)
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) check()
  })
  window.setInterval(() => {
    if (!document.hidden) check()
  }, 30 * 60 * 1000)
  // Don't hold up startup on a slow or disconnected network.
  await Promise.race([check(), new Promise(resolve => setTimeout(resolve, 2500))])
}

// Ask only the worker controlling this tab. A previous release may not
// implement edition discovery yet. Never hold up the rest of the panel.
export function editions(fix = false, worker = navigator.serviceWorker?.controller) {
  if (!worker) return Promise.resolve()
  return new Promise((resolve) => {
    const { port1, port2 } = new MessageChannel()
    const timer = setTimeout(done, fix ? 25000 : 3200)
    function done(state) {
      clearTimeout(timer)
      port1.close()
      resolve(state)
    }
    port1.onmessage = (event) => done(event.data)
    try {
      worker.postMessage(fix ? 'campus-repair' : 'campus-editions', [port2])
    } catch {
      done()
    }
  })
}

function updateOffline(saved) {
  const release = document.documentElement.dataset.release
  if (release && (saved?.current === release || saved?.previous === release)) offline = 'Ready offline'
  else offline = saved?.repairable ? 'Offline copy incomplete' : 'Offline unavailable'
  refresh()
}

export async function saveCampus() {
  try {
    const raw = typeof DecompressionStream === 'undefined'
    const registration = await navigator.serviceWorker.register(raw ? './sw.js?raw' : './sw.js', { updateViaCache: 'none' })
    const worker = registration.installing
    if (!registration.active && worker) await activated(worker)
    updateOffline(await editions(false, registration.active))
  } catch {
    offline = 'Offline unavailable'
    refresh()
  }
}

function instructions() {
  if (!window.isSecureContext) return 'Open this page on HTTPS or localhost to install it.'
  const agent = navigator.userAgent
  if (/iPhone|iPad|iPod/.test(agent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1))
    return 'In Safari, choose Share → Add to Home Screen. Turn on Open as Web App if shown, then tap Add.'
  if (/Android/.test(agent)) return 'In Chrome, open the ⋮ menu and choose Add to Home screen → Install.'
  if (/Edg\//.test(agent)) return 'In Edge, open the … menu and choose Apps → Install this site as an app.'
  if (/Chrome\//.test(agent)) return 'Use the install icon in the address bar, or open the ⋮ menu and choose Cast, save, and share → Install page as app.'
  if (/Safari\//.test(agent)) return 'In Safari on macOS Sonoma or later, choose File → Add to Dock.'
  return 'Open this page in Chrome or Edge and choose Install from the address bar, or use File → Add to Dock in Safari on Mac.'
}

export function installButton(button) {
  refresh()
  if (navigator.serviceWorker?.controller) editions().then(updateOffline)
  button.onclick = async () => {
    const help = document.querySelector('#installHelp')
    const prompt = offer
    if (prompt) {
      offer = null
      help.hidden = true
      try {
        await prompt.prompt()
        // Only appinstalled confirms that installation completed.
        await prompt.userChoice
        return
      } catch {
        // A suppressed or expired prompt can still have a browser menu route.
      }
    }
    help.textContent = instructions()
    help.hidden = !help.hidden
  }
}
