import { checkAngles } from './angles.mjs'
import { checkDeparture } from './departure.mjs'
import { checkCorrections } from './corrections.mjs'
import { checkRecognition } from './recognition.mjs'
import { checkScout } from './scout.mjs'
import { checkMeetings } from './meeting.mjs'
import { checkCompromise } from './compromise.mjs'
import { groupSessions } from './groupSessions.mjs'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import sharp from 'sharp'
import { chromium } from 'playwright'
import { createServer } from 'vite'
import { areas, channels, climbs as catalog, portfolios, otherBeta } from '../src/catalog.ts'
import { blank, filterClimbs, matchesGrade, sorts } from '../src/view.ts'
import { seenKey, whatsNew } from '../src/whatsNew.ts'
import { planWalk } from '../src/geo.ts'
import { localOnly } from './local.mjs'
import { checkNextMove } from './nextMove.mjs'
import { checkVisits } from './visits.mjs'
import { checkMyCrag } from './myCrag.mjs'
import { checkExplore } from './explore.mjs'
import { checkWarmup } from './warmup.mjs'
import { checkPlanning } from './planning.mjs'
import { checkQuickSession } from './quickSession.mjs'
import { checkSavedLayout } from './savedLayout.mjs'
import { checkStories } from './story.mjs'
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
        await sheet.getByText('2 of ' + whatsNew.length, { exact: true }).waitFor({ state: 'attached' })
        await sheet.getByRole('button', { name: 'Previous feature' }).click()
        await sheet.getByText('1 of ' + whatsNew.length, { exact: true }).waitFor({ state: 'attached' })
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
      await btn('Start session').click()
      await btn('Minimize session').click()
      const prior = page.url()
      await menu.click()
      await updates.click()
      await sheet.getByText('Finish your session to take the tour.').waitFor()
      assert.ok(await btn('Show me Map tour').isDisabled())
      assert.equal(page.url(), prior)

      await page.context().setOffline(true)
      await btn('Show me Crux bookmarks').click()
      await btn('Add timed cue').waitFor()
      await tip.filter({ hasText: 'Save a timed cue now. Replay it when you reconnect.' }).waitFor()
      await page.context().setOffline(false)
      await btn('Mark crux').waitFor()
      await tip.filter({ hasText: 'tap its time to loop it' }).waitFor()
      await page.close()
    })
  checks.add('typical monthly weather without forecast', async () => {
    const page = await browser.newPage({ reducedMotion: 'reduce' })
    await localOnly(page.context())
    await page.clock.setFixedTime(new Date('2026-12-16T12:00:00Z'))
    await page.route(service, (route) => route.abort())
    await page.goto(app.resolvedUrls.local[0] + '?channel=jaredsartini&page=areas')
    const bets = page.getByRole('region', { name: /^Best bets (this|next) weekend/ })
    await bets.getByRole('status').filter({ hasText: 'Using typical monthly weather' }).waitFor()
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
  // A group can carry the same walking order into a session or another browser.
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
      await page.getByRole('button', { name: 'Plan', exact: true }).click()
      const launch = page.getByRole('button', { name: 'Plan for a group' })
      assert.ok(
        await launch.evaluate((b) => b.parentElement.scrollWidth === b.parentElement.clientWidth),
      )
      await launch.click()
      await page.getByLabel('Climber 1 name').fill('Maya')
      await page.getByLabel('Climber 2 name').fill('Lou')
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
        assert.deepEqual(await stop.locator('h3').allTextContents(), ['Maya V1–V3', 'Lou V4–V6'])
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
      await page.getByRole('button', { name: 'Save all to do' }).click()
      await page.getByRole('button', { name: 'Share plan' }).click()
      const url = await page.evaluate(() => window.copied)
      const params = new URL(url).searchParams
      assert.deepEqual([...params.keys()], ['channel', 'circuit', 'area'])
      assert.equal(params.get('channel'), 'jaredsartini')
      assert.equal(params.get('area'), 'Joshua Tree')
      assert.equal(params.get('circuit'), 'V1~V3,V4~V6')
      const ids = await page
        .locator('.stop-option')
        .evaluateAll((nodes) => nodes.map((n) => n.dataset.climb))
      await page.getByRole('button', { name: 'Start session' }).click()
      await page.getByRole('dialog', { name: 'Climbing session' }).waitFor()
      const active = await page.evaluate(
        () => JSON.parse(localStorage.getItem('rockfolio:@jaredsartini:sessions')).active,
      )
      assert.deepEqual(active.ids, ids)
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
  checks.add('checkQuickSession', () => checkQuickSession(browser, app.resolvedUrls.local[0]))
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
    const fallbacks = await dialog.locator('.dry-alternative').allInnerTexts()
    assert.equal(fallbacks.length, 2)
    assert.equal(await dialog.locator('.short-forecast.leading').count(), 0)
    for (const pick of fallbacks) {
      assert.doesNotMatch(pick, /Red Rock/)
      assert.match(pick, /Check again Friday evening/)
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
      const dry = card.locator('.dry-alternative')
      await dry.waitFor()
      assert.match(await card.innerText(), /Last rain or snow Tuesday/)
      assert.match(await dry.innerText(), /Joshua Tree.*Dry forecast Dec 19–20/)
      assert.match(await dry.innerText(), /V3–V6/)
      await dry.click()
      await page.getByRole('region', { name: 'Joshua Tree guide' }).waitFor()
      assert.equal(new URL(page.url()).searchParams.get('grade'), 'V3-V6')
      await page.goto(base.replace('page=areas', 'area=Red+Rock'))
      if (width === 390) await page.locator('.guide-toggle').tap()
      await page.locator('.guide-plan > summary').click()
      await page.locator('.guide-plan .dry-alternative').waitFor()
      await page.goto(base + '&shortlist=red-rock.joshua-tree')
      const dialog = page.locator('.short-compare')
      await dialog.locator('.dry-alternative').waitFor()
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
  // Weekend comparisons travel as area names and filters. Marks and votes stay here.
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
        /Joshua Tree is the best bet .*1 of your to-dos/,
      )
      assert.match(await dialog.innerText(), /Dec 19–20/)
      for (const [i, [count, season]] of values.entries()) {
        const col = columns.nth(i)
        assert.equal(await col.locator('.short-climbs strong').innerText(), count)
        assert.ok((await col.locator('.short-season').innerText()).includes(season))
        assert.deepEqual(await col.locator('.short-day strong').allTextContents(), ['55°', '55°'])
        assert.equal(await col.locator('.short-todo > div').innerText(), i === 0 ? '1 to do' : '0 to do')
      }
      await columns.first().locator('.short-name button').click()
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
        await friend.locator('.short-todo > div').allTextContents(),
        names.map(() => '0 to do'),
      )
      assert.equal(await friend.locator('.short-name [aria-pressed=true]').count(), 0)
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
      const vote = button('I’m in for Joshua Tree')
      await vote.click()
      assert.equal(await vote.getAttribute('aria-pressed'), 'true')
      await vote.locator('.lucide-hand').waitFor()
      await friend.getByRole('link', { name: 'Open Joshua Tree guide' }).click()
      await friend.getByRole('region', { name: 'Joshua Tree guide' }).waitFor()
      assert.equal(new URL(friend.url()).searchParams.get('grade'), 'V3-V6')
      await button('Before you leave').click()
      await friend.locator('dialog.departure').waitFor()
      await button('Close departure check').click()
      await button('Back to comparison').click()
      await vote.waitFor()
      assert.equal(await vote.getAttribute('aria-pressed'), 'true')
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
      await page.getByRole('button', { name: 'Shortlist Bishop' }).click()
      await page.getByRole('button', { name: 'Compare areas · 3 areas' }).waitFor()
      if (width === 390) {
        await page.goto(base + '?channel=betabyj&page=areas')
        await page.getByRole('button', { name: 'Shortlist Squamish' }).tap()
        await page.locator('.area', { hasText: 'Tramway' }).first().tap()
        await page.getByRole('button', { name: 'Compare areas · 4 areas' }).waitFor()
        await page.getByRole('button', { name: 'Start session' }).tap()
        await page.getByRole('button', { name: 'Minimize session' }).tap()
        await page.locator('.session-pill').waitFor()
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
        await page.getByRole('button', { name: 'Plan', exact: true }).tap()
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
    for (const session of [false, true]) {
      await page.goto(app.resolvedUrls.local[0] + '?area=Tramway')
      await page.locator('.grip').tap()
      if (session) {
        await btn('Start session').tap()
        await btn('Minimize session').tap()
        await page.locator('.session-pill').waitFor()
      }
      const save = page.locator('article', { hasText: 'White Flight' }).locator('.save')
      if (!session) await save.tap()
      await tab('Saved')
      await save.tap()
      await toast.waitFor()
      await tab('Explore')
      await clear()
      await btn('Map options').tap()
      if (!session) {
        await btn('Tour').waitFor()
        await btn('Map options').tap()
        await btn('Undo').tap()
      } else {
        assert.equal(await btn('Tour').count(), 0)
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
      await press('s')
      assert.equal(await sheet.count(), 0)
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
  // Before losing signal, check a whole area, a session and a multi-area to-do list.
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
      async function check(place, scope = 'main') {
        const checks = page.locator(scope + ' .departure-button')
        if (scope === 'dialog.session' || !page.url().includes('page=saved')) {
          await checks.click()
          await page.getByRole('button', { name: 'Download details' }).click()
        } else await page.locator(scope).getByRole('button', { name: 'Get ready offline' }).click()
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
      await page.getByRole('button', { name: 'Start session' }).click()
      await page.getByRole('dialog', { name: 'Climbing session' }).waitFor()
      await check('Joshua Tree', 'dialog.session')
      await page.getByRole('button', { name: 'Minimize session' }).click()
      await page.evaluate(
        (ids) => localStorage.setItem('rockfolio:@BetaByJ', JSON.stringify(ids)),
        ['Joshua Tree', 'Bishop'].map((area) => catalog.find((c) => c.area === area).id),
      )
      await page.goto(base + '?page=saved&show=todo')
      await check('2 areas · 2 climbs')
      await page.goto(base + '?page=saved&show=todo&area=Bishop')
      await check('Bishop · 1 climb')
      assert.deepEqual(errors, [])
      await page.close()
    })
  // A day at the crag survives a dropped tab, independently of the saved list.
  for (const [width, height] of [
    [1366, 900],
    [390, 844],
  ])
    checks.add('a day at the crag survives a dropped tab at ' + width + 'x' + height, async () => {
      const page = await browser.newPage({
        viewport: { width, height },
        hasTouch: width < 500,
        reducedMotion: 'reduce',
      })
      await localOnly(page.context())
      await page.route(service, weather())
      const caught = []
      page.on('pageerror', (e) => caught.push(e.message))
      const btn = (name) => page.getByRole('button', { name, exact: true })
      const start = new Date('2026-12-16T12:00:00Z')
      await page.clock.setFixedTime(start)
      await page.goto(app.resolvedUrls.local[0] + '?channel=betabyj&area=Tramway')
      await btn('Start session').click()
      await btn('Minimize session').click()
      await btn('Resume Tramway · 1/20').click()
      await btn('End session').click()
      await btn('Start session').waitFor()
      await page.getByRole('link', { name: /^Saved/ }).click()
      await page.locator('.empty').waitFor()
      await page.reload()
      await page.locator('.empty').waitFor()
      assert.equal(await page.locator('.session-history, .session-summary, .logbook-start').count(), 0)

      await page.goto(app.resolvedUrls.local[0] + '?channel=betabyj&area=Joshua+Tree')
      await btn('Start session').click()
      const session = page.getByRole('dialog', { name: 'Climbing session' })
      const climb = await session.locator('h2').innerText()
      const next = await session.locator('.session-list strong').nth(1).innerText()
      const closeVideo = async () => {
        await btn('Close video').click()
        await page.waitForURL((url) => !url.hash)
      }
      await btn('Attempt').click()
      await btn('Play beta').click()
      const position = page.locator(
        width === 390 ? '.swipe-bar > span:first-child' : '.strip-heading span',
      )
      await btn('Next on walk').waitFor()
      assert.equal(await position.innerText(), '1 of 19')
      await btn('Next on walk').click()
      assert.equal(await page.locator('.video h1').innerText(), next)
      assert.equal(await position.innerText(), '2 of 19')
      await closeVideo()
      assert.equal(await session.locator('h2').innerText(), climb)
      await btn('Next').click()
      assert.equal(await session.locator('h2').innerText(), next)
      await btn('Play beta').click()
      await btn('Previous').click()
      assert.equal(await page.locator('.video h1').innerText(), climb)
      await btn('Mark sent').click()
      await closeVideo()
      await session.locator('.session-list button').first().locator('.sent-tag').waitFor()
      assert.equal(await session.locator('h2').innerText(), next)
      await session.locator('.session-list button').first().click()
      await btn('Undo send').click()
      assert.ok(await btn('Attempt').isEnabled())
      assert.equal(await session.locator('.live-attempts > span').last().innerText(), '1 attempt')
      await btn('Play beta').click()
      await btn('Mark sent').waitFor()
      await closeVideo()
      await btn('Sent').click()
      await btn('Play beta').click()
      await page.locator('.video .sent.marked').click()
      await closeVideo()
      assert.ok(await btn('Attempt').isEnabled())
      await btn('Play beta').click()
      await btn('Mark sent').click()
      await closeVideo()
      await session.locator('[aria-current] .sent-tag').waitFor()
      await page.reload()
      await session.locator('[aria-current] .sent-tag').waitFor()
      assert.equal(await session.locator('h2').innerText(), climb)
      assert.equal(await session.locator('.live-attempts > span').last().innerText(), '1 attempt')
      await page.clock.setFixedTime(new Date(+start + 42 * 60000))
      await btn('Minimize session').click()
      await btn('Resume Joshua Tree · 1/19').click()
      await btn('End session').click()
      const summary = page.getByRole('dialog', { name: 'Session summary' })
      await summary.waitFor()
      assert.deepEqual(await summary.locator('dd').allInnerTexts(), ['00:42:00', '1', '1', '1', '1'])
      assert.equal(await summary.locator('.session-best strong').innerText(), climb)
      const picture = page.waitForEvent('download')
      await btn('Share image').click()
      const file = await picture
      assert.match(file.suggestedFilename(), /session.png$/)
      assert.equal((await sharp(await file.path()).metadata()).height, 1350)
      await btn('Done').click()
      await page.getByRole('link', { name: /^Saved/ }).click()
      await btn(/^My logbook/).click()
      assert.equal(await page.locator('.logbook dd').first().innerText(), '1')
      assert.equal(await page.locator('.record strong').innerText(), climb)
      await page.reload()
      await btn(/^My logbook/).click()
      await page.locator('.session-history summary').click()
      await page.locator('.session-history button').click()
      await summary.waitFor()
      assert.equal(await summary.locator('.session-best strong').innerText(), climb)
      assert.deepEqual(caught, [])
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
  checks.add('checkCorrections', () => checkCorrections(browser, app.resolvedUrls.local[0]), {
    long: true,
  })
  checks.add('checkNextMove', () => checkNextMove(browser, app.resolvedUrls.local[0]), { long: true })
  checks.add('checkVisits', () => checkVisits(browser, app.resolvedUrls.local[0]))
  checks.add('checkExplore', () => checkExplore(browser, app.resolvedUrls.local[0]))
  checks.add('checkMyCrag', () => checkMyCrag(browser, app.resolvedUrls.local[0]))
  checks.add('checkWarmup', () => checkWarmup(browser, app.resolvedUrls.local[0]))
  // Take a cue to the boulder, find the next stops and plan a return.
  for (const [width, height] of [
    [1366, 900],
    [390, 844],
  ])
    checks.add('cue to the boulder and next stops at ' + width + 'x' + height, async () => {
      const page = await browser.newPage({
        viewport: { width, height },
        hasTouch: width === 390,
        reducedMotion: 'reduce',
        permissions: ['geolocation'],
        geolocation: { longitude: -116.155, latitude: 33.984, accuracy: 42 },
      })
      await localOnly(page.context())
      await players(page)
      await page.route(service, weather())
      const errors = []
      page.on('pageerror', (e) => errors.push(e.message))
      const press = (target) => (width === 390 ? target.tap() : target.click())
      const btn = (name) => page.getByRole('button', { name, exact: true })
      const base = app.resolvedUrls.local[0]
      await page.goto(base + '?channel=betabyj&area=Joshua+Tree')
      await press(btn('Start session'))
      const session = page.locator('dialog.session')
      await session.locator('.session-list strong').nth(2).waitFor()
      const names = await session.locator('.session-list strong').allTextContents()
      const [first, second] = await page.evaluate(
        () => JSON.parse(localStorage.getItem('rockfolio:@BetaByJ:sessions')).active.ids,
      )
      await page.evaluate((id) => {
        const key = 'rockfolio:@BetaByJ'
        localStorage.setItem(key, JSON.stringify([id]))
        localStorage.setItem(
          key + ':notes',
          JSON.stringify({ [id]: 'Brush the left pocket before pulling on.' }),
        )
        localStorage.setItem(
          key + ':cruxes',
          JSON.stringify({ [id]: [{ id: 'heel', start: 2, end: 5, cue: 'Keep the right heel low' }] }),
        )
      }, first)
      await page.reload()
      const card = session.locator('.session-moves')
      await card.getByText('Brush the left pocket before pulling on.').waitFor()
      await page.context().setOffline(true)
      await card.getByText('Keep the right heel low').waitFor()
      await btn('View climb details').waitFor()
      assert.equal(await card.getByRole('button').count(), 0)
      await page.context().setOffline(false)
      await press(card.getByRole('button', { name: /Keep the right heel low/ }))
      await btn('Exit loop').waitFor()
      assert.deepEqual(await page.evaluate(() => [feeds[0].rate, feeds[0].at]), [0.5, 2])
      await press(btn('Close video'))
      await page.waitForURL((url) => !url.hash)
      await press(btn('Pocket topo'))
      const topo = page.getByRole('dialog', { name: 'Pocket topo' })
      await topo.locator('.topo-map .way path').first().waitFor({ state: 'attached' })
      assert.deepEqual(await topo.locator('.topo-stop strong').allTextContents(), names.slice(0, 3))
      await press(btn('Locate me'))
      await topo.locator('.topo-accuracy').waitFor()
      await press(topo.locator('.topo-stop').nth(1))
      assert.equal(await session.locator('h2').innerText(), names[1])
      await press(btn('Pocket topo'))
      await topo.locator('.topo-accuracy').waitFor()
      await press(btn('Close pocket topo'))
      await press(btn('Attempt'))
      await press(btn('Attempt'))
      await press(btn('Next'))
      await press(btn('Skip'))
      await press(btn('End session'))
      const projects = page.locator('.session-projects')
      await projects.getByText('Keep these projects').waitFor()
      assert.equal(await projects.getByRole('checkbox').count(), 1)
      assert.ok(await projects.getByRole('checkbox', { name: /2 attempts/ }).isChecked())
      await press(btn('Save as to-do'))
      await btn('Saved for later').waitFor()
      assert.deepEqual(
        await page.evaluate(() => JSON.parse(localStorage.getItem('rockfolio:@BetaByJ'))),
        [first, second],
      )
      await press(btn('Pin list'))
      await page.getByLabel('Project list name').fill('Next weekend')
      await press(btn('Pin in Saved'))
      await projects.getByText(/Next weekend · Pinned/).waitFor()
      await press(btn('Done'))
      await session.waitFor({ state: 'detached' })
      await page.goto(base + '?channel=betabyj&page=saved&show=todo')
      await page.locator('.session-pinned').getByText('Next weekend').waitFor()
      await page.locator('article[data-id="' + second + '"]').waitFor()
      await press(btn('Start list'))
      await card.getByText(/Last session · 2 attempts/).waitFor()
      assert.equal(await session.locator('h2').innerText(), names[1])
      assert.deepEqual(errors, [])
      await page.close()
    })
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
      await players(page)
      const errors = []
      page.on('pageerror', (e) => errors.push(e.message))
      const btn = (name) => page.getByRole('button', { name, exact: true })
      const press = (target) => (phone ? target.tap() : target.click())
      const base = app.resolvedUrls.local[0]
      const c = climbs[0]
      const url = base + '?channel=betabyj#climb/' + c.id
      await page.goto(url)
      await btn('Study moves').waitFor()
      assert.equal(await btn('Mark crux').count(), 0)
      assert.equal(await btn('Next try').count(), 0)
      for (const selector of [
        '.place-save .location',
        '.place-save .save',
        '.scout-tools .find-button',
        '.study-toggle',
      ]) {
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
      if (phone) {
        await press(btn('Study moves'))
        await press(btn('Mark crux'))
      } else await page.keyboard.press('m')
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
      for (const edit of ['send', 'cue']) {
        await press(bring)
        await press(row.locator('.row'))
        if (edit === 'send') {
          await press(btn('Mark sent'))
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
        if (edit === 'send') {
          assert.ok(await page.getByLabel('Sent on').inputValue())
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
  // Repeats on two angles. A second tap must never retarget the remaining ascent.
  for (const [width, height] of [
    [1366, 900],
    [390, 844],
  ])
    checks.add('repeats on two angles at ' + width + 'x' + height, async () => {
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
      const ids = 'ArnCfXQyM5M.0IwrfPiQm1Y'
      await page.goto(
        base +
          '?channel=adistefano91&page=saved&list=' +
          ids +
          '&done=' +
          ids +
          '#dates=20250310.20260311',
      )
      await press(btn('Import all 2 · 2 sends'))
      await press(btn('My saved climbs'))
      await page.locator('.logbook').waitFor()
      await page.reload()
      const row = page.locator('article[data-id="0IwrfPiQm1Y"] .row')
      await press(row)
      const date = page.getByLabel('Sent on')
      assert.equal(await date.inputValue(), '2026-03-11')
      await press(btn('2 sends'))
      await press(btn('Remove Mar 11, 2026 send'))
      await page.getByText(/Removed your Mar 11, 2026 send/).waitFor()
      assert.equal(await date.inputValue(), '2025-03-10')
      await press(btn('1 send'))
      await btn('Remove Mar 10, 2025 send').waitFor()
      assert.equal(await date.inputValue(), '2025-03-10')
      await press(btn('Undo'))
      assert.equal(await date.inputValue(), '2026-03-11')
      await press(btn('2 sends'))
      await press(btn('Remove Mar 10, 2025 send'))
      await press(btn('Close video'))
      await press(row)
      await btn('Sent').waitFor()
      assert.equal(await date.inputValue(), '2026-03-11')
      await press(btn('Sent'))
      await page.getByText(/Removed your Mar 11, 2026 send/).waitFor()
      await press(btn('Undo'))
      assert.equal(await date.inputValue(), '2026-03-11')

      // Two chapters share the upload's absolute video clock.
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
      await press('ArrowRight')
      assert.deepEqual(await values('seeks'), [[], []])
      await page.evaluate(() => feeds[1].ready())
      await dialog.locator('.start-pair:enabled').waitFor()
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
      await btn('Forward 2 s').click()
      await btn('Start 0.1 seconds later').first().click()
      await btn('Set start here').last().click()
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
      await page.evaluate(() => feeds[1].change(0))
      assert.deepEqual(await values('state'), [2, 0])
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
  for (const reducedMotion of ['no-preference', 'reduce'])
    checks.add('send bursts and morphs, motion=' + reducedMotion, async () => {
      const page = await browser.newPage({ reducedMotion })
      await localOnly(page.context())
      await page.goto(app.resolvedUrls.local[0])
      await page.evaluate(() => {
        window.bursts = 0
        document.addEventListener('animationstart', (event) => {
          if (event.animationName === 'send-burst') window.bursts++
        })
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
      const finish = () =>
        page.evaluate(async () => {
          await document.activeViewTransition?.finished
          await Promise.all(
            document
              .getAnimations()
              .filter((a) => a.animationName === 'send-burst')
              .map((a) => a.finished),
          )
        })
      await row.press('Enter')
      await dialog.locator('iframe').waitFor()
      await finish()
      assert.match(page.url(), /#climb\//)
      assert.ok(await dialog.evaluate((el) => el.contains(document.activeElement)))
      await dialog.locator('.sent').click()
      await finish()
      await dialog.locator('.sent').click()
      await finish()
      assert.equal(await page.evaluate(() => window.bursts), reducedMotion === 'reduce' ? 0 : 1)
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
      assert.match(await alex.innerText(), /Outside Europe · 2 recordings on Alex Di Stefano/)
      assert.doesNotMatch(await alex.getAttribute('href'), /region=/)
      // Alex has 33 matches worldwide, only one in Europe.
      await page.getByRole('searchbox').fill('V9')
      await alex.filter({ hasText: '1 recording on Alex Di Stefano' }).waitFor()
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
          await targets(['.copy-pair', '.dismiss', '.start-pair', '.rate select', '.pair-nav button'])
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
        await loc('dialog').waitFor({ state: 'detached' })
        await page.goto(firstPair + '/2.5/4')
        await loc('dialog iframe').nth(1).waitFor()
        assert.equal(await loc('.credit small').first().innerText(), '0:02.5')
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
        await bets.getByText(/40 points for being in season/).waitFor()
        await why.press('Enter')
        assert.ok(await bets.getByText(/40 points for being in season/).isHidden())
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
        assert.equal(await guide.getAttribute('aria-expanded'), String(width > 780))
        if (width < 780) await guide.click()
        else {
          const row = await loc('article').first().boundingBox()
          assert.ok(row.y + row.height <= height)
        }
        await loc('.guide-plan > summary').click()
        assert.equal(await loc('.season-strip > span').count(), 12)
        assert.equal(await loc('.season-strip [aria-current]').count(), 1)
        assert.match(await loc('.manager').innerText(), /Joshua Tree National Park/)
        await loc('.guide-plan > summary').click()
        const areaBar = (grade) =>
          loc('.grade-plot').getByRole('button', { name: new RegExp('^\\d+ ' + grade + ',') })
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
        await areaBar('V3').click()
        await expectGrade('V3')
        await areaBar('V5').press('Enter')
        await expectGrade('V3-V5')
        assert.equal(await areaBar('V4').getAttribute('aria-pressed'), 'true')
        await areaBar('V3').click()
        await areaBar('V3').click()
        await expectCount(trees.length)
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
        // Split saved climbs into those to do and those sent.
        await page.evaluate(() => localStorage.clear())
        await page.goto(app.resolvedUrls.local[0] + '#climb/' + climbs[0].id)
        await btn('Mark sent').click()
        assert.equal(
          await loc('dialog').getByRole('button', { name: 'Saved' }).getAttribute('aria-pressed'),
          'true',
        )
        await btn('Close video').click()
        await loc('.sent-tag').first().waitFor()
        await loc('article[data-id="' + climbs[1].id + '"] .save').click()
        await tab('Saved').click()
        await expectCount(2)
        await page.getByRole('button', { name: /^To do/ }).click()
        await expectCount(1)
        assert.equal(await loc('.summary h1').innerText(), '1 climb to do')
        await page.getByRole('button', { name: 'Sent ' + climbs[1].name }).click()
        await page.getByText('Every saved climb is sent').waitFor()
        await btn('Show all saved climbs').click()
        await expectCount(2)
        await btn('Save ' + climbs[1].name).click()
        await expectCount(1)
        await btn('Undo').click()
        await expectCount(2)
        await page.getByRole('button', { name: /^Sent 2/ }).click()
        await expectCount(2)
        if (width < 500) await targets(['.parts button', '.list-tools button', '.sends .bars button'])
        // Move one of today's two sends to yesterday and open that day alone.
        await btn(/^My logbook/).click()
        assert.match(await loc('.send-calendar').innerText(), /2 sends on 1 day/)
        const [today, yesterday] = await page.evaluate(() => {
          const now = new Date()
          const today = now.toLocaleDateString('en-CA')
          now.setDate(now.getDate() - 1)
          return [today, now.toLocaleDateString('en-CA')]
        })
        await loc('article[data-id="' + climbs[0].id + '"] .row').click()
        await page.getByLabel('Sent on').fill(yesterday)
        await loc('dialog .place-save .save').click()
        await page.getByRole('button', { name: /^Restore .* send$/ }).click()
        assert.equal(await page.getByLabel('Sent on').inputValue(), yesterday)
        await loc('dialog .place-save .save').click()
        await loc('dialog .place-save .save').click()
        assert.equal(await page.getByLabel('Sent on').inputValue(), yesterday)
        await btn('Close video').click()
        assert.deepEqual(await loc('.logbook dd').allInnerTexts(), [
          '2',
          today.slice(0, 4) === yesterday.slice(0, 4) ? '2' : '1',
          '0',
          String(new Set(climbs.slice(0, 2).map((c) => c.area)).size),
        ])
        assert.equal(
          await loc('.logbook p b').innerText(),
          climbs.slice(0, 2).sort(sorts.Hardest)[0].grade,
        )
        assert.match(await loc('.send-calendar').innerText(), /2 sends on 2 days/)
        assert.equal(await loc('.calendar-grid button').count(), 0)
        const dayPicker = page.getByLabel('Pick a send day')
        assert.ok((await dayPicker.boundingBox()).height >= 44)
        await dayPicker.selectOption(yesterday)
        await expectCount(1)
        assert.equal(await loc('article').getAttribute('data-id'), climbs[0].id)
        assert.equal(new URL(page.url()).hash, '#day=' + yesterday)
        assert.ok(await loc('.send-day').evaluate((el) => el === document.activeElement))
        await page.reload()
        await loc('.send-day').click()
        await expectCount(2)
        const picture = page.waitForEvent('download')
        await btn(/^Season image.*Last 12 months.*2 sends/).click()
        const png = await picture
        assert.equal(png.suggestedFilename(), 'rockfolio-betabyj-season.png')
        const { format, width: cardWidth, height: cardHeight } = await sharp(await png.path()).metadata()
        assert.deepEqual([format, cardWidth, cardHeight], ['png', 1080, 1350])
        // Areas count what is saved and not yet sent.
        const plan = climbs.filter((c) => c.area === 'Bear Ridge')[0]
        await page.evaluate(
          ([ids]) => localStorage.setItem('rockfolio:@BetaByJ', JSON.stringify(ids)),
          [[climbs[0].id, climbs[1].id, plan.id]],
        )
        await page.goto(app.resolvedUrls.local[0] + '?page=areas')
        await loc('.sort .toggle').click()
        await btn('Most to do').click()
        assert.match(await loc('.area').first().innerText(), /^Bear Ridge[^]*1 to do/)
        assert.equal(await loc('.todo').count(), 1)
        await page.goto(app.resolvedUrls.local[0] + '?page=saved&show=sent')
        await expectCount(2)
        await page.reload()
        assert.match(page.url(), /show=sent/)
        await expectCount(2)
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
        // The link for another device brings sent marks and notes as well.
        await page.getByRole('button', { name: 'Sent ' + climbs[0].name }).click()
        await loc('article[data-id="' + climbs[0].id + '"] .row').click()
        const day = page.getByLabel('Sent on')
        assert.equal(
          await day.inputValue(),
          await page.evaluate(() => new Date().toLocaleDateString('en-CA')),
        )
        await day.fill('2024-05-01')
        const written = 'Two pads & a spotter'
        await page.getByRole('textbox', { name: 'Your note' }).fill(written)
        // Moving the cursor must not move to another climb.
        await page.keyboard.press('ArrowLeft')
        assert.equal(await loc('dialog h1').innerText(), climbs[0].name)
        await btn('Close video').click()
        assert.equal(await loc('.noted').innerText(), written)
        assert.equal(await loc('article .sent-tag').innerText(), 'Sent May 1, 2024')
        await loc('.sort .toggle').click()
        await btn('Last sent').click()
        assert.equal(await loc('.row strong').first().innerText(), climbs[0].name)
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
        await btn('Import all ' + kept + ' · 1 send · 1 note').click()
        await loc('.toast')
          .filter({ hasText: kept + ' saved, 1 marked sent, 1 note' })
          .waitFor()
        await btn('My saved climbs').click()
        await page.getByRole('button', { name: /^Sent 1/ }).waitFor()
        await expectCount(kept)
        assert.equal(await loc('.noted').innerText(), written)
        assert.equal(await loc('article .sent-tag').innerText(), 'Sent May 1, 2024')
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
        // A climb inside a session starts at its own moment and leads to the others.
        await page.getByRole('searchbox').fill('power windows')
        await loc('.row').filter({ hasText: 'Power Windows' }).click()
        assert.match(await loc('dialog iframe').getAttribute('src'), /embed\/tqgVdnYOeO4\?.*&start=113$/)
        await loc('.chapters a').filter({ hasText: 'Propane' }).click()
        await loc('dialog h1').filter({ hasText: 'Propane' }).waitFor()
        assert.match(await loc('dialog iframe').getAttribute('src'), /&start=170$/)
        await btn('Close video').click()
        // An area leads to what is left to do there, planned from its parking.
        const bishop = jared.filter((c) => c.area === 'Bishop' && c.precise).slice(0, 5)
        await page.evaluate(
          ([ids, sent]) => {
            localStorage.setItem('rockfolio:@jaredsartini', JSON.stringify(ids))
            localStorage.setItem('rockfolio:@jaredsartini:sent', JSON.stringify(sent))
          },
          [bishop.map((c) => c.id), [bishop[0].id]],
        )
        await page.goto(app.resolvedUrls.local[0] + '?channel=jaredsartini&area=Bishop')
        await loc('.guide-marks').waitFor()
        assert.deepEqual(await loc('.guide-marks > span').allTextContents(), ['1 sent', '4 to do'])
        const sentBar = loc('.grade-plot button:has(i span)').first()
        assert.match(await sentBar.getAttribute('aria-label'), /1 of [0-9]+ sent/)
        const fraction = await sentBar.locator('i span').evaluate((el) => parseFloat(el.style.height))
        assert.ok(fraction > 0 && fraction < 100)
        assert.equal(await sentBar.locator('svg').count(), 0)
        await loc('.sort .toggle').click()
        await page.getByRole('link', { name: 'Saved to do · Walking order (4)' }).click()
        await expectCount(4)
        assert.equal(await loc('.summary h1').innerText(), '4 climbs to do')
        assert.match(
          await loc('.walk-note').first().innerText(),
          /^From .*arking.* on foot .* with the way back to the car$/s,
        )
        assert.match(await loc('.row .place').first().innerText(), /from parking$/)
        assert.ok(
          /^(Buttermilk Country\n6,\d+\sft, usually 7° cooler|Happy Boulders)$/.test(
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
        assert.equal(await guide.getAttribute('aria-expanded'), 'true')
        assert.equal(await areaBar('V5').getAttribute('aria-pressed'), 'true')
        await page.goto(app.resolvedUrls.local[0] + '?channel=boulderinggems&area=Joshua+Tree')
        await btn('YDS grades').click()
        await areaBar('5.11a').click()
        const routes = portfolios.boulderinggems.filter(
          (c) => c.area === 'Joshua Tree' && matchesGrade(c, '5.11a'),
        )
        await expectCount(routes.length)
        assert.match(await loc('.guide-chart p').last().innerText(), /OpenBeta/)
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
        else assert.equal(await trigger.evaluate((el) => el === document.activeElement), true)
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
        await page.waitForURL('**/?channel=jaredsartini#climb/lgvsPtTIifw')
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
  checks.add('checkSavedLayout', () => checkSavedLayout(browser, app.resolvedUrls.local[0]))
  checks.add('checkStories', () => checkStories(browser, app.resolvedUrls.local[0]))
  checks.add('checkScreenReader', () => checkScreenReader(browser, app.resolvedUrls.local[0]))
  checks.add('groupSessions', () => groupSessions(browser, app.resolvedUrls.local[0]), { long: true })
  checks.add('checkRecognition', () => checkRecognition(browser, app.resolvedUrls.local[0]))
  checks.add('checkAngles', () => checkAngles(browser, app.resolvedUrls.local[0]))
  checks.add('checkScout', () => checkScout(browser, app.resolvedUrls.local[0]))
  checks.add('checkDeparture', () => checkDeparture(browser, app.resolvedUrls.local[0]))
  checks.add('checkMeetings', () => checkMeetings(browser, app.resolvedUrls.local[0]))
  await checks.run()
} finally {
  await browser?.close()
  await app.close()
}
