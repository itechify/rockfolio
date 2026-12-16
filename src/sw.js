// Keeps the catalog, its photographs and the parts of the map already visited available without
// a signal. The build fills in the two constants and writes this file beside index.html.
const VERSION = '__VERSION__'
const SHELL_FILES = __SHELL__
// Every site on this host shares one cache storage, so names carry a prefix.
const PREFIX = 'rockfolio-'
const SHELL = PREFIX + 'shell-' + VERSION
const limits = { photos: 1500, terrain: 600, tiles: 900 }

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
      .then((names) =>
        Promise.all(
          names
            .filter((n) => n.startsWith(PREFIX + 'shell-') && n !== SHELL)
            .map((n) => caches.delete(n)),
        ),
      )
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
async function cacheFirst(event, name, key = event.request) {
  const hit = await caches.match(key, lookup(PREFIX + name))
  if (hit) return hit
  const response = await fetch(event.request)
  if (response.ok) event.waitUntil(store(name, key, response.clone()).catch(() => {}))
  return response
}
async function networkFirst(event, name, key) {
  try {
    const response = await fetch(event.request)
    if (response.ok) event.waitUntil(store(name, key, response.clone()).catch(() => {}))
    return response
  } catch (error) {
    const hit = await caches.match(key, lookup(PREFIX + name))
    if (hit) return hit
    throw error
  }
}
async function openPage(request, url) {
  try {
    // A page kept by the browser from before an update would ask for files that are gone.
    return await fetch(request, { cache: 'no-cache' })
  } catch (error) {
    // Climbs and areas have pages of their own, but the stored app can open the same place.
    const { scope } = self.registration
    const path = decodeURI(url.pathname).replace(/%7E/gi, '~')
    const link = path.match(/\/((?:climb|compare)\/[\w~-]+)\/?$/)
    if (link) return Response.redirect(scope + '#' + link[1])
    const area = path.match(/\/area\/(\w+)\/([\w-]+)\/?$/)
    if (area) return Response.redirect(scope + '?channel=' + area[1] + '&area=' + area[2])
    const page = await caches.match('./', lookup(SHELL))
    if (page) return page
    throw error
  }
}

self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET') return
  const url = new URL(request.url)
  if (request.mode === 'navigate') {
    if (url.href.startsWith(self.registration.scope)) event.respondWith(openPage(request, url))
    return
  }
  if (url.origin === self.location.origin) {
    if (/\/(small|thumbs)\//.test(url.pathname)) event.respondWith(cacheFirst(event, 'photos'))
    else event.respondWith(caches.match(request, lookup(SHELL)).then((hit) => hit ?? fetch(request)))
    return
  }
  if (url.href.startsWith('https://s3.amazonaws.com/elevation-tiles-prod/'))
    event.respondWith(cacheFirst(event, 'terrain'))
  // Tile addresses change with each map release. Offline, any release will do.
  if (url.hostname === 'tiles.openfreemap.org')
    event.respondWith(networkFirst(event, 'tiles', url.href.replace(/\/planet\/\w+\//, '/planet/')))
})
