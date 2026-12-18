// The service worker's caching rules, run against an in-memory Cache Storage and a scripted
// network. Browser checks in published.mjs cover the same worker on the built site.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'

const scope = 'https://example.org/rockfolio/'
const source = readFileSync(new URL('../src/sw.js', import.meta.url), 'utf8')
const href = (input) => new URL(String(input?.url ?? input), scope).href

class Cache {
  entries = new Map()
  async put(key, response) {
    // A replaced entry moves to the end, as in browsers.
    this.entries.delete(href(key))
    this.entries.set(href(key), response.clone())
  }
  async match(key) {
    return this.entries.get(href(key))?.clone()
  }
  async delete(key) {
    return this.entries.delete(href(key))
  }
  async keys() {
    return [...this.entries.keys()].map((url) => new Request(url))
  }
  async addAll(requests) {
    const responses = await Promise.all(requests.map((r) => env.fetch(r)))
    if (responses.some((r) => !r.ok)) throw new TypeError('addAll failed')
    for (const [i, r] of responses.entries()) await this.put(requests[i], r)
  }
}

let env
/** A fresh worker, built from src/sw.js with the given version and shell files. */
function worker({ version = 'v2', shell = ['./', './assets/app-2.js'], network = {} } = {}) {
  const stores = new Map()
  const listeners = {}
  const caches = {
    async open(name) {
      if (!stores.has(name)) stores.set(name, new Cache())
      return stores.get(name)
    },
    has: async (name) => stores.has(name),
    delete: async (name) => stores.delete(name),
    keys: async () => [...stores.keys()],
    async match(key, { cacheName } = {}) {
      for (const [name, cache] of stores)
        if (!cacheName || cacheName === name) {
          const hit = await cache.match(key)
          if (hit) return hit
        }
    },
  }
  const requests = []
  env = {
    requests,
    stores,
    network,
    /** Answers from `network`: a Response, a function returning one, or missing for offline. */
    async fetch(input) {
      const url = href(input)
      requests.push(url)
      const answer = env.network[url]
      if (!answer) throw new TypeError('Failed to fetch')
      return typeof answer === 'function' ? answer() : answer.clone()
    },
  }
  const self = {
    addEventListener: (type, listener) => (listeners[type] = listener),
    skipWaiting() {},
    clients: { claim: async () => {} },
    registration: { scope },
    location: new URL(scope + 'sw.js'),
  }
  vm.runInNewContext(
    source.replace('__VERSION__', version).replace('__SHELL__', JSON.stringify(shell)),
    {
      self,
      caches,
      fetch: env.fetch,
      Request,
      Response,
      URL,
      AbortController,
      // As on an iPhone 8, whose last Safari has no AbortSignal.any.
      AbortSignal: {},
      DOMException,
      clearTimeout,
      // Keep the worker's three- and four-second waits short.
      setTimeout: (fn, ms) => setTimeout(fn, ms / 100),
    },
  )
  /** Dispatch an event and wait for everything it asked to wait for. */
  async function dispatch(type, init = {}) {
    const waits = []
    let response
    const event = {
      ...init,
      waitUntil: (p) => waits.push(p),
      respondWith: (p) => (response = p),
    }
    listeners[type](event)
    const answer = await response
    // waitUntil can be called while settling, so drain until nothing new arrives.
    for (let done = 0; done < waits.length; done = waits.length) await Promise.allSettled(waits)
    return { answer, waits, responded: response !== undefined }
  }
  const get = (url, init = {}) =>
    dispatch('fetch', { request: { url, method: 'GET', mode: 'cors', cache: 'default', ...init } })
  return { caches, stores, dispatch, get, env }
}
const page = (assets) =>
  new Response(
    '<html><head>' + assets.map((a) => `<script src="${a}"></script>`).join('') + '</head></html>',
    { headers: { 'content-type': 'text/html' } },
  )
