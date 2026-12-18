import assert from 'node:assert/strict'
import { localOnly, openGuide } from './local.mjs'
import { service, weather } from './weather.mjs'

export async function checkDeparture(browser, base, shots) {
  for (const width of [1366, 390, 360]) {
    const phone = width < 500
    const page = await browser.newPage({
      viewport: { width, height: phone ? (width === 390 ? 844 : 740) : 900 },
      hasTouch: phone,
      reducedMotion: 'reduce',
    })
    const context = page.context()
    try {
      await localOnly(context)
      const from = Date.parse('2026-12-17T12:00:00Z')
      await page.clock.setFixedTime(new Date(from))
      await context.route(service, weather({ from }))
      await page.addInitScript(() =>
        Object.defineProperty(navigator, 'clipboard', {
          value: {
            writeText: async (text) => {
              window.copied = text
            },
          },
        }),
      )
      const errors = []
      page.on('pageerror', (e) => errors.push(e.message))
      const button = (name) => page.getByRole('button', { name, exact: name !== 'Before you leave' })
      const press = (name) => (phone ? button(name).tap() : button(name).click())
      const shot = async (name) => {
        if (!shots) return
        await page.evaluate(() => document.fonts.ready)
        await page.screenshot({ path: shots + '/' + name + '-' + width + '.png' })
      }
      const dialog = page.getByRole('dialog', { name: 'Before you leave' })
      const summary = dialog.locator('.departure-summary')
      await page.goto(base + '?area=Tramway&grade=V4')
      if (phone) await page.locator('.grip').tap()
      await openGuide(page)
      await button('Before you leave').waitFor()
      await shot('guide')
      await press('Before you leave')
      await dialog.getByText(/Forecast from/).waitFor()
      await dialog.getByText('Not saved offline', { exact: true }).waitFor()
      assert.match(await summary.innerText(), /2 of 4 ready · Permit not confirmed/)
      assert.match(await dialog.innerText(), /Tramway · 5 climbs/)
      assert.match(await dialog.innerText(), /Download for offline · ~\d+ MB/)
      assert.match(
        await dialog.getByRole('link', { name: 'Open in maps' }).getAttribute('href'),
        /destination=33.83936,-116.61341$/,
      )
      // One button starts the download. The other opens the list of files.
      assert.equal(await dialog.getByRole('button', { name: /download/i }).count(), 1)
      await button('What’s included').waitFor()
      assert.ok(await dialog.evaluate((el) => el.scrollWidth === el.clientWidth))
      await shot('departure')
      await press('Copy checklist')
      await button('Checklist copied').waitFor()
      const text = await page.evaluate(() => window.copied)
      assert.match(text, /Permit not confirmed/)
      assert.match(text, /\[ \] Offline · Not saved offline/)
      assert.match(text, /Palm Springs Aerial Tramway/)
      await press('I have it')
      assert.match(await summary.innerText(), /3 of 4 ready · Not saved offline/)
      await page.getByLabel('Plan date').selectOption({ index: 1 })
      assert.match(await summary.innerText(), /Permit not confirmed/)
      await page.keyboard.press('Escape')
      await dialog.waitFor({ state: 'detached' })
      // Safari never gave the button focus to return.
      if (!process.env.SAFARI_FOCUS)
        assert.ok(await button('Before you leave').evaluate((el) => el === document.activeElement))
      await page.reload()
      await openGuide(page)
      await press('Before you leave')
      await dialog.getByText('Not saved offline', { exact: true }).waitFor()
      assert.equal(await page.getByLabel('Plan date').inputValue(), '2026-12-18')
      assert.equal(await button('I have it').getAttribute('aria-pressed'), 'false')
      // The permit was confirmed for the Saturday that the checklist opened on.
      await page.getByLabel('Plan date').selectOption('2026-12-19')
      assert.equal(await button('I have it').getAttribute('aria-pressed'), 'true')
      await page.getByLabel('Plan date').selectOption('2026-12-18')
      await press('Done')
      await page.goto(base + '?channel=betabyj&page=areas&shortlist=tramway.joshua-tree&grade=V4')
      await page.locator('.short-column').first().locator('.departure-button').click()
      await dialog.getByText(/Forecast from/).waitFor()
      assert.equal(await page.getByLabel('Plan date').inputValue(), '2026-12-18')
      assert.match(await summary.innerText(), /Permit not confirmed/)
      const again = page.waitForRequest(service)
      await press('Refresh forecast')
      await again
      await press('Done')
      // A rule about camping asks nothing of a day visitor, so it is shown but not counted.
      await page.goto(base + '?channel=jaredsartini&area=Bishop')
      await openGuide(page)
      await press('Before you leave')
      await dialog.getByText(/Forecast from/).waitFor()
      await dialog.getByText('Good to know', { exact: true }).waitFor()
      await dialog.getByText('Not saved offline', { exact: true }).waitFor()
      assert.match(await dialog.innerText(), /At the Buttermilks, camping is allowed only/)
      assert.match(await summary.innerText(), /2 of 3 ready · Not saved offline/)
      assert.equal(await button('I checked').count(), 0)
      await shot('bishop')
      await press('Copy checklist')
      assert.match(
        await page.evaluate(() => window.copied),
        /\nAccess · Good to know\nAt the Buttermilks/,
      )
      await press('Done')
      await page.goto(base + '?channel=jaredsartini&area=Horse+Flats&circuit=V1~V3,V4~V6&meet=3')
      if (phone) await page.locator('.grip').tap()
      await press('Before you leave')
      await dialog.getByText(/Meet at stop 3 · X4 Boulder/).waitFor()
      await page.getByLabel('Plan date').selectOption('2026-12-19')
      await press('Copy plan link · Sat, Dec 19')
      await dialog.getByText(/Plan link copied/).waitFor()
      assert.match(await page.evaluate(() => window.copied), /channel=jaredsartini.*&meet=3/)
      await dialog.evaluate((el) => (el.scrollTop = el.scrollHeight))
      await shot('group')
      await press('Done')
      await press('Before you leave')
      assert.equal(await page.getByLabel('Plan date').inputValue(), '2026-12-19')
      await dialog.getByText(/Plan link copied/).waitFor()
      await page.getByLabel('Plan date').selectOption('2026-12-18')
      await press('Done')
      // Sharing a stop from the circuit counts as copying that meeting's plan link.
      await press('Meet here · Stop 3')
      await page.locator('.meet-here', { hasText: 'Link copied' }).waitFor()
      assert.match(await page.evaluate(() => window.copied), /channel=jaredsartini.*&meet=3/)
      await press('Before you leave')
      await dialog.getByText(/Plan link copied/).waitFor()
      assert.equal(await page.getByLabel('Plan date').inputValue(), '2026-12-18')
      await page.getByLabel('Plan date').selectOption('2026-12-19')
      await dialog.getByText(/Plan link copied/).waitFor()
      await press('Done')
      assert.deepEqual(errors, [])
    } finally {
      await context.close()
    }
  }
}

