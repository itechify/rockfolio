// The main journey in the engines of Safari and Firefox. The other browser checks only use Chromium.
import assert from 'node:assert/strict'
import { firefox, webkit } from 'playwright'
import { createServer } from 'vite'
import { localOnly, openGuide } from './local.mjs'
import { suite } from './pool.mjs'
import { service, weather } from './weather.mjs'

const app = await createServer({ server: { host: '127.0.0.1', port: 0 }, logLevel: 'error' })
await app.listen()
const base = app.resolvedUrls.local[0]
const checks = suite('Engines')
const phone = { viewport: { width: 390, height: 664 }, hasTouch: true }
const desktop = { viewport: { width: 1366, height: 900 } }
const browsers = []

async function journey(browser, options) {
  const context = await browser.newContext(options)
  try {
    await localOnly(context)
    await context.route(service, weather())
    const page = await context.newPage()
    page.setDefaultTimeout(15000)
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    const btn = (name) => page.getByRole('button', { name, exact: typeof name === 'string' })
    const gone = (selector) => page.locator(selector).waitFor({ state: 'detached' })
    const fits = async (where) =>
      assert.ok(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
        where + ' is wider than the window',
      )
    const turn = async (name, title) => {
      await page.locator('nav a', { hasText: name }).click()
      await page.locator('aside h1', { hasText: title }).waitFor()
      await fits(name)
    }

    await page.goto(base + '?channel=jaredsartini')
    await page.locator('.row').first().waitFor()
    // The map draws.
    await page.locator('.pin').first().waitFor()
    await page.getByRole('searchbox').fill('v3 to v5 bishop')
    await page
      .locator('article[data-id] .where, article[data-id]', { hasText: 'Bishop' })
      .first()
      .waitFor()
    await page.locator('.results .save').first().click()
    await page.locator('.results .save.marked').first().waitFor()

    // A video, the one after it, and its place among the rest of the area.
    await page.locator('.row').nth(1).click()
    await page.locator('dialog.video').waitFor()
    await fits('A video')
    const first = page.url()
    await btn('Next climb').click()
    await page.waitForFunction((url) => location.href !== url, first)
    const id = new URL(page.url()).hash.split('/')[1]
    await page.locator('dialog.video .location').click()
    await gone('dialog.video')
    await page.waitForFunction(
      (id) => document.activeElement?.closest('article')?.dataset.id === id,
      decodeURIComponent(id),
    )
    await page.goBack()
    await page.locator('dialog.video').waitFor()
    await btn('Close video').click()
    await gone('dialog.video')
    // Safari takes the focus that returns to the row for the keyboard's.
    const row = page.locator('article:has(.row)').nth(1)
    if (options.hasTouch) await row.locator('.row').tap()
    else await row.locator('.row').click()
    await page.locator('dialog.video').waitFor()
    await btn('Close video').click()
    await gone('dialog.video')
    assert.equal(await row.evaluate((el) => getComputedStyle(el).outlineStyle), 'none')

    await turn('Saved', '1 saved climb')
    await turn('Areas', /\d+ areas/)
    await page.locator('.area').first().waitFor()
    await turn('Compare', /\d+ pairs/)
    await page.locator('article .row').first().click()
    await page.locator('dialog.comparison').waitFor()
    await fits('A comparison')
    await page.goBack()
    await gone('dialog.comparison')

    await page.goto(base + '?channel=betabyj&area=Tramway')
    await openGuide(page)
    await page.locator('.week li').first().waitFor()
    await btn(/^Before you leave/).click()
    const checklist = page.locator('dialog.departure')
    await checklist.getByText(/Forecast from/).waitFor()
    // Drawn by the page, so it looks the same everywhere.
    assert.equal(
      await page.getByLabel('Plan date').evaluate((menu) => getComputedStyle(menu).appearance),
      'none',
    )
    await fits('The checklist')
    await btn('Done').click()
    await gone('dialog')
    assert.deepEqual(errors, [])
  } finally {
    await context.close()
  }
}

/** The controls for both videos stay at the bottom, and the videos stay above them. */
async function comparing(browser, viewport) {
  const context = await browser.newContext({ viewport, hasTouch: true, reducedMotion: 'reduce' })
  try {
    await localOnly(context)
    await context.route(/iframe_api/, (route) =>
      route.fulfill({
        contentType: 'text/javascript',
        body: `window.YT = { PlayerState: { UNSTARTED: -1 }, Player: class {
          constructor(frame, { events }) { setTimeout(() => events.onReady({ target: this }), 50) }
          getDuration() { return 60 }
          getCurrentTime() { return 0 }
          getPlayerState() { return 2 }
          setPlaybackRate() {}
          pauseVideo() {}
          seekTo() {}
          mute() {}
          destroy() {}
        } }; window.onYouTubeIframeAPIReady()`,
      }),
    )
    const page = await context.newPage()
    page.setDefaultTimeout(15000)
    await page.goto(base + '?channel=jaredsartini&page=compare')
    await page.locator('article .row').first().click()
    const dialog = page.locator('dialog.comparison')
    await dialog.locator('.start-pair:enabled').waitFor()
    const problems = await dialog.evaluate(async (box) => {
      const found = []
      const bar = box.querySelector('.transport')
      const name = (el) => el.ariaLabel || el.innerText
      for (const el of box.querySelectorAll('a, button, select')) {
        if (!el.checkVisibility()) continue
        box.scrollTop = 0
        el.focus()
        await new Promise((done) => setTimeout(done, 60))
        if (bar.contains(el) && box.scrollTop) found.push(name(el) + ' scrolled the videos away')
        const under = el.getBoundingClientRect().bottom - bar.getBoundingClientRect().top
        if (!bar.contains(el) && under > 1) found.push(name(el) + ' is under the controls')
      }
      return found
    })
    assert.deepEqual(problems, [])
  } finally {
    await context.close()
  }
}

try {
  for (const [name, engine] of Object.entries({ Safari: webkit, Firefox: firefox })) {
    const browser = await engine.launch()
    browsers.push(browser)
    // Firefox can't be given the rest of what makes a page mobile.
    const small = engine === webkit ? { ...phone, isMobile: true } : phone
    checks.add(name + ' on a phone', () => journey(browser, small))
    checks.add(name + ' on a desktop', () => journey(browser, desktop))
    for (const [width, height] of [
      [390, 664],
      [844, 340],
    ])
      checks.add(`${name} compares at ${width} px`, () => comparing(browser, { width, height }))
  }
  await checks.run()
} finally {
  await Promise.all(browsers.map((browser) => browser.close()))
  await app.close()
}