const ok = (body = 'ok') => new Response(body)

test('install stores a complete shell, with the page last', async () => {
  const sw = worker({
    network: { [scope]: page(['./assets/app-2.js']), [scope + 'assets/app-2.js']: ok('app') },
  })
  await sw.dispatch('install')
  const shell = sw.stores.get('rockfolio-shell-v2')
  assert.deepEqual(
    (await shell.keys()).map((r) => r.url),
    [scope + 'assets/app-2.js', scope],
  )
})

test('install refuses a page from another deploy and leaves no shell behind', async () => {
  // A CDN still serving yesterday's page beside today's worker.
  const sw = worker({
    network: { [scope]: page(['./assets/app-1.js']), [scope + 'assets/app-2.js']: ok() },
  })
  const { waits } = await sw.dispatch('install')
  await assert.rejects(waits[0], /another version/)
  assert.equal(sw.stores.has('rockfolio-shell-v2'), false)
})

test('a failed install leaves no empty shell to pass for the newest', async () => {
  const sw = worker({ network: { [scope]: page(['./assets/app-2.js']) } })
  const { waits } = await sw.dispatch('install')
  await assert.rejects(waits[0])
  assert.deepEqual([...sw.stores.keys()], [])
})

test('activation keeps the last shell for open tabs and every trip', async () => {
  const sw = worker()
  for (const name of [
    'rockfolio-shell-v0',
    'rockfolio-trips',
    'rockfolio-trip-index',
    'rockfolio-photos',
    'rockfolio-area-jaredsartini-bishop',
    'rockfolio-shell-v1',
    'rockfolio-shell-v2',
  ])
    await sw.caches.open(name)
  await (await sw.caches.open('rockfolio-shell-v1')).put(scope + 'assets/lazy-1.js', ok('old'))
  await sw.dispatch('activate')
  assert.deepEqual(
    [...sw.stores.keys()],
    [
      'rockfolio-trips',
      'rockfolio-trip-index',
      'rockfolio-photos',
      'rockfolio-area-jaredsartini-bishop',
      'rockfolio-shell-v1',
      'rockfolio-shell-v2',
    ],
  )
  // A tab still on the last version can open a lazy view without a signal.
  const { answer } = await sw.get(scope + 'assets/lazy-1.js')
  assert.equal(await answer.text(), 'old')
})

test('error responses are passed on but never stored', async () => {
  const photo = scope + 'thumbs/abc.webp'
  const tile = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/10/1/2.png'
  const sw = worker({
    network: {
      [photo]: new Response('gone', { status: 404 }),
      [tile]: () => new Response('', { status: 503 }),
    },
  })
  assert.equal((await sw.get(photo)).answer.status, 404)
  assert.equal((await sw.get(tile)).answer.status, 503)
  assert.deepEqual([...sw.stores.keys()], [])
})

test('a stored tile beats a server error', async () => {
  const sw = worker()
  const tile = 'https://tiles.openfreemap.org/planet/20260101/14/1/2.pbf'
  await (
    await sw.caches.open('rockfolio-tiles')
  ).put('https://tiles.openfreemap.org/planet/14/1/2.pbf', ok('stored'))
  sw.env.network[tile] = () => new Response('busy', { status: 502 })
  assert.equal(await (await sw.get(tile)).answer.text(), 'stored')
})

