import { channel, type Climb } from './catalog'
import { keepWeekend, storedWeekends } from './forecast'
import {
  canKeep,
  downloadOf,
  indexCache,
  lock,
  records,
  refreshTrips,
  selectionOf,
  setDownload,
  tellTabs,
  tripCache,
  type Trip,
} from './offline'
import { coverage, covers, estimate, planTrip, unshared } from './trip'

const movedCache = 'rockfolio-moved'
async function keys(name: string) {
  return (await caches.has(name)) ? (await (await caches.open(name)).keys()).map((r) => r.url) : []
}

/** Distinguish files seen while browsing from those protected against normal eviction. */
export async function inspect(items: Climb[]) {
  const names = canKeep ? await caches.keys() : []
  const visited = names.filter((n) => /^rockfolio-(photos|tiles|terrain|trails|area-.*)$/.test(n))
  const pinned = new Set(canKeep ? await keys(tripCache) : [])
  const have = new Set([...pinned, ...(await Promise.all(visited.map(keys))).flat()])
  const plan = planTrip(items, document.baseURI, [...have])
  const ids = items.map((c) => c.id).sort()
  const key = new URL('./trip/' + channel.key + '/' + ids.join(','), document.baseURI).href
  const trips = canKeep ? await records() : []
  const prior = trips.find((t) => t.key === key)
  // The installed shell normally contains every channel. Verify the active chunk too
  // in case a storage cleanup left an incomplete shell. The newest shell can be an update
  // still installing, which stores its page last, so look for any complete one.
  const prefix = new URL('./assets/' + channel.key + '-', document.baseURI).href
  let catalog = false
  if (navigator.serviceWorker?.controller)
    for (const shell of names.filter((n) => n.startsWith('rockfolio-shell-')).reverse())
      if (
        (await caches.match('./', { cacheName: shell })) &&
        (await keys(shell)).some((url) => url.startsWith(prefix) && url.endsWith('.js'))
      ) {
        catalog = true
        break
      }
  const { weather, dates: weekend } = storedWeekends()
  const status = coverage(plan, { catalog, pinned, have })
  const owns = (trip: Trip) => covers(plan.files, new Set(trip.files))
  const independent = !!prior && owns(prior)
  const owner =
    status === 'pinned' && !independent
      ? trips.find((t) => t.channel === channel.key && owns(t))
      : undefined
  return {
    plan,
    ids,
    key,
    pinned,
    have,
    catalog,
    weather,
    weekend,
    status,
    owner,
    independent,
    started: !!prior,
  }
}
export type Check = Awaited<ReturnType<typeof inspect>>

/** The worker owns key normalization and limits both trip and first-view backfill to four lanes. */
function backfill(urls: string[], signal: AbortSignal, progress: (key: string) => void) {
  if (!urls.length) return Promise.resolve()
  return new Promise<void>((resolve, reject) => {
    const { port1, port2 } = new MessageChannel()
    const cancel = () => port1.postMessage('cancel')
    const finish = (error?: string) => {
      clearTimeout(timer)
      port1.close()
      signal.removeEventListener('abort', cancel)
      if (error) reject(new DOMException('Download failed', error))
      else resolve()
    }
    const timeout = () =>
      window.setTimeout(() => {
        cancel()
        finish('TimeoutError')
      }, 45000)
    let timer = timeout()
    signal.addEventListener('abort', cancel)
    port1.onmessage = ({ data }) => {
      if (data.done) return finish(data.error)
      clearTimeout(timer)
      timer = timeout()
      progress(data.key)
    }
    navigator.serviceWorker.controller!.postMessage({ type: 'trip', urls }, [port2])
  })
}

/** The worker moves files seen while browsing into a trip rather than store them twice. Hand them
 * back when no trip needs them, so removing a trip forgets only what it downloaded. */
async function giveBack(keys: string[]) {
  if (!(await caches.has(movedCache))) return
  const moved = await caches.open(movedCache)
  const trips = await caches.open(tripCache)
  for (const key of keys) {
    const from = await moved.match(key)
    if (!from) continue
    const file = await trips.match(key, { ignoreVary: true })
    if (file) await (await caches.open(await from.text())).put(key, file)
    await moved.delete(key)
  }
}

