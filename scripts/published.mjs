import { checkAngles } from './angles.mjs'
import { closedDownload, forecastApart, offlineDeparture, otherTab } from './departure.mjs'
import { offlineMeetings } from './meeting.mjs'
// Checks on the built site: link previews and browsing without a connection.
import assert from 'node:assert/strict'
import { createServer, get } from 'node:http'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'
import { chromium } from 'playwright'
import sharp from 'sharp'
import { build, preview } from 'vite'
import { allBeta, channels, climbs, otherBeta, portfolios } from '../src/catalog.ts'
import { sorts } from '../src/view.ts'
import { planTrip } from '../src/trip.ts'
import { offlinePhotos, photoIndex } from './atlasPhotos.mjs'
import { accessibility } from './a11y.mjs'
import { localOnly, openGuide } from './local.mjs'
import { savedSearch } from './savedSearch.mjs'
import { service, weather } from './weather.mjs'
import { suite } from './pool.mjs'

// waitForFunction sees a promise as truthy before Cache Storage has answered.
async function waitForCache(tab, files) {
  await tab.evaluate(async (files) => {
    const deadline = performance.now() + 15000
    for (const file of files) {
      while (!(await caches.match(file, { ignoreVary: true }))) {
        if (performance.now() > deadline) throw new Error('Missing from cache: ' + file)
        await new Promise(requestAnimationFrame)
      }
    }
  }, files)
}

/** Cold phone, no installed shell. Budget the bytes actually needed by the list,
 * including CSS, so splitting another eagerly loaded file cannot hide a regression. */
async function startupBudget(base) {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    serviceWorkers: 'block',
  })
  try {
    await localOnly(context, { firstVisit: true })
    const page = await context.newPage()
    const client = await context.newCDPSession(page)
    await client.send('Network.enable')
    await client.send('Network.emulateNetworkConditions', {
      offline: false,
      latency: 150,
      downloadThroughput: 200000,
      uploadThroughput: 93750,
    })
    await client.send('Emulation.setCPUThrottlingRate', { rate: 4 })
    // Measure inside the page from navigation, independently of Playwright polling
    // and of the welcome dialog that can appear over the already drawn rows.
    await page.addInitScript(() => {
      requestAnimationFrame(function check() {
        const row = document.querySelector('.results .row')
        const box = row?.getBoundingClientRect()
        if (box?.height && box.top < innerHeight && box.bottom > 0) performance.mark('first-row')
        else requestAnimationFrame(check)
      })
    })
    await page.goto(base)
    await page.waitForFunction(() => performance.getEntriesByName('first-row').length)
    const { ms, files } = await page.evaluate(() => {
      const ms = performance.getEntriesByName('first-row')[0].startTime
      const files = performance
        .getEntriesByType('resource')
        .filter((r) => r.responseEnd <= ms && r.name.startsWith(location.origin + '/assets/'))
        .map((r) => new URL(r.name).pathname.slice(1))
        .filter((file) => /\.(js|css)$/.test(file))
      return { ms, files: [...new Set(files)] }
    })
    const bytes = (file) => gzipSync(readFileSync(join(outDir, file))).length
    const atlas = files.find((f) => /^assets\/atlas-.*\.js$/.test(f))
    assert.ok(atlas, 'Missing atlas entry in ' + files.join(', '))
    const main = bytes(atlas)
    const total = files.reduce((sum, file) => sum + bytes(file), 0)
    console.log('Cold phone', { main, total, rowsMs: Math.round(ms) })
    assert.ok(main <= 66000, 'Atlas JS exceeds 66 kB gzip: ' + main)
    assert.ok(total <= 190000, 'Initial JS and CSS exceed 190 kB gzip: ' + files.join(', '))
    // Leave room for CPU contention on shared runners.
    assert.ok(ms < 4500, 'First row took ' + Math.round(ms) + ' ms')
  } finally {
    await context.close()
  }
}

/** Let the map draw before installation finishes, without a second online visit. */
async function firstVisit(base) {
  const fresh = await browser.newContext({ viewport: { width: 1024, height: 768 } })
  await localOnly(fresh, { firstVisit: true })
  await fresh.route(service, weather())
  const install = Promise.withResolvers()
  await fresh.route('**/manifest.webmanifest', async (route) => {
    if (route.request().serviceWorker()) await install.promise
    await route.continue()
  })
  const earth = 'https://tiles.openfreemap.org/planet'
  await fresh.route(earth, (route) =>
    route.fulfill({
      headers: { 'access-control-allow-origin': '*' },
      json: { tiles: [earth + '/version/{z}/{x}/{y}.pbf'] },
    }),
  )
  const first = await fresh.newPage()
  const failed = []
  first.on('pageerror', (e) => failed.push(e.message))
  const drawn = () =>
    first.waitForFunction(() => {
      const photos = [...document.querySelectorAll('.thumbnail img')].slice(0, 5)
      return (
        photos.length === 5 &&
        photos.every((img) => img.naturalWidth > 0) &&
        document.querySelector('.pin img')?.naturalWidth > 0
      )
    })
  try {
    const tile = fresh.waitForEvent('response', (r) => r.url().startsWith(earth + '/version/'))
    await first.goto(base)
    await first
      .locator('.welcome-grid img')
      .nth(channels.length * 3 - 1)
      .waitFor()
    for (const { name } of channels)
      await first.locator('.welcome-grid').getByText(name, { exact: true }).waitFor()
    await first.getByText('Just explore').click()
    await drawn()
    const url = (await tile).url()
    assert.equal(await first.evaluate(() => !!navigator.serviceWorker.controller), false)
    install.resolve()
    await first.waitForFunction(() => navigator.serviceWorker.controller?.state === 'activated')
    const photos = await first.evaluate(() => [
      ...[...document.querySelectorAll('.thumbnail img')].slice(0, 5).map((img) => img.src),
      document.querySelector('.pin img').src,
    ])
    await waitForCache(first, [earth, url.replace('/version/', '/'), ...photos])
    // Route fixtures can answer even when Playwright is offline.
    await fresh.route(/^https:/, (route) => route.abort())
    await fresh.setOffline(true)
    await first.reload()
    await drawn()
    assert.ok(await first.evaluate(async (tile) => (await fetch(tile)).ok, url))
    assert.equal(await first.locator('.map-error').count(), 0)
    assert.deepEqual(failed, [])
  } finally {
    install.resolve()
    await fresh.close()
  }
}

