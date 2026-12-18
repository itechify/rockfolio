// Keeps the catalog, its photographs and the parts of the map already visited available without
// a signal. The build fills in the two constants and writes this file beside index.html.
const VERSION = '__VERSION__'
const SHELL_FILES = __SHELL__
// Every site on this host shares one cache storage, so names carry a prefix.
const PREFIX = 'rockfolio-'
const SHELL = PREFIX + 'shell-' + VERSION
const TRIPS = PREFIX + 'trips'
const MOVED = PREFIX + 'moved'
const limits = { photos: 1500, terrain: 600, tiles: 900, trails: 100 }

async function install() {
  const cache = await caches.open(SHELL)
  // Hashed files can come from the browser cache. The page itself must be current.
  const page = await fetch('./', { cache: 'reload' })
  if (!page.ok) throw new Error('The page is unavailable')
  // A CDN edge can still hand out the last deploy's page beside this worker. Stored together,
  // that page would ask for files this shell doesn't have and break without a signal. Fail
  // instead: the browser tries again on the next visit, and the last shell stays in charge.
  for (const [file] of (await page.clone().text()).matchAll(/\.\/assets\/[^"'\s)]+/g))
    if (!SHELL_FILES.includes(file)) throw new Error('The page belongs to another version')
  await cache.addAll(SHELL_FILES.filter((file) => file !== './'))
  // Last, so a shell with a page is a complete one.
  await cache.put('./', page)
}
self.addEventListener('install', (event) => {
  self.skipWaiting()
  event.waitUntil(
    install().catch(async (error) => {
      // An empty cache would otherwise pass for the newest shell, and at the next update push
      // out the one that open pages still use. The version is a hash of this file's contents,
      // so no active worker shares this cache.
      await caches.delete(SHELL)
      throw error
    }),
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
/** Areas kept for a trip have caches of their own, which later browsing can't push out.
 * Each file has one copy, so say which cache holds it. */
async function locate(name, key) {
  for (const cacheName of [TRIPS, PREFIX + name]) {
    const response = await caches.match(key, lookup(cacheName))
    if (response) return { response, cacheName }
  }
  for (const other of await caches.keys()) {
    if (!other.startsWith(PREFIX + 'area-')) continue
    const response = await caches.match(key, lookup(other))
    if (response) return { response, cacheName: other }
  }
}
const find = async (name, key) => (await locate(name, key))?.response
/** A newer copy replaces the stored one where it is. A trip's copy isn't also kept for browsing. */
async function renew(name, key, response, where) {
  if (!where || where === PREFIX + name) return store(name, key, response)
  if (where !== TRIPS) return
  // Pages add and remove trip files while holding this lock. Replace a file only while a trip still
  // has it, or a removed trip would leave it behind.
  const replace = async () => {
    if (!(await caches.has(TRIPS))) return
    const trips = await caches.open(TRIPS)
    if (await trips.match(key, { ignoreVary: true })) await trips.put(key, response)
  }
  const locks = self.navigator?.locks
  await (locks ? locks.request(TRIPS, replace) : replace())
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
  const stored = locate(name, key)
  const fresh = fetch(event.request).then((response) => {
    // Copy before the page can start reading the body.
    const copy = response.ok && response.clone()
    if (copy)
      event.waitUntil(stored.then((found) => renew(name, key, copy, found?.cacheName)).catch(() => {}))
    return response
  })
  event.waitUntil(fresh.catch(() => {}))
  const hit = (await stored)?.response
  if (!hit) return fresh
  // A server error is no better than no signal while a good copy is on hand.
  const answer = fresh.then(
    (response) => (response.ok ? response : hit),
    () => hit,
  )
  return Promise.race([answer, after(3).then(() => hit)])
}
// Tile addresses change with each map release. Offline, any release will do.
const tileKey = (url) => url.href.replace(/\/planet\/[\w-]+\/(?=\d+\/\d+\/\d+)/, '/planet/')
const terrain = 'https://s3.amazonaws.com/elevation-tiles-prod/'
const earth = 'https://tiles.openfreemap.org'
const photo = (url) =>
  url.href.startsWith(self.registration.scope) && /\/(small|thumbs)\//.test(url.pathname)

/** Fill only holes left by the first load. Prefer the browser's HTTP cache for these replays. */
async function backfill(href, trip, signal) {
  const url = new URL(href)
  const name = photo(url)
    ? 'photos'
    : url.origin === earth
      ? 'tiles'
      : href.startsWith(terrain)
        ? 'terrain'
        : href.startsWith(self.registration.scope + 'trails/')
          ? 'trails'
          : null
  if (!name) return
  const key = name === 'tiles' ? tileKey(url) : href
  const found = await locate(name, key)
  const hit = found?.response
  if (hit && !trip) return
  // Only keep OpenFreeMap detail already seen. MapLibre tiles our own walking map locally.
  if (trip && name === 'tiles' && !hit) return
  const response = hit ?? (await fetch(href, { cache: 'force-cache', signal }))
  if (!response.ok) throw new Error('Download failed')
  if (!trip) await store(name, key, response)
  else {
    await trip.put(key, response)
    // Move a browsing copy rather than keep the same file twice. Note where it came from, so that
    // removing the trip hands it back instead of losing what was seen (downloadTrip.ts).
    if (found?.cacheName === PREFIX + name) {
      await (await caches.open(MOVED)).put(key, new Response(found.cacheName))
      await (await caches.open(found.cacheName)).delete(key, { ignoreVary: true })
    }
  }
  return key
}

/** Runs until it is done, `signal` stops it, or it takes too long. AbortSignal.any needs iOS 17.4. */
async function within(ms, signal, work) {
  const control = new AbortController()
  const stop = () => control.abort(signal.reason)
  const timer = setTimeout(() => control.abort(new DOMException('Too slow', 'TimeoutError')), ms)
  signal.addEventListener('abort', stop)
  try {
    return await work(control.signal)
  } finally {
    clearTimeout(timer)
    signal.removeEventListener('abort', stop)
  }
}
/** A trip uses the same backfill, but stores one durable copy across all itineraries.
 * Acknowledge cancellation only once the last cache write has settled. */
async function download(urls, port) {
  const control = new AbortController()
  port.onmessage = () => control.abort()
  let error
  try {
    const trip = await caches.open(TRIPS)
    const pending = new Set(urls).values()
    const next = async () => {
      try {
        for (const href of pending) {
          if (control.signal.aborted) return
          const key = await within(30000, control.signal, (signal) => backfill(href, trip, signal))
          if (key) port.postMessage({ key })
        }
      } catch (e) {
        if (!control.signal.aborted) error = e.name
        control.abort()
      }
    }
    await Promise.all(Array.from({ length: 4 }, next))
  } catch (e) {
    error = e.name
  }
  port.postMessage({ done: true, error })
  port.close()
}
self.addEventListener('message', (event) => {
  if (event.data?.type === 'trip' && Array.isArray(event.data.urls) && event.ports[0]) {
    event.waitUntil(download(event.data.urls, event.ports[0]))
    return
  }
  if (event.data?.type !== 'first-view' || !Array.isArray(event.data.urls)) return
  const pending = new Set(event.data.urls.slice(0, 128)).values()
  const next = async () => {
    for (const href of pending) await backfill(href).catch(() => {})
  }
  event.waitUntil(Promise.all(Array.from({ length: 4 }, next)))
})

/** The stored app, opened at the place this address names. */
async function storedPage(url) {
  // Climbs and areas have pages of their own, but the stored app can open the same place.
  const { scope } = self.registration
  const path = decodeURI(url.pathname).replace(/%7E/gi, '~')
  // Only the page sees the fragment with the marked starts and partner. Keep the
  // navigation URL intact and resolve the shell's relative assets from the site root.
  if (/\/compare\/[\w~-]+\/?$/.test(path)) {
    const shell = await caches.match('./', lookup(SHELL))
    if (!shell) return
    const base = path.endsWith('/') ? '../../' : '../'
    return new Response((await shell.text()).replace('<head>', `<head><base href="${base}">`), {
      headers: { 'Content-Type': 'text/html; charset=utf-8' },
    })
  }
  const link = path.match(/\/(climb\/[\w~-]+)\/?$/)
  if (link) return Response.redirect(scope + '#' + link[1])
  const area = path.match(/\/area\/(\w+)\/([\w-]+)\/?$/)
  if (area) return Response.redirect(scope + '?channel=' + area[1] + '&area=' + area[2])
  // A link that lost its end has no page, and the stored one only finds its files from the root.
  if (!/^(index\.html)?$/.test(url.pathname.slice(new URL(scope).pathname.length)))
    return Response.redirect(scope)
  return caches.match('./', lookup(SHELL))
}
const appFile = async (request) =>
  (await caches.match(request, lookup(SHELL))) ??
  (await caches.match(request, { ignoreVary: true })) ??
  fetch(request)
async function openPage(request, url) {
  // A page kept by the browser from before an update would ask for files that are gone.
  // A legacy Saved link still needs its original URL in the page for migration.
  // Fetch the same static shell without sending the search to the host.
  const params = url.searchParams
  const legacy = params.has('q') && (params.get('page')?.toLowerCase() === 'saved' || params.has('list'))
  if (legacy) params.delete('q')
  const fresh = fetch(legacy ? url : request, { cache: 'no-cache' }).then(async (response) =>
    // A host or a carrier's proxy in trouble answers with its own error page. The stored app
    // serves better. A missing page (404) stays, since the stored app has nothing to show for it.
    response.status >= 500 ? ((await storedPage(url)) ?? response) : response,
  )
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
    if (photo(url)) event.respondWith(cacheFirst(event, 'photos'))
    else if (/\/trails\//.test(url.pathname)) event.respondWith(networkFirst(event, 'trails', request))
    else event.respondWith(appFile(request))
    return
  }
  if (url.href.startsWith(terrain)) event.respondWith(cacheFirst(event, 'terrain'))
  if (url.origin === earth) event.respondWith(networkFirst(event, 'tiles', tileKey(url)))
})