test('a trip keeps one copy of each file', async () => {
  const thumb = scope + 'thumbs/abc.webp'
  const trail = scope + 'trails/bishop.json'
  const sw = worker({ network: { [trail]: () => ok('new trail') } })
  await (await sw.caches.open('rockfolio-photos')).put(thumb, ok('photo'))
  // Pinning a photo seen while browsing moves it.
  const messages = []
  const port = { postMessage: (m) => messages.push({ ...m }), close() {} }
  await sw.dispatch('message', { data: { type: 'trip', urls: [thumb] }, ports: [port] })
  assert.deepEqual(messages, [{ key: thumb }, { done: true, error: undefined }])
  assert.equal(await (await sw.caches.open('rockfolio-photos')).match(thumb), undefined)
  // Removing the trip hands it back to browsing (downloadTrip.ts reads this note).
  assert.equal(await (await sw.stores.get('rockfolio-moved').match(thumb)).text(), 'rockfolio-photos')
  assert.equal(await (await sw.get(thumb)).answer.text(), 'photo')
  // A newer trail replaces the trip's copy instead of adding a browsing one.
  await (await sw.caches.open('rockfolio-trips')).put(trail, ok('old trail'))
  assert.equal(await (await sw.get(trail)).answer.text(), 'new trail')
  assert.equal(sw.stores.has('rockfolio-trails'), false)
  assert.equal(await (await sw.stores.get('rockfolio-trips').match(trail)).text(), 'new trail')
  // A trail removed with its trip isn't brought back by a late response.
  await sw.stores.get('rockfolio-trips').delete(trail)
  await sw.get(trail)
  assert.equal(await sw.stores.get('rockfolio-trips').match(trail), undefined)
})

test('a quota error ends a trip download and names the cause', async () => {
  const files = ['a', 'b', 'c'].map((id) => scope + 'small/' + id + '.webp')
  const sw = worker({ network: Object.fromEntries(files.map((f) => [f, ok()])) })
  const trips = await sw.caches.open('rockfolio-trips')
  trips.put = async () => {
    throw new DOMException('Full', 'QuotaExceededError')
  }
  const messages = []
  const port = { postMessage: (m) => messages.push({ ...m }), close() {} }
  await sw.dispatch('message', { data: { type: 'trip', urls: files }, ports: [port] })
  assert.deepEqual(messages, [{ done: true, error: 'QuotaExceededError' }])
})

test('without a signal, every published address opens the stored app', async () => {
  const sw = worker()
  await (await sw.caches.open('rockfolio-shell-v2')).put(scope, page(['./assets/app-2.js']))
  const open = (path) => sw.get(scope + path, { mode: 'navigate' }).then((r) => r.answer)
  assert.equal((await open('climb/abc~2/')).headers.get('location'), scope + '#climb/abc~2')
  assert.equal(
    (await open('area/jaredsartini/horse-pens-40/')).headers.get('location'),
    scope + '?channel=jaredsartini&area=horse-pens-40',
  )
  for (const path of ['?list=abc&channel=jaredsartini', '?channel=boulderinggems', ''])
    assert.match(await (await open(path)).text(), /app-2\.js/, path)
  assert.match(await (await open('compare/abc/')).text(), /<base href="\.\.\/\.\.\/">/)
  // What is left of a link that was cut off leads to the app itself.
  for (const path of ['climb/', 'area/jaredsartini/', 'compare/'])
    assert.equal((await open(path)).headers.get('location'), scope, path)
  // A host in trouble is no better than no signal.
  sw.env.network[scope + 'climb/abc/'] = () => new Response('Unicorn', { status: 503 })
  assert.equal((await open('climb/abc/')).headers.get('location'), scope + '#climb/abc')
  // A page that doesn't exist stays missing.
  sw.env.network[scope + 'climb/gone/'] = () => new Response('Not found', { status: 404 })
  assert.equal((await open('climb/gone/')).status, 404)
})

test('the worker leaves other requests to the browser', async () => {
  const sw = worker()
  for (const [url, init] of [
    [scope + 'trip', { method: 'POST' }],
    ['https://api.open-meteo.com/v1/forecast?latitude=1', {}],
    ['https://i.ytimg.com/vi/abc/hqdefault.jpg', {}],
    ['https://www.youtube.com/embed/abc', { mode: 'navigate' }],
  ])
    assert.equal((await sw.get(url, init)).responded, false, url)
  assert.deepEqual(sw.env.requests, [])
})