/** Cached posters keep the phone controls reachable and the comparison ready to resume. */
async function offlineVideo(base) {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    reducedMotion: 'reduce',
  })
  await localOnly(context)
  const tab = await context.newPage()
  const errors = []
  tab.on('pageerror', (e) => errors.push(e.message))
  await context.route(/youtube/, (route) =>
    route.request().resourceType() === 'document'
      ? route.fulfill({ contentType: 'text/html', body: 'Player' })
      : route.fulfill({
          contentType: 'text/javascript',
          body: `
          window.YT = { PlayerState: { UNSTARTED: -1 }, Player: class {
            constructor(frame, { events }) { events.onReady({ target: this }) }
            getPlayerState() { return -1 }
            pauseVideo() {}
            seekTo() {}
            mute() {}
            destroy() {}
          }}
          window.onYouTubeIframeAPIReady()
        `,
        }),
  )
  const connected = () => tab.locator('.start-pair:enabled').waitFor()
  const offline = async () => {
    await tab.locator('.comparison [role=status]', { hasText: 'offline' }).waitFor()
    assert.equal(await tab.locator('dialog iframe').count(), 0)
    assert.equal(await tab.locator('.pair-poster').count(), 2)
  }
  try {
    await tab.goto(base)
    await tab.waitForFunction(() => !!navigator.serviceWorker.controller)
    // Open the release sheet for the first time from the cached shell and save a move offline.
    await context.setOffline(true)
    await tab.locator('.profile .toggle').tap()
    await tab.getByRole('button', { name: /What’s new/ }).tap()
    await tab.getByRole('button', { name: 'Show me Cruxes' }).tap()
    await tab.locator('.coach', { hasText: 'Replay it when you reconnect.' }).waitFor()
    await tab.getByRole('button', { name: 'Add timed cue' }).tap()
    await tab.getByLabel('Start', { exact: true }).fill('4')
    await tab.getByLabel('End', { exact: true }).fill('9')
    await tab.getByRole('button', { name: 'Save cue' }).tap()
    assert.ok(await tab.locator('.crux-chip button').first().isDisabled())
    await context.setOffline(false)
    for (const name of ['Joystick', 'Black Dot']) {
      const c = climbs.find((climb) => climb.name === name)
      await tab.goto(base + '?q=' + encodeURIComponent(name))
      const row = tab.locator('article[data-id="' + c.id + '"] .row')
      await row.tap()
      await tab.locator('dialog .place-save .save').tap()
      await tab.getByRole('button', { name: 'Close video' }).tap()
      await waitForCache(tab, [c.thumb])
      await context.setOffline(true)
      await row.tap()
      await tab.waitForFunction(() => document.querySelector('.offline img')?.naturalWidth > 0)
      assert.ok(
        await tab
          .locator('.offline img')
          .evaluate(
            (img) =>
              img.getBoundingClientRect().bottom <=
              document.querySelector('.stage').getBoundingClientRect().bottom,
          ),
        name,
      )
      for (const selector of ['.swipe-bar', '.compare-link']) {
        assert.ok(
          await tab.locator(selector).evaluate((el) => {
            const { x, y, width, height } = el.getBoundingClientRect()
            return el.contains(document.elementFromPoint(x + width / 2, y + height / 2))
          }),
          name + ' ' + selector,
        )
      }
      await tab.locator('.compare-link').tap()
      await offline()
      if (name === 'Joystick') {
        // A brief signal delivers the loader, but not the API it would normally install.
        await tab.route(
          '**/iframe_api',
          (route) =>
            route.fulfill({ contentType: 'text/javascript', body: 'window.interrupted = true' }),
          { times: 1 },
        )
        await context.setOffline(false)
        await tab.waitForFunction(() => window.interrupted)
        await context.setOffline(true)
        await offline()
      }
      await context.setOffline(false)
      await connected()
      assert.equal(await tab.locator('dialog iframe').count(), 2)
    }
    await tab.setViewportSize({ width: 1366, height: 900 })
    const id = 'o2rO_Xt-Yj0'
    await tab.goto(base + 'compare/' + id + '/')
    await tab.locator('.partners').getByText('BoulderingGems').click()
    await connected()
    await tab.getByRole('button', { name: 'Set starts', exact: true }).click()
    for (const button of await tab.getByLabel('Start 0.1 seconds later', { exact: true }).all())
      await button.click()
    await tab.locator('.alignment').last().getByLabel('Start 0.1 seconds later').click()
    await tab.evaluate(() => {
      navigator.clipboard.writeText = async (link) => {
        window.copied = link
      }
    })
    await tab.locator('.copy-pair').click()
    await tab.getByRole('button', { name: 'Copied link' }).waitFor()
    const link = await tab.evaluate(() => window.copied)
    assert.equal(link, base + 'compare/' + id + '/#0.1/0.2/boulderinggems')
    const marks = async () => {
      assert.equal(await tab.locator('.partners [aria-pressed=true]').innerText(), 'BoulderingGems')
      assert.deepEqual(await tab.locator('.alignment small').allTextContents(), ['0:00.1', '0:00.2'])
    }
    const roof = climbs.find((c) => c.id === id)
    const partner = allBeta(roof).find((o) => o.channel.key === 'boulderinggems')
    await waitForCache(tab, [roof.small, partner.climb.small])
    await context.setOffline(true)
    await tab.goto(link)
    await offline()
    await marks()
    await tab.waitForFunction(
      () =>
        [...document.querySelectorAll('.pair-poster img')].filter((img) => img.naturalWidth).length ===
        2,
    )
    await context.setOffline(false)
    await connected()
    await marks()
    const frames = await tab.locator('dialog iframe').elementHandles()
    assert.equal(frames.length, 2)
    await context.setOffline(true)
    await tab.waitForFunction(() => !navigator.onLine)
    await context.setOffline(false)
    await connected()
    for (const frame of frames) assert.ok(await frame.evaluate((el) => el.isConnected))
    await tab.reload()
    await connected()
    await marks()
    // A different lead channel needs its own catalog, even when the app starts on Beta by J.
    await context.setOffline(true)
    await tab.goto(base + 'compare/lemqmZ_BbEM%7E2/#1.2/2.4')
    await offline()
    assert.equal(await tab.locator('.credit a').first().innerText(), 'Jared Sartini')
    assert.deepEqual(await tab.locator('.alignment small').allTextContents(), ['0:01.2', '0:02.4'])
    assert.deepEqual(errors, [])
  } finally {
    await context.close()
  }
}

