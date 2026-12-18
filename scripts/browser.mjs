import { checkAngles } from './angles.mjs'
import { checkDeparture } from './departure.mjs'
import { checkScout } from './scout.mjs'
import { checkMeetings } from './meeting.mjs'
import { checkCompromise } from './compromise.mjs'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { chromium } from 'playwright'
import { createServer } from 'vite'
import { areas, channels, climbs as catalog, portfolios, otherBeta } from '../src/catalog.ts'
import { blank, filterClimbs, matchesGrade, sorts } from '../src/view.ts'
import { seenKey, whatsNew } from '../src/whatsNew.ts'
import { planWalk } from '../src/geo.ts'
import { localOnly, openGuide, ownClipboard } from './local.mjs'
import { checkAcross } from './across.mjs'
import { checkExplore } from './explore.mjs'
import { checkPlanning } from './planning.mjs'
import { checkSavedLayout } from './savedLayout.mjs'
import { checkScreenReader } from './screenReader.mjs'
import { service, weather } from './weather.mjs'
import { suite } from './pool.mjs'

// In the order shown, since only the first rows are drawn at once.
const climbs = catalog.toSorted(sorts.Featured)
const app = await createServer({ server: { host: '127.0.0.1', port: 0 }, logLevel: 'error' })
await app.listen()
const checks = suite('Browser checks')
let browser
try {
  browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
    args: ['--enable-unsafe-swiftshader'],
  })
  // Use real touch and motion here. The regression only appeared when the sheet
  // uncovered a software-rendered map during an in-flight camera animation.
  await checks.alone('phone Areas after a search stays responsive', async () => {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true })
    await localOnly(page.context())
    await page.route(service, (route) => route.abort())
    await page.goto(app.resolvedUrls.local[0])
    await page.locator('.pin').first().waitFor()
    const search = page.getByRole('searchbox')
    await search.tap()
    await search.fill('Tramway V4')
    await page.locator('.summary h1', { hasText: /^5 climbs$/ }).waitFor()
    // Reproduce the reviewer's typing cadence, including the tap during the return flight.
    await page.waitForTimeout(1350)
    await search.clear()
    await page.waitForTimeout(450)
    assert.ok(await page.locator('.full-list').isVisible())
    const areas = page.locator('nav a', { hasText: 'Areas' })
    await areas.evaluate((link) => {
      window.navigationTiming = new Promise((resolve) => {
        link.addEventListener(
          'click',
          () => {
            const start = performance.now()
            let previous = start,
              longest = 0,
              first = 0
            requestAnimationFrame(function frame() {
              const time = performance.now()
              longest = Math.max(longest, time - previous)
              previous = time
              if (!first && link.hasAttribute('aria-current') && document.querySelector('.area'))
                first = time - start
              if (time - start < 600) requestAnimationFrame(frame)
              else resolve({ first, longest })
            })
          },
          { once: true, capture: true },
        )
      })
    })
    await areas.tap()
    await page.locator('.area').first().waitFor()
    const { first, longest } = await page.evaluate(() => window.navigationTiming)
    console.log('Phone Areas after search (ms)', { first, longest })
    assert.ok(first > 0 && first < 600 && longest < 900, 'Stalled Areas navigation')
    await page.close()
  })
  for (const [width, height] of [
    [390, 844],
    [1024, 768],
    [1366, 900],
  ])
    checks.add('pins and labels clear at ' + width + 'x' + height, async () => {
      const page = await browser.newPage({
        viewport: { width, height },
        hasTouch: width === 390,
        reducedMotion: 'reduce',
      })
      await localOnly(page.context())
      const base = app.resolvedUrls.local[0]
      for (const channel of ['betabyj', 'jaredsartini']) {
        await page.goto(base + '?channel=' + channel)
        await page.locator('.map-menu .toggle').waitFor()
        await page.locator('.pin-label').first().waitFor()
        await page.evaluate(() => document.fonts.ready)
        const checkPins = async () => {
          const collisions = await page.evaluate(() => {
            const boxes = (selector) =>
              Array.from(document.querySelectorAll(selector), (el) => el.getBoundingClientRect())
            const buttons = boxes('.map-layers,.map-tools,.expand,.region-btn')
            const labels = boxes('.pin-label')
            const overlaps = (a, b) =>
              a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top
            return (
              boxes('.pin,.pin-label,.count').some((a) => buttons.some((b) => overlaps(a, b))) ||
              labels.some((a, i) => labels.slice(i + 1).some((b) => overlaps(a, b)))
            )
          })
          assert.ok(!collisions, channel + ' at ' + width)
        }
        await checkPins()
        assert.ok(
          await page
            .locator('nav a,.pin-label')
            .evaluateAll((nodes) =>
              nodes.every((el) => parseFloat(getComputedStyle(el).fontSize) >= 12),
            ),
        )
        if (width === 390) {
          for (const label of channel === 'betabyj' ? ['Eastern Sierra', "Moe's Valley"] : ['SoCal']) {
            const pin = page.getByText(label, { exact: true }).and(page.locator('.pin-label'))
            assert.ok(await pin.evaluate((el) => el.scrollWidth <= el.clientWidth))
          }
        }
        if (channel === 'jaredsartini') {
          await page.locator('.region-btn').click()
          await page.getByRole('button', { name: 'Colorado', exact: true }).click()
          await page.locator('.region-btn', { hasText: 'Colorado' }).waitFor()
          await page.locator('.pin-label', { hasText: 'Estes Park' }).waitFor()
          await checkPins()
        }
      }
      await page.close()
    })
  checks.add('crowded pins join on a small phone and separate closer up', async () => {
    const page = await browser.newPage({
      viewport: { width: 320, height: 568 },
      hasTouch: true,
      isMobile: true,
      reducedMotion: 'reduce',
    })
    await localOnly(page.context())
    await page.goto(app.resolvedUrls.local[0] + '?channel=boulderinggems')
    const joined = page.locator('.pin:not([tabindex="-1"])').filter({ hasText: / \+\d/ })
    await joined.first().waitFor()
    await page.evaluate(() => document.fonts.ready)
    /** Pins that the map's edge, its list or its buttons cover. */
    const covered = () =>
      page.evaluate(() => {
        const box = (el) => el.getBoundingClientRect()
        const map = box(document.querySelector('.canvas'))
        const buttons = [
          ...document.querySelectorAll('.region-btn,.expand,.search-view,.maplibregl-ctrl-attrib'),
        ].map(box)
        return Array.from(document.querySelectorAll('.pin:not([tabindex="-1"])'))
          .filter((pin) =>
            [pin, pin.querySelector('.pin-label')]
              .map(box)
              .some(
                (a) =>
                  a.left < map.left ||
                  a.right > map.right ||
                  a.top < map.top ||
                  a.bottom > map.bottom - 20 ||
                  buttons.some(
                    (b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top,
                  ),
              ),
          )
          .map((pin) => pin.innerText)
      })
    const clear = async () => {
      for (let left = 40; (await covered()).length && left; left--) await page.waitForTimeout(50)
      assert.deepEqual(await covered(), [])
    }
    await page.locator('.maplibregl-ctrl-attrib:not(.maplibregl-compact-show)').waitFor()
    await clear()
    // The open credits take the row below the pins.
    const credits = page.locator('.maplibregl-ctrl-attrib-button')
    await credits.tap()
    await page.locator('.maplibregl-compact-show[open]').waitFor()
    await clear()
    await credits.tap()
    await page.locator('.maplibregl-ctrl-attrib:not(.maplibregl-compact-show)').waitFor()
    await clear()
    const total = await page.locator('.summary h1').innerText()
    const id = await joined.last().getAttribute('data-id')
    const pin = page.locator(`.pin[data-id="${id}"]`)
    const label = () => pin.locator('.pin-label').innerText()
    const before = await label()
    await pin.tap()
    await page.waitForFunction(
      ([id, before]) => document.querySelector(`.pin[data-id="${id}"] .pin-label`)?.innerText !== before,
      [id, before],
    )
    // Zooming leaves the list alone. From the keyboard, the same pin keeps the focus.
    assert.equal(await page.locator('.summary h1').innerText(), total)
    for (let presses = 0; / \+\d/.test(await label()); presses++) {
      assert.ok(presses < 4, (await label()) + ' does not separate')
      const last = await label()
      await pin.focus()
      await page.keyboard.press('Enter')
      await page.waitForFunction(
        ([id, last]) => document.querySelector(`.pin[data-id="${id}"] .pin-label`)?.innerText !== last,
        [id, last],
      )
      assert.equal(await page.evaluate(() => document.activeElement.dataset.id), id)
    }
    await page.close()
  })
  checks.add('crowded pins hold still while the map moves', async () => {
    const page = await browser.newPage({ viewport: { width: 320, height: 568 } })
    await localOnly(page.context())
    await page.goto(app.resolvedUrls.local[0] + '?channel=boulderinggems')
    await page.locator('.pin').first().waitFor()
    await page.evaluate(() => document.fonts.ready)
    // The map opens its credits as it starts and closes them once it has loaded.
    await page.locator('.maplibregl-compact:not(.maplibregl-compact-show)').waitFor()
    await page.locator('.canvas:not([data-moving])').waitFor()
    /** Where each pin is, from the first one. */
    const places = () =>
      page.evaluate(() => {
        const pins = Array.from(document.querySelectorAll('.marker'), (el) => ({
          id: el.querySelector('.pin').dataset.id,
          at: el.style.transform.match(/-?[\d.]+/g).map(Number),
        }))
        return pins
          .map(({ id, at }) => [id, ...at.map((n, i) => Math.round(n - pins[0].at[i]))].join(' '))
          .join('\n')
      })
    const closed = await places()
    await page.locator('.maplibregl-ctrl-attrib-button').click()
    let before = closed
    for (let left = 40; before === closed && left; left--) {
      await page.waitForTimeout(50)
      before = await places()
    }
    assert.notEqual(before, closed, 'Pins make room for the credits')
    // The first drag closes the credits, but the pins wait for its end to take back the room.
    const { x, y } = await page.locator('.canvas').boundingBox()
    await page.mouse.move(x + 150, y + 20)
    await page.mouse.down()
    for (let i = 1; i <= 10; i++) {
      await page.mouse.move(x + 150 + i, y + 20 + i)
      await page.evaluate(() => new Promise(requestAnimationFrame))
    }
    assert.equal(await page.locator('.maplibregl-compact-show').count(), 0)
    assert.equal(await page.locator('.canvas[data-moving]').count(), 1)
    assert.equal(await places(), before)
    await page.mouse.up()
    await page.close()
  })
  checks.add('filters follow channel and place', async () => {
    const page = await browser.newPage({
      viewport: { width: 1024, height: 768 },
      reducedMotion: 'reduce',
    })
    await localOnly(page.context())
    const base = app.resolvedUrls.local[0] + '?channel=betabyj'
    const tab = (name) => page.locator('nav a', { hasText: name })
    const search = page.getByRole('searchbox')
    const v4 = async () => {
      await page.locator('.grade-filter .toggle').click()
      await page.getByRole('button', { name: /^V4, \d+ climb/ }).click()
      await page.keyboard.press('Escape')
    }
    await page.goto(base)
    await page.locator('.region-btn').click()
    await page.getByRole('button', { name: 'Europe', exact: true }).click()
    await page.locator('.profile .toggle').click()
    const profile = (name) => page.locator('.channels a', { hasText: name }).getAttribute('href')
    assert.match(await profile('Alex Di Stefano'), /region=Europe/)
    assert.doesNotMatch(await profile('Jared Sartini'), /region=/)
    await page.keyboard.press('Escape')
    await v4()
    await tab('Areas').click()
    await page.locator('.area').first().waitFor()
    assert.equal(await page.locator('.region-btn').innerText(), 'Europe')
    assert.equal(await page.locator('h1').innerText(), '2 areas')
    for (const selector of ['.area strong', '.best-bets strong'])
      assert.deepEqual((await page.locator(selector).allInnerTexts()).sort(), ['Albarracín', 'Sintra'])
    await tab('Explore').click()
    assert.equal(await page.locator('.region-btn').innerText(), 'Europe')
    await page.getByRole('button', { name: 'Europe, leave this place' }).click()
    await page.locator('h1', { hasText: 'climbs' }).waitFor()
    const switchToJared = async () => {
      await page.locator('.profile .toggle').click()
      await page.locator('.channels a', { hasText: 'Jared Sartini' }).click()
      await page.waitForURL(/channel=jaredsartini/)
      await search.waitFor()
    }
    await page.goto(base)
    await search.fill('Tramway')
    await v4()
    await switchToJared()
    assert.equal(await search.inputValue(), 'Tramway')
    assert.equal(await page.locator('h1').innerText(), '43 climbs')
    await page.goto(base + '&page=areas')
    await search.fill('Joystick')
    await switchToJared()
    assert.equal(await search.inputValue(), 'Joystick')
    assert.equal(await page.locator('h1').innerText(), '1 area')
    await page.goto(base)
    await search.fill('Swank Stretch')
    await switchToJared()
    assert.equal(await search.inputValue(), 'Swank Stretch')
    await page.locator('.empty .elsewhere', { hasText: 'Beta by J' }).waitFor()
    assert.equal(await page.getByText('Clear filters').count(), 0)
    await page.getByRole('button', { name: 'Clear search' }).click()
    await page.locator('.row').first().waitFor()
    assert.equal(await search.inputValue(), '')
    // Saved has a search only once something is saved.
    await page.evaluate(
      (id) => localStorage.setItem('rockfolio:@BetaByJ', JSON.stringify([id])),
      portfolios.betabyj[0].id,
    )
    await page.goto(base + '&page=saved')
    await search.fill('private note')
    await switchToJared()
    assert.equal(await search.inputValue(), '')
    assert.ok(!new URL(page.url()).searchParams.has('q'))
    await page.close()
  })
  // Start with a genuinely empty profile, including the first visit through a shared climb.
  checks.add('empty profile first visit', async () => {
    const page = await browser.newPage({
      viewport: { width: 390, height: 844 },
      reducedMotion: 'reduce',
    })
    await localOnly(page.context(), { firstVisit: true })
    const base = app.resolvedUrls.local[0]
    const dialog = page.getByRole('dialog', { name: 'Rockfolio' })
    let downloads = 0
    page.on('request', (request) => {
      if (new URL(request.url()).pathname === '/src/Welcome.tsx') downloads++
    })
    const menu = page.locator('.profile .toggle')
    const gems = menu.filter({ hasText: 'BoulderingGems' })
    const focused = (item) => item.evaluate((el) => el === document.activeElement)
    await page.goto(base)
    await dialog.waitFor()
    assert.equal(await page.locator('.whats-new').count(), 0)
    assert.ok(
      await dialog.getByRole('button', { name: 'Just explore' }).evaluate((el) => el.offsetHeight >= 44),
    )
    assert.equal(await dialog.getByRole('link').count(), channels.length)
    assert.ok(await page.locator('.row').first().isVisible())
    await page.keyboard.press('Shift+Tab')
    assert.ok(await focused(dialog.getByRole('link').last()))
    await page.keyboard.press('Tab')
    assert.ok(await focused(dialog.getByRole('button', { name: 'Just explore' })))
    await dialog.getByRole('link', { name: /BoulderingGems/ }).click()
    await gems.waitFor()
    assert.equal(await page.evaluate(() => localStorage.getItem('rockfolio:channel')), 'boulderinggems')
    await page.reload()
    await gems.waitFor()
    assert.equal(await dialog.count(), 0)
    await page.goto(base)
    await gems.waitFor()
    assert.equal(await dialog.count(), 0)
    assert.equal(downloads, 1)
    assert.equal(await page.locator('.whats-new').count(), 0)
    await menu.click()
    await page.getByRole('button', { name: 'About Rockfolio' }).click()
    await dialog.waitFor()
    await page.keyboard.press('Escape')
    await dialog.waitFor({ state: 'detached' })
    assert.ok(await focused(menu))
    downloads = 0
    await page.evaluate(() => localStorage.clear())
    await page.goto(base + '?channel=betabyj#climb/' + climbs[0].id)
    await page.getByRole('button', { name: 'Close video' }).waitFor()
    assert.equal(await dialog.count(), 0)
    await page.keyboard.press('Escape')
    await page.locator('.row').first().waitFor()
    assert.equal(await dialog.count(), 0)
    assert.equal(downloads, 0)
    await page.close()
  })
  // The release sheet is offered once. Shared links get the quieter menu dot instead.
  for (const phone of [false, true])
    checks.add('release sheet offered once, phone=' + phone, async () => {
      const page = await browser.newPage({
        viewport: phone ? { width: 390, height: 844 } : { width: 1366, height: 900 },
        hasTouch: phone,
        reducedMotion: 'reduce',
      })
      await localOnly(page.context(), { showUpdates: true })
      // Keep the coaching target on the first stop even on slow software WebGL.
      await page.route('https://s3.amazonaws.com/elevation-tiles-prod/**', (route) => route.abort())
      const base = app.resolvedUrls.local[0]
      const sheet = page.getByRole('dialog', { name: 'What’s new' })
      const menu = page.locator('.profile .toggle')
      const updates = page.getByRole('button', { name: /What’s new/ })
      const dot = page.locator('.updates-dot')
      const closed = () => sheet.waitFor({ state: 'detached' })
      await page.goto(base)
      await sheet.waitFor()
      assert.equal(await page.locator('.welcome').count(), 0)
      await page.keyboard.press('Escape')
      await closed()
      assert.ok(await menu.evaluate((el) => el === document.activeElement))
      await page.reload()
      await menu.waitFor()
      assert.equal(await sheet.count(), 0)
      await menu.click()
      assert.equal(await dot.count(), 0)
      await updates.click()
      await sheet.waitFor()
      await page.mouse.click(8, 8)
      await closed()
      // Simulate another release on an existing profile.
      await page.evaluate((key) => localStorage.removeItem(key), seenKey)
      await page.goto(base + '?page=areas')
      await menu.click()
      await dot.waitFor()
      await updates.click()
      await sheet.waitFor()
      // Keyboard shortcuts are left out on a phone.
      const cards = whatsNew.length - (phone ? 1 : 0)
      assert.equal(await sheet.locator('.update-card').count(), cards)
      if (phone) {
        const { y } = await sheet.locator('.update-art').first().boundingBox()
        const session = await page.context().newCDPSession(page)
        // A slow drag, independent of CDP latency. The pager changes halfway through
        // the scroll, while momentum can still undo a click on Previous.
        const end = Date.now() / 1000
        for (const [type, x, timestamp] of [
          ['touchStart', 300, end - 0.6],
          ['touchMove', 100, end - 0.2],
          ['touchEnd', 0, end],
        ])
          await session.send('Input.dispatchTouchEvent', {
            type,
            timestamp,
            touchPoints: x ? [{ x, y: y + 40 }] : [],
          })
        await page.waitForFunction(() => {
          const [first, second] = document.querySelectorAll('.updates-strip .update-card')
          return Math.abs(first.parentElement.scrollLeft - (second.offsetLeft - first.offsetLeft)) <= 1
        })
        await sheet.getByText('2 of ' + cards, { exact: true }).waitFor({ state: 'attached' })
        await sheet.getByRole('button', { name: 'Previous feature' }).click()
        await sheet.getByText('1 of ' + cards, { exact: true }).waitFor({ state: 'attached' })
      } else {
        await page.keyboard.press('Shift+Tab')
        assert.ok(
          await sheet
            .locator('.update-card button')
            .last()
            .evaluate((el) => el === document.activeElement),
        )
        await page.keyboard.press('Tab')
        assert.ok(
          await sheet.locator('.updates-title button').evaluate((el) => el === document.activeElement),
        )
      }
      await sheet.getByRole('button', { name: 'Show me Map tour' }).click()
      await closed()
      const pause = page.getByRole('button', { name: 'Pause tour' })
      const tip = page.locator('.coach')
      await tip.waitFor()
      const target = await pause.boundingBox()
      const bubble = await tip.boundingBox()
      assert.ok(bubble.y + bubble.height < target.y || bubble.y > target.y + target.height)
      assert.equal(await pause.getAttribute('aria-describedby'), 'feature-tip')
      await pause.click()
      await tip.waitFor({ state: 'detached' })
      assert.equal(await page.locator('.coached').count(), 0)
      await page.getByRole('button', { name: 'Exit tour' }).click()
      await menu.click()
      await updates.waitFor()
      assert.equal(await dot.count(), 0)

      await page.goto(base + '?area=Joshua+Tree')
      const btn = (name) => page.getByRole('button', { name, exact: true })
      await menu.click()
      await updates.click()
      await btn('Show me Map tour').waitFor()
      await page.context().setOffline(true)
      await btn('Show me Cruxes').click()
      await btn('Add timed cue').waitFor()
      await tip.filter({ hasText: 'Save a timed cue now. Replay it when you reconnect.' }).waitFor()
      await page.context().setOffline(false)
      await btn('Mark crux').waitFor()
      await tip.filter({ hasText: 'tap its time to loop it' }).waitFor()
      await page.close()
    })
  checks.add('a likely washout is never a best bet', async () => {
    const page = await browser.newPage({ reducedMotion: 'reduce' })
    await localOnly(page.context())
    const wet = { weather_code: 61, precipitation_probability_max: 80, precipitation_sum: 0 }
    // The first area asked for.
    let dry = 0
    await page.route(service, weather({ day: (place) => (place === dry ? {} : wet) }))
    const bets = page.getByRole('region', { name: /^Best bets (this|next) weekend/ })
    const known = bets.getByRole('status').filter({ hasText: 'Weekend forecasts available' })
    const areas = app.resolvedUrls.local[0] + '?channel=betabyj&page=areas'
    await page.goto(areas)
    await known.waitFor()
    for (const pick of await bets.getByRole('link').allInnerTexts())
      assert.doesNotMatch(pick, /[5-9]\d% rain or snow/)
    // With nowhere left to suggest, it says why.
    dry = -1
    await page.evaluate(() => localStorage.clear())
    await page.goto(areas + '&region=California')
    await known.waitFor()
    await bets.getByText('None here. Rain or snow is likely').waitFor()
    assert.equal(await bets.getByRole('link').count(), 0)
    // The comparison follows the same rule, and marks no winner among washouts.
    await page.goto(areas + '&shortlist=bishop.joshua-tree.red-rock')
    const compare = page.locator('.short-compare')
    await compare
      .locator('.short-verdict', { hasText: 'Rain or snow is likely in all of these areas' })
      .waitFor()
    assert.equal(await compare.locator('.short-forecast.leading').count(), 0)
    await page.close()
  })
  checks.add('typical monthly weather without forecast', async () => {
    const page = await browser.newPage({ reducedMotion: 'reduce' })
    await localOnly(page.context())
    await page.clock.setFixedTime(new Date('2026-12-16T12:00:00Z'))
    await page.route(service, (route) => route.abort())
    await page.goto(app.resolvedUrls.local[0] + '?channel=jaredsartini&page=areas')
    const bets = page.getByRole('region', { name: /^Best bets (this|next) weekend/ })
    await bets.getByRole('status').filter({ hasText: 'Based on a typical December' }).waitFor()
    assert.equal(await bets.getByRole('link').count(), 3)
    assert.match(
      await bets.getByRole('link').first().innerText(),
      /Joshua Tree[^]*In season · Usually dry/,
    )
    const grades = page.locator('.area').filter({ hasText: 'Joshua Tree' }).locator('.area-grades')
    const credit = grades.locator('.grade-sources')
    assert.ok(await credit.isHidden())
    await grades.hover()
    await credit.waitFor()
    assert.match(await credit.innerText(), /OpenBeta|Mountain Project/)
    await page.locator('.region-btn').click()
    await page.getByRole('button', { name: 'Colorado', exact: true }).click()
    await bets.getByText('Estes Park').waitFor()
    assert.deepEqual((await bets.locator('strong').allInnerTexts()).sort(), [
      'Estes Park',
      'Satellite Boulders',
    ])
    await page.close()
  })
  // A group can carry the same walking order into the saved list or another browser.
  for (const width of [1366, 390])
    checks.add('group walking order at ' + width, async () => {
      const settings = {
        viewport: { width, height: width === 390 ? 844 : 900 },
        hasTouch: width === 390,
        reducedMotion: 'reduce',
      }
      const setup = async () => {
        const page = await browser.newPage(settings)
        await localOnly(page.context())
        await page.route(service, weather())
        return page
      }
      const page = await setup()
      await page.addInitScript(() => {
        Object.defineProperty(navigator, 'clipboard', {
          value: {
            writeText: async (url) => {
              window.copied = url
            },
          },
        })
      })
      const base = app.resolvedUrls.local[0]
      await page.goto(base + '?channel=jaredsartini&area=Joshua+Tree')
      await openGuide(page)
      const launch = page.getByRole('button', { name: 'Plan for a group' })
      assert.ok(
        await launch.evaluate((b) => b.parentElement.scrollWidth === b.parentElement.clientWidth),
      )
      await launch.click()
      for (const [i, low, high] of [
        [1, 'V1', 'V3'],
        [2, 'V4', 'V6'],
      ]) {
        await page.getByLabel('Climber ' + i + ' minimum').selectOption(low)
        await page.getByLabel('Climber ' + i + ' maximum').selectOption(high)
      }

      await page.getByRole('button', { name: 'Build circuit' }).click()
      const stops = page.locator('.circuit li')
      await stops.first().waitFor()
      await page.locator('.way path').last().waitFor({ state: 'attached' })
      const titles = await stops.locator('h2').allTextContents()
      assert.equal(titles.length, 4)
      const anchors = await stops.evaluateAll((nodes) => nodes.map((n) => n.id.slice(5)))
      const items = anchors.map((id) => portfolios.jaredsartini.find((c) => c.id === id))
      assert.deepEqual(
        planWalk(items, null).list.map((c) => c.id),
        anchors,
      )
      assert.match(await page.locator('.circuit-stats').innerText(), /3 pad moves/)
      for (const [i, title] of titles.entries()) {
        const stop = stops.nth(i)
        assert.equal(await stop.locator('.stop-number').innerText(), String(i + 1))
        assert.deepEqual(await stop.locator('h3').allTextContents(), ['Climber 1 V1–V3', 'Climber 2 V4–V6'])
        assert.equal(await stop.locator('.stop-choices:has(.stop-option)').count(), 2)
        await stop.getByText('Everyone climbs').waitFor()
        await page.getByRole('button', { name: title + ' Stop ' + (i + 1) }).waitFor()
      }
      assert.ok(await page.locator('.circuit').evaluate((el) => el.scrollWidth === el.clientWidth))
      await page.getByRole('button', { name: titles[1] + ' Stop 2' }).click()
      await page.locator('.circuit li:focus').waitFor()
      assert.equal(
        await page.evaluate(() => document.activeElement.id),
        await stops.nth(1).getAttribute('id'),
      )
      await page.getByRole('button', { name: 'Save all', exact: true }).click()
      await page.getByRole('button', { name: 'Share plan', exact: true }).click()
      const url = await page.evaluate(() => window.copied)
      const params = new URL(url).searchParams
      assert.deepEqual([...params.keys()], ['channel', 'circuit', 'area'])
      assert.equal(params.get('channel'), 'jaredsartini')
      assert.equal(params.get('area'), 'Joshua Tree')
      assert.equal(params.get('circuit'), 'V1~V3,V4~V6')
      const ids = await page
        .locator('.stop-option')
        .evaluateAll((nodes) => nodes.map((n) => n.dataset.climb))
      assert.deepEqual(
        await page.evaluate(() => JSON.parse(localStorage.getItem('rockfolio:@jaredsartini'))),
        ids,
      )
      await page.close()
      const guest = await setup()
      await guest.goto(url)
      await guest.locator('.circuit li').first().waitFor()
      assert.deepEqual(await guest.locator('.circuit li h2').allTextContents(), titles)
      assert.deepEqual(
        await guest.locator('.stop-option').evaluateAll((nodes) => nodes.map((n) => n.dataset.climb)),
        ids,
      )
      assert.match(await guest.locator('.circuit li').first().innerText(), /Climber 1/)
      await guest.close()
    })
  checks.add('checkPlanning', () => checkPlanning(browser, app.resolvedUrls.local[0]), { long: true })
  // Friday's forecast must not be presented as an observation or a dry sandstone weekend.
  checks.add('forecast is not an observation', async () => {
    const from = Date.parse('2026-12-17T12:00:00Z')
    const places = [...new Set(catalog.map((c) => c.area))].filter((a) => areas[a]?.center)
    const page = await browser.newPage({ reducedMotion: 'reduce' })
    await localOnly(page.context())
    await page.clock.setFixedTime(new Date(from))
    await page.route(
      service,
      weather({
        from,
        day: (i, date) => {
          if (places[i] === 'Joshua Tree')
            return { precipitation_probability_max: 85, weather_code: 63, precipitation_sum: 0.1 }
          if (places[i] === 'Red Rock' && date === '2026-12-18')
            return { precipitation_probability_max: 95, weather_code: 63, precipitation_sum: 0.75 }
          return {}
        },
      }),
    )
    await page.goto(app.resolvedUrls.local[0] + '?page=areas&shortlist=joshua-tree.red-rock&grade=V3-V6')
    const dialog = page.locator('.short-compare')
    const warning = dialog.locator('.damp')
    assert.match(
      await warning.innerText(),
      /No rain recorded in 3 days · Rain forecast Friday · sandstone may still be wet Saturday · Check again Friday evening/,
    )
    assert.doesNotMatch(
      await dialog.locator('.short-verdict').innerText(),
      /Red Rock is the best bet|dry forecast/i,
    )
    assert.doesNotMatch(await page.locator('.best-bets').innerText(), /Red Rock/)
    assert.equal(await dialog.locator('.short-forecast.leading').count(), 0)
    // Only the guide of a wet area suggests another, and never sandstone with rain on its way.
    const fallback = page.locator('.dry-alternative')
    assert.equal(await fallback.count(), 0)
    for (const area of ['Red+Rock', 'Joshua+Tree']) {
      await page.goto(app.resolvedUrls.local[0] + '?grade=V3-V6&area=' + area)
      await openGuide(page)
      await fallback.waitFor()
      assert.doesNotMatch(await fallback.innerText(), /Red Rock/)
      assert.match(await fallback.innerText(), /Check again Friday evening/)
    }
    await page.close()
  })
  // A wet crag, a shortlist and two independent replies on the sender's device.
  for (const width of [1366, 390])
    checks.add('wet crag shortlist and replies at ' + width, async () => {
      const from = Date.parse('2026-12-16T12:00:00Z')
      const places = [...new Set(catalog.map((c) => c.area))].filter((a) => areas[a]?.center)
      const setup = async () => {
        const page = await browser.newPage({
          viewport: { width, height: width === 390 ? 844 : 900 },
          hasTouch: width === 390,
          reducedMotion: 'reduce',
        })
        await localOnly(page.context())
        await page.clock.setFixedTime(new Date(from))
        await page.route(
          service,
          weather({
            from,
            day: (i) =>
              places[i] === 'Red Rock'
                ? { precipitation_sum: 0.2, precipitation_probability_max: 80, weather_code: 61 }
                : {},
          }),
        )
        await page.addInitScript(() => {
          Object.defineProperty(navigator, 'clipboard', {
            value: {
              writeText: async (url) => {
                window.copied = url
              },
            },
          })
        })
        return page
      }
      const page = await setup()
      const base = app.resolvedUrls.local[0] + '?channel=betabyj&page=areas&grade=V3-V6'
      await page.addInitScript(() => {
        localStorage.setItem('rockfolio:@BetaByJ:shortlist', JSON.stringify(['Red Rock', 'Joshua Tree']))
        localStorage.setItem('rockfolio:@BetaByJ', JSON.stringify(['o2rO_Xt-Yj0']))
      })
      await page.goto(base)
      if (width === 390) await page.locator('.grip').tap()
      const card = page
        .locator('.area-choice')
        .filter({ has: page.getByRole('button', { name: 'Shortlist Red Rock' }) })
      await card.getByText(/Last rain or snow Tuesday/).waitFor()
      // The list and the comparison already rank dry areas. Only the guide names one to go to instead.
      assert.equal(await page.locator('.dry-alternative').count(), 0)
      await page.goto(base.replace('page=areas', 'area=Red+Rock'))
      await openGuide(page)
      const advice = page.locator('.area-guide .dry-alternative')
      await advice.waitFor()
      assert.match(await advice.innerText(), /V3–V6 · 153 mi in a straight line · .*Check again/)
      // The area's own forecast comes first.
      const forecast = await page.locator('.area-guide .week').boundingBox()
      assert.ok((await advice.boundingBox()).y >= forecast.y + forecast.height)
      await advice.click()
      await page.getByRole('region', { name: 'Joshua Tree guide' }).waitFor()
      assert.equal(new URL(page.url()).searchParams.get('grade'), 'V3-V6')
      await page.goto(base + '&shortlist=red-rock.joshua-tree')
      const dialog = page.locator('.short-compare')
      await dialog.locator('.short-recent .damp').waitFor()
      assert.equal(await page.locator('.dry-alternative').count(), 0)
      await dialog.getByRole('button', { name: 'Share shortlist' }).click()
      const link = await page.evaluate(() => window.copied)
      const friend = await setup()
      await friend.goto(link)
      await friend.getByRole('button', { name: 'Reply with my pick' }).click()
      const form = friend.locator('.reply-form')
      await form.getByRole('button', { name: 'Joshua Tree' }).click()
      await form.getByLabel(/Roof Romp/).check()
      await form.getByLabel(/La Migra/).check()
      assert.ok(await form.getByRole('checkbox').nth(2).isDisabled())
      await form.getByLabel(/Name/).fill('Sam')
      await form.getByLabel('Lowest grade').selectOption('V3')
      await form.getByLabel('Highest grade').selectOption('V5')
      assert.match(
        await form.locator('section').innerText(),
        /Sam · Joshua Tree · V3–V5 · Roof Romp · La Migra/,
      )
      await form.getByRole('button', { name: 'Copy reply link' }).click()
      const reply = await friend.evaluate(() => window.copied)
      assert.equal(reply.split('#')[0], link)
      await page.goto(base)
      await page.goto(reply)
      const picks = dialog.locator('.partner-picks').filter({ hasText: 'Sam picked Joshua Tree' })
      await picks.waitFor()
      assert.match(await picks.innerText(), /Roof Romp.*V4\s*Both want this/)
      assert.match(await picks.innerText(), /La Migra/)
      assert.ok((await picks.locator('small a').count()) > 0)
      const bounds = await picks.boundingBox()
      assert.ok(bounds.x >= 0 && bounds.x + bounds.width <= width)
      assert.ok(await picks.evaluate((el) => el.clientHeight >= el.scrollHeight))
      await form.getByLabel(/Name/).fill('Jo')
      await form.getByRole('button', { name: 'Copy reply link' }).click()
      await page.goto(await friend.evaluate(() => window.copied))
      await picks.getByText(/Jo picked/).waitFor()
      assert.equal(await picks.locator('strong').count(), 2)
      await dialog.getByRole('button', { name: 'Compare areas' }).click()
      await dialog.getByRole('button', { name: 'Share shortlist' }).click()
      assert.equal(await page.evaluate(() => window.copied), link)
      await friend.close()
      await page.close()
    })
  checks.add('checkCompromise', () => checkCompromise(browser, app.resolvedUrls.local[0]), {
    long: true,
  })
  // Weekend comparisons travel as area names and filters. Marks stay here.
  for (const width of [1366, 390])
    checks.add('weekend comparisons at ' + width, async () => {
      const settings = {
        viewport: { width, height: width === 390 ? 844 : 900 },
        hasTouch: width === 390,
        reducedMotion: 'reduce',
      }
      const names = ['Joshua Tree', 'Bishop', 'Tramway']
      const setup = async () => {
        const page = await browser.newPage(settings)
        await localOnly(page.context())
        const from = Date.parse('2026-12-16T12:00:00Z')
        await page.clock.setFixedTime(new Date(from))
        await page.route(service, weather({ from }))
        return page
      }
      const page = await setup()
      const base = app.resolvedUrls.local[0]
      await page.addInitScript(() => {
        localStorage.setItem('rockfolio:@BetaByJ', JSON.stringify(['o2rO_Xt-Yj0']))
        Object.defineProperty(navigator, 'clipboard', {
          value: {
            writeText: async (url) => {
              window.copied = url
            },
          },
        })
      })
      await page.goto(base + '?channel=betabyj&page=areas&grade=V3-V6')
      if (width === 390) await page.locator('.grip').tap()
      const cards = page.locator('.area-choice')
      await page.getByText('Weekend forecasts available').waitFor({ state: 'attached' })
      const values = []
      for (const name of names) {
        const card = cards.filter({ has: page.getByText(name, { exact: true }) })
        const text = await card.innerText()
        values.push([text.match(/\d+ climbs/)[0], text.match(/(In|Off) season/)[0]])
        assert.match(text, /55°/)
        const toggle = card.getByRole('button', { name: 'Shortlist ' + name, exact: true })
        if (width === 390) await toggle.tap()
        else await toggle.click()
      }
      if (width === 390) {
        const fourth = page.getByRole('button', { name: 'Shortlist Red Rock' })
        await fourth.tap()
        const tray = await page.locator('.shortlist-tray').boundingBox()
        const map = await page.locator('.show-map').boundingBox()
        assert.ok(tray.x + tray.width <= map.x && map.x + map.width <= width)
        assert.ok(await page.getByRole('button', { name: 'Shortlist Squamish' }).isDisabled())
        await fourth.tap()
      }
      await page.getByRole('button', { name: 'Compare areas' }).click()
      const dialog = page.locator('.short-compare')
      const columns = dialog.locator('.short-column')
      await dialog.waitFor()
      assert.deepEqual(await columns.locator('h2').allTextContents(), names)
      assert.match(
        await dialog.locator('.short-verdict').innerText(),
        /Joshua Tree is the best bet .*1 of your saved climbs/,
      )
      assert.match(await dialog.innerText(), /Dec 19–20/)
      for (const [i, [count, season]] of values.entries()) {
        const col = columns.nth(i)
        assert.equal(await col.locator('.short-climbs strong').innerText(), count)
        assert.ok((await col.locator('.short-season').innerText()).includes(season))
        assert.deepEqual(await col.locator('.short-day strong').allTextContents(), ['55°', '55°'])
        assert.equal(
          await col.locator('.short-saved > div').innerText(),
          i === 0 ? '1 saved' : '0 saved',
        )
      }
      await dialog.getByRole('button', { name: 'Share shortlist' }).click()
      const link = await page.evaluate(() => window.copied)
      assert.match(link, /channel=betabyj.*grade=V3-V6/)
      assert.deepEqual([...new URL(link).searchParams.keys()], ['channel', 'page', 'shortlist', 'grade'])
      assert.equal(new URL(link).hash, '')
      const friend = await setup()
      await friend.goto(link)
      await friend.locator('.short-compare').waitFor()
      assert.deepEqual(await friend.locator('.short-column h2').allTextContents(), names)
      assert.deepEqual(
        await friend.locator('.short-saved > div').allTextContents(),
        names.map(() => '0 saved'),
      )
      // Nothing looks like a vote to the sender, who would never see one.
      assert.equal(await friend.locator('.short-name button').count(), 0)
      assert.equal(await friend.getByText(/I’m in|Votes/).count(), 0)
      if (width === 390) {
        // Give the grid enough vertical overflow to scroll the photo fully out of view.
        await friend.setViewportSize({ width, height: 700 })
        await friend.evaluate(() => document.fonts.ready)
        const grid = friend.locator('.short-grid')
        await grid.evaluate((el) =>
          el.scrollTo({ left: el.scrollWidth, top: el.scrollHeight, behavior: 'instant' }),
        )
        const heading = friend.locator('.short-name').last()
        await heading.waitFor()
        const bounds = await heading.boundingBox()
        assert.ok(bounds.x >= 0 && bounds.x + bounds.width <= width)
        assert.ok(Math.abs(bounds.y - (await grid.boundingBox()).y) < 1)
      }
      await friend.setViewportSize(settings.viewport)
      const button = (name) => friend.getByRole('button', { name })
      await friend.getByRole('link', { name: 'Open Joshua Tree guide' }).click()
      await friend.getByRole('region', { name: 'Joshua Tree guide' }).waitFor()
      assert.equal(new URL(friend.url()).searchParams.get('grade'), 'V3-V6')
      await openGuide(friend)
      await button('Before you leave').click()
      await friend.locator('dialog.departure').waitFor()
      await button('Close checklist').click()
      await button('Back to comparison').click()
      await friend.locator('.short-compare').waitFor()
      await button('Close shortlist').click()
      await friend.locator('.short-compare').waitFor({ state: 'detached' })
      assert.equal(await friend.locator('.shortlist-tray').count(), 0)
      await friend.close()
      await dialog.getByRole('button', { name: 'Remove Bishop from shortlist' }).click()
      assert.deepEqual(await columns.locator('h2').allTextContents(), ['Joshua Tree', 'Tramway'])
      await page.keyboard.press('Escape')
      await dialog.waitFor({ state: 'detached' })
      await page.reload()
      await page.getByRole('button', { name: 'Compare areas' }).waitFor()
      if (width === 1366) {
        const open = page.getByRole('button', { name: 'Compare areas' })
        const search = page.getByRole('searchbox')
        for (const typed of [true, false]) {
          await page.goto(base + '?channel=betabyj&page=areas')
          if (typed) await search.fill('V4')
          else {
            await page.locator('.grade-filter .toggle').click()
            await page.getByRole('button', { name: /^V4, \d+ climb/ }).click()
            await page.keyboard.press('Escape')
          }
          await open.click()
          await dialog.waitFor()
          assert.deepEqual(await columns.locator('.short-climbs strong').allTextContents(), [
            '6 climbs',
            '5 climbs',
          ])
          assert.equal(await columns.locator('.short-climb').count(), 0)
          await dialog.getByRole('button', { name: 'Share shortlist' }).click()
          await dialog.getByRole('button', { name: 'Shortlist link copied' }).waitFor()
          assert.equal(
            await page.evaluate(() => window.copied),
            base + '?channel=betabyj&page=areas&shortlist=joshua-tree.tramway&grade=V4',
          )
        }
        await page.goto(base + '?channel=betabyj&page=areas&q=white+flight')
        await open.click()
        await dialog.getByText(/Search text is left out/).waitFor()
      }
      await page.goto(base + '?channel=betabyj&area=Bishop')
      await openGuide(page)
      await page.getByRole('button', { name: 'Shortlist Bishop' }).click()
      await page.getByRole('button', { name: 'Compare areas · 3 areas' }).waitFor()
      if (width === 390) {
        await page.goto(base + '?channel=betabyj&page=areas')
        await page.getByRole('button', { name: 'Shortlist Squamish' }).tap()
        await page.locator('.area', { hasText: 'Tramway' }).first().tap()
        await page.getByRole('button', { name: 'Compare areas · 4 areas' }).waitFor()
        await page
          .locator('article', { hasText: 'White Flight' })
          .evaluate((el) => el.scrollIntoView({ block: 'start' }))
        const results = await page.locator('.results').boundingBox()
        const row = await page.locator('article', { hasText: 'White Flight' }).boundingBox()
        assert.ok(
          row.y >= results.y - 1 && row.y + row.height <= results.y + results.height + 1,
          JSON.stringify({ results, row }),
        )
        await page.locator('.grip').tap()
        await page.locator('.show-map').tap()
        await openGuide(page)
        await page.getByRole('button', { name: 'Plan for a group' }).tap()
        await page.locator('.circuit').waitFor()
      }
      await page.goto(base + '?channel=jaredsartini&page=areas')
      await page.locator('.area').first().waitFor()
      assert.equal(await page.locator('.shortlist-tray').count(), 0)
      await page.close()
    })
  // The URL is a draft until its recipient explicitly adopts it.
  checks.add('shared URL is a draft until adopted', async () => {
    const page = await browser.newPage({
      viewport: { width: 1024, height: 768 },
      reducedMotion: 'reduce',
    })
    await localOnly(page.context())
    await page.route(service, weather())
    const base = app.resolvedUrls.local[0] + '?channel=betabyj&page=areas'
    const link = base + '&shortlist=tramway.joshua-tree.bishop'
    const btn = (name) => page.getByRole('button', { name })
    const mine = () =>
      page.evaluate(() => JSON.parse(localStorage.getItem('rockfolio:@BetaByJ:shortlist')))
    const own = ['Bishop', 'Squamish']
    await page.goto(base)
    for (const area of own) await btn('Shortlist ' + area).click()
    await page.goto(link)
    await page
      .locator('.short-compare')
      .getByRole('button', { name: 'Remove Bishop from shortlist' })
      .click()
    await btn('Close shortlist').click()
    await page.reload()
    await btn('Compare areas').waitFor()
    assert.deepEqual(await mine(), own)
    for (const mode of ['Merge', 'Replace']) {
      await page.goto(link)
      await page
        .locator('.short-compare')
        .getByRole('button', { name: 'Remove Bishop from shortlist' })
        .click()
      await btn('Save to my shortlist').click()
      await btn(new RegExp('^' + mode)).click()
      await btn('Undo').waitFor()
      assert.deepEqual(await mine(), [...(mode === 'Merge' ? own : []), 'Tramway', 'Joshua Tree'])
      await btn('Undo').click()
      assert.deepEqual(await mine(), own)
    }
    await page.close()
  })
  // Undo follows the visitor, but stays above the actual map controls as the sheet changes.
  checks.add('Undo stays above map controls', async () => {
    const page = await browser.newPage({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true,
      reducedMotion: 'reduce',
    })
    await localOnly(page.context())
    await page.route(service, weather())
    const btn = (name) => page.getByRole('button', { name, exact: true })
    const tab = (name) => page.locator('nav a', { hasText: name }).tap()
    const toast = page.locator('.toast')
    const clear = async () => {
      const row = await page.locator('.map-layers').boundingBox()
      const box = await toast.boundingBox()
      assert.ok(box.y > 0 && box.y + box.height < row.y)
      await btn('Map options').tap({ trial: true })
    }
    for (const tray of [false, true]) {
      await page.goto(app.resolvedUrls.local[0] + '?area=Tramway')
      await page.locator('.grip').tap()
      const save = page.locator('article', { hasText: 'White Flight' }).locator('.save')
      // Undo brought it back the first time round.
      if (!tray) await save.tap()
      await tab('Saved')
      await save.tap()
      await toast.waitFor()
      await tab('Explore')
      await clear()
      await btn('Map options').tap()
      await btn('Tour').waitFor()
      await btn('Map options').tap()
      if (!tray) await btn('Undo').tap()
      else {
        await tab('Areas')
        await btn('Shortlist Tramway').tap()
        await page.locator('.shortlist-tray').waitFor()
        await clear()
        await btn('Dismiss notification').tap()
      }
      await toast.waitFor({ state: 'detached' })
    }
    await page.close()
  })
  // The tour owns the camera temporarily, even when the elevation service is unavailable.
  for (const [width, height] of [
    [1366, 900],
    [390, 844],
  ])
    checks.add('tour owns the camera at ' + width + 'x' + height, async () => {
      const phone = width === 390
      const page = await browser.newPage({
        viewport: { width, height },
        hasTouch: phone,
        reducedMotion: phone ? 'reduce' : 'no-preference',
      })
      await localOnly(page.context())
      await page.route('https://s3.amazonaws.com/elevation-tiles-prod/**', (r) => r.abort())
      const errors = []
      page.on('pageerror', (e) => errors.push(e.message))
      const btn = (name) => page.getByRole('button', { name, exact: true })
      const card = page.getByRole('region', { name: 'Area tour' })
      const heading = (name) => card.getByRole('heading', { name, exact: true })
      const pins = () => Array.from(document.querySelectorAll('.marker'), (el) => el.style.transform)
      await page.goto(app.resolvedUrls.local[0])
      await page.locator('.pin').first().waitFor({ state: 'attached' })
      const original = await page.evaluate(pins)
      assert.ok(original.length > 1)
      await btn('Map options').click()
      await btn('Tour').click()
      await heading('Tramway').waitFor()
      const summary = await card.locator('p').innerText()
      assert.match(summary, /California · 20 climbs/)
      assert.match(summary, /V0–V7/)
      assert.equal(await card.locator('.tour-picks img').count(), 3)
      if (phone) {
        const box = await card.boundingBox()
        assert.ok(box.y + box.height <= (await page.locator('aside').boundingBox()).y)
        const session = await page.context().newCDPSession(page)
        for (const [type, x] of [
          ['touchStart', 280],
          ['touchMove', 170],
          ['touchEnd', 0],
        ]) {
          await session.send('Input.dispatchTouchEvent', {
            type,
            touchPoints: x ? [{ x, y: box.y + 40 }] : [],
          })
        }
      } else {
        await page.keyboard.press('Space')
        await btn('Play tour').waitFor()
        await page.keyboard.press('?')
        const help = page.locator('dialog.shortcuts')
        await help.getByText('Play or pause tour').waitFor()
        await page.keyboard.press('ArrowRight')
        await page.keyboard.press('Escape')
        await help.waitFor({ state: 'detached' })
        await heading('Tramway').waitFor()
        await btn('Play tour').waitFor()
        await btn('Next stop').focus()
        await page.keyboard.press('Space')
      }
      await heading('Humber Park').waitFor()
      await page.keyboard.press('ArrowLeft')
      await heading('Tramway').waitFor()
      await page.keyboard.press('ArrowRight')
      await heading('Humber Park').waitFor()
      if (phone) {
        await page.locator('.maplibregl-canvas').tap({ position: { x: 70, y: 100 } })
        await btn('Play tour').waitFor()
        await btn('Exit tour').tap()
      } else {
        await page.emulateMedia({ reducedMotion: 'reduce' })
        await btn('Previous stop').click()
        await btn('Play tour').click()
        const picks = card.locator('.tour-picks a')
        const live = await card.locator('[aria-live]').elementHandle()
        await picks.nth(1).focus()
        await btn('Play tour').waitFor()
        await page.keyboard.press('ArrowRight')
        await heading('Humber Park').waitFor()
        assert.ok(await picks.nth(1).evaluate((el) => el === document.activeElement))
        assert.ok(await live.evaluate((el) => el.isConnected && el.textContent.includes('Humber Park')))
        await page.keyboard.press('ArrowLeft')
        await picks.nth(2).focus()
        await page.keyboard.press('ArrowRight')
        await card.locator('h2:focus').waitFor()
        await page.keyboard.press('Escape')
      }
      await card.waitFor({ state: 'detached' })
      // Compare the projected pins after ResizeObserver has put the index back.
      await page.waitForFunction(
        (expected) =>
          JSON.stringify(
            Array.from(document.querySelectorAll('.marker'), (el) => el.style.transform),
          ) === JSON.stringify(expected),
        original,
      )
      await btn('Map options').click()
      assert.equal(await btn('3D terrain').getAttribute('aria-pressed'), 'false')
      assert.deepEqual(errors, [])
      await page.close()
    })
  // A row is one stop in the list, with its own link and action buttons.
  for (const [width, height] of [
    [1366, 900],
    [390, 844],
  ])
    checks.add('a row is one stop at ' + width + 'x' + height, async () => {
      const page = await browser.newPage({ viewport: { width, height }, hasTouch: width === 390 })
      await localOnly(page.context())
      page.setDefaultTimeout(8000)
      const errors = []
      const frames = []
      const frameURL = /^https:\/\/i\.ytimg\.com\//
      page.on('pageerror', (error) => errors.push(error.message))
      page.on('request', (request) => {
        if (frameURL.test(request.url())) frames.push(request.url())
      })
      await page.goto(app.resolvedUrls.local[0])
      const hint = page.getByRole('button', { name: 'Keyboard shortcuts', exact: true })
      const first = page.locator('article .thumbnail').first()
      await first.locator('img.loaded').waitFor()
      assert.equal(await hint.isVisible(), width === 1366)
      if (width === 390) {
        assert.deepEqual(frames, [])
        await page.close()
        return
      }
      const press = (key) => page.keyboard.press(key)
      const focused = (n) => page.locator(`article[data-id="${climbs[n].id}"] .row:focus`).waitFor()
      await press('j')
      await focused(0)
      await page.locator('.highlight .pin-label').filter({ hasText: climbs[0].name }).waitFor()
      await press('j')
      await focused(1)
      assert.equal(await page.locator('.row[tabindex="0"]').count(), 1)
      await press('s')
      const saved = page.locator('article .save').nth(1)
      assert.equal(await saved.getAttribute('aria-pressed'), 'true')
      await press('Enter')
      const video = page.getByRole('button', { name: 'Close video' })
      await video.waitFor()
      const sheet = page.getByRole('dialog', { name: 'Keyboard shortcuts' })
      await press('?')
      assert.equal(await sheet.count(), 0)
      const inVideo = page.locator('dialog.video .save')
      for (const pressed of ['false', 'true']) {
        await press('s')
        await page.locator(`dialog.video .save[aria-pressed="${pressed}"]`).waitFor()
      }
      assert.equal(await inVideo.innerText(), 'Saved')
      assert.equal(await saved.getAttribute('aria-pressed'), 'true')
      await press('Escape')
      await video.waitFor({ state: 'detached' })
      await focused(1)
      await press('?')
      await sheet.waitFor()
      assert.match(await sheet.innerText(), /Quick jump[\s\S]*Change pair/)
      await press('s')
      await press('j')
      await press('Escape')
      await focused(1)
      assert.equal(await saved.getAttribute('aria-pressed'), 'true')
      await press('ArrowUp')
      await focused(0)
      await press('ArrowDown')
      await focused(1)
      await press('x')
      await page.locator('.comparison').waitFor()
      await press('Escape')
      await focused(1)
      await press('/')
      await page.locator('.search input:focus').waitFor()
      await page.keyboard.type('jks?')
      assert.equal(await page.locator('.search input').inputValue(), 'jks?')
      await press('Escape')
      await first.locator('img.loaded').waitFor()
      assert.deepEqual(frames, [])
      // Local-only routing blocks all three frames. The original must stay put.
      const bounds = await first.boundingBox()
      const blocked = page.waitForEvent('requestfailed', (r) => frameURL.test(r.url()))
      await first.hover()
      await blocked
      await first.locator('.frames').waitFor({ state: 'detached' })
      assert.ok(
        frames.every((url) => url.startsWith('https://i.ytimg.com/vi/' + climbs[0].videoId + '/')),
      )
      assert.deepEqual(await first.boundingBox(), bounds)
      assert.ok(await first.locator('img').evaluate((img) => img.naturalWidth > 0))
      await page.mouse.move(0, 0)
      await page.route(frameURL, (r) => r.fulfill({ path: 'public/avatar.jpg' }))
      await first.hover()
      await first.locator('.frames:not([hidden])').waitFor()
      assert.equal(await first.locator('.frames img').count(), 3)
      await page.mouse.move(0, 0)
      await first.locator('.frames').waitFor({ state: 'detached' })
      // Scroll under the resting pointer. Its row must not steal the keyboard highlight.
      await page.emulateMedia({ reducedMotion: 'reduce' })
      const requested = frames.length
      await first.hover()
      for (let i = 0; i < 8; i++) await press('j')
      await focused(7)
      await page.waitForFunction(() => document.querySelector('.row:focus')?.closest('.over'))
      const visible = await page.locator('.row:focus').boundingBox()
      assert.ok(visible.y + visible.height <= height + 1)
      assert.equal(frames.length, requested)
      assert.deepEqual(errors, [])
      await page.close()
    })
  // Filters and the open place share the rows that are always there, so the list never moves down.
  for (const [width, height, rows] of [
    [320, 568, 1],
    [360, 740, 2],
    [390, 844, 2],
    [1440, 900, 4],
  ])
    checks.add('filters leave the list its room at ' + width + 'x' + height, async () => {
      const phone = width < 500
      const page = await browser.newPage({
        viewport: { width, height },
        hasTouch: phone,
        isMobile: phone,
      })
      await localOnly(page.context())
      const layout = async (query) => {
        await page.goto(app.resolvedUrls.local[0] + query)
        await page.locator('.row').first().waitFor()
        await page.evaluate(() => document.fonts.ready)
        return page.evaluate(() => {
          const list = document.querySelector('.results').getBoundingClientRect()
          return {
            top: list.top,
            whole: [...document.querySelectorAll('.results article')].filter(
              (row) => row.getBoundingClientRect().bottom <= Math.min(list.bottom, innerHeight),
            ).length,
            small: [...document.querySelectorAll('.filters button, .summary button')]
              .filter((el) => el.offsetParent && (el.offsetWidth < 44 || el.offsetHeight < 44))
              .map((el) => el.className),
            outside: [...document.querySelectorAll('.filters *, .summary *')]
              .filter((el) => el.getBoundingClientRect().right > innerWidth)
              .map((el) => el.className),
          }
        })
      }
      const plain = await layout('')
      assert.ok(plain.whole >= rows, JSON.stringify(plain))
      for (const query of [
        '?grade=V5',
        '?grade=V3-V6&rating=4&type=Boulder&place=SoCal',
        '?pin=' + climbs.toSorted((a, b) => b.name.length - a.name.length)[0].id,
      ]) {
        const next = await layout(query)
        assert.equal(next.top, plain.top, query)
        assert.deepEqual(next.outside, [], query)
        if (phone) assert.deepEqual(next.small, [], query)
        if (query === '?grade=V5') assert.ok(next.whole >= rows, JSON.stringify(next))
      }
      // A long place leaves room to type, and can be left from the field.
      const field = page.getByRole('searchbox')
      assert.ok((await field.boundingBox()).width >= 100)
      const leave = page.getByRole('button', { name: /, leave this place$/ })
      await (phone ? leave.tap() : leave.click())
      await leave.waitFor({ state: 'detached' })
      await page.locator('.summary h1:focus').waitFor()
      await page.close()
    })
  // Planning never pushes the climbs out of sight, and warnings never wait in the closed guide.
  for (const [width, height, whole] of [
    [1440, 900, 2],
    [390, 844, 1],
  ])
    checks.add('climbs come first in an area at ' + width + 'x' + height, async () => {
      const phone = width < 500
      const page = await browser.newPage({
        viewport: { width, height },
        hasTouch: phone,
        isMobile: phone,
        reducedMotion: 'reduce',
      })
      await localOnly(page.context())
      await page.route(service, weather({ day: () => ({ precipitation_sum: 0.2 }) }))
      const base = app.resolvedUrls.local[0]
      const guide = page.getByRole('button', { name: /Guide$/ })
      const visible = () =>
        page.evaluate(() => {
          const list = document.querySelector('.results').getBoundingClientRect()
          return [...document.querySelectorAll('.results article')].filter((row) => {
            const { top, bottom } = row.getBoundingClientRect()
            return top >= list.top && bottom <= Math.min(list.bottom, innerHeight)
          }).length
        })
      await page.goto(base)
      await page.evaluate(
        (ids) => localStorage.setItem('rockfolio:@BetaByJ', JSON.stringify(ids)),
        ['Bishop', 'Red Rock'].flatMap((area) =>
          climbs
            .filter((c) => c.area === area && c.precise)
            .slice(0, 3)
            .map((c) => c.id),
        ),
      )
      for (const [address, notices] of [
        ['?area=Bishop', [/camping is allowed only/]],
        ['?page=saved&area=Bishop&sort=Walking+order', [/camping is allowed only/]],
        ['?area=Red+Rock', [/Recent rain on sandstone/, /timed reservation/]],
        ['?page=saved&area=Red+Rock', [/Recent rain on sandstone/, /timed reservation/]],
      ]) {
        await page.goto(base + address)
        await page.locator('.row').first().waitFor()
        for (const text of notices) await page.locator('.guide-notice', { hasText: text }).waitFor()
        await page.evaluate(() => document.fonts.ready)
        assert.equal(await guide.getAttribute('aria-expanded'), 'false')
        const rows = await visible()
        assert.ok(rows >= whole, address + ' shows ' + rows + ' whole climbs')
        if (phone) assert.ok((await guide.boundingBox()).height >= 44)
        // One press shows the forecast, the season and who manages the land.
        await guide.press('Enter')
        for (const part of ['.week', '.about .light', '.about .manager'])
          await page.locator('.area-guide ' + part).waitFor()
        const offline = address.includes('saved') ? 'Get ready offline' : /^Before you leave/
        await page.locator('.area-guide').getByRole('button', { name: offline }).waitFor()
        await guide.press('Enter')
        await page.locator('.area-guide .week').waitFor({ state: 'hidden' })
        assert.ok(await guide.evaluate((el) => el === document.activeElement))
      }
      await page.close()
    })
  // Before losing signal, check a whole area and a saved list across areas.
  for (const [width, height] of [
    [1366, 900],
    [390, 844],
  ])
    checks.add('before losing signal at ' + width + 'x' + height, async () => {
      const page = await browser.newPage({
        viewport: { width, height },
        hasTouch: width < 500,
        reducedMotion: 'reduce',
      })
      await localOnly(page.context())
      await page.route(service, weather())
      const errors = []
      page.on('pageerror', (e) => errors.push(e.message))
      const base = app.resolvedUrls.local[0]

      const dialog = page.getByRole('dialog', { name: 'Ready for the trip?' })
      async function check(place) {
        if (page.url().includes('area=')) await openGuide(page)
        if (!page.url().includes('page=saved')) {
          await page.locator('main .departure-button').click()
          await page.getByRole('button', { name: 'What’s included' }).click()
        } else await page.locator('main').getByRole('button', { name: 'Get ready offline' }).click()
        await dialog.locator('.trip-place', { hasText: place }).waitFor()
        assert.equal(await dialog.getByRole('progressbar').count(), 5)
        assert.match(await dialog.innerText(), /Missing · [1-9]/)
        assert.match(await dialog.innerText(), /about \d+ MB/)
        assert.match(await dialog.innerText(), /YouTube/)
        assert.ok(await dialog.evaluate((el) => el.scrollWidth === el.clientWidth))
        await page.keyboard.press('Escape')
        await dialog.waitFor({ state: 'detached' })
        if (await page.locator('dialog.departure').count()) await page.keyboard.press('Escape')
      }
      await page.goto(base + '?area=Joshua+Tree')
      await check('Joshua Tree')
      await page.evaluate(
        (ids) => localStorage.setItem('rockfolio:@BetaByJ', JSON.stringify(ids)),
        ['Joshua Tree', 'Bishop'].map((area) => catalog.find((c) => c.area === area).id),
      )
      await page.goto(base + '?page=saved')
      await check('2 areas · 2 climbs')
      await page.goto(base + '?page=saved&area=Bishop')
      await check('Bishop · 1 climb')
      assert.deepEqual(errors, [])
      await page.close()
    })
  const players = (page) =>
    page.route(/youtube/, (route) =>
      route.request().resourceType() === 'document'
        ? route.fulfill({ contentType: 'text/html', body: 'Player' })
        : route.fulfill({
            contentType: 'text/javascript',
            body: `
        window.feeds = []
        window.YT = { PlayerState: { UNSTARTED:-1, ENDED:0, PLAYING:1, PAUSED:2, BUFFERING:3, CUED:5 },
          Player: class {
            state=-1; at=0; rate=1; seeks=[]
            constructor(frame,{events}) {
              this.events=events
              this.at=Number(new URL(frame.src).searchParams.get('start')) || (events.onStateChange ? 0 : 20)
              feeds.push(this)
              if(feeds.length===1) this.ready()
            }
            ready(){this.events.onReady({target:this})}
            mute(){this.muted=true}
            destroy(){feeds.splice(feeds.indexOf(this),1)}
            getPlayerState(){return this.state}
            getCurrentTime(){return this.at}
            change(data){this.state=data; this.events.onStateChange?.({data})}
            playVideo(){this.change(1)}
            pauseVideo(){if(this.state!==0)this.change(2)}
            seekTo(t){this.seeks.push(t); this.at=t; if(this.state!==1)this.change(2)}
            setPlaybackRate(rate){this.rate=rate}
          }
        }
        window.onYouTubeIframeAPIReady()
      `,
          }),
    )
  checks.add('checkExplore', () => checkExplore(browser, app.resolvedUrls.local[0]))
  // Saved moves use the same clock as Compare. A single viewer only needs onReady.
  for (const [width, height] of [
    [1366, 900],
    [390, 844],
  ])
    checks.add('saved moves share the Compare clock at ' + width + 'x' + height, async () => {
      const phone = width === 390
      const page = await browser.newPage({
        viewport: { width, height },
        hasTouch: phone,
        reducedMotion: 'reduce',
        permissions: ['clipboard-read', 'clipboard-write'],
      })
      await localOnly(page.context())
      await ownClipboard(page.context())
      await players(page)
      const errors = []
      page.on('pageerror', (e) => errors.push(e.message))
      const btn = (name) => page.getByRole('button', { name, exact: true })
      const press = (target) => (phone ? target.tap() : target.click())
      const base = app.resolvedUrls.local[0]
      const c = climbs[0]
      const url = base + '?channel=betabyj#climb/' + c.id
      await page.goto(url)
      await btn('Mark crux').waitFor()
      for (const selector of ['.place-save .location', '.place-save .save', '.study-toggle']) {
        assert.ok(
          await page.locator(selector).evaluate((el) => {
            const rect = el.getBoundingClientRect()
            return el.contains(
              document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2),
            )
          }),
          selector,
        )
      }
      if (phone) await press(btn('Mark crux'))
      else await page.keyboard.press('m')
      const cue = page.getByLabel('Crux cue')
      if (!phone) {
        await page.keyboard.type('keep hips in')
        await btn('Done').waitFor()
        assert.equal(await cue.inputValue(), 'keep hips in')
        assert.equal(page.url(), url)
        await page.keyboard.press('Enter')
        await page.locator('.crux-chip button:focus').waitFor()
        assert.equal(await cue.count(), 0)
        await btn('Edit crux at 0:16').click()
      } else {
        await btn('Done').waitFor()
        assert.ok(await cue.evaluate((el) => el !== document.activeElement))
      }
      await cue.fill('Right heel before the bump')
      await press(btn('start earlier by 0.5 seconds'))
      await press(btn('end later by 0.5 seconds'))
      await press(btn('Share crux'))
      await page.getByText('Copied', { exact: true }).waitFor()
      const link = await page.evaluate(() => navigator.clipboard.readText())
      assert.equal(link, url + '/crux/15.5/20.5')
      await press(btn('Done'))
      await page.locator('.crux-chip button:focus').waitFor()
      const chip = btn('0:15.5 · Right heel before the bump')
      await press(chip)
      const loop = page.getByText('Looping 0:15.5–0:20.5 · ½×')
      await loop.waitFor()
      await page.waitForFunction(() => {
        const button = document.querySelector('.crux-stop')
        if (!button) return false
        const { x, y, width, height } = button.getBoundingClientRect()
        return button.contains(document.elementFromPoint(x + width / 2, y + height / 2))
      })
      const clock = () => page.evaluate(() => [feeds[0].seeks, feeds[0].rate, feeds[0].state])
      assert.deepEqual(await clock(), [[15.5], 0.5, 1])
      await page.evaluate(() => (feeds[0].at = 20.5))
      await page.waitForFunction(() => feeds[0].seeks.length === 2)
      assert.deepEqual(await clock(), [[15.5, 15.5], 0.5, 1])
      await press(btn('Exit loop'))
      await page.waitForFunction(() => feeds[0].rate === 1)
      await page.reload()
      await chip.waitFor()
      await press(btn('Close video'))
      const row = page.locator('article[data-id="' + c.id + '"]')
      await row.getByText('1 crux').waitFor()
      await page.goto(base + '?page=saved&sort=Most+cruxes')
      await btn('Sort: Most cruxes').waitFor()
      await press(btn('Manage'))
      await press(page.getByRole('button', { name: /^My other device/ }))
      await page.locator('.toast').filter({ hasText: 'Link copied' }).waitFor()
      const backup = await page.evaluate(() => navigator.clipboard.readText())
      assert.ok(new URL(backup).hash.startsWith('#cruxes='))
      await page.evaluate(() => localStorage.clear())
      await page.goto(backup)
      const bring = btn('Import all 1 · 1 crux')
      await press(page.getByText('Review incoming cruxes'))
      const preview = page.locator('.incoming-cruxes')
      assert.equal(await preview.locator('h2').innerText(), c.name)
      assert.equal(await preview.locator('b').innerText(), '0:15.5–0:20.5')
      assert.equal(await preview.locator('span').innerText(), 'Right heel before the bump')
      assert.equal(await row.getByText('1 crux').count(), 0)

      // Undo only the import, then check the device's own list after a reload.
      for (const edit of ['note', 'cue']) {
        await press(bring)
        await press(row.locator('.row'))
        if (edit === 'note') {
          await page.getByLabel('Your note').fill('personal beta')
        } else {
          await press(btn('Edit crux at 0:15.5'))
          await cue.fill('Match feet first')
          await press(btn('Done'))
        }
        await press(btn('Close video'))
        await press(btn('Undo'))
        await press(btn('My saved climbs'))
        await page.locator('.list-tools .moves').first().waitFor()
        await page.reload()
        await press(row.locator('.row'))
        if (edit === 'note') {
          assert.equal(await page.getByLabel('Your note').inputValue(), 'personal beta')
          assert.equal(await chip.count(), 0)
        } else await btn('0:15.5 · Match feet first').waitFor()
        await page.evaluate(() => localStorage.clear())
        await page.goto(backup)
      }
      await press(bring)
      await row.getByText('1 crux').waitFor()
      await page.goto(link)
      await loop.waitFor()
      assert.deepEqual(await clock(), [[15.5], 0.5, 1])
      await press(btn('Close video'))
      await page.context().setOffline(true)
      await press(row.locator('.row'))
      await page.locator('.offline').waitFor()
      assert.ok(await chip.isDisabled())
      await press(btn('Edit crux at 0:15.5'))
      await cue.fill('Match feet')
      await press(btn('Done'))
      await btn('0:15.5 · Match feet').waitFor()
      const stored = () => page.evaluate(() => localStorage.getItem('rockfolio:@BetaByJ:cruxes'))
      const before = await stored()
      await press(btn('Add timed cue'))
      assert.equal(await btn('Share crux').count(), 0)
      await cue.fill('High foot')
      await press(btn('Cancel'))
      assert.equal(await stored(), before)
      if (phone) await press(btn('Add timed cue'))
      else await page.keyboard.press('m')
      assert.equal(await cue.evaluate((el) => el === document.activeElement), !phone)
      await cue.fill('High foot')
      await page.getByLabel('Start', { exact: true }).fill('0:10.5')
      const end = page.getByLabel('End', { exact: true })
      await end.fill('0:09')
      assert.ok(await btn('Save cue').isDisabled())
      await end.fill('0:13')
      assert.equal(await stored(), before)
      await press(btn('Save cue'))
      await btn('0:10.5 · High foot').waitFor()
      assert.notEqual(await stored(), before)
      await press(btn('Close video'))
      await row.waitFor()
      await page.evaluate((id) => (location.hash = '#climb/' + id + '/crux/2/5'), c.id)
      await press(btn('Save this crux'))
      await btn('Edit crux at 0:02').waitFor()
      assert.equal(await page.locator('.crux-step output').last().innerText(), '0:05')
      assert.deepEqual(errors, [])
      await page.close()
    })
  // Two chapters of one upload share its absolute video clock.
  for (const [width, height] of [
    [1366, 900],
    [390, 844],
  ])
    checks.add('chapter cruxes share one clock at ' + width + 'x' + height, async () => {
      const phone = width === 390
      const page = await browser.newPage({
        viewport: { width, height },
        hasTouch: phone,
        reducedMotion: 'reduce',
        locale: 'en-US',
      })
      await localOnly(page.context())
      await players(page)
      const press = (target) => (phone ? target.tap() : target.click())
      const btn = (name) => page.getByRole('button', { name, exact: true })
      const base = app.resolvedUrls.local[0]
      const cruxes = { rFzC2cHpHGo: [{ id: 'foot', start: 30, end: 34, cue: 'High foot' }] }
      await page.goto(
        base +
          '?channel=jaredsartini&page=saved&list=rFzC2cHpHGo~2.rFzC2cHpHGo~3#cruxes=' +
          encodeURIComponent(JSON.stringify(cruxes)),
      )
      await btn('Import all 2 · 1 crux').waitFor()
      await press(page.getByText('Review incoming cruxes'))
      const preview = page.locator('.incoming-cruxes')
      assert.match(await preview.locator('h2').innerText(), /Floop Boulder.*Sun Dagger Direct/)
      assert.equal(await preview.locator('p').count(), 1)
      await page.close()
    })
  // Two controllable clocks. Hold the second ready event until the page has
  // shown that shared commands can't reach a partially connected pair.
  for (const [width, height] of [
    [1366, 900],
    [390, 844],
  ])
    checks.add('two controllable clocks at ' + width + 'x' + height, async () => {
      const page = await browser.newPage({
        viewport: { width, height },
        hasTouch: width < 500,
        reducedMotion: 'reduce',
      })
      await localOnly(page.context())
      const errors = []
      page.on('pageerror', (e) => errors.push(e.message))
      page.setDefaultTimeout(6000)
      const catalogs = new Set()
      page.on('request', (r) => {
        const name = r.url().match(/virtual:catalog\/([a-z0-9]+)\.js/)
        if (name) catalogs.add(name[1])
      })
      await players(page)
      const dialog = page.locator('.comparison')
      const btn = (name) => dialog.getByRole('button', { name, exact: true })
      const values = (property) => page.evaluate((key) => feeds.map((p) => p[key]), property)
      const press = (key) => page.keyboard.press(key)
      await page.goto(app.resolvedUrls.local[0] + '?channel=boulderinggems&page=compare')
      const strip = page.getByRole('region', { name: 'Most filmed' })
      const crack = strip.getByRole('link', { name: /Crack O Pop/ })
      await crack.waitFor()
      assert.equal(await crack.locator('.pick-photos img').count(), 2)
      assert.equal(await crack.locator('.filmed-by img').count(), 4)
      assert.deepEqual([...catalogs], ['boulderinggems'])
      await crack.click()
      await page.waitForFunction(() => window.feeds?.length === 2)
      assert.equal(await dialog.locator('.partners button').count(), 3)
      assert.ok(await btn('Play both').isDisabled())
      // It holds the place of the controls that would do nothing yet.
      assert.equal(await dialog.locator(':is(.transport, .alignment) button:visible').count(), 1)
      await press('ArrowRight')
      assert.deepEqual(await values('seeks'), [[], []])
      await page.evaluate(() => feeds[1].ready())
      await dialog.locator('.start-pair:enabled').waitFor()
      assert.equal(await dialog.locator('.transport button:visible').count(), 9)
      // The controls for each start wait until Set starts.
      assert.equal(await dialog.locator('.alignment').count(), 0)
      assert.deepEqual(await values('muted'), [true, true])
      const hash = page.url()
      if (width < 500) {
        const bar = dialog.locator('.transport')
        const bounds = await bar.boundingBox()
        assert.ok(bounds.y + bounds.height <= height && bounds.y + bounds.height >= height - 20)
        await dialog.evaluate((d) => (d.scrollTop = d.scrollHeight))
        assert.ok(Math.abs((await bar.boundingBox()).y - bounds.y) < 1)
        await dialog.evaluate((d) => (d.scrollTop = 0))
        assert.ok(
          await dialog
            .locator('button,select,.credit a')
            .evaluateAll((nodes) => nodes.every((el) => el.offsetHeight >= 44 && el.offsetWidth >= 44)),
        )
      }
      await press('Space')
      await btn('Pause both').waitFor()
      assert.deepEqual(await values('state'), [1, 1])
      await btn('Pause both').click()
      await press('ArrowRight')
      assert.deepEqual(await values('at'), [2, 2])
      await press('.')
      assert.deepEqual(await values('at'), [2.1, 2.1])
      await press(',')
      await press('ArrowLeft')
      assert.deepEqual(await values('at'), [0, 0])
      assert.equal(page.url(), hash)
      await press('s')
      assert.deepEqual(await values('rate'), [0.5, 0.5])
      assert.equal(await btn('Half speed').getAttribute('aria-pressed'), 'true')
      await btn('Half speed').click()
      assert.deepEqual(await values('rate'), [1, 1])
      await btn('Set starts').click()
      assert.equal(await dialog.locator('.alignment button:visible').count(), 6)
      // Safari leaves a pressed button without focus.
      if (!process.env.SAFARI_FOCUS)
        assert.ok(await btn('Hide starts').evaluate((el) => el === document.activeElement))
      await btn('Forward 2 s').click()
      await btn('Start 0.1 seconds later').first().click()
      await btn('Set start here').last().click()
      assert.match(page.url(), /\/0\.1\/2$/)
      // Putting them away, or getting them back to adjust, leaves the starts alone.
      await btn('Hide starts').click()
      assert.equal(await dialog.locator('.alignment').count(), 0)
      await btn('Adjust').click()
      assert.deepEqual(await dialog.locator('.alignment small').allTextContents(), ['0:00.1', '0:02'])
      assert.ok(await btn('Hide starts').evaluate((el) => el === document.activeElement))
      assert.match(page.url(), /\/0\.1\/2$/)
      await btn('Replay').click()
      assert.deepEqual(await values('at'), [0.1, 2])
      await page.evaluate(() => {
        feeds[0].at = 10
        feeds[1].at = 11.9
      })
      await btn('Repeat last 5 s').click()
      assert.deepEqual(await values('at'), [5, 6.9])
      const count = await page.evaluate(() => feeds[0].seeks.length)
      await page.evaluate(() => {
        feeds[0].at = 10
        feeds[1].at = 11.9
      })
      await page.waitForFunction((n) => feeds.every((p) => p.seeks.length > n), count)
      assert.deepEqual(await values('at'), [5, 6.9])
      await btn('Back 2 s').click()
      assert.equal(await btn('Repeat last 5 s').getAttribute('aria-pressed'), 'false')
      // The other video plays on when one ends, and both start over once neither has anything left.
      await page.evaluate(() => feeds[1].change(0))
      assert.deepEqual(await values('state'), [1, 0])
      await btn('Pause both').click()
      await btn('Play both').click()
      assert.deepEqual(await values('state'), [1, 0])
      await page.evaluate(() => feeds[0].change(0))
      await btn('Play both').click()
      assert.deepEqual(await values('at'), [0.1, 2])
      await press('Shift+ArrowRight')
      await page.waitForFunction((hash) => !location.href.startsWith(hash), hash)
      assert.match(page.url(), /#compare\//)
      // Space on a focused button presses that button, not Play both.
      await btn('Close comparison').focus()
      await press('Space')
      await dialog.waitFor({ state: 'hidden' })
      assert.deepEqual(errors, [])
      await page.close()
    })
  /** The page with every text at twice its size, as a phone's setting makes it. */
  const doubleText = (page) =>
    page.evaluate(() => {
      const sizes = [...document.querySelectorAll('body, body *')].map((el) => [
        el,
        parseFloat(getComputedStyle(el).fontSize),
      ])
      for (const [el, size] of sizes) el.style.setProperty('font-size', size * 2 + 'px', 'important')
      // Chromium keeps the old answer of a container query in em when only the text size changes. A
      // phone has its text size before the page is drawn.
      const containers = sizes
        .map(([el]) => el)
        .filter((el) => getComputedStyle(el).containerType !== 'normal')
      for (const el of containers) el.style.containerType = 'normal'
      document.body.getBoundingClientRect()
      for (const el of containers) el.style.containerType = ''
    })
  // 720x450 and 640x400 are desktop windows zoomed to 200%.
  for (const [width, height] of [
    [360, 740],
    [390, 844],
    [844, 390],
    [720, 450],
    [640, 400],
  ])
    checks.add('Compare shows both videos whole at ' + width + 'x' + height, async () => {
      const phone = width < 400 || height === 390
      const page = await browser.newPage({
        viewport: { width, height },
        hasTouch: phone,
        isMobile: phone,
        reducedMotion: 'reduce',
      })
      await localOnly(page.context())
      await players(page)
      const btn = (name) => page.getByRole('button', { name, exact: true })
      // Everything between the top of the screen and the bar of controls, and the bar on the screen.
      const whole = async (name) => {
        const cut = await page.evaluate(() => {
          const box = (el) => el.getBoundingClientRect()
          const bar = box(document.querySelector('.transport'))
          const above = [...document.querySelectorAll('.dismiss, .angle iframe, .alignment')]
            .filter((el) => box(el).top < 0 || box(el).bottom > bar.top)
            .map((el) => el.className || el.title)
          return bar.bottom > innerHeight ? [...above, 'controls'] : above
        })
        assert.deepEqual(cut, [], name)
        if (phone)
          assert.ok(
            await page
              .locator('.comparison')
              .locator('button, select')
              .evaluateAll((all) => all.every((el) => el.offsetWidth >= 44 && el.offsetHeight >= 44)),
            name + ' has small targets',
          )
      }
      // Wide with one other channel, then with two, upright with three, and a name that takes two lines.
      for (const id of ['8mhLiVyk0Xs', '9TWqTNhgS6k', 'Jh5e19kSAFY', 'alvPbtkEo2M']) {
        await page.goto('about:blank')
        await page.goto(app.resolvedUrls.local[0] + '?channel=betabyj#compare/' + id)
        await page.waitForFunction(() => window.feeds?.length === 2)
        await page.evaluate(() => feeds[1].ready())
        await page.locator('.start-pair:enabled').waitFor()
        await page.evaluate(() => document.fonts.ready)
        await whole(id)
        await btn('Play both').click()
        await btn('Pause both').waitFor()
        await whole(id + ' playing')
        await btn('Set starts').click()
        await page.locator('.alignment').first().waitFor()
        await whole(id + ' lining up')
        await btn('Hide starts').click()
        await page.locator('.alignment').first().waitFor({ state: 'detached' })
        await whole(id + ' lined up')
      }
      // A link that brings starts shows them, and one that only names the channel does not.
      for (const [hash, shown] of [
        ['#compare/9TWqTNhgS6k/1.2/2.4', 2],
        ['#compare/9TWqTNhgS6k/0/0/boulderinggems', 0],
      ]) {
        await page.goto('about:blank')
        await page.goto(app.resolvedUrls.local[0] + '?channel=betabyj' + hash)
        await page.locator('.comparison').waitFor()
        assert.equal(await page.locator('.alignment').count(), shown, hash)
      }
      await page.close()
    })
  for (const [width, height, large] of [
    [390, 844, true],
    [844, 390],
    [720, 450],
    [640, 400],
  ])
    checks.add(
      'closing, saving and moving on stay in reach at ' +
        width +
        'x' +
        height +
        (large ? ', large text' : ''),
      async () => {
        const phone = large || height === 390
        const page = await browser.newPage({
          viewport: { width, height },
          hasTouch: phone,
          isMobile: phone,
          reducedMotion: 'reduce',
        })
        await localOnly(page.context())
        await players(page)
        const open = async (hash) => {
          await page.goto('about:blank')
          await page.goto(app.resolvedUrls.local[0] + '?channel=betabyj' + hash)
          // The list behind has to be there too, since large text in it widens the page.
          await page.locator('.row').first().waitFor({ state: 'attached' })
          await page.evaluate(() => document.fonts.ready)
        }
        const reach = async (name, selectors) => {
          const outside = await page.evaluate(
            ({ selectors, width, height }) =>
              selectors.filter((selector) => {
                const el = document.querySelector(selector)
                const { left, top, right, bottom } = el.getBoundingClientRect()
                const over = document.elementFromPoint((left + right) / 2, (top + bottom) / 2)
                return left < 0 || top < 0 || right > width || bottom > height || !el.contains(over)
              }),
            { selectors, width, height },
          )
          assert.deepEqual(outside, [], name)
          assert.ok(
            await page.locator('dialog').evaluate((el) => el.scrollWidth <= el.clientWidth),
            name + ' scrolls sideways',
          )
        }
        const controls = ['.close', '.place-save .save', '.next > :first-child', '.next > :last-child']
        // An upright video, then a wide one.
        for (const id of ['R_T7qO2kdZo', '8mhLiVyk0Xs']) {
          await open('#climb/' + id)
          await page.locator('dialog iframe.loaded').waitFor()
          if (large) await doubleText(page)
          await reach(id, controls)
          if (large) {
            const study = page.locator('.study-toggle')
            if ((await study.getAttribute('aria-expanded')) === 'false')
              await study.evaluate((el) => el.click())
            await page.locator('.study').waitFor()
            assert.deepEqual(
              await page
                .locator('.study button')
                .evaluateAll((all) =>
                  all.filter((b) => b.scrollWidth > b.clientWidth + 1).map((b) => b.innerText),
                ),
              [],
            )
          }
          await page.locator('.scout-toggle').click()
          await page.locator('.scout-photo').waitFor()
          await page.locator('.watch-scroll').evaluate((el) => (el.scrollTop = 0))
          await reach(id + ' scout only', controls)
          await page.getByRole('button', { name: 'Close video' }).click()
          await page.locator('dialog').waitFor({ state: 'detached' })
          await page.evaluate(() => localStorage.clear())
        }
        await open('#compare/Jh5e19kSAFY')
        await page.waitForFunction(() => window.feeds?.length === 2)
        await page.evaluate(() => feeds[1].ready())
        await page.locator('.start-pair:enabled').waitFor()
        if (large) await doubleText(page)
        await reach('Compare', ['.copy-pair', '.dismiss', '.start-pair', '.transport > :last-child'])
        // No label runs into the next button.
        assert.deepEqual(
          await page
            .locator('.transport button')
            .evaluateAll((all) =>
              all.filter((b) => b.scrollWidth > b.clientWidth + 1).map((b) => b.innerText),
            ),
          [],
        )
        // Large text leaves the emulated phone looking at another part of the wider page, where a click
        // would miss. Look for what is on top instead.
        const clear = await page.locator('.pair-nav > :last-child').evaluate((el) => {
          el.scrollIntoView({ block: 'center' })
          const { x, y, width, height } = el.getBoundingClientRect()
          const over = document.elementFromPoint(x + width / 2, y + height / 2)
          el.click()
          return el.contains(over)
        })
        assert.ok(clear, 'Next pair is covered')
        await page.waitForFunction(() => !location.hash.includes('Jh5e19kSAFY'))
        await page.close()
      },
    )
  for (const [width, height] of [
    [320, 568],
    [390, 844],
    [1366, 900],
  ])
    checks.add('large text fits the main screens at ' + width + 'x' + height, async () => {
      const phone = width < 500
      const page = await browser.newPage({
        viewport: { width, height },
        hasTouch: phone,
        isMobile: phone,
        reducedMotion: 'reduce',
      })
      await localOnly(page.context())
      await page.addInitScript(
        (ids) => {
          // Drawing the map takes most of the time, and it has checks of its own.
          HTMLCanvasElement.prototype.getContext = () => null
          localStorage.setItem('rockfolio:@BetaByJ', JSON.stringify(ids))
          localStorage.setItem('rockfolio:@BetaByJ:shortlist', '["Joshua Tree","Red Rock","Bishop"]')
        },
        climbs.slice(0, 3).map((c) => c.id),
      )
      const press = (selector) =>
        page
          .locator(selector)
          .first()
          .evaluate((el) => el.click())
      const all = async () => {
        if (phone) await press('.grip')
      }
      for (const [name, query, open, shown] of [
        ['Explore', '', null, '.row'],
        ['The whole list', '&area=Joshua+Tree&grade=V3-V6', all, '.row'],
        ['More filters', '', () => press('.more-filters .toggle'), '.more-filters .popover'],
        ['Sort', '', () => press('.sort .toggle'), '.sort .popover'],
        ['Channels', '', () => press('.profile .toggle'), '.profile .popover'],
        ['Areas', '&page=areas', all, '.area'],
        ['Saved', '&page=saved', all, '.saved-actions'],
        ['A shared list', '&list=' + climbs[5].id + '.' + climbs[6].id, all, '.list-tools'],
        ['Every channel', '', () => press('.quick-jump'), '.palette [role=option]'],
        ['Before you leave', '&area=Joshua+Tree', () => openGuide(page), '.departure-button'],
      ]) {
        await page.goto(app.resolvedUrls.local[0] + '?channel=betabyj' + query)
        await page.locator('.row, .area').first().waitFor({ state: 'attached' })
        await open?.()
        await page.locator(shown).first().waitFor({ state: 'attached' })
        if (name === 'Before you leave') {
          await press(shown)
          await page.locator('.departure-label').first().waitFor()
        }
        await page.evaluate(() => document.fonts.ready)
        await doubleText(page)
        const wrong = await page.evaluate((width) => {
          const root = document.querySelector('dialog') ?? document.body
          const label = (el) => el.className || el.innerText
          const outside = (el) => {
            const { left, right } = el.getBoundingClientRect()
            return left < -1 || right > width + 1
          }
          // A strip that scrolls sideways goes past the edge on purpose, and the map has its own checks.
          const parts = [...root.querySelectorAll('*')].filter(
            (el) => el.checkVisibility() && !el.closest('.map, .film-picks, .sr, .skip, svg'),
          )
          const found = parts.filter(outside).map((el) => 'outside: ' + label(el))
          if (document.documentElement.scrollWidth > width)
            found.push('the page is wider than the screen')
          for (const el of root.querySelectorAll('.buttons .toggle > span'))
            if (el.scrollWidth > el.clientWidth) found.push('cut short: ' + el.innerText)
          for (const el of root.querySelectorAll('.departure-footer button')) {
            const text = [...el.childNodes].find((node) => node.data?.trim())
            for (const { index, 0: word } of text?.data.matchAll(/\S+/g) ?? []) {
              const range = new Range()
              range.setStart(text, index)
              range.setEnd(text, index + word.length)
              if (new Set([...range.getClientRects()].map((r) => Math.round(r.top))).size > 1)
                found.push('split: ' + word)
            }
          }
          const controls = [
            ...root.querySelectorAll('nav a, .profile .toggle, .filters .toggle, .sort .toggle'),
          ]
          const boxes = controls.map((el) => [el, el.getBoundingClientRect()])
          for (const [i, [el, a]] of boxes.entries())
            for (const [other, b] of boxes.slice(i + 1))
              if (
                Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 &&
                Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1
              )
                found.push(label(el) + ' overlaps ' + label(other))
          return found.slice(0, 8)
        }, width)
        assert.deepEqual(wrong, [], name)
      }
      await page.close()
    })
  // The hint is for someone who has not found another way on.
  checks.add('the swipe hint goes once another video is open', async () => {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true,
      reducedMotion: 'reduce',
    })
    await localOnly(context)
    const hint = (page) => page.getByRole('button', { name: 'Dismiss swipe hint “Swipe here”' })
    const start = async (storage = true) => {
      const page = await context.newPage()
      await players(page)
      if (!storage)
        await page.addInitScript(() => {
          const refuse = () => {
            throw new DOMException('Off', 'SecurityError')
          }
          const { getItem, setItem } = Storage.prototype
          Storage.prototype.getItem = function (key) {
            return key === 'rockfolio:swipe' ? refuse() : getItem.call(this, key)
          }
          Storage.prototype.setItem = function (key, value) {
            return key === 'rockfolio:swipe' ? refuse() : setItem.call(this, key, value)
          }
        })
      await page.goto(app.resolvedUrls.local[0])
      await page.locator('.row').first().tap()
      await hint(page).waitFor()
      return page
    }
    const close = async (page) => {
      await page.getByRole('button', { name: 'Close video' }).tap()
      await page.locator('dialog').waitFor({ state: 'detached' })
    }
    for (const storage of [true, false]) {
      const page = await start(storage)
      // The same video again is no sign of it.
      await close(page)
      await page.locator('.row').first().tap()
      await hint(page).waitFor()
      await page.getByRole('button', { name: 'Next climb' }).tap()
      await page.locator('.swipe-bar').filter({ hasText: /^2 of/ }).waitFor()
      assert.equal(await hint(page).count(), 0)
      await close(page)
      await page.locator('.row').first().tap()
      await page.locator('.swipe-cue').waitFor()
      assert.equal(await hint(page).count(), 0)
      await page.evaluate(() => localStorage.removeItem('rockfolio:swipe'))
      await page.close()
    }
    // So does opening another one from the list.
    const page = await start()
    await close(page)
    await page.locator('.row').nth(1).tap()
    await page.locator('.swipe-cue').waitFor()
    assert.equal(await hint(page).count(), 0)
    await page.reload()
    await page.locator('.swipe-cue').waitFor()
    await context.close()
  })
  for (const reducedMotion of ['no-preference', 'reduce'])
    checks.add('viewer morphs, motion=' + reducedMotion, async () => {
      const page = await browser.newPage({ reducedMotion })
      await localOnly(page.context())
      await page.goto(app.resolvedUrls.local[0])
      await page.evaluate(() => {
        window.morphs = []
        const start = document.startViewTransition.bind(document)
        document.startViewTransition = (update) => {
          const change = start(update)
          window.morphs.push(
            change.ready.then(() =>
              document
                .getAnimations()
                .some((a) => a.effect.pseudoElement === '::view-transition-group(climb)'),
            ),
          )
          return change
        }
      })
      const row = page.locator('.row').first()
      const dialog = page.locator('dialog')
      const finish = () => page.evaluate(async () => await document.activeViewTransition?.finished)
      await row.press('Enter')
      await dialog.locator('iframe').waitFor()
      await finish()
      assert.match(page.url(), /#climb\//)
      assert.ok(await dialog.evaluate((el) => el.contains(document.activeElement)))
      await page.keyboard.press('Escape')
      await dialog.waitFor({ state: 'detached' })
      await finish()
      assert.ok(await row.evaluate((el) => el === document.activeElement))
      assert.deepEqual(
        await page.evaluate(() => Promise.all(window.morphs)),
        reducedMotion === 'reduce' ? [] : [true, true],
      )
      await page.close()
    })
  // Every grade shows at once on a phone, for the channels with the most of them and the menu's own close.
  for (const [width, height] of [
    [390, 844],
    [360, 740],
  ])
    checks.add('every grade fits a phone at ' + width + 'x' + height, async () => {
      const page = await browser.newPage({
        viewport: { width, height },
        hasTouch: true,
        isMobile: true,
        reducedMotion: 'reduce',
      })
      await localOnly(page.context())
      const toggle = page.locator('.grade-filter .toggle')
      const menu = page.locator('.grade-filter .popover')
      for (const full of [false, true])
        for (const query of [
          '?channel=jaredsartini',
          '?channel=jaredsartini&area=Joshua+Tree&grade=V4',
          '?channel=jaredsartini&page=areas',
          '?channel=boulderinggems',
          '?channel=boulderinggems#compare',
        ]) {
          // Only the fragment differs between two of them, which would not load the page again.
          await page.goto('about:blank')
          await page.goto(app.resolvedUrls.local[0] + query)
          await page.locator('.row, .area').first().waitFor()
          await page.evaluate(() => document.fonts.ready)
          if (full) await page.locator('.grip').tap()
          await toggle.tap()
          await menu.waitFor()
          const hidden = await menu.evaluate((el) =>
            [...el.querySelectorAll('button, .grade-hint')]
              .filter((item) => {
                const { x, y, width, height, bottom } = item.getBoundingClientRect()
                const over = document.elementFromPoint(x + width / 2, y + height / 2)
                const small = item.matches('button') && (width < 44 || height < 44)
                return small || bottom > innerHeight || !item.contains(over)
              })
              .map((item) => item.textContent),
          )
          assert.deepEqual(hidden, [], query)
          assert.ok(await menu.evaluate((el) => el.scrollHeight <= el.clientHeight), query)
          await page.getByRole('button', { name: 'Close grades' }).tap()
          await menu.waitFor({ state: 'detached' })
          assert.ok(await toggle.evaluate((el) => el === document.activeElement))
        }
      await page.close()
    })
  // An empty place can lead to a pin, a neighbouring grade or a single filter change.
  for (const [width, height] of [
    [1366, 900],
    [390, 844],
  ])
    checks.add('an empty place leads somewhere at ' + width + 'x' + height, async () => {
      const phone = width === 390
      const page = await browser.newPage({
        viewport: { width, height },
        hasTouch: phone,
        reducedMotion: phone ? 'reduce' : 'no-preference',
      })
      await localOnly(page.context())
      await page.route(service, weather())
      const base = app.resolvedUrls.local[0]
      const empty = page.locator('.rescue')
      const choose = async (button) => {
        await button.waitFor()
        await page.evaluate(() => document.fonts.ready)
        assert.ok(
          await button.evaluate((el) => {
            const { left, right, bottom, height } = el.getBoundingClientRect()
            return (
              left >= 0 &&
              right <= innerWidth &&
              bottom <= innerHeight &&
              height >= 44 &&
              el.closest('.results').scrollWidth <= el.closest('.results').clientWidth
            )
          }),
        )
        if (phone) await button.tap()
        else await button.click()
      }
      await page.goto(base + '?channel=betabyj&region=Europe&q=Midnight+Lightning')
      if (phone) await page.locator('.grip').tap()
      const alex = empty.locator('a', { hasText: 'Alex Di Stefano' })
      assert.match(await alex.innerText(), /Outside Europe · 2 climbs on Alex Di Stefano/)
      assert.doesNotMatch(await alex.getAttribute('href'), /region=/)
      // Alex has 33 matches worldwide, only one in Europe.
      await page.getByRole('searchbox').fill('V9')
      await alex.filter({ hasText: '1 climb on Alex Di Stefano' }).waitFor()
      assert.doesNotMatch(await alex.innerText(), /Outside/)
      await alex.click()
      await page.locator('.summary h1', { hasText: /^1 climb$/ }).waitFor()
      assert.equal(new URL(page.url()).searchParams.get('region'), 'Europe')
      await page.goto(base + '?channel=boulderinggems&map=-116.4,34.1,-116.35,34.15')
      const nearest = empty.locator('.rescue-climb').first()
      await nearest.waitFor()
      assert.equal(await empty.locator('.rescue-climb').count(), 2)
      assert.equal(await nearest.locator('strong').innerText(), 'Dream Sequence')
      assert.equal(await nearest.locator('.grade-credit').innerText(), 'OpenBeta')
      assert.match(await nearest.innerText(), /7\.4 mi away · Joshua Tree/)
      assert.equal(await nearest.locator('.rescue-map').innerText(), 'Show on map')
      await choose(nearest)
      await page.locator('.pin[data-id="AEA_mo2n-6I"]').waitFor({ state: 'attached' })
      assert.equal(await page.locator('.row strong').innerText(), 'Dream Sequence')
      assert.doesNotMatch(page.url(), /map=/)
      await page.goBack()
      await nearest.waitFor()
      await page.goto(base + '?channel=betabyj&area=Tramway&grade=V6')
      const chips = empty.locator('.rescue-grades button')
      await chips.first().waitFor()
      assert.deepEqual(await chips.allTextContents(), ['V5 · 5 climbs', 'V7 · 2 climbs'])
      await choose(chips.last())
      await page.locator('.summary h1').filter({ hasText: '2 of 20 climbs' }).waitFor()
      assert.match(page.url(), /grade=V7&area=Tramway/)
      await page.goto(base + '?channel=betabyj&area=Tramway&grade=V3&rating=0')
      await choose(empty.getByRole('button', { name: 'Any rating 6 climbs' }))
      await page.locator('.summary h1').filter({ hasText: '6 of 20 climbs' }).waitFor()
      assert.match(page.url(), /grade=V3&area=Tramway/)
      assert.doesNotMatch(page.url(), /rating=/)
      await page.close()
    })
  for (const [width, height] of [
    [1366, 768],
    [390, 844],
  ])
    checks.add(
      'full journey at ' + width + 'x' + height,
      async () => {
        const page = await browser.newPage({
          viewport: { width, height },
          hasTouch: width < 500,
          geolocation: { longitude: -118.4, latitude: 37.36 },
          permissions: ['geolocation', 'clipboard-read', 'clipboard-write'],
          acceptDownloads: true,
        })
        await localOnly(page.context())
        await ownClipboard(page.context())
        const errors = []
        // Fixed weather: rain every day and everywhere except the first area requested.
        const wet = { weather_code: 61, precipitation_probability_max: 80, precipitation_sum: 0.2 }
        await page.route(service, weather({ day: (place) => (place ? wet : {}) }))
        // A local document gives the player its own touch target without contacting YouTube.
        await page.route(/youtube/, (route) =>
          route.request().resourceType() !== 'document'
            ? route.abort()
            : route.fulfill({
                contentType: 'text/html',
                body: '<body onclick="this.textContent=1">Player</body>',
              }),
        )
        page.on('pageerror', (e) => errors.push(e.message))
        page.setDefaultTimeout(6000)
        const btn = (name) => page.getByRole('button', { name, exact: true })
        const loc = (s) => page.locator(s)
        const targets = async (selectors) => {
          for (const selector of selectors) {
            // Measure the layout box independently of the dialog's entrance animation.
            const target = loc(selector).first()
            await target.waitFor()
            const [w, h] = await target.evaluate((el) => [el.offsetWidth, el.offsetHeight])
            assert.ok(w >= 44 && h >= 44, selector + ': ' + w + ' × ' + h)
          }
        }
        const tab = (name) => loc('nav a').filter({ hasText: name })
        const expectCount = async (n) => {
          // Longer lists draw more rows on the way down.
          const drawn = Math.min(n, 30)
          // A deferred search can leave the previous results visible, even with the
          // same number of drawn rows. Wait for both counts in the same render.
          await page.waitForFunction(
            ({ drawn, n }) =>
              document.querySelectorAll('.row').length === drawn &&
              parseInt(document.querySelector('.summary h1')?.innerText.replace(',', '') ?? '') === n,
            { drawn, n },
          )
        }
        await page.goto(app.resolvedUrls.local[0])
        await loc('.pin').first().waitFor({ state: 'attached' })
        assert.ok((await loc('.canvas').boundingBox()).height > 200, 'Map must have a visible canvas')
        await expectCount(climbs.length)
        const cameraSettled = () => loc('.canvas:not([data-moving])').waitFor({ timeout: 15000 })
        const preview = loc('.peek')
        if (width === 1366) {
          const tree = loc('.pin').filter({ hasText: 'Joshua Tree' })
          await tree.hover()
          await preview.waitFor()
          assert.match(await preview.innerText(), /Joshua Tree[\s\S]*\d+ climbs/)
          assert.equal(await preview.locator('img').count(), 3)
          await preview.hover()
          await page.keyboard.press('Escape')
          await preview.waitFor({ state: 'detached' })
          await page.mouse.move(10, 10)
          await page.keyboard.press('Tab')
          await tree.focus()
          await preview.waitFor()
          await tree.blur()
          await preview.waitFor({ state: 'detached' })
          await loc('.row').filter({ hasText: 'Swank Stretch' }).hover()
          await loc('.edge-arrow').waitFor()
          await loc('.row').first().hover()
          await loc('.edge-arrow').waitFor({ state: 'detached' })
        } else {
          await targets([
            'article .save',
            '.compare-row',
            '.profile .toggle',
            '.buttons .toggle',
            '.grip',
            '.expand',
            '.zoom button',
            '.map-tools button',
            '.map-menu .toggle',
          ])
          await loc('.pin').filter({ hasText: 'SoCal' }).tap()
          await page.waitForURL(/SoCal/)
          await loc('.pin').filter({ hasText: 'Joshua Tree' }).waitFor()
          assert.equal(await preview.count(), 0)
          await btn('Clear filters').click()
          // Both lists draw 30 rows. Wait for the scope to clear before reading the total.
          await btn('Clear filters').waitFor({ state: 'detached' })
          await expectCount(climbs.length)
        }
        await loc('article .save').first().click()
        await page.reload()
        await page.locator('nav a').last().click()
        await expectCount(1)
        await loc('.row').first().click()
        await loc('dialog iframe').waitFor()
        assert.match(await loc('iframe').first().getAttribute('src'), /youtube-nocookie.com\/embed/)
        const link = page.url()
        await btn('Close video').click()
        await loc('dialog').waitFor({ state: 'detached' })
        await tab('Explore').click()
        await btn('More filters').click()
        await btn('Classic').click()
        await expectCount(climbs.filter((c) => c.rating === 4).length)
        const bar = (grade) =>
          page.getByRole('button', { name: new RegExp('^' + grade + ', \\d+ climb') })
        await loc('.grade-filter .toggle').click()
        if (width < 500) await targets(['.grade-filter .bars button'])
        await bar('V5').click()
        await bar('V3').click()
        assert.equal(await loc('.grade-filter .toggle').innerText(), 'V3–V5')
        await page.keyboard.press('Escape')
        await loc('.grade-filter .popover').waitFor({ state: 'detached' })
        const filtered = filterClimbs(climbs, { ...blank, rating: 4, grade: 'V3-V5' })
        const classics = filtered.length
        await expectCount(classics)
        // The view is in the address: reload keeps it and Back leaves it.
        assert.match(page.url(), /grade=V3-V5&rating=4$/)
        await page.reload()
        await expectCount(classics)
        await loc('.row').first().click()
        await loc('dialog').waitFor()
        const showing = async (c) => {
          await loc('dialog h1').filter({ hasText: c.name }).waitFor()
          assert.ok(page.url().endsWith('#climb/' + c.id))
        }
        if (width < 500) {
          assert.equal(await loc('dialog .reel').count(), 0)
          const session = await page.context().newCDPSession(page)
          const touch = (type, x, y) =>
            session.send('Input.dispatchTouchEvent', { type, touchPoints: y ? [{ x, y }] : [] })
          const swipe = async (selector, dy, dx = 0) => {
            const box = await loc(selector).boundingBox()
            const x = box.x + box.width / 2
            const y = box.y + box.height / 2
            await touch('touchStart', x, y)
            for (let i = 1; i <= 5; i++) await touch('touchMove', x + (dx * i) / 5, y + (dy * i) / 5)
            await touch('touchEnd')
          }
          const progress = (n) =>
            loc('.swipe-bar span')
              .filter({ hasText: n + ' of ' + classics })
              .waitFor()
          await progress(1)
          await targets([
            '.video .close',
            '.swipe-bar button',
            '.place-save .save',
            '.actions .copy',
            '.details a[target=_blank]:not(.author)',
            '.next button',
            '.next .autoplay',
          ])
          await btn('Dismiss swipe hint “Swipe here”').tap()
          assert.match(await loc('.swipe-cue').innerText(), /Close/)
          await loc('dialog iframe.loaded').tap()
          assert.equal(await page.frameLocator('dialog iframe').locator('body').innerText(), '1')
          await swipe('.watch-scroll', -110)
          await page.waitForFunction(() => document.querySelector('.watch-scroll').scrollTop > 0)
          await swipe('.swipe-bar', 20, 120)
          await showing(filtered[0])
          await swipe('.swipe-bar', -180)
          await showing(filtered[1])
          await progress(2)
          assert.match(await loc('.swipe-cue').innerText(), /Previous/)
          await page.waitForFunction(() => document.querySelector('.watch-scroll').scrollTop === 0)
          await page.emulateMedia({ reducedMotion: 'reduce' })
          await loc('dialog textarea').focus()
          await swipe('.swipe-bar', 180)
          await showing(filtered[0])
          await progress(1)
          assert.equal(await loc('.watch').evaluate((el) => el.getAnimations().length), 0)
          await page.waitForFunction(() => document.activeElement.closest('.next'))
          await page.emulateMedia({ reducedMotion: 'no-preference' })
          await swipe('.swipe-bar', 190)
          await loc('dialog').waitFor({ state: 'detached' })
          await page.waitForURL(/rating=4$/)
          await loc('.row').first().click()
          await progress(1)
          assert.equal(await btn('Dismiss swipe hint “Swipe here”').count(), 0)
          await session.detach()
        } else {
          const strip = loc('dialog .filmstrip')
          const current = async (n) => {
            await showing(filtered[n])
            assert.equal(
              await strip.locator('a b').first().innerText(),
              filtered[(n + 1) % classics].name,
            )
            assert.equal(await strip.locator('a[tabindex="0"]').count(), 1)
            assert.equal(
              await strip.locator('.strip-heading span').innerText(),
              n + 1 + ' of ' + classics,
            )
          }
          await strip.waitFor()
          await current(0)
          const cards = strip.locator('a')
          await cards.first().focus()
          await page.keyboard.press('ArrowRight')
          await current(0)
          assert.ok(await cards.nth(1).evaluate((el) => el === document.activeElement))
          await page.keyboard.press('ArrowLeft')
          await current(0)
          await page.keyboard.press('Enter')
          await current(1)
          assert.ok(
            (await loc('dialog iframe').getAttribute('src')).includes('/embed/' + filtered[1].videoId),
          )
          await page.keyboard.press('k')
          await current(0)
          await page.keyboard.press('j')
          await current(1)
          await btn('Previous').click()
          await current(0)
          await loc('dialog textarea').focus()
          await page.keyboard.press('j')
          await showing(filtered[0])
          await page.keyboard.press('Backspace')
        }
        await btn('Copy link').click()
        const copied = await page.evaluate(() => navigator.clipboard.readText())
        assert.match(copied, /\/\?channel=betabyj#climb\/[\w-]{11}$/)
        await page.goBack()
        await loc('dialog').waitFor({ state: 'detached' })
        await expectCount(classics)
        await tab('Areas').click()
        await page.goBack()
        await expectCount(classics)
        await btn('Clear filters').click()
        await loc('.sort .toggle').click()
        await btn('Hardest').click()
        const hardest = [...climbs].sort((a, b) => sorts.Hardest(a, b) || a.rank - b.rank)[0]
        assert.equal(await loc('.info strong').first().innerText(), hardest.name)
        await loc('.sort .toggle').click()
        await btn('Nearest').click()
        await loc('.place')
          .filter({ hasText: / mi$|ft$/ })
          .first()
          .waitFor()
        assert.match(await loc('.place').first().innerText(), /^Bishop/)
        await loc('.here').waitFor({ state: 'attached' })
        await loc('.sort .toggle').click()
        await btn('Featured').click()
        await page.getByRole('searchbox').fill('huntsmen grafiti')
        await btn('huntsman graffiti').click()
        await expectCount(1)
        await btn('Clear search').click()
        if (width < 500) await btn('Show map').click()
        await btn('More filters').click()
        await btn('Route').click()
        await expectCount(climbs.filter((c) => c.type === 'Route').length)
        // Routes have no V grades to plot, and their grades can't make a range.
        await loc('.grade-filter .toggle').click()
        await loc('.grade-hint')
          .filter({ hasText: /^Choose one grade\.$/ })
          .waitFor()
        assert.equal(await page.getByRole('group', { name: 'Boulder grades' }).count(), 0)
        await loc('.grade-filter .toggle').click()
        await btn('Clear filters').click()
        await page.getByRole('searchbox').fill('albarracin')
        await expectCount(climbs.filter((c) => c.area === 'Albarracín').length)
        if (width < 500) {
          const results = await loc('.results').boundingBox()
          const footer = await btn('Show map').boundingBox()
          assert.ok(results.y + results.height <= footer.y)
          await btn('Show map').click()
        }
        await cameraSettled()
        const locs = await loc('.pin').evaluateAll((nodes) =>
          nodes.map((n) => n.getBoundingClientRect().x),
        )
        assert.ok(
          locs.some((x) => x > 0 && x < width),
          'Map did not frame search matches',
        )
        await btn('Clear search').click()
        await tab('Compare').click()
        await expectCount(climbs.filter(otherBeta).length)
        assert.equal(await loc('.split').first().locator('img').count(), 2)
        await loc('.row').first().click()
        await loc('dialog iframe').nth(1).waitFor()
        assert.match(page.url(), /#compare\//)
        if (width < 500)
          // YouTube's script is blocked here. The check with two clocks measures the shared controls.
          await targets(['.copy-pair', '.dismiss', '.retry', '.pair-nav button'])
        assert.match(await loc('.credit').nth(1).innerText(), /from Mountain Project/)
        const firstPair = page.url()
        await btn('Next pair').click()
        assert.notEqual(page.url(), firstPair)
        await btn('Previous').click()
        assert.equal(page.url(), firstPair)
        assert.ok(await loc('.comparison').evaluate((el) => el.scrollWidth === el.clientWidth))
        await btn('Climb details').click()
        await loc('dialog .player').waitFor()
        await loc('.compare-link').click()
        await loc('dialog iframe').nth(1).waitFor()
        await btn('Close comparison').click()
        await btn('Close video').click()
        await loc('dialog').waitFor({ state: 'detached' })
        await page.goto(firstPair + '/2.5/4')
        await loc('dialog iframe').nth(1).waitFor()
        assert.equal(await loc('.alignment small').first().textContent(), '0:02.5')
        assert.match(await loc('dialog iframe').nth(1).getAttribute('src'), /start=4/)
        await btn('Close comparison').click()
        await tab('Explore').click()
        await btn('Zoom in').click()
        await page.waitForTimeout(500)
        await btn('Search this area').click()
        assert.ok((await loc('.row').count()) < climbs.length)
        await btn('Clear filters').click()
        await tab('Areas').click()
        await loc('.weekend').filter({ hasText: '80%' }).first().waitFor()
        const bets = page.getByRole('region', { name: /^Best bets (this|next) weekend/ })
        const why = bets.getByText('Why these?')
        await why.click()
        const reason = bets.getByText(/the best mix of good season, dry weather/)
        await reason.waitFor()
        assert.doesNotMatch(await bets.innerText(), /points/)
        await why.press('Enter')
        assert.ok(await reason.isHidden())
        const top = bets.getByRole('link').first()
        const pick = await top.locator('strong').innerText()
        await top.click()
        await loc('.guide-toggle strong').filter({ hasText: pick }).waitFor()
        assert.equal(new URL(page.url()).searchParams.get('area'), pick)
        await page.goBack()
        await bets.waitFor()
        await loc('.sort .toggle').click()
        await btn('Driest weekend').click()
        assert.doesNotMatch(await loc('.area').first().innerText(), /%/)
        if (width > 500) {
          await loc('.area').filter({ hasText: 'Joshua Tree' }).hover()
          assert.equal(await loc('.highlight .pin-label').innerText(), 'Joshua Tree')
        }
        await loc('.area').filter({ hasText: 'Joshua Tree' }).click()
        await loc('.week').waitFor({ state: 'attached' })
        assert.equal(await loc('.week li').count(), 7)
        const trees = climbs.filter((c) => c.area === 'Joshua Tree')
        await expectCount(trees.length)
        const guide = loc('.guide-toggle')
        assert.equal(await guide.getAttribute('aria-expanded'), 'false')
        assert.ok(await loc('.week').isHidden())
        if (width > 780) {
          const row = await loc('article').first().boundingBox()
          assert.ok(row.y + row.height <= height)
        }
        await openGuide(page)
        await loc('.week').waitFor()
        assert.equal(await loc('.season-strip > span').count(), 12)
        assert.equal(await loc('.season-strip [aria-current]').count(), 1)
        assert.match(await loc('.manager').innerText(), /Joshua Tree National Park/)
        await guide.click()
        assert.ok(await loc('.week').isHidden())
        // The Grade filter counts what the open area has.
        const areaBar = (grade) =>
          loc('.grade-filter .popover').getByRole('button', {
            name: new RegExp('^' + grade + '(,| \\d)'),
          })
        const grades = loc('.grade-filter .toggle').first()
        const expectGrade = async (grade) => {
          const filtered = trees.filter((c) => matchesGrade(c, grade))
          await expectCount(filtered.length)
          assert.equal(new URL(page.url()).searchParams.get('grade'), grade)
          assert.deepEqual(
            await loc('article[data-id]').evaluateAll((rows) =>
              rows.map((row) => row.dataset.id).sort(),
            ),
            filtered.map((c) => c.id).sort(),
          )
        }
        await grades.click()
        await areaBar('V3').click()
        await expectGrade('V3')
        await areaBar('V5').press('Enter')
        await expectGrade('V3-V5')
        assert.equal(await areaBar('V4').getAttribute('aria-pressed'), 'true')
        await areaBar('V3').click()
        await areaBar('V3').click()
        await expectCount(trees.length)
        await page.keyboard.press('Escape')
        // Inside one area, rows name the boulder and can follow a walk between them.
        await loc('.sort .toggle').click()
        await btn('Walking order').click()
        assert.match(page.url(), /sort=Walking\+order/)
        const boulders = await loc('.place').allTextContents()
        assert.ok(boulders.every((name) => trees.some((c) => name.startsWith(c.crag))))
        assert.equal(boulders.filter((b, i) => b !== boulders[i - 1]).length, new Set(boulders).size)
        await loc('.sort .toggle').click()
        await btn('Featured').click()
        await btn('Clear filters').click()
        await btn('Expand map').click()
        await cameraSettled()
        await btn('Map options').click({ timeout: 30000 })
        await btn('3D terrain').click({ timeout: 30000 })
        await btn('Map options').click()
        assert.equal(await btn('3D terrain').getAttribute('aria-pressed'), 'true')
        await btn('Map options').click()
        // Let software-rendered 3D finish tilting before starting the next camera move.
        await cameraSettled()
        // A software-rendered frame can also delay the click acknowledgement past the 6s default.
        await btn('Rotate right').click({ timeout: 30000 })
        await cameraSettled()
        await btn('Map options').click({ timeout: 30000 })
        await btn('3D terrain').click({ timeout: 30000 })
        await btn('Map options').click()
        assert.equal(await btn('3D terrain').getAttribute('aria-pressed'), 'false')
        await btn('Satellite').click()
        await btn('Map options').click()
        await btn('Terrain').click()
        await btn('Show list').click()
        await loc('.region-btn').click()
        await btn('Europe').click()
        await cameraSettled()
        const sintra = loc('.pin').filter({ hasText: 'Sintra' })
        if (width === 1366) {
          await sintra.hover()
          await preview.getByText('Play').click()
        } else await sintra.click()
        await loc('dialog').waitFor()
        await btn('Next climb').click()
        const lastSeen = await loc('dialog h1').innerText()
        await btn('Close video').click()
        // The list returns to the climb that was on screen.
        await page.waitForFunction(
          (name) => document.activeElement?.querySelector('strong')?.textContent === name,
          lastSeen,
        )
        await page.goto(link)
        await loc('dialog').waitFor()
        assert.equal(await loc('dialog h1').innerText(), 'Huntsman Graffiti')
        assert.match(await page.title(), /^Huntsman Graffiti V5 · Moe's Valley, UT · Beta by J/)
        await loc('.neighbors a').first().click()
        assert.notEqual(await loc('dialog h1').innerText(), 'Huntsman Graffiti')
        await page.goto(link)
        await btn('Close video').click()
        await loc('dialog').waitFor({ state: 'detached' })
        // Save from the viewer and from a row, then take one off and undo it.
        await page.evaluate(() => localStorage.clear())
        await page.goto(app.resolvedUrls.local[0] + '#climb/' + climbs[0].id)
        const viewerSave = loc('dialog .place-save .save')
        await viewerSave.click()
        assert.equal(await viewerSave.getAttribute('aria-pressed'), 'true')
        await btn('Close video').click()
        await loc('article[data-id="' + climbs[1].id + '"] .save').click()
        await tab('Saved').click()
        await expectCount(2)
        assert.equal(await loc('.summary h1').innerText(), '2 saved climbs')
        await btn('Save ' + climbs[1].name).click()
        await expectCount(1)
        await btn('Undo').click()
        await expectCount(2)
        if (width < 500) await targets(['.list-tools button'])
        // Areas count what is saved there.
        const plan = climbs.filter((c) => c.area === 'Bear Ridge')[0]
        await page.evaluate(
          (id) => localStorage.setItem('rockfolio:@BetaByJ', JSON.stringify([id])),
          plan.id,
        )
        await page.goto(app.resolvedUrls.local[0] + '?page=areas')
        await loc('.sort .toggle').click()
        await btn('Most saved').click()
        assert.match(await loc('.area').first().innerText(), /^Bear Ridge[^]*1 saved/)
        assert.equal(await loc('.saved-tag').count(), 1)
        await page.evaluate(() => localStorage.clear())
        // A shared list opens apart from the visitor's own saves.
        const ids = climbs.slice(0, 3).map((c) => c.id)
        await page.goto(app.resolvedUrls.local[0] + '?list=' + ids.join('.'))
        assert.equal(await loc('.summary h1').innerText(), '3 shared climbs')
        const pending = page.waitForEvent('download')
        await btn('GPX').click()
        assert.equal((await pending).suggestedFilename(), 'rockfolio-betabyj.gpx')
        await btn('Save all 3').click()
        await btn('My saved climbs').click()
        const kept = await loc('.row').count()
        assert.ok(kept >= 3)
        await btn(new RegExp('^Share ' + kept + ' climbs')).click()
        await loc('.toast')
          .filter({ hasText: kept + ' climbs copied' })
          .waitFor()
        await page.goto(await page.evaluate(() => navigator.clipboard.readText()))
        await expectCount(kept)
        await page.goBack()
        // The link for another device brings notes as well.
        await loc('article[data-id="' + climbs[0].id + '"] .row').click()
        const written = 'Two pads & a spotter'
        await page.getByRole('textbox', { name: 'Your note' }).fill(written)
        // Moving the cursor must not move to another climb.
        await page.keyboard.press('ArrowLeft')
        assert.equal(await loc('dialog h1').innerText(), climbs[0].name)
        await btn('Close video').click()
        assert.equal(await loc('.noted').innerText(), written)
        // Including a note is a choice for this download only.
        for (const format of ['GPX', 'Spreadsheet']) {
          for (const withNotes of [true, false]) {
            await btn('Manage').click()
            await page.locator('.moves summary', { hasText: 'Export' }).click()
            const [file] = await Promise.all([
              page.waitForEvent('download'),
              btn(format + (withNotes ? ' with my notes' : '')).click(),
            ])
            const data = readFileSync(await file.path(), 'utf8')
            assert.equal(data.includes(written.replace('&', '&amp;')), withNotes)
            assert.equal(file.suggestedFilename().includes('with-notes'), withNotes)
          }
        }
        await page.getByRole('searchbox').fill('spotter')
        await expectCount(1)
        await btn('Clear search').click()
        await expectCount(kept)
        await btn('Manage').click()
        await btn(/^My other device/).click()
        await loc('.toast').filter({ hasText: 'Link copied' }).waitFor()
        const own = await page.evaluate(() => navigator.clipboard.readText())
        await page.evaluate(() => localStorage.clear())
        await page.goto(own)
        await page.reload()
        await btn('Import all ' + kept + ' · 1 note').click()
        await loc('.toast')
          .filter({ hasText: kept + ' saved, 1 note' })
          .waitFor()
        await btn('My saved climbs').click()
        await expectCount(kept)
        assert.equal(await loc('.noted').innerText(), written)
        while (await loc('article .save').count()) await loc('article .save').first().click()
        await tab('Explore').click()
        await loc('article .save').first().click()
        await loc('.profile .toggle').click()
        await loc('.channels a').filter({ hasText: 'Jared Sartini' }).click()
        await loc('.pin').first().waitFor({ state: 'attached' })
        const jared = portfolios.jaredsartini
        assert.ok(page.url().includes('channel=jaredsartini'))
        assert.equal(
          await loc('.summary h1').innerText(),
          jared.length.toLocaleString('en-US') + ' climbs',
        )
        await loc('nav a').last().click()
        await expectCount(0)
        await tab('Explore').click()
        await btn('More filters').click()
        await btn('Classic').click()
        await expectCount(jared.filter((c) => c.rating === 4).length)
        await btn('Clear filters').click()
        await btn('More filters').click()
        await btn('Unrated').click()
        assert.equal(
          await loc('.summary h1').innerText(),
          jared.filter((c) => c.rating === null).length.toLocaleString('en-US') + ' climbs',
        )
        await btn('Clear filters').click()
        await page.getByRole('searchbox').fill('yabba dabba')
        await expectCount(1)
        await loc('.row').first().click()
        await loc('dialog').waitFor()
        assert.match(page.url(), /~2$/)
        assert.match(await loc('dialog iframe').getAttribute('src'), /embed\/-bNnJk1kmhg\?/)
        await page.reload()
        await loc('dialog').waitFor()
        assert.equal(await loc('dialog h1').innerText(), "Yabba Dabba Don't")
        await btn('Close video').click()
        await loc('dialog').waitFor({ state: 'detached' })
        await page.waitForURL((url) => !url.hash)
        // A climb inside a longer video starts at its own moment and leads to the others.
        await page.getByRole('searchbox').fill('power windows')
        await loc('.row').filter({ hasText: 'Power Windows' }).click()
        assert.match(await loc('dialog iframe').getAttribute('src'), /embed\/tqgVdnYOeO4\?.*&start=113$/)
        await loc('.chapters a').filter({ hasText: 'Propane' }).click()
        await loc('dialog h1').filter({ hasText: 'Propane' }).waitFor()
        assert.match(await loc('dialog iframe').getAttribute('src'), /&start=170$/)
        await btn('Close video').click()
        // An area leads to what is saved there, planned from its parking.
        // These four start from parking and cross Buttermilk Country or the Happy Boulders.
        const bishop = jared.filter((c) => c.area === 'Bishop' && c.precise).slice(1, 5)
        await page.evaluate(
          (ids) => localStorage.setItem('rockfolio:@jaredsartini', JSON.stringify(ids)),
          bishop.map((c) => c.id),
        )
        await page.goto(app.resolvedUrls.local[0] + '?channel=jaredsartini&area=Bishop')
        await guide.waitFor()
        await loc('.sort .toggle').click()
        await page.getByRole('link', { name: 'Saved · Walking order (4)' }).click()
        await expectCount(4)
        assert.equal(await loc('.summary h1').innerText(), '4 saved climbs')
        await openGuide(page)
        assert.match(
          await loc('.walk-note').first().innerText(),
          /^From .*arking.* on foot .* with the way back to the car$/s,
        )
        assert.match(await loc('.row .place').first().innerText(), /from parking$/)
        assert.ok(
          /^(Buttermilk Country\s*6,\d+\sft, usually 7° cooler|Happy Boulders)$/.test(
            await loc('.stretch').first().innerText(),
          ),
        )
        await loc('.way path').first().waitFor({ state: 'attached' })
        await page.reload()
        await expectCount(4)
        assert.equal(await loc('.sort .toggle').innerText(), 'Walking order')
        await page.goBack()
        // Back finishes once the page has turned.
        await expectCount(portfolios.jaredsartini.filter((c) => c.area === 'Bishop').length)
        await btn('Clear filters').click()
        await page.getByRole('searchbox').fill('yabba dabba')
        await loc('.row').filter({ hasText: 'Yabba Dabba' }).click()
        await loc('.other-beta').click()
        await loc('dialog').waitFor()
        assert.ok(page.url().includes('channel=betabyj'))
        await btn('Close video').click()
        await loc('nav a').last().click()
        await expectCount(1)
        // A channel without ratings has no filter for them, and a climb can have several partners.
        const gems = portfolios.boulderinggems
        await page.goto(app.resolvedUrls.local[0] + '?channel=boulderinggems')
        await expectCount(gems.length)
        await btn('More filters').click()
        assert.equal(await page.getByRole('group', { name: 'Rating' }).count(), 0)
        await btn('Route').click()
        await page.getByRole('searchbox').fill('7b')
        const french = gems.filter(
          (c) => c.type === 'Route' && ['5.12a/b', '5.12b', '5.12b/c'].includes(c.grade),
        )
        await expectCount(french.length)
        await loc('.row').filter({ hasText: 'White Mamba' }).waitFor()
        await btn('Clear filters').click()
        await expectCount(gems.length)
        await loc('.sort .toggle').click()
        assert.equal(await btn('Highest rated').count(), 0)
        await page.keyboard.press('Escape')
        await page.getByRole('searchbox').fill('crack o pop')
        const crack = loc('.row').filter({ hasText: 'Crack O Pop' }).first()
        await crack.locator('.grade svg').waitFor()
        assert.match(await crack.ariaSnapshot(), /Grade from /)
        assert.ok(await crack.locator('.grade-credit').innerText())
        await crack.click()
        // The photo grows into the player first.
        await loc('dialog .other-beta').first().waitFor()
        const partners = await loc('.other-beta').count()
        assert.ok(partners >= 2)
        assert.match(await loc('.discipline').innerText(), /Grade from /)
        await btn('Compare videos').click()
        await loc('.partners button').nth(1).click()
        const named = await loc('.partners [aria-pressed=true]').innerText()
        assert.equal(await loc('.angle .credit a').nth(1).innerText(), named)
        const guest = channels.find((c) => c.name === named).key
        assert.ok(page.url().endsWith('/' + guest))
        await page.reload()
        assert.equal(await loc('.partners [aria-pressed=true]').innerText(), named)
        // European grades show the V grade beside them, and the filter knows both.
        await page.goto(
          app.resolvedUrls.local[0] + '?channel=adistefano91&area=Fontainebleau&q=duroxmanie',
        )
        await expectCount(1)
        assert.equal((await loc('.row .grade').innerText()).replace(/\s+/g, ' '), '6c V5')
        await page.goto(app.resolvedUrls.local[0] + '?channel=adistefano91&area=Fontainebleau&grade=V5')
        await loc('.row').filter({ hasText: 'Duroxmanie' }).waitFor()
        await grades.click()
        assert.equal(await areaBar('V5').getAttribute('aria-pressed'), 'true')
        await page.goto(app.resolvedUrls.local[0] + '?channel=boulderinggems&area=Joshua+Tree')
        await grades.click()
        await areaBar('5.11a').click()
        const routes = portfolios.boulderinggems.filter(
          (c) => c.area === 'Joshua Tree' && matchesGrade(c, '5.11a'),
        )
        await expectCount(routes.length)
        assert.match(await loc('.grade-filter .popover').innerText(), /OpenBeta/)
        // Jump outside the current list, then follow another channel's version of the same climb.
        await page.goto(app.resolvedUrls.local[0] + '?channel=betabyj')
        const jump = page.getByRole('combobox', { name: 'Search all channels' })
        const trigger =
          width < 500
            ? btn('All channels')
            : page.getByRole('button', { name: /^All channels .*Quick jump/ })
        if (width < 500) await page.getByRole('searchbox').tap()
        await trigger.focus()
        await page.keyboard.press('Control+k')
        await jump.press('Tab')
        await page.keyboard.press('Escape')
        await jump.waitFor({ state: 'detached' })
        assert.equal(await trigger.evaluate((el) => el === document.activeElement), true)
        await trigger.click()
        await jump.fill('Blair Valley')
        await page
          .getByRole('group', { name: 'Areas', exact: true })
          .getByRole('option', { name: /Beta by J/ })
          .click()
        await btn('Blair Valley, leave this place').waitFor()
        if (width < 500) await page.getByRole('searchbox').tap()
        else if (!process.env.SAFARI_FOCUS)
          assert.equal(await trigger.evaluate((el) => el === document.activeElement), true)
        await trigger.click()
        await jump.fill('mf doom')
        await jump.press('Enter')
        await loc('dialog h1').filter({ hasText: 'MF Doom Memorial Problem' }).waitFor()
        assert.ok(await btn('Next climb').isEnabled())
        // Global shortcuts wait for the video to close.
        await page.keyboard.press('Control+k')
        assert.equal(await jump.count(), 0)
        await page.keyboard.press('Escape')
        await loc('dialog').waitFor({ state: 'detached' })
        await page.keyboard.press('Control+k')
        await jump.fill('Joystick')
        await jump.press('Enter')
        await loc('dialog h1').filter({ hasText: 'Joystick' }).waitFor()
        assert.ok(await btn('Next climb').isDisabled())
        assert.ok(await btn('Previous').isDisabled())
        assert.equal(await loc('.filmstrip').count(), 0)
        await page.goBack()
        await loc('dialog').waitFor({ state: 'detached' })
        await btn('Blair Valley, leave this place').waitFor()
        await expectCount(3)
        await page.keyboard.press('Meta+k')
        await jump.fill('mf doom')
        await jump.press('ArrowDown')
        const selected = page.getByRole('option', { selected: true })
        assert.match(await selected.innerText(), /Jared Sartini/)
        await jump.press('Enter')
        await page.waitForURL('**/?channel=jaredsartini&q=mf+doom#climb/lgvsPtTIifw')
        await loc('dialog h1').filter({ hasText: 'MF Doom Memorial Problem' }).waitFor()
        await page.goto(app.resolvedUrls.local[0] + '?channel=betabyj&grade=V3')
        if (width < 500) await page.getByRole('searchbox').tap()
        await trigger.click()
        if (width < 500) await targets(['.jump-field button'])
        await jump.fill('Fontainebleau')
        assert.match(await selected.innerText(), /Alex Di Stefano[\s\S]*25 climbs/)
        await jump.press('Enter')
        await page.waitForURL('**/?channel=adistefano91&area=Fontainebleau')
        await expectCount(25)
        assert.deepEqual(errors, [])
        console.log(width + 'px passed')
        await page.close()
      },
      { long: true },
    )
  checkAcross(checks, () => browser, app.resolvedUrls.local[0])
  checks.add('checkSavedLayout', () => checkSavedLayout(browser, app.resolvedUrls.local[0]))
  checks.add('checkScreenReader', () => checkScreenReader(browser, app.resolvedUrls.local[0]))
  checks.add('checkAngles', () => checkAngles(browser, app.resolvedUrls.local[0]))
  checks.add('checkScout', () => checkScout(browser, app.resolvedUrls.local[0]))
  checks.add('checkDeparture', () => checkDeparture(browser, app.resolvedUrls.local[0]))
  checks.add('checkMeetings', () => checkMeetings(browser, app.resolvedUrls.local[0]))
  await checks.run()
} finally {
  await browser?.close()
  await app.close()
}
