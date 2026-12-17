import assert from 'node:assert/strict'
import { localOnly } from './local.mjs'
import { service, weather } from './weather.mjs'

const plan = '?channel=jaredsartini&area=Horse+Flats&circuit=V1~V3,V4~V6'

async function partner(browser, base, width, band) {
  const phone = width < 500
  const page = await browser.newPage({
    viewport: { width, height: phone ? (width === 360 ? 740 : 844) : 900 },
    hasTouch: phone,
    reducedMotion: 'reduce',
  })
  const context = page.context()
  await localOnly(context)
  await context.route(service, weather())
  await page.addInitScript(() =>
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        writeText: async (text) => {
          window.copied = text
        },
      },
    }),
  )
  const press = (locator) => (phone ? locator.tap() : locator.click())
  const click = (name) => press(page.getByRole('button', { name, exact: true }))
  await page.goto(base + plan)
  if (phone) await page.locator('.grip').tap()
  await page.getByLabel('My grades').selectOption(String(band))
  const stops = page.locator('.circuit li')
  assert.equal(await stops.count(), 4)
  const anchors = await stops
    .locator('.stop-heading img')
    .evaluateAll((nodes) => nodes.map((n) => n.src))
  assert.match(await stops.nth(band ? 2 : 3).innerText(), /Meet only/)
  const start = () => click('Start session')
  const jump = (n) => press(page.locator('.meeting-route button').nth(n - 1))
  const shelf = () =>
    page.evaluate(() => JSON.parse(localStorage.getItem('rockfolio:@jaredsartini:sessions')).active)
  return { page, context, click, press, anchors, start, jump, shelf }
}

export async function checkMeetings(browser, base, shots) {
  for (const width of [1366, 390, 360]) {
    const { page, context, click, anchors, start, jump, shelf } = await partner(browser, base, width, 1)
    try {
      const shot = async (name) => {
        if (!shots) return
        await page.evaluate(() => document.fonts.ready)
        await page.screenshot({ path: shots + '/' + name + '-' + width + '.png' })
      }
      await shot('circuit')
      await start()
      await click('Skip')
      await shot('walk')
      await jump(3)
      await page.locator('.session h2', { hasText: 'Meet only' }).waitFor()
      await page.locator('.session-photo img').evaluate((img) => img.decode())
      await shot('meeting')
      await page.locator('.meeting-enlarge').click()
      await page.locator('dialog.meeting-photo[open] img').evaluate((img) => img.decode())
      await shot('photo')
      await click('Close meeting photo')
      assert.deepEqual(
        await page.locator('.meeting-route img').evaluateAll((nodes) => nodes.map((n) => n.src)),
        anchors,
      )
      assert.equal(await page.locator('.session-list button:has-text("Skipped")').count(), 1)
      assert.equal(await page.locator('.session-actions').count(), 0)
      await click('Pocket topo')
      await page.locator('.topo-pin[data-current=true]').waitFor()
      assert.equal(await page.locator('.topo-pin[data-current=true] b').innerText(), '3')
      await shot('topo')
      await click('Close pocket topo')
      await click('Next stop')
      assert.match(await page.locator('.meeting-caption').innerText(), /Stop 4/)
      await jump(1)
      assert.equal(await page.locator('.session-list [aria-current] span').innerText(), 'Skipped')
      const day = await shelf()
      assert.equal(day.group.mine.length, 3)
      assert.equal(day.entries[day.current].attempts, 0)
      assert.equal(day.entries[day.current].skipped, true)
    } finally {
      await context.close()
    }
  }
}