/** Trips can outlive the saved list and cover a shorter walk without a second download. */
async function tripReadiness(base) {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    reducedMotion: 'reduce',
  })
  await localOnly(context)
  const page = await context.newPage()
  const btn = (name) => page.getByRole('button', { name, exact: typeof name === 'string' })
  page.on('dialog', (asked) => asked.accept())
  const ready = page.getByRole('dialog', { name: 'Ready offline' })
  const open = (query) => page.goto(base + '?channel=betabyj&' + query)
  try {
    // Leave the relief blocked until the only saved climb is taken off the list.
    const relief = 'https://s3.amazonaws.com/elevation-tiles-prod/**'
    await context.route(relief, (route) => route.abort())
    await open('q=White+Flight')
    await page.waitForFunction(() => navigator.serviceWorker.controller)
    await page.locator('article', { hasText: 'White Flight' }).locator('.save').tap()
    await open('page=saved')
    await btn('Get ready offline').tap()
    await btn(/Download for offline/).tap()
    await btn(/^Resume download/).waitFor()
    await btn('Close offline checklist').tap()
    // The button still says so after its message was read, and after a reload.
    await btn('Download stopped · Resume').waitFor()
    await page.reload()
    await btn('Download stopped · Resume').waitFor()
    await btn('Save White Flight').tap()
    await page.reload()
    const storage = page.locator('main .trip-storage')
    await storage.locator('summary').tap()
    assert.equal(await btn('Get ready offline').count(), 0)
    await btn('Resume Tramway offline trip').tap()
    await page.locator('.trip-place', { hasText: 'Tramway · 1 climb on this walk' }).waitFor()
    await context.unroute(relief)
    await context.route(service, weather())
    await btn(/^Resume download/).tap()
    await ready.waitFor()
    await btn('Done').tap()
    await btn('Review Tramway offline trip').tap()
    await ready.waitFor()
    // Only a download that just finished is announced.
    assert.equal(await ready.locator('.trip-bottom .sr').textContent(), '')
    await btn('Done').tap()

    await open('area=Joshua+Tree')
    await openGuide(page)
    await btn(/^Before you leave/).tap()
    await btn('What’s included').tap()
    await page.locator('.trip-place', { hasText: 'Joshua Tree · All 19 climbs' }).waitFor()
    await page
      .locator('dialog.trip')
      .getByRole('button', { name: /Download for offline/ })
      .tap()
    await ready
      .getByRole('status')
      .filter({ hasText: /^Ready offline$/ })
      .waitFor()
    await page.locator('dialog.trip').getByRole('button', { name: 'Done' }).tap()
    // A saved list inside that area needs no download of its own.
    const walk = climbs.filter((c) => c.area === 'Joshua Tree' && c.filters.includes('V4'))
    await page.evaluate(
      (ids) => localStorage.setItem('rockfolio:@BetaByJ', JSON.stringify(ids)),
      walk.map((c) => c.id),
    )
    await context.route(/^https:/, (route) => route.abort())
    await context.setOffline(true)
    await open('page=saved')
    // The button already says that these climbs are here.
    const prepare = () => btn('Ready offline').tap()
    await prepare()
    await ready.waitFor()
    assert.equal(await ready.locator('.trip-place').innerText(), 'Joshua Tree · 6 on this walk')
    assert.equal(await ready.locator('.available').count(), 5)
    assert.match(await ready.innerText(), /Covered by your Joshua Tree trip/)
    assert.doesNotMatch(await ready.innerText(), /Reconnect|Missing/)
    await btn('Keep as a separate trip').tap()
    await ready.locator('.trip-storage summary', { hasText: 'Offline trips · 3' }).waitFor()
    await ready.locator('.trip-storage summary').tap()
    await ready.locator('.trip-storage > div', { hasText: '19 climbs' }).getByRole('button').tap()
    await ready.locator('.trip-storage summary', { hasText: 'Offline trips · 2' }).waitFor()
    await page.locator('dialog.trip').getByRole('button', { name: 'Done' }).tap()
    await prepare()
    await ready.waitFor()
    assert.doesNotMatch(await ready.innerText(), /Covered by|Reconnect/)
    // If only a browsing copy remains, it still works today. Losing that copy
    // must change both the checklist and the action without changing the trip ID.
    const photo = climbs.find((c) => c.area === 'Joshua Tree' && c.filters.includes('V4')).thumb
    await page.locator('dialog.trip').getByRole('button', { name: 'Done' }).tap()
    await page.evaluate(async (path) => {
      const trips = await caches.open('rockfolio-trips')
      const browsing = await caches.open('rockfolio-photos')
      await browsing.put(path, await trips.match(path, { ignoreVary: true }))
      await trips.delete(path, { ignoreVary: true })
    }, photo)
    await prepare()
    const cached = page.getByRole('dialog', { name: 'Browsing cache only' })
    await cached.getByText(/Cached from browsing/).waitFor()
    assert.doesNotMatch(await cached.innerText(), /Reconnect/)
    await page.locator('dialog.trip').getByRole('button', { name: 'Done' }).tap()
    await page.evaluate(
      async (path) => (await caches.open('rockfolio-photos')).delete(path, { ignoreVary: true }),
      photo,
    )
    await prepare()
    await page.getByText('Reconnect to download missing items.').waitFor()
    await page.locator('.trip li', { hasText: 'Climb photos' }).getByText('Missing · 1').waitFor()
  } finally {
    await context.close()
  }
}

/** An area kept on a phone before a trip, then opened with no signal and with a hopeless one. */
async function trip(base) {
  // Stands between the phone and the site, and can leave every request hanging.
  let stalled = false
  const weak = createServer((request, response) => {
    if (stalled) return
    const onward = get(base.slice(0, -1) + request.url, (reply) => {
      response.writeHead(reply.statusCode, reply.headers)
      reply.pipe(response)
    })
    onward.on('error', () => response.destroy())
  })
  await new Promise((ready) => weak.listen(0, '127.0.0.1', ready))
  const site = 'http://localhost:' + weak.address().port + '/'
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } })
  await localOnly(context)
  await context.route(service, weather())
  // Keeping an area downloads elevation tiles. Supply level ground even without a network.
  const tile = await sharp({ create: { width: 256, height: 256, channels: 3, background: '#860000' } })
    .png()
    .toBuffer()
  await context.route('https://s3.amazonaws.com/elevation-tiles-prod/**', (route) =>
    route.fulfill({
      body: tile,
      contentType: 'image/png',
      headers: { 'access-control-allow-origin': '*' },
    }),
  )
  const tab = await context.newPage()
  tab.setDefaultTimeout(30000)
  const btn = (name) => tab.getByRole('button', { name })
  // The checklist under this dialog has the same buttons and messages.
  const sheet = tab.locator('dialog.trip')
  const file = (name) => sheet.getByRole('button', { name })
  const caught = []
  tab.on('pageerror', (e) => caught.push(e.message))
  tab.on('dialog', (asked) => asked.accept())
  try {
    await tab.goto(site + '?channel=jaredsartini&area=Joshua Tree')
    await tab.evaluate(() => navigator.serviceWorker.ready.then(() => undefined))
    await tab.reload()
    const stored = () =>
      tab.evaluate(async () =>
        (await caches.has('rockfolio-trips'))
          ? (await (await caches.open('rockfolio-trips')).keys()).length
          : 0,
      )
    const prepare = async () => {
      if (tab.url().includes('page=saved')) return btn('Get ready offline').click()
      await openGuide(tab)
      await btn('Before you leave').click()
      await btn('What’s included').click()
    }
    const download = () => file('Download for offline').click()
    const remove = async (area) => {
      await tab.locator('dialog .trip-storage summary').click()
      await btn('Remove ' + area + ' from this device').click()
      await tab.locator('dialog .trip-storage').waitFor({ state: 'detached' })
    }
    await tab.evaluate(() => {
      Object.defineProperty(navigator.connection, 'saveData', { value: true, configurable: true })
      navigator.storage.estimate = async () => ({ usage: 500, quota: 510 })
    })
    await prepare()
    await tab
      .locator('dialog.trip')
      .getByText(/Data Saver is on/)
      .waitFor()
    await download()
    await sheet.getByText(/Not enough space/).waitFor()
    assert.equal(await stored(), 0)
    await tab.evaluate(() => {
      delete navigator.storage.estimate
    })
    // Pause in the middle, then lose signal on the second attempt.
    await download()
    await file(/Pause download · [1-9]/).click()
    await file('Resume download').waitFor()
    const part = await stored()
    assert.ok(part > 0 && part < 650, String(part))
    await file('Resume download').click()
    await file(/Pause download/).waitFor()
    await context.setOffline(true)
    await file('Resume download').waitFor()
    assert.ok((await stored()) >= part)
    await context.setOffline(false)
    await remove('Joshua Tree')
    assert.equal(await stored(), 0)

    // First prepare just one saved climb. Its photos and tiles are shared by the area trip.
    const flats = portfolios.jaredsartini.filter((c) => c.area === 'Horse Flats')
    await tab.evaluate(
      (id) => localStorage.setItem('rockfolio:@jaredsartini', JSON.stringify([id])),
      flats[0].id,
    )
    await tab.goto(site + '?channel=jaredsartini&page=saved')
    // A previously viewed tile should survive a map release under its normalized key.
    const terrain = planTrip([flats[0]], site, []).map[0]
    const xyz = terrain.split('/terrarium/')[1].replace('.png', '.pbf')
    const earth = 'https://tiles.openfreemap.org/planet/'
    await tab.evaluate((url) => fetch(url).then((r) => r.ok), earth + 'version/' + xyz)
    await waitForCache(tab, [earth + xyz])
    await prepare()
    await download()
    await tab.getByRole('dialog', { name: 'Ready offline' }).waitFor()
    const single = await stored()
    assert.ok(single > 2)
    await tab.goto(site + '?channel=jaredsartini&area=Horse+Flats')
    await openGuide(tab)
    await tab.locator('.week li').first().waitFor()
    await prepare()
    await download()
    await tab.getByRole('dialog', { name: 'Ready offline' }).waitFor()
    assert.equal(await tab.locator('.trip .available').count(), 5)
    assert.equal(await tab.locator('.trip [role=alert]').count(), 0)
    const whole = await stored()
    assert.ok(whole > single)
    // It replaces the trip with one of these climbs, and keeps what that had.
    await tab.locator('dialog .trip-storage summary', { hasText: 'Offline trips · 1' }).waitFor()
    assert.ok(
      await tab.evaluate(
        async (file) => !!(await caches.match(file, { cacheName: 'rockfolio-trips' })),
        flats[0].thumb,
      ),
    )
    assert.ok((await stored()) >= whole - 2)
    await tab.locator('dialog.trip').getByRole('button', { name: 'Done' }).click()
    await btn('Close checklist').click()
    await tab.locator('.area-guide .on-device', { hasText: 'Ready offline · ' + flats.length }).waitFor()
    // The trails of Joshua Tree were only looked at.
    const trails = ['./trails/horse-flats.json', './trails/joshua-tree.json']
    const files = [...trails, ...flats.flatMap((c) => [c.small, c.thumb])]
    const missing = () =>
      tab.evaluate(
        (paths) =>
          Promise.all(
            paths.map((path) =>
              fetch(path)
                .then(() => 0)
                .catch(() => 1),
            ),
          ).then((all) => all.reduce((a, b) => a + b, 0)),
        files,
      )
    await tab.locator('.week li').first().waitFor()
    await context.route(/^https:/, (route) => route.abort())
    await context.setOffline(true)
    // Nothing from normal browsing should be needed at Horse Flats.
    await tab.evaluate(async () => {
      for (const name of ['photos', 'tiles', 'terrain']) await caches.delete('rockfolio-' + name)
      await (await caches.open('rockfolio-trails')).delete('./trails/horse-flats.json')
    })
    await tab.goto(site + '?channel=jaredsartini&area=Horse+Flats&sort=Walking+order')
    await tab.reload()
    await openGuide(tab)
    await tab.locator('.walk-note small', { hasText: 'along trails' }).first().waitFor()
    await tab.waitForFunction(() => document.querySelector('.thumbnail img')?.naturalWidth > 0)
    await tab.waitForFunction(
      () => document.querySelector('.way path:last-child')?.getAttribute('d').split('L').length > 20,
    )
    for (const tile of [terrain, earth + 'next/' + xyz])
      assert.ok(await tab.evaluate((url) => fetch(url).then((r) => r.ok), tile), tile)
    assert.equal(await missing(), 0, 'Photographs and trails of a kept area open offline')
    // The forecast stays readable the next day, and says how old it is.
    await tab.clock.install({ time: new Date(Date.now() + 25 * 3600000) })
    await tab.goto(site + 'area/jaredsartini/horse-flats/')
    await openGuide(tab)
    await tab.locator('.week li').first().waitFor()
    assert.equal(await tab.locator('.week li span').first().innerText(), 'Today')
    assert.match(await tab.locator('.credit-weather').innerText(), /^Last updated \w+day/)
    await tab.goto(site + '?channel=jaredsartini&page=areas')
    const area = tab.locator('.area').filter({ has: tab.locator('.on-device') })
    assert.match(await area.innerText(), /Horse Flats/)
    // It comes first, though other areas have more climbs.
    assert.match(await tab.locator('.area').first().innerText(), /Horse Flats/)
    // Photographs that were never seen leave no broken icons.
    await tab.waitForFunction(() =>
      [...document.querySelectorAll('.area img')]
        .slice(0, 3)
        .every((img) => img.naturalWidth || img.style.visibility === 'hidden'),
    )
    await context.setOffline(false)
    await tab.waitForFunction(() => document.querySelector('.area img').naturalWidth > 0)

    stalled = true
    const started = performance.now()
    await tab.goto(site + '?channel=jaredsartini&area=Horse+Flats')
    await tab.locator('.row').first().waitFor()
    const seconds = (performance.now() - started) / 1000
    assert.ok(seconds > 3 && seconds < 10, 'Opened after ' + seconds + ' seconds')
    stalled = false
    await openGuide(tab)
    await prepare()
    await remove('Horse Flats')
    await tab.locator('.area-guide .on-device').waitFor({ state: 'detached' })
    assert.equal(await stored(), 0)
    assert.deepEqual(caught, [])
  } finally {
    await context.close()
    weak.closeAllConnections()
    weak.close()
  }
}