// Serialize changes to the shared files and their owners, even across tabs.
async function exclusive(work: () => Promise<void>, signal?: AbortSignal) {
  async function run() {
    lock.mine = true
    try {
      await work()
    } finally {
      lock.mine = false
    }
  }
  try {
    await (navigator.locks ? navigator.locks.request(tripCache, { signal }, run) : run())
  } finally {
    tellTabs()
  }
}
/** Saving one more climb and downloading again replaces the trip before it, whose climbs are all here. */
async function absorb(trip: Trip, index: Cache) {
  const ids = new Set(trip.ids)
  const within = (await records()).filter(
    (t) =>
      t.key !== trip.key && t.channel === trip.channel && !t.legacy && t.ids.every((id) => ids.has(id)),
  )
  // Their files stay in use here, so that removing this trip removes those too.
  trip.files = [...new Set([trip, ...within].flatMap((t) => t.files))]
  // Written down before the others go, so the files always have an owner.
  await index.put(trip.key, Response.json(trip))
  for (const t of within) {
    await index.delete(t.key)
    const key = selectionOf(t.ids)
    if (!downloadOf(key)?.control) setDownload(key)
  }
}
export const removeTrip = (trip: Trip) =>
  exclusive(async () => {
    // Forget why it stopped, unless it was resumed while this waited.
    const key = selectionOf(trip.ids)
    if (!downloadOf(key)?.control) setDownload(key)
    if (trip.legacy) await caches.delete(trip.legacy)
    else {
      const others = (await records()).filter((t) => t.key !== trip.key)
      const unused = unshared(trip.files, others)
      await giveBack(unused)
      if (!others.length) {
        await caches.delete(tripCache)
        await caches.delete(indexCache)
        await caches.delete(movedCache)
      } else {
        const cache = await caches.open(tripCache)
        for (const key of unused) await cache.delete(key, { ignoreVary: true })
        await (await caches.open(indexCache)).delete(trip.key)
      }
    }
    await refreshTrips()
  })

/** Downloads a trip until it is complete, paused or interrupted, whether or not its checklist is open. */
export async function startTrip(items: Climb[]) {
  const key = selectionOf(items.map((c) => c.id))
  if (downloadOf(key)?.control) return
  const control = new AbortController()
  setDownload(key, { control, message: '' })
  let message = ''
  let begun = false
  const wait = window.setTimeout(() => setDownload(key, { control, waiting: true, message }), 200)
  const begin = () => {
    begun = true
    clearTimeout(wait)
    if (downloadOf(key)?.waiting) setDownload(key, { control, message })
  }
  // Hundreds of small files can arrive in a second. Drawing each would hold up the button that pauses.
  let timer = 0
  const show = (check: Check) => {
    timer ||= window.setTimeout(() => {
      timer = 0
      setDownload(key, { control, check, message })
    }, 200)
  }
  try {
    navigator.storage?.persist?.().catch(() => {})
    await downloadTrip(items, control.signal, begin, show)
  } catch (e) {
    message = control.signal.aborted
      ? begun
        ? 'Paused. Resume here to finish what’s missing.'
        : ''
      : e instanceof DOMException && e.name === 'QuotaExceededError'
        ? 'Not enough space. Remove an offline trip or free up storage and try again.'
        : 'Download interrupted. Check your connection and resume here.'
  }
  clearTimeout(wait)
  clearTimeout(timer)
  setDownload(key, message ? { message } : undefined)
}

const downloadTrip = (
  items: Climb[],
  signal: AbortSignal,
  begin: () => void,
  update: (check: Check) => void,
) =>
  exclusive(async () => {
    begin()
    const check = await inspect(items)
    const { plan, ids, key, pinned, have } = check
    if (check.status === 'pinned' && check.independent) return
    if (!check.catalog) throw new Error('Catalog unavailable')
    const space = await navigator.storage?.estimate?.().catch(() => undefined)
    const pending = plan.files.filter((file) => !pinned.has(file))
    if (space?.quota !== undefined && space.quota - (space.usage ?? 0) < estimate(pending))
      throw new DOMException('No room', 'QuotaExceededError')
    signal.throwIfAborted()
    const index = await caches.open(indexCache)
    const trip: Trip = {
      key,
      channel: channel.key,
      ids,
      names: plan.names,
      files: plan.files,
      time: Date.now(),
      bytes: 0,
      ready: false,
    }
    const save = () => index.put(key, Response.json(trip))
    // Register ownership first, so even an interrupted download can be removed or resumed.
    await save()
    try {
      // List it at once, since the checklist can close and its climbs can change.
      await refreshTrips().catch(() => {})
      tellTabs()
      update(check)
      signal.throwIfAborted()
      await backfill(pending, signal, (file) => {
        have.add(file)
        pinned.add(file)
        update({ ...check })
      })
      signal.throwIfAborted()
      trip.ready = coverage(plan, check) === 'pinned'
      if (!trip.ready) throw new Error('Incomplete trip')
      await absorb(trip, index)
      // The files are what a trip can't do without. The checklist says when the forecast is missing.
      if (plan.weather.some((name) => !check.weather.has(name)))
        await keepWeekend(signal).catch(() => {})
    } finally {
      trip.bytes = estimate(plan.files.filter((file) => pinned.has(file)))
      // Storage that ran out can refuse even this small update. The record saved above still
      // lists the trip as unfinished, so show it either way.
      await save().finally(refreshTrips)
    }
  }, signal)
