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
  const open = async (url) => {
    await page.goto(url)
    if (phone) await page.locator('.grip').tap()
  }
  await open(base + plan)
  await page.getByLabel('My grades').selectOption(String(band))
  const stops = page.locator('.circuit li')
  assert.equal(await stops.count(), 4)
  const anchors = await stops
    .locator('.stop-heading img')
    .evaluateAll((nodes) => nodes.map((n) => n.src))
  assert.match(await stops.nth(band ? 2 : 3).innerText(), /Meet only/)
  /** Shares stop 3 and returns the message and link that were copied. */
  const meetAtThree = async () => {
    await page.evaluate(() => (window.copied = ''))
    await click('Meet here · Stop 3')
    await stops.nth(2).locator('.meet-here', { hasText: 'Link copied' }).waitFor()
    const [text, url] = await page.evaluate(() => window.copied.split('\n'))
    assert.match(text, /^\w{3}, \w{3} \d+ · Meet at stop 3 · X4 Boulder$/)
    assert.deepEqual(Object.fromEntries(new URL(url).searchParams), {
      channel: 'jaredsartini',
      area: 'Horse Flats',
      circuit: 'V1~V3,V4~V6',
      meet: '3',
    })
    return url
  }
  /** The invitation names the stop and shows the same photo as the circuit. */
  const invited = async () => {
    const invite = page.locator('.meet-invite')
    await invite.getByText('Meet at stop 3').waitFor()
    assert.match(await invite.innerText(), /X4 Boulder/)
    await invite.locator('img').evaluate((img) => img.decode())
    assert.equal(await invite.locator('img').evaluate((img) => img.src), anchors[2])
  }
  return { page, context, click, press, open, anchors, meetAtThree, invited }
}

export async function checkMeetings(browser, base, shots) {
  for (const width of [1366, 390, 360]) {
    const { page, context, open, anchors, meetAtThree, invited } = await partner(browser, base, width, 1)
    try {
      const shot = async (name) => {
        if (!shots) return
        await page.evaluate(() => document.fonts.ready)
        await page.screenshot({ path: shots + '/' + name + '-' + width + '.png' })
      }
      // Every stop offers its own link, and none of them fit off the panel.
      const buttons = page.locator('.circuit .meet-here')
      assert.equal(await buttons.count(), anchors.length)
      for (const box of await buttons.evaluateAll((nodes) =>
        nodes.map((n) => {
          const { right, width } = n.getBoundingClientRect()
          return { right, width, panel: n.closest('.circuit').getBoundingClientRect().right }
        }),
      ))
        assert.ok(box.right <= box.panel + 1 && box.width >= 44, JSON.stringify(box))
      await shot('circuit')
      const url = await meetAtThree()
      // Opening the link changes nothing that was saved.
      await open(url)
      await invited()
      await shot('meeting')
      assert.equal(await page.evaluate(() => localStorage.getItem('rockfolio:@jaredsartini')), null)
    } finally {
      await context.close()
    }
  }
}

// The development server doesn't install the offline shell. Run this journey
// against the published build with a separate service worker on each phone.
export async function offlineMeetings(browser, base) {
  const a = await partner(browser, base, 390, 0)
  const b = await partner(browser, base, 360, 1)
  try {
    assert.deepEqual(a.anchors, b.anchors)
    for (const { page, context, press, click, open } of [a, b]) {
      await page.waitForFunction(() => navigator.serviceWorker.controller?.state === 'activated')
      await press(page.getByRole('button', { name: /^Before you leave/ }))
      await click('What’s included')
      await press(page.locator('dialog.trip').getByRole('button', { name: /^Download for offline/ }))
      await page.getByRole('dialog', { name: 'Ready offline' }).waitFor()
      await page.locator('dialog.trip').getByRole('button', { name: 'Done' }).tap()
      await context.route(/^https:/, (route) => route.abort())
      await context.setOffline(true)
      await page.evaluate(() => caches.delete('rockfolio-photos'))
      await open(page.url())
    }
    // Both phones are offline: the link travels by message, and the photo comes from the download.
    const url = await a.meetAtThree()
    await b.open(url)
    await b.invited()
  } finally {
    await a.context.close()
    await b.context.close()
  }
}