/** The site at an origin of its own, whose storage and quota no other check shares. `rewrite`
 * can change the worker script, which the browser fetches out of reach of Playwright's routes. */
async function ownOrigin(base, rewrite = (body) => body) {
  const host = createServer((request, response) => {
    get(base.slice(0, -1) + request.url, (reply) => {
      if (!request.url.endsWith('/sw.js')) {
        response.writeHead(reply.statusCode, reply.headers)
        return reply.pipe(response)
      }
      let body = ''
      reply.setEncoding('utf8')
      reply.on('data', (chunk) => (body += chunk))
      reply.on('end', () => {
        response.writeHead(reply.statusCode, { 'content-type': 'text/javascript' })
        response.end(rewrite(body))
      })
    }).on('error', () => response.destroy())
  })
  await new Promise((ready) => host.listen(0, '127.0.0.1', ready))
  return {
    site: 'http://localhost:' + host.address().port + '/',
    close: () => {
      host.closeAllConnections()
      host.close()
    },
  }
}

/** A deploy lands while a trip downloads. A shell the update is still installing mustn't hide the
 * stored catalog, the download must finish, and the trip must outlast the old worker. */
async function updateDuringTrip(base) {
  // The browser fetches worker updates itself, out of reach of Playwright's routes.
  let deployed = false
  const { site, close } = await ownOrigin(base, (body) =>
    deployed ? body.replace(/(const VERSION = '\w+)'/, "$1next'") : body,
  )
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } })
  await localOnly(context)
  await context.route(service, weather())
  // Hold the relief tiles until the update has been asked for.
  const held = Promise.withResolvers()
  const release = Promise.withResolvers()
  await context.route('https://s3.amazonaws.com/elevation-tiles-prod/**', async (route) => {
    held.resolve()
    await release.promise
    await route.fallback()
  })
  const tab = await context.newPage()
  tab.setDefaultTimeout(30000)
  const btn = (name) => tab.getByRole('button', { name })
  // The checklist under this dialog has the same buttons and messages.
  const sheet = tab.locator('dialog.trip')
  const file = (name) => sheet.getByRole('button', { name })
  try {
    await tab.goto(site + '?channel=jaredsartini&area=Horse+Flats')
    await tab.evaluate(() => navigator.serviceWorker.ready.then(() => undefined))
    await tab.reload()
    await tab.waitForFunction(() => navigator.serviceWorker.controller)
    await openGuide(tab)
    // An update that has started installing owns the newest shell cache, still without a page.
    await tab.evaluate(() => caches.open('rockfolio-shell-installing'))
    await btn('Before you leave').click()
    await btn('What’s included').click()
    await tab.locator('.trip li', { hasText: 'Climb catalog' }).getByText('Ready').waitFor()
    await tab.evaluate(() => caches.delete('rockfolio-shell-installing'))
    await file('Download for offline').click()
    await held.promise
    // Browsers hold the update back until the worker has finished the download.
    deployed = true
    await tab.evaluate(() => void navigator.serviceWorker.getRegistration().then((r) => r.update()))
    await tab.waitForTimeout(1000)
    release.resolve()
    await tab.getByRole('dialog', { name: 'Ready offline' }).waitFor()
    assert.equal(await tab.locator('.trip [role=alert]').count(), 0)
    // Then it takes over, with the trip intact.
    await tab.evaluate(async () => {
      const deadline = performance.now() + 15000
      const workers = navigator.serviceWorker
      while (true) {
        const registration = await workers.getRegistration()
        const shells = (await caches.keys()).filter((name) => name.startsWith('rockfolio-shell-'))
        if (!registration.waiting && workers.controller === registration.active && shells.length === 2)
          if (shells[1].endsWith('next')) return
        if (performance.now() > deadline) throw new Error('No update: ' + shells.join())
        await new Promise((done) => setTimeout(done, 100))
      }
    })
    await tab.reload()
    await openGuide(tab)
    await btn('Before you leave').click()
    await btn('What’s included').click()
    await tab.getByRole('dialog', { name: 'Ready offline' }).waitFor()
  } finally {
    release.resolve()
    await context.close()
    close()
  }
}