// Production only. Delete one protected photograph, leaving the trip record and browsing cache intact.
export async function offlineDeparture(browser, base, shots) {
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    reducedMotion: 'reduce',
  })
  const context = page.context()
  try {
    await localOnly(context)
    const from = Date.parse('2026-12-17T12:00:00Z')
    await page.clock.setFixedTime(new Date(from))
    await context.route(service, weather({ from }))
    await page.goto(base + '?area=Tramway&grade=V4')
    await page.waitForFunction(() => navigator.serviceWorker.controller?.state === 'activated')
    const dialog = page.locator('dialog.departure')
    const open = async () => {
      await openGuide(page)
      await page.locator('.area-guide .departure-button').tap()
    }
    await open()
    await dialog.getByRole('button', { name: 'I have it' }).tap()
    await dialog.getByRole('button', { name: /^Download for offline/ }).tap()
    await dialog.getByText('4 of 4 ready').waitFor()
    await dialog.getByRole('button', { name: 'Done' }).tap()
    const badge = page.locator('.area-guide .departure-button')
    await badge.getByText('Ready offline · 5 climbs').waitFor()
    await context.setOffline(true)
    await page.goto(base + '?area=Tramway&grade=V5')
    await openGuide(page)
    await badge.getByText('Not saved offline · 5 climbs').waitFor()
    if (shots) await page.screenshot({ path: shots + '/other-390.png' })
    await open()
    await dialog.getByText(/Still to save · photos/).waitFor()
    await dialog.getByRole('button', { name: 'Entire Tramway · 20' }).tap()
    await page.locator('.trip-place', { hasText: 'Tramway · All 20 climbs' }).waitFor()
    await page.goto(base + '?area=Tramway&grade=V4')
    await page.evaluate(async () => {
      const files = await caches.open('rockfolio-trips')
      const photo = (await files.keys()).find((r) => r.url.includes('/thumbs/'))
      await files.delete(photo, { ignoreVary: true })
    })
    await context.route(/^https:/, (route) => route.abort())
    await context.setOffline(true)
    await page.reload()
    await open()
    await dialog.getByText('3 of 4 ready · Partially saved').waitFor()
    assert.match(await dialog.innerText(), /Still to save · photos/)
    assert.match(await dialog.innerText(), /Forecast from/)
    const resume = dialog.getByRole('button', { name: /^Resume download/ })
    assert.ok(await resume.isDisabled())
    if (shots) await page.screenshot({ path: shots + '/partial-390.png' })
    await context.setOffline(false)
    await resume.tap()
    await dialog.getByText('4 of 4 ready').waitFor()
    await dialog.getByRole('button', { name: 'Done' }).tap()
    await page.evaluate(async () => {
      const shell = await caches.open(
        (await caches.keys()).find((name) => name.startsWith('rockfolio-shell-')),
      )
      const catalog = (await shell.keys()).find((r) => r.url.includes('/assets/betabyj-'))
      await shell.delete(catalog, { ignoreVary: true })
    })
    await open()
    await dialog.getByText(/Still to save · catalog/).waitFor()
  } finally {
    await context.close()
  }
}

