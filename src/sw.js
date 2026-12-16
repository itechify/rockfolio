// Keeps the catalog, its photographs and the parts of the map already visited available without
// a signal. The build fills in the two constants and writes this file beside index.html.
const VERSION = '__VERSION__'
const SHELL_FILES = __SHELL__
// Every site on this host shares one cache storage, so names carry a prefix.
const PREFIX = 'rockfolio-'
const SHELL = PREFIX + 'shell-' + VERSION
const limits = { photos: 1500, terrain: 600, tiles: 900, trails: 100 }

self.addEventListener('install', (event) => {
  self.skipWaiting()
  event.waitUntil(
    caches
      .open(SHELL)
      // Hashed files can come from the browser cache. The page itself must be current.
      .then((cache) =>
        cache.addAll(
          SHELL_FILES.map((file) => new Request(file, { cache: file === './' ? 'reload' : 'default' })),
        ),
      ),
  )
})
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) => {
        const older = names.filter((n) => n.startsWith(PREFIX + 'shell-') && n !== SHELL)
        // A page that is still open may yet ask for a file of the last version, such as the map.
        return Promise.all(older.slice(0, -1).map((n) => caches.delete(n)))
      })
      .then(() => self.clients.claim()),
  )
})

// Hosts may vary responses by origin, which would hide files cached by the worker from the page.
const lookup = (cacheName) => ({ cacheName, ignoreVary: true })
async function store(name, key, response) {
  const cache = await caches.open(PREFIX + name)
  await cache.put(key, response)
  const keys = await cache.keys()
  // The oldest entries come first.
  await Promise.all(keys.slice(0, Math.max(0, keys.length - limits[name])).map((k) => cache.delete(k)))
}
/** Areas kept for a trip have caches of their own, which later browsing can't push out. */
async function find(name, key) {
  const hit = await caches.match(key, lookup(PREFIX + name))
  if (hit) return hit
  for (const other of await caches.keys()) {
    const kept = other.startsWith(PREFIX + 'area-') && (await caches.match(key, lookup(other)))
    if (kept) return kept
  }
}
const after = (seconds) => new Promise((resolve) => setTimeout(resolve, seconds * 1000))
async function cacheFirst(event, name, key = event.request) {
  const hit = await find(name, key)
  if (hit) return hit
  const response = await fetch(event.request)
  if (response.ok) event.waitUntil(store(name, key, response.clone()).catch(() => {}))
  return response
}
/** With one bar of signal a request can hang for minutes, so a stored copy doesn't wait for it. */
async function networkFirst(event, name, key) {
  const fresh = fetch(event.request).then((response) => {
    if (response.ok) event.waitUntil(store(name, key, response.clone()).catch(() => {}))
    return response
  })
  event.waitUntil(fresh.catch(() => {}))
  const hit = await find(name, key)
  if (!hit) return fresh
  return Promise.race([fresh.catch(() => hit), after(3).then(() => hit)])
}
/** The stored app, opened at the place this address names. */
function storedPage(url) {
  // Climbs and areas have pages of their own, but the stored app can open the same place.
  const { scope } = self.registration
  const path = decodeURI(url.pathname).replace(/%7E/gi, '~')
  const link = path.match(/\/((?:climb|compare)\/[\w~-]+)\/?$/)
  if (link) return Response.redirect(scope + '#' + link[1])
  const area = path.match(/\/area\/(\w+)\/([\w-]+)\/?$/)
  if (area) return Response.redirect(scope + '?channel=' + area[1] + '&area=' + area[2])
  return caches.match('./', lookup(SHELL))
}
const appFile = async (request) =>
  (await caches.match(request, lookup(SHELL))) ??
  (await caches.match(request, { ignoreVary: true })) ??
  fetch(request)
async function openPage(request, url) {
  // A page kept by the browser from before an update would ask for files that are gone.
  const fresh = fetch(request, { cache: 'no-cache' })
  const slow = after(4).then(async () => (await storedPage(url)) ?? fresh)
  try {
    return await Promise.race([fresh, slow])
  } catch (error) {
    const page = await storedPage(url)
    if (page) return page
    throw error
  }
}

self.addEventListener('fetch', (event) => {
  const { request } = event
  // Areas being kept store their own files.
  if (request.method !== 'GET' || request.cache === 'force-cache') return
  const url = new URL(request.url)
  if (request.mode === 'navigate') {
    if (url.href.startsWith(self.registration.scope)) event.respondWith(openPage(request, url))
    return
  }
  if (url.origin === self.location.origin) {
    if (/\/(small|thumbs)\//.test(url.pathname)) event.respondWith(cacheFirst(event, 'photos'))
    else if (/\/trails\//.test(url.pathname)) event.respondWith(networkFirst(event, 'trails', request))
    else event.respondWith(appFile(request))
    return
  }
  if (url.href.startsWith('https://s3.amazonaws.com/elevation-tiles-prod/'))
    event.respondWith(cacheFirst(event, 'terrain'))
  // Tile addresses change with each map release. Offline, any release will do.
  if (url.hostname === 'tiles.openfreemap.org')
    event.respondWith(networkFirst(event, 'tiles', url.href.replace(/\/planet\/\w+\//, '/planet/')))
})