// The development server doesn't install the offline shell. Run this journey
// against the published build with a separate service worker on each phone.
export async function offlineMeetings(browser, base, shots) {
  const phone = await browser.newPage({
    viewport: { width: 360, height: 740 },
    hasTouch: true,
    reducedMotion: 'reduce',
  })
  const context = phone.context()
  try {
    await localOnly(context)
    await context.route(service, weather())
    await phone.goto(base + '?channel=jaredsartini')
    await phone.waitForFunction(() => navigator.serviceWorker.controller?.state === 'activated')
    await context.setOffline(true)
    await phone.goto(base + plan)
    await phone.locator('.grip').tap()
    await phone.getByLabel('My grades').selectOption('1')
    await phone.getByRole('button', { name: 'Start session' }).tap()
    await phone.locator('.meeting-route button').nth(2).tap()
    await phone.locator('.session h2', { hasText: 'Meet only' }).waitFor()
    await phone.getByText('Photo unavailable. Reconnect to load it.').waitFor()
    await phone.locator('.meeting-route [aria-current] .missing-photo').waitFor()
    assert.equal(await phone.locator('.meeting-route [aria-current] b').innerText(), '3')
    const expand = phone.locator('.meeting-enlarge')
    assert.ok(await expand.isDisabled())
    if (shots) await phone.screenshot({ path: shots + '/uncached-360.png' })
    await context.setOffline(false)
    await phone.locator('.session-photo img:not([hidden])').waitFor()
    await expand.tap()
    await phone.locator('.meeting-photo[open] img').evaluate((img) => img.decode())
    if (shots) await phone.screenshot({ path: shots + '/reconnected-360.png' })
  } finally {
    await context.close()
  }

  const a = await partner(browser, base, 390, 0)
  const b = await partner(browser, base, 360, 1)
  try {
    assert.deepEqual(a.anchors, b.anchors)
    for (const { page, context, start, click } of [a, b]) {
      await page.waitForFunction(() => navigator.serviceWorker.controller?.state === 'activated')
      await start()
      await click(/^Trip checks/)
      await click('Download details')
      await click(/^Download for offline/)
      await page.getByRole('dialog', { name: 'Ready offline' }).waitFor()
      await page.locator('dialog.trip').getByRole('button', { name: 'Done' }).tap()
      await context.route(/^https:/, (route) => route.abort())
      await context.setOffline(true)
      await page.evaluate(() => caches.delete('rockfolio-photos'))
      await page.reload()
      await click('Skip')
    }
    await a.click('Skip')
    await a.jump(3)
    await a.click(/^Meet here/)
    await a.page.waitForFunction(() => window.copied)
    const [text, url] = await a.page.evaluate(() => window.copied.split('\n'))
    assert.equal(text, 'Meet at stop 3 · X4 Boulder')
    const params = new URL(url).searchParams
    assert.deepEqual(Object.fromEntries(params), {
      channel: 'jaredsartini',
      area: 'Horse Flats',
      circuit: 'V1~V3,V4~V6',
      meet: '3',
    })
    const before = await b.shelf()
    await b.page.goto(url)
    await b.page.locator('.session h2', { hasText: 'Meet only' }).waitFor()
    await b.page.locator('.session-photo img').evaluate((img) => img.decode())
    assert.equal(
      await b.page.locator('.session-photo img').getAttribute('src'),
      await a.page.locator('.session-photo img').getAttribute('src'),
    )
    const after = await b.shelf()
    assert.equal(after.started, before.started)
    assert.deepEqual(after.entries, before.entries)
    assert.deepEqual(after.group, before.group)
    await b.press(b.page.locator('.meeting-enlarge'))
    await b.page.locator('dialog.meeting-photo[open] img').evaluate((img) => img.decode())
    await b.click('Close meeting photo')
    await b.click('Pocket topo')
    await b.page.locator('.topo-pin[data-current=true]').waitFor()
    await b.page
      .locator('.topo-stop img')
      .evaluateAll((images) => Promise.all(images.map((img) => img.decode())))
    assert.equal(await b.page.locator('.topo-pin[data-current=true] b').innerText(), '3')
    await b.press(b.page.locator('.topo-stop').first())
    assert.equal(await b.page.locator('.session-list [aria-current] span').innerText(), 'Skipped')
    await b.page.reload()
    await b.page.locator('.session-list [aria-current]', { hasText: 'Skipped' }).waitFor()
    await b.click('End session')
    await b.page.locator('.session').waitFor({ state: 'detached' })
    await b.page.goto(base + plan)
    await b.page.goto(url)
    await b.page.getByLabel('My grades').selectOption('0')
    await b.click('Meet at stop 3')
    await b.page.locator('.meeting-caption', { hasText: 'Stop 3 · X4 Boulder' }).waitFor()
    assert.equal(await b.page.locator('.session-actions').count(), 1)
  } finally {
    await a.context.close()
    await b.context.close()
  }
}