/** Storage runs out halfway, though the estimate said there was room. The checklist says so,
 * and the half-written trip is listed as unfinished, never as ready. */
async function fullDuringTrip(base) {
  // The quota override applies to an origin in every context.
  const { site, close } = await ownOrigin(base)
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } })
  await localOnly(context)
  await context.route(service, weather())
  const tab = await context.newPage()
  tab.setDefaultTimeout(30000)
  const btn = (name) => tab.getByRole('button', { name })
  // The checklist under this dialog has the same buttons and messages.
  const sheet = tab.locator('dialog.trip')
  const file = (name) => sheet.getByRole('button', { name })
  const client = await context.newCDPSession(tab)
  const origin = new URL(site).origin
  try {
    await tab.goto(site + '?channel=jaredsartini&area=Horse+Flats')
    await tab.evaluate(() => navigator.serviceWorker.ready.then(() => undefined))
    await tab.reload()
    await tab.waitForFunction(() => navigator.serviceWorker.controller)
    await openGuide(tab)
    const { usage } = await client.send('Storage.getUsageAndQuota', { origin })
    await client.send('Storage.overrideQuotaForOrigin', { origin, quotaSize: usage + 200000 })
    // Estimates are rough, and some browsers don't give one.
    await tab.evaluate(() => {
      navigator.storage.estimate = async () => ({ usage: 0, quota: 1e10 })
      // Full storage can refuse even the trip's small record. Whether it does depends on what
      // the files left, so refuse every update after the first: the list must make do with it.
      const put = Cache.prototype.put
      let records = 0
      Cache.prototype.put = function (key, response) {
        if (/\/trip\//.test(key.url ?? key) && records++ && !window.roomy)
          return Promise.reject(new DOMException('Quota exceeded.', 'QuotaExceededError'))
        return put.call(this, key, response)
      }
    })
    await btn('Before you leave').click()
    await btn('What’s included').click()
    await file('Download for offline').click()
    await sheet.getByText(/Not enough space/).waitFor()
    assert.equal(await tab.getByRole('dialog', { name: 'Ready offline' }).count(), 0)
    await file('Resume download').waitFor()
    await tab.locator('dialog .trip-storage summary', { hasText: 'Offline trips · 1' }).waitFor()
    assert.match(await tab.locator('dialog .trip-storage small').textContent(), /^Paused/)
    await client.send('Storage.overrideQuotaForOrigin', { origin })
    await tab.evaluate(() => (window.roomy = true))
    await file('Resume download').click()
    await tab.getByRole('dialog', { name: 'Ready offline' }).waitFor()
  } finally {
    await context.close()
    close()
  }
}

/** Production chunks can be slow or fail independently. Keep the worker out of these requests. */
async function coldSearch(browser, base) {
  const context = await browser.newContext({
    serviceWorkers: 'block',
    viewport: { width: 1024, height: 768 },
  })
  await localOnly(context)
  await context.route(service, weather())
  // Without JavaScript, or for a search engine, every kind of page leads somewhere.
  const plain = await browser.newContext({ javaScriptEnabled: false, serviceWorkers: 'block' })
  await localOnly(plain)
  const reader = await plain.newPage()
  const read = async (path) => {
    await reader.goto(new URL(path, base).href)
    return reader.locator('body').innerText()
  }
  assert.doesNotMatch(await read('./'), /Loading|&amp;/)
  assert.equal(await reader.locator('.startup a').count(), 5)
  await read('compare/9TWqTNhgS6k/')
  assert.ok((await reader.locator('a[href*="youtube.com"]').count()) > 1)
  assert.match(await read('climb/TI3Gf7pYLGk/'), /Grade from OpenBeta\./)
  assert.match(await read('area/rockclimbingaddict11/echo-cliffs/'), /on volcanic rock filmed by/)
  assert.doesNotMatch(await read('area/rockclimbingaddict11/san-diego/'), /Parking:/)
  await plain.close()
  // Check the tour's catalog independently of slow 3D terrain rendering on software WebGL,
  // which can hold up the page's frames, and with them each click, for seconds.
  await context.route('https://s3.amazonaws.com/elevation-tiles-prod/**', (route) => route.abort())
  const tab = await context.newPage()
  const errors = []
  tab.on('pageerror', (e) => errors.push(e.message))
  tab.setDefaultTimeout(8000)
  const chunk = (key) => new RegExp('/assets/' + key + '-.*\\.js')
  const search = tab.getByRole('combobox')
  const active = tab.getByRole('option', { selected: true })
  const ready = () => tab.locator('.row').first().waitFor()
  try {
    // A tour needs only the active catalog. Even guide grades and links stay with that channel.
    const others = /\/assets\/(jaredsartini|adistefano91|betabyj)-/
    const extra = []
    await tab.route(others, (r) => {
      extra.push(r.request().url())
      return r.abort()
    })
    await tab.goto(base + '?channel=boulderinggems')
    await tab.getByRole('button', { name: 'Map options' }).click()
    await tab.getByRole('button', { name: 'Tour', exact: true }).click()
    const tour = tab.getByRole('region', { name: 'Area tour' })
    await tour.getByRole('heading', { name: 'Joshua Tree' }).waitFor()
    await tab.keyboard.press('Space')
    assert.match(await tour.innerText(), /Grades from OpenBeta/)
    // Back ends the tour and not the visit.
    const toured = tab.url()
    await tab.goBack()
    await tour.waitFor({ state: 'detached' })
    assert.equal(tab.url(), toured)
    await tab.getByRole('button', { name: 'Map options' }).click()
    await tab.getByRole('button', { name: 'Tour', exact: true }).click()
    await tour.getByRole('heading', { name: 'Joshua Tree' }).waitFor()
    await tour.getByRole('link', { name: 'Open area' }).click()
    await tab.waitForURL(/channel=boulderinggems&area=Joshua(%20|\+)Tree/)
    assert.deepEqual(extra, [])
    await tab.unroute(others)
    const jared = chunk('jaredsartini')
    await tab.route(jared, (r) => r.abort())
    await tab.goto(base + '?channel=jaredsartini')
    await tab.getByRole('alert').filter({ hasText: 'Jared Sartini' }).waitFor()
    assert.doesNotMatch(await tab.title(), /Beta by J/)
    await tab.unroute(jared)
    await tab.getByRole('button', { name: 'Try again' }).click()
    await ready()
    assert.match(await tab.title(), /Jared Sartini/)

    for (const early of [true, false]) {
      const other = /\/assets\/(jaredsartini|adistefano91|boulderinggems|rockclimbingaddict11)-/
      const gate = Promise.withResolvers()
      await tab.route(other, async (r) => {
        await gate.promise
        await r.continue()
      })
      await tab.goto(base + '?channel=betabyj')
      await ready()
      await tab.keyboard.press('Control+k')
      // Past every channel.
      for (let i = 0; i < 6; i++) await search.press('ArrowUp')
      assert.equal(await active.innerText(), 'Go to Saved')
      if (!early) {
        gate.resolve()
        await tab.locator('.palette .catalog-status').waitFor({ state: 'detached' })
        assert.equal(await active.innerText(), 'Go to Saved')
        assert.equal(await search.getAttribute('aria-activedescendant'), await active.getAttribute('id'))
        assert.ok(
          await active.evaluate(
            (el) =>
              el.getBoundingClientRect().bottom <=
              document.querySelector('#jump-results').getBoundingClientRect().bottom + 1,
          ),
        )
      }
      await search.press('Enter')
      await tab.waitForURL(/page=saved/)
      gate.resolve()
      await tab.unrouteAll({ behavior: 'wait' })
    }
    for (const failed of channels.slice(1)) {
      const alex = failed.key !== 'adistefano91'
      const query = alex ? 'La Marie Rose' : 'El Diablo'
      const source = alex ? 'Alex Di Stefano' : 'Jared Sartini'
      const gate = Promise.withResolvers()
      const target = chunk(failed.key)
      const delayed = chunk(alex ? 'adistefano91' : 'jaredsartini')
      await tab.route(target, (r) => r.abort())
      await tab.route(delayed, async (r) => {
        await gate.promise
        await r.continue()
      })
      await tab.goto(base + '?channel=betabyj&q=' + encodeURIComponent(query))
      const empty = tab.locator('.empty')
      await empty.getByText(/Checking other channels/).waitFor()
      assert.doesNotMatch(await empty.innerText(), /No matching climbs|Try a different/)
      gate.resolve()
      await empty.getByText('No matches on Beta by J').waitFor()
      await empty.locator('.elsewhere', { hasText: source }).waitFor()
      await empty.locator('.catalog-status', { hasText: failed.name }).waitFor()
      await tab.keyboard.press('Control+k')
      await search.fill(query)
      await active.filter({ hasText: source }).waitFor()
      if (alex) {
        assert.match(await active.innerText(), /0:56/)
        await tab.getByText('In bleau 25 · start unknown').waitFor()
      }
      await tab.unroute(target)
      await tab.unroute(delayed)
      await tab.locator('.palette .catalog-status button').click()
      await tab.locator('.catalog-status').first().waitFor({ state: 'detached' })
      assert.match(await active.innerText(), new RegExp(source))
      if (alex) {
        await search.press('ArrowDown')
        await search.press('Enter')
        await tab.locator('.details .collection', { hasText: 'plays from the beginning' }).waitFor()
        await tab.locator('.chapters [aria-current]', { hasText: 'Selected' }).waitFor()
      }
    }
    assert.deepEqual(errors, [])
  } finally {
    await context.close()
  }
}

