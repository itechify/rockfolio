import assert from 'node:assert/strict'
import { localOnly } from './local.mjs'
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
      await button('Before you leave').waitFor()
      await shot('guide')
      await press('Before you leave')
      await dialog.getByText(/Forecast from/).waitFor()
      await dialog.getByText('Download incomplete', { exact: true }).waitFor()
      assert.match(await summary.innerText(), /2 of 4 ready · Permit not confirmed/)
      assert.match(await dialog.innerText(), /Tramway · 5 climbs/)
      assert.match(await dialog.innerText(), /Finish download · ~\d+ MB/)
      assert.match(
        await dialog.getByRole('link', { name: 'Open in maps' }).getAttribute('href'),
        /destination=33.83936,-116.61341$/,
      )
      assert.ok(await dialog.evaluate((el) => el.scrollWidth === el.clientWidth))
      await shot('departure')
      await press('Copy checklist')
      await button('Checklist copied').waitFor()
      const text = await page.evaluate(() => window.copied)
      assert.match(text, /Permit not confirmed/)
      assert.match(text, /Download incomplete/)
      assert.match(text, /Palm Springs Aerial Tramway/)
      await press('I have it')
      assert.match(await summary.innerText(), /3 of 4 ready · Download incomplete/)
      await page.getByLabel('Outing date').selectOption({ index: 1 })
      assert.match(await summary.innerText(), /Permit not confirmed/)
      await page.keyboard.press('Escape')
      await dialog.waitFor({ state: 'detached' })
      assert.ok(await button('Before you leave').evaluate((el) => el === document.activeElement))
      await page.reload()
      await press('Before you leave')
      await dialog.getByText('Download incomplete', { exact: true }).waitFor()
      assert.equal(await page.getByLabel('Outing date').inputValue(), '2026-12-18')
      assert.equal(await button('I have it').getAttribute('aria-pressed'), 'false')
      await page.getByLabel('Outing date').selectOption({ index: 0 })
      assert.equal(await button('I have it').getAttribute('aria-pressed'), 'true')
      await page.getByLabel('Outing date').selectOption('2026-12-18')
      await press('Done')
      await press('Start session')
      await page.locator('.session .departure-button small', { hasText: /Not saved offline/ }).waitFor()
      await shot('session')
      await press('Minimize session')
      await page.locator('.session-pill').click()
      await page.locator('.session .departure-button').waitFor()
      assert.equal(await page.locator('.session .prepare').count(), 0)
      await page.goto(base + '?channel=betabyj&page=areas&shortlist=tramway.joshua-tree&grade=V4')
      await page.locator('.short-column').first().locator('.departure-button').click()
      await dialog.getByText(/Forecast from/).waitFor()
      assert.equal(await page.getByLabel('Outing date').inputValue(), '2026-12-18')
      assert.match(await summary.innerText(), /Permit not confirmed/)
      const again = page.waitForRequest(service)
      await press('Refresh forecast')
      await again
      await press('Done')
      await page.goto(base + '?channel=jaredsartini&area=Horse+Flats&circuit=V1~V3,V4~V6&meet=3')
      if (phone) await page.locator('.grip').tap()
      await press('Before you leave')
      await dialog.getByText(/Meet at stop 3 · X4 Boulder/).waitFor()
      await page.getByLabel('Outing date').selectOption('2026-12-19')
      await press('Copy plan link · Sat, Dec 19')
      await dialog.getByText(/Plan link copied/).waitFor()
      assert.match(await page.evaluate(() => window.copied), /channel=jaredsartini.*&meet=3/)
      await dialog.evaluate((el) => (el.scrollTop = el.scrollHeight))
      await shot('group')
      await press('Done')
      await press('Before you leave')
      assert.equal(await page.getByLabel('Outing date').inputValue(), '2026-12-19')
      await dialog.getByText(/Plan link copied/).waitFor()
      await page.getByLabel('Outing date').selectOption('2026-12-18')
      await press('Done')
      await press('Share plan Fri, Dec 18')
      await press('Meet at stop 3')
      await page.locator('.session .departure-button').click()
      await dialog.getByText(/Plan link copied/).waitFor()
      assert.equal(await page.getByLabel('Outing date').inputValue(), '2026-12-18')
      await page.getByLabel('Outing date').selectOption('2026-12-19')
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
    const open = () => page.locator('.area-guide .departure-button').tap()
    await open()
    await dialog.getByRole('button', { name: 'I have it' }).tap()
    const finish = dialog.getByRole('button', { name: /Finish download/ })
    await finish.tap()
    await dialog.getByText('4 of 4 ready').waitFor()
    await dialog.getByRole('button', { name: 'Done' }).tap()
    const badge = page.locator('.area-guide .departure-button')
    await badge.getByText('Ready offline · 5 climbs').waitFor()
    await context.setOffline(true)
    await page.goto(base + '?area=Tramway&grade=V5')
    await badge.getByText('Other trip saved · Check 5 climbs').waitFor()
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
    assert.ok(await finish.isDisabled())
    if (shots) await page.screenshot({ path: shots + '/partial-390.png' })
    await context.setOffline(false)
    await finish.tap()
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