/** Closing a checklist leaves its download running, with the progress where the checklist opens.
 * Nothing says "Ready offline" before everything is there, and a download that stops says so. */
export async function closedDownload(browser, base, shots) {
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    reducedMotion: 'reduce',
  })
  page.setDefaultTimeout(15000)
  const context = page.context()
  // Relief tiles wait here, so a download stays unfinished for as long as a step needs.
  let gate = Promise.withResolvers()
  let failing = false
  const btn = (name) => page.getByRole('button', { name, exact: typeof name === 'string' })
  const shot = async (name) => {
    if (shots) await page.screenshot({ path: shots + '/' + name + '-390.png' })
  }
  try {
    await localOnly(context)
    await context.route(service, weather())
    await context.route('https://s3.amazonaws.com/elevation-tiles-prod/**', async (route) => {
      await gate.promise
      // A paused download has already given up on its tiles.
      await (failing ? route.abort() : route.fallback()).catch(() => {})
    })
    await page.goto(base + '?area=Tramway&grade=V4')
    await page.waitForFunction(() => navigator.serviceWorker.controller?.state === 'activated')
    await openGuide(page)
    const badge = page.locator('.area-guide .departure-button')
    const dialog = page.locator('dialog.departure')
    const pause = dialog.getByRole('button', { name: /^Pause download · [1-9]/ })
    const done = async () => {
      await dialog.getByRole('button', { name: 'Done' }).tap()
      await dialog.waitFor({ state: 'detached' })
    }
    await badge.tap()
    await dialog.getByRole('button', { name: /^Download for offline · ~/ }).tap()
    await pause.waitFor()
    await shot('downloading')
    await done()
    await badge.getByText(/^Downloading \d+% · 5 climbs$/).waitFor()
    await shot('closed')
    // Reading other pages meanwhile doesn't stop it either, and the Saved page lists it.
    await page.locator('nav a').last().tap()
    await page.locator('main .trip-storage summary').tap()
    await page.locator('.trip-storage small', { hasText: /^Downloading \d+%/ }).waitFor()
    assert.ok(await btn('Remove Tramway from this device').isDisabled())
    await shot('storage')
    await page.goBack()
    await openGuide(page)
    await badge.getByText(/^Downloading \d+%/).waitFor()
    // It can still be paused, and then says that it isn't finished.
    await badge.tap()
    await pause.tap()
    await dialog.getByRole('button', { name: /^Resume download/ }).waitFor()
    await done()
    await badge.getByText('Download not finished · 5 climbs').waitFor()
    await shot('paused')
    await badge.tap()
    await dialog.getByRole('button', { name: /^Resume download/ }).tap()
    await pause.waitFor()
    await page.goBack()
    await dialog.waitFor({ state: 'detached' })
    await badge.getByText(/^Downloading \d+%/).waitFor()
    gate.resolve()
    await badge.getByText('Ready offline · 5 climbs').waitFor()
    // Part of the area is here, which is neither all of it nor another trip.
    await page.goto(base + '?area=Tramway')
    await openGuide(page)
    await badge.getByText('5 of 20 climbs saved offline').waitFor()
    await shot('part')
    // A download that fails behind a closed checklist says so, and the checklist says why.
    gate = Promise.withResolvers()
    await badge.tap()
    await dialog.getByRole('button', { name: /^Finish download · ~/ }).tap()
    await pause.waitFor()
    await done()
    await badge.getByText(/^Downloading \d+%/).waitFor()
    failing = true
    gate.resolve()
    await badge.getByText('Download stopped · 20 climbs').waitFor()
    await shot('stopped')
    await badge.tap()
    await dialog.getByRole('alert').filter({ hasText: 'Download interrupted' }).waitFor()
    await dialog.getByRole('button', { name: /^Resume download/ }).waitFor()
  } finally {
    gate.resolve()
    await context.close()
  }
}