// The build is a few hundred megabytes. Keep it beside the project rather than in a
// memory-backed /tmp, whose quota is shared with every other run on the machine.
const scratch = join(import.meta.dirname, '../node_modules/.cache')
mkdirSync(scratch, { recursive: true })
const outDir = mkdtempSync(join(scratch, 'published-'))
const checks = suite('Published build')
const page = (id) => readFileSync(join(outDir, 'climb', id, 'index.html'), 'utf8')
let server, browser
try {
  await build({ build: { outDir, emptyOutDir: true }, logLevel: 'error' })
  for (const c of [...climbs, ...portfolios.jaredsartini]) {
    assert.match(page(c.id), /<meta property="og:image" content="https:\/\/[^"]+\.webp" \/>/)
    assert.ok(page(c.id).includes('#climb/' + c.id + '"'))
  }
  server = await preview({
    build: { outDir },
    preview: { host: '127.0.0.1', port: 0 },
    logLevel: 'error',
  })
  const base = server.resolvedUrls.local[0]
  browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
    args: ['--enable-unsafe-swiftshader'],
  })
  // Timed on its own: it throttles the CPU and budgets milliseconds.
  await checks.alone('cold phone startup budget', () => startupBudget(base))
  checks.add('trip', () => trip(base))
  checks.add('offlineVideo', () => offlineVideo(base))
  checks.add('slowSaved', () => slowSaved(base))
  checks.add('fetchedAhead', () => fetchedAhead(base))
  checks.add('slowVideo', () => slowVideo(base))
  checks.add('lostVideo', () => lostVideo(base))
  checks.add('locateClimb', () => locateClimb(base))
  checks.add('installed shell', () => installedShell(base))
  checks.add('accessibility', () => accessibility(browser, base), { long: true })
  checks.add('photoIndex', () => photoIndex(browser, base))
  checks.add('offlinePhotos', () => offlinePhotos(browser, base))
  checks.add('offlineMeetings', () => offlineMeetings(browser, base))
  checks.add('coldSearch', () => coldSearch(browser, base))
  checks.add('firstVisit', () => firstVisit(base))
  checks.add('savedSearch', () => savedSearch(browser, base))
  checks.add('checkAngles', () => checkAngles(browser, base, { published: true }))
  checks.add('offlineDeparture', () => offlineDeparture(browser, base))
  checks.add('closedDownload', () => closedDownload(browser, base))
  checks.add('forecastApart', () => forecastApart(browser, base))
  checks.add('otherTab', () => otherTab(browser, base))
  checks.add('tripReadiness', () => tripReadiness(base))
  checks.add('updateDuringTrip', () => updateDuringTrip(base))
  checks.add('fullDuringTrip', () => fullDuringTrip(base))
  await checks.run()
} finally {
  await browser?.close()
  await server?.close()
  rmSync(outDir, { recursive: true, force: true })
}

/** The place named in a video opens its area with that climb in view, though the area's code and list
 * arrive after the video has closed. */
async function locateClimb(base) {
  const featured = portfolios.jaredsartini.toSorted(sorts.Featured)
  // Far enough down both lists that neither shows it at the top.
  const deep = (list) =>
    list.find(
      (c, i) => i > 6 && i < 28 && c.precise && featured.filter((o) => o.area === c.area).indexOf(c) > 5,
    )
  const v4 = featured.filter((c) => c.filters.includes('V4'))
  for (const options of [
    { viewport: { width: 1440, height: 900 } },
    { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
  ]) {
    const context = await browser.newContext({
      ...options,
      serviceWorkers: 'block',
      reducedMotion: 'reduce',
    })
    try {
      await localOnly(context)
      const tab = await context.newPage()
      tab.setDefaultTimeout(8000)
      const shows = (id) => {
        const row = document.activeElement?.closest('article')
        const list = document.querySelector('.results').getBoundingClientRect()
        const box = row?.getBoundingClientRect()
        return row?.dataset.id === id && box.top >= list.top - 1 && box.top < innerHeight - 40
      }
      const follow = async (c) => {
        await tab.locator(`article[data-id="${c.id}"] .row`).click()
        await tab.locator('dialog.video .location').click()
        await tab.locator('dialog.video').waitFor({ state: 'detached' })
        await tab.waitForFunction((area) => document.title.startsWith(area), c.area)
        await tab.waitForFunction(shows, c.id)
        // And stays there once everything has arrived.
        await tab.evaluate(async () => {
          for (let i = 0; i < 30; i++) await new Promise(requestAnimationFrame)
        })
        assert.ok(await tab.evaluate(shows, c.id), c.name + ' left the view')
      }
      await tab.goto(base + '?channel=jaredsartini')
      await follow(deep(featured))
      await tab.goto(base + '?channel=jaredsartini')
      await tab.getByRole('searchbox').fill('v4')
      await tab.locator(`article[data-id="${v4[0].id}"]`).waitFor()
      await follow(deep(v4))
      // The code for areas is here by now.
      await tab.locator('nav a', { hasText: 'Explore' }).click()
      await tab.getByRole('searchbox').fill('v4')
      await tab.locator(`article[data-id="${v4[0].id}"]`).waitFor()
      await follow(deep(v4))
    } finally {
      await context.close()
    }
  }
}

function videoCode() {
  return /\/assets\/playback-[^/]*\.js/
}
async function phoneTab(run) {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    serviceWorkers: 'block',
  })
  try {
    await localOnly(context)
    const tab = await context.newPage()
    tab.setDefaultTimeout(8000)
    await run(tab)
  } finally {
    await context.close()
  }
}
/** The other pages' code follows the map's, so that the first tap on Areas or Saved needn't wait for it. */
function fetchedAhead(base) {
  return phoneTab(async (tab) => {
    const parts = [videoCode(), /\/assets\/places-[^/]*\.js/, /\/assets\/savedTools-[^/]*\.js/]
    const asked = Promise.all(parts.map((part) => tab.waitForRequest(part)))
    await tab.goto(base + '?channel=jaredsartini')
    await asked
  })
}
/** A tap on a climb shows it was heard while the player's code is still on its way. Another tap
 * meanwhile takes its place, so that closing the video leads to the list and not to the first one. */
function slowVideo(base) {
  return phoneTab(async (tab) => {
    const held = Promise.withResolvers()
    await tab.route(videoCode(), async (route) => {
      await held.promise
      await route.continue()
    })
    await tab.goto(base + '?channel=jaredsartini')
    await tab.locator('.row').first().tap()
    await tab.locator('.waiting span').waitFor()
    assert.equal(await tab.locator('dialog.video').count(), 0)
    const before = await tab.evaluate(() => history.length)
    await tab.locator('.row').first().tap()
    const second = tab.locator('.row').nth(1)
    const name = await second.locator('strong').innerText()
    await second.tap()
    held.resolve()
    await tab.locator('dialog.video h1', { hasText: name }).waitFor()
    await tab.locator('.waiting span').waitFor({ state: 'detached' })
    assert.equal(await tab.evaluate(() => history.length), before)
    await tab.getByRole('button', { name: 'Close video' }).tap()
    await tab.waitForURL((url) => !url.hash)
    await tab.locator('dialog.video').waitFor({ state: 'detached' })
  })
}
/** When the player's code is lost, that shows however far the list is scrolled, and the next tap
 * fetches it again. */
function lostVideo(base) {
  return phoneTab(async (tab) => {
    const code = videoCode()
    await tab.route(code, (route) => route.abort())
    await tab.goto(base + '?channel=jaredsartini')
    await tab.locator('.row').first().waitFor()
    await tab.locator('.results').evaluate((el) => (el.scrollTop = 900))
    const tap = () =>
      tab.evaluate(() => {
        const { top } = document.querySelector('.results').getBoundingClientRect()
        const rows = [...document.querySelectorAll('.row')]
        rows.find((el) => el.getBoundingClientRect().top > top).click()
      })
    await tap()
    const lost = tab.getByRole('alert').filter({ hasText: 'Couldn’t load videos' })
    await lost.waitFor()
    const { y } = await lost.boundingBox()
    assert.ok(y > 0 && y < 844, 'the message is out of sight at ' + y)
    await tab.unroute(code)
    await tap()
    await tab.locator('dialog.video').waitFor()
    await lost.waitFor({ state: 'hidden' })
  })
}

/** The list covers a phone's map once Saved arrives, not while the page before it still shows. */
async function slowSaved(base) {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    serviceWorkers: 'block',
  })
  try {
    await localOnly(context)
    const tab = await context.newPage()
    tab.setDefaultTimeout(8000)
    const tools = /\/assets\/savedTools-[^/]*\.js/
    const held = Promise.withResolvers()
    await tab.route(tools, async (route) => {
      await held.promise
      await route.continue()
    })
    const asked = tab.waitForRequest(tools)
    await tab.goto(base + '?channel=jaredsartini')
    await tab.locator('.row').first().waitFor()
    await tab.locator('.results .save').first().tap()
    await tab.locator('.results .save.marked').first().waitFor()
    await tab.locator('nav a', { hasText: 'Saved' }).tap()
    await asked
    await tab.evaluate(async () => {
      for (let i = 0; i < 10; i++) await new Promise(requestAnimationFrame)
    })
    assert.match(await tab.locator('nav a[aria-current]').innerText(), /Explore/)
    assert.equal(await tab.locator('main.full-list').count(), 0)
    await tab.locator('.waiting span').waitFor()
    held.resolve()
    await tab.locator('nav a[aria-current]', { hasText: 'Saved' }).waitFor()
    await tab.locator('main.full-list').waitFor()
  } finally {
    await context.close()
  }
}