const phone = { viewport: { width: 390, height: 844 }, hasTouch: true, reducedMotion: 'reduce' }
const relief = 'https://s3.amazonaws.com/elevation-tiles-prod/**'

/** A trip is its files. A forecast that never came, or that no longer reaches the weekend, is said
 * on its own line, and neither makes the download unfinished. */
export async function forecastApart(browser, base) {
  const context = await browser.newContext(phone)
  const page = await context.newPage()
  page.setDefaultTimeout(15000)
  const badge = page.locator('.area-guide .departure-button')
  const dialog = page.locator('dialog.departure')
  const row = (name) => dialog.locator('li', { hasText: name })
  const included = page.getByRole('dialog', { name: 'Ready offline' })
  const forecast = included.locator('li', { hasText: 'Weekend forecast' })
  const open = async () => {
    await openGuide(page)
    await badge.tap()
  }
  const look = () => dialog.getByRole('button', { name: 'What’s included' }).tap()
  try {
    await localOnly(context)
    const friday = Date.parse('2026-12-18T12:00:00Z')
    await page.clock.setFixedTime(new Date(friday))
    await page.goto(base + '?area=Tramway&grade=V4')
    await page.waitForFunction(() => navigator.serviceWorker.controller?.state === 'activated')
    await open()
    await dialog.getByRole('button', { name: /^Download for offline/ }).tap()
    await row('Photos, walking map, trails and catalog saved.').getByText('Ready').waitFor()
    await row('Weather').getByText('Forecast missing').waitFor()
    assert.equal(await dialog.getByRole('alert').count(), 0)
    await look()
    await forecast.getByText('Not up to date').waitFor()
    await page.keyboard.press('Escape')
    await included.waitFor({ state: 'detached' })
    await dialog.getByRole('button', { name: 'Done' }).tap()
    // Only finished trips are marked, and only they bring their trails to the map of saved climbs.
    const marked = page.locator('.area', { hasText: 'Tramway' }).locator('.on-device')
    await page.goto(base + '?page=areas')
    await marked.waitFor()
    // With the service back, opening the list is enough to get the forecast.
    await context.route(service, weather({ from: friday }))
    await page.goto(base + '?area=Tramway&grade=V4')
    await open()
    await look()
    await forecast.getByText('Ready').waitFor()
    // On the Sunday of the trip the next Saturday is past the end of Friday's forecast.
    await page.clock.setFixedTime(new Date(friday + 2 * 864e5))
    await context.route(/^https:/, (route) => route.abort())
    await context.setOffline(true)
    await page.goto(base + '?area=Tramway&grade=V4')
    await openGuide(page)
    await badge.getByText('Ready offline · 5 climbs').waitFor()
    await badge.tap()
    await row('Photos, walking map, trails and catalog saved.').getByText('Ready').waitFor()
    await row('Weather').getByText('Saved forecast').waitFor()
    assert.match(await row('Weather').innerText(), /Forecast from 48 h ago/)
    assert.doesNotMatch(await dialog.innerText(), /before you lose signal|Still to save/)
    await look()
    await forecast.getByText('Not up to date').waitFor()
    assert.doesNotMatch(await included.innerText(), /Reconnect|Resume/)
  } finally {
    await context.close()
  }
}