/** The installed shell: pages of their own for climbs and areas, then the whole app offline. */
async function installedShell(base) {
  const context = await browser.newContext({ viewport: { width: 1366, height: 768 } })
  await localOnly(context)
  await context.route(service, weather())
  await context.route(/youtube/, (route) => route.abort())
  const tab = await context.newPage()
  tab.setDefaultTimeout(8000)
  const errors = []
  tab.on('pageerror', (e) => errors.push(e.message))
  // A climb's own page opens the app in place, in one load, and Back leaves it.
  const guest = portfolios.jaredsartini.find((c) => c.id.includes('~2'))
  await tab.goto(base)
  // The shell caches all channels in the background. The page itself needs just one,
  // even to draw every split thumbnail on Compare.
  await tab.locator('.row').first().waitFor()
  await tab.locator('nav a').filter({ hasText: 'Compare' }).click()
  await tab.locator('.row .split').first().waitFor()
  const scripts = await tab.evaluate(() => performance.getEntriesByType('resource').map((r) => r.name))
  for (const { key } of channels)
    assert.equal(
      scripts.some((url) => url.includes('/assets/' + key + '-')),
      key === channels[0].key,
      key,
    )
  await tab.goBack()
  const loads = []
  const missing = []
  tab.on('request', (r) => {
    if (r.isNavigationRequest() && r.frame() === tab.mainFrame()) loads.push(r.url())
  })
  tab.on('response', (r) => {
    if (r.url().startsWith(base) && r.status() >= 400) missing.push(r.url())
  })
  await tab.goto(base + 'climb/' + guest.id + '/')
  await tab.waitForURL('**/?channel=jaredsartini#climb/' + guest.id)
  assert.equal(await tab.locator('dialog h1').innerText(), guest.name)
  assert.equal(loads.length, 1)
  // The address has to keep its channel and place after moving around in the app.
  await tab.getByRole('button', { name: 'Close video' }).click()
  await tab.locator('.row').first().click()
  await tab.waitForURL(/\/\?channel=jaredsartini#climb\/[\w~-]+$/)
  await tab.goBack()
  await tab.goBack()
  await tab.waitForURL(base)
  await tab.locator('.row').first().waitFor()
  // Rows and areas are links, so they open in a new tab with a page of their own.
  const modifier = process.platform === 'darwin' ? 'Meta' : 'Control'
  const [opened] = await Promise.all([
    context.waitForEvent('page'),
    tab
      .locator('.row')
      .first()
      .click({ modifiers: [modifier] }),
  ])
  await opened.locator('dialog h1').waitFor()
  assert.match(opened.url(), /\?channel=betabyj#climb\//)
  await opened.close()
  assert.equal(await tab.locator('dialog').count(), 0)
  await tab.goto(base + 'area/jaredsartini/horse-pens-40/')
  await tab.waitForURL('**/?channel=jaredsartini&area=Horse%20Pens%2040')
  const horsePens = portfolios.jaredsartini.filter((c) => c.area === 'Horse Pens 40').length
  await tab
    .locator('.summary h1')
    .filter({ hasText: horsePens + ' climbs' })
    .waitFor()
  // Every channel's climbs and areas have pages.
  for (const { key, name } of channels) {
    const c = portfolios[key].find((c) => c.rank < 0)
    const text = page(c.id)
    assert.ok(text.includes('filmed by ' + name + '.'), name)
    // Jared Sartini's upload dates aren't known, and search engines want one with every video.
    if (key !== 'jaredsartini') assert.ok(text.includes('"uploadDate":"' + c.date + '"'), name)
    await tab.goto(base + 'climb/' + c.id + '/')
    await tab.waitForURL('**/?channel=' + key + '#climb/' + c.id)
    await tab.locator('dialog h1').filter({ hasText: c.name }).waitFor()
  }
  await tab.goto(base + 'area/adistefano91/fontainebleau/')
  await tab.waitForURL('**/?channel=adistefano91&area=Fontainebleau')
  await tab.locator('.row').first().waitFor()
  await tab.goto(base + '?channel=jaredsartini&page=areas')
  await tab.locator('.area').first().waitFor()
  const areaLinks = await tab.locator('.area').evaluateAll((links) => links.map((a) => a.href))
  for (const href of areaLinks.filter((h) => !h.includes('?')))
    assert.ok(existsSync(join(outDir, href.slice(base.length), 'index.html')), href)
  assert.equal(areaLinks.filter((h) => h.includes('?')).length, 2)
  assert.deepEqual(missing, [])
  assert.match(readFileSync(join(outDir, '404.html'), 'utf8'), /href="https:\/\/[^"]+\/rockfolio\/"/)
  const sitemap = readFileSync(join(outDir, 'sitemap.xml'), 'utf8')
  for (const [, path] of sitemap.matchAll(/<loc>https:\/\/[^/]+\/rockfolio\/([^<]*)<\/loc>/g))
    assert.ok(existsSync(join(outDir, path, 'index.html')), path)
  // Comparisons keep the marked starts that follow the page address.
  const pair = climbs.find(otherBeta)
  assert.match(
    readFileSync(join(outDir, 'compare', pair.id, 'index.html'), 'utf8'),
    /og:image" content="https:\/\/[^"]+\/pair\.jpg"/,
  )
  await tab.goto(base + 'compare/' + pair.id + '/#2/4')
  await tab.waitForURL('**/?channel=betabyj#compare/' + pair.id + '/2/4')
  // YouTube is blocked here, so the marks are in the page but not on screen.
  assert.equal(await tab.locator('.alignment small').last().textContent(), '0:04')
  assert.match(await tab.locator('dialog iframe').last().getAttribute('src'), /start=4/)
  await tab.goto(base)
  await tab.locator('.row').first().waitFor()
  // A climb without its channel opens in the right one.
  await tab.goto(base + '#climb/' + guest.id)
  await tab.waitForURL('**/?channel=jaredsartini#climb/' + guest.id)

  await tab.goto(base)
  await tab.evaluate(() => navigator.serviceWorker.ready.then(() => undefined))
  await tab.reload()
  await tab.locator('.row').first().waitFor()
  await tab.locator('.pin').first().waitFor({ state: 'attached' })
  await tab.waitForFunction(() => document.querySelector('.thumbnail img')?.naturalWidth > 0)
  // Saving a climb stores its full photograph, though only the small one was shown.
  const kept = climbs.at(-1)
  await tab.goto(base + '?q=' + encodeURIComponent(kept.name))
  await tab.locator('article[data-id="' + kept.id + '"] .save').click()
  await waitForCache(tab, [kept.thumb])
  await tab.goto(base)
  await tab.locator('.pin').first().waitFor({ state: 'attached' })
  await tab.waitForTimeout(2500)
  await context.setOffline(true)
  await tab.reload()
  await tab.locator('.row').first().waitFor()
  assert.equal(await tab.locator('.summary h1').innerText(), climbs.length + ' climbs')
  await tab.waitForFunction(() => document.querySelector('.thumbnail img')?.naturalWidth > 0)
  await tab.locator('.pin').first().waitFor({ state: 'attached' })
  assert.equal(await tab.locator('.map-error').count(), 0, 'The visited map should still load')
  // Open the lazy palette for the first time without a signal.
  await tab.keyboard.press('Control+k')
  const search = tab.getByRole('combobox', { name: 'Search all channels' })
  await search.fill('el diablo')
  await tab.getByRole('option').filter({ hasText: 'Jared Sartini' }).first().waitFor()
  await search.press('Escape')
  await search.waitFor({ state: 'detached' })
  // Past this point errors can come from inside the YouTube player.
  assert.deepEqual(errors, [])
  if (process.env.SHOT) {
    await tab.waitForTimeout(3000)
    await tab.screenshot({ path: process.env.SHOT })
  }
  await tab.locator('.row').first().click()
  await tab.locator('.offline').filter({ hasText: 'offline' }).waitFor()
  assert.equal(await tab.locator('dialog iframe').count(), 0)
  await context.setOffline(false)
  await tab.locator('dialog iframe').waitFor()
  await context.setOffline(true)
  await tab.waitForTimeout(200)
  assert.equal(await tab.locator('dialog iframe').count(), 1, 'A loaded video must stay')
  await tab.goto(base + '?channel=jaredsartini&area=Bishop')
  await tab
    .locator('.summary h1')
    .filter({ hasText: /^\d+ climbs$/ })
    .waitFor()
  await tab.goto(base + 'climb/' + guest.id + '/')
  await tab.locator('dialog h1').filter({ hasText: guest.name }).waitFor()
  // A query link opens the lazy comparison on the cached shell, even on another channel.
  await tab.goto(base + '?channel=jaredsartini&page=areas&shortlist=bishop.joshua-tree')
  await tab.locator('.short-compare').waitFor()
  assert.deepEqual(await tab.locator('.short-column h2').allTextContents(), ['Bishop', 'Joshua Tree'])
  // Create a reply entirely offline and reopen it after leaving the comparison.
  await tab.evaluate(() => {
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        writeText: async (link) => {
          window.replyLink = link
        },
      },
    })
  })
  await tab.getByRole('button', { name: 'Reply with my pick' }).click()
  await tab.locator('.reply-items input').first().check()
  await tab.locator('.reply-form').getByLabel(/Name/).fill('Val')
  await tab.getByRole('button', { name: 'Copy reply link' }).click()
  const reply = await tab.evaluate(() => window.replyLink)
  assert.match(reply, /channel=jaredsartini.*#reply=/)
  await tab.goto(base + '?channel=betabyj')
  await tab.goto(reply)
  await tab.locator('.partner-picks').getByText('Val picked Bishop').waitFor()
  assert.equal(await tab.locator('.partner-picks a').count(), 1)
  // The lazy planner and the correct channel both come from the installed shell.
  await tab.goto(base + '?channel=jaredsartini&area=Joshua+Tree&circuit=V1~V3,V4~V6')
  await tab.locator('.circuit .stop-option').first().waitFor()
  assert.equal(await tab.locator('.circuit li').count(), 4)
  await tab.goto(base + 'area/jaredsartini/moes-valley/')
  await tab.getByRole('button', { name: "Moe's Valley, leave this place" }).waitFor()
  await context.close()
}