/** Two tabs share one set of files. Each knows what the other is doing to them. */
export async function otherTab(browser, base) {
  const context = await browser.newContext(phone)
  const gate = Promise.withResolvers()
  try {
    await localOnly(context)
    await context.route(service, weather())
    await context.route(relief, async (route) => {
      await gate.promise
      await route.fallback().catch(() => {})
    })
    const open = async (query) => {
      const page = await context.newPage()
      page.setDefaultTimeout(15000)
      await page.goto(base + query)
      await page.waitForFunction(() => navigator.serviceWorker.controller?.state === 'activated')
      return page
    }
    const start = async (page) => {
      await openGuide(page)
      await page.locator('.area-guide .departure-button').tap()
      await page
        .locator('dialog.departure')
        .getByRole('button', { name: /^Download for offline/ })
        .tap()
    }
    // Opened first, so it has to hear of the download rather than find it.
    const second = await open('?page=saved')
    const first = await open('?area=Tramway&grade=V4')
    await start(first)
    const listed = second.locator('main .trip-storage')
    await listed.locator('summary').tap()
    await listed.getByText(/^Downloading in another tab/).waitFor()
    const remove = second.getByRole('button', { name: 'Remove Tramway from this device' })
    assert.ok(await remove.isDisabled())
    await listed.getByText(/can be removed when the download/).waitFor()

    // A second download waits for the first and says so. Giving up on it isn't a pause.
    const third = await open('?area=Joshua+Tree&grade=V4')
    await start(third)
    const waiting = third.locator('dialog.departure')
    await waiting.getByText(/Starts when the other download finishes/).waitFor()
    await waiting.getByText('Waiting', { exact: true }).waitFor()
    await waiting.getByRole('button', { name: 'Cancel download' }).tap()
    const again = waiting.getByRole('button', { name: /^Download for offline/ })
    await again.waitFor()
    assert.equal(await waiting.getByRole('alert').count(), 0)
    await again.tap()
    await waiting.getByRole('button', { name: 'Done' }).tap()
    await third.locator('.area-guide .departure-button', { hasText: /^.*Waiting to download/ }).waitFor()

    gate.resolve()
    const saved = first.locator('dialog.departure li', { hasText: 'Offline' }).first()
    await saved.getByText('Ready').waitFor()
    await third.locator('.area-guide .departure-button', { hasText: 'Ready offline' }).waitFor()
    await listed.locator('summary', { hasText: 'Offline trips · 2' }).waitFor()
    await remove.and(second.locator(':enabled')).waitFor()

    // Removing asks first, and leaves the keyboard somewhere.
    let answer = false
    const questions = []
    second.on('dialog', (asked) => {
      questions.push(asked.message())
      return answer ? asked.accept() : asked.dismiss()
    })
    await remove.tap()
    assert.match(questions[0], /Remove Tramway from this device\? You’ll need a signal/)
    await listed.locator('summary', { hasText: 'Offline trips · 2' }).waitFor()
    answer = true
    await remove.focus()
    await second.keyboard.press('Enter')
    await listed.locator('summary', { hasText: 'Offline trips · 1' }).waitFor()
    await second.waitForFunction(() => document.activeElement?.matches('.trip-storage summary'))
    // The checklist still open in the first tab no longer calls it ready. Joshua Tree shares a few
    // wide map tiles with it, which stay.
    await saved.getByText(/Still to save · photos/).waitFor()
    await second.getByRole('button', { name: 'Remove Joshua Tree from this device' }).focus()
    await second.keyboard.press('Enter')
    await listed.waitFor({ state: 'detached' })
    await second.waitForFunction(() => document.activeElement?.matches('main h1'))
  } finally {
    gate.resolve()
    await context.close()
  }
}
