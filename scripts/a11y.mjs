// Reuse the published suite's build, browser and preview server.
import assert from 'node:assert/strict'
import axe from 'axe-core'
import { localOnly } from './local.mjs'
import { service, weather } from './weather.mjs'

export async function accessibility(browser, base) {
  const failures = []
  for (const width of [1366, 390]) {
    const phone = width === 390
    const page = await browser.newPage({
      viewport: { width, height: phone ? 844 : 900 },
      hasTouch: phone,
      isMobile: phone,
      reducedMotion: 'reduce',
      serviceWorkers: 'block',
    })
    await localOnly(page.context())
    await page.route(service, weather())
    await page.addInitScript({ content: axe.source })
    const button = (name) => page.getByRole('button', { name, exact: true })
    const link = (name) => page.getByRole('link', { name, exact: true })
    const scan = async (name, selector) => {
      await page.locator(selector).first().waitFor()
      const violations = await page.evaluate(async () => {
        await document.fonts.ready
        // YouTube is blocked by localOnly. Check our iframe names, skip the external player document.
        const { violations } = await axe.run(document, { iframes: false, resultTypes: ['violations'] })
        return violations.map(({ id, nodes }) => [
          id,
          nodes.length,
          ...nodes.slice(0, 3).map((n) => [n.target, n.failureSummary]),
        ])
      })
      if (violations.length) failures.push({ width, name, violations })
    }
    const modal = async (name, selector, trigger) => {
      await scan(name, selector)
      const panel = page.locator(selector).first().locator('xpath=ancestor-or-self::dialog[1]')
      assert.ok(
        await panel.evaluate((el) => {
          // The native modal must keep the page behind it inert, even for nested dialogs.
          document.querySelector('nav a').focus()
          return el.matches(':modal') && el.contains(document.activeElement)
        }),
        name,
      )
      await page.keyboard.press('Escape')
      await panel.waitFor({ state: 'detached' })
      if (trigger && !(await trigger.evaluate((el) => el === document.activeElement)))
        failures.push({
          width,
          name,
          focus: await page.evaluate(() => document.activeElement.outerHTML.slice(0, 120)),
        })
    }
    await page.goto(base)
    await scan('Explore', '.pin')
    const row = page.locator('.row').first()
    await row.press('Enter')
    await modal('Video', 'dialog.video', row)
    if (phone) await page.getByRole('searchbox').tap()
    const jump = phone ? button('All channels') : page.locator('.quick-jump')
    await jump.press('Enter')
    await modal('Quick jump', '.palette [role=option]', jump)
    await page.keyboard.press('?')
    await modal('Shortcuts', '.shortcuts', jump)
    const profile = page.locator('.profile .toggle')
    for (const [name, selector] of [
      ['What’s new', '.whats-new'],
      ['About Rockfolio', '.welcome'],
    ]) {
      await profile.press('Enter')
      await button(name).press('Enter')
      await modal(name, selector, profile)
    }
    await link('Compare').click()
    await scan('Compare', '.most-filmed')
    await row.press('Enter')
    await modal('Comparison', 'dialog.comparison', row)
    await link('Saved').click()
    await scan('Saved', '.empty')
    await link('Explore').click()
    await page.locator('article .save').first().click()
    await page.locator('nav a').last().click()
    await scan('Saved climbs', '.list-tools')
    await page.locator('article .sent').first().click()
    await page.locator('.parts button').last().click()
    await scan('Sent by grade', '.sends')
    await link('Areas').click()
    await scan('Areas', '.best-bets [role=status]:has-text("Weekend forecasts available")')
    await button('Shortlist Joshua Tree').click()
    await button('Shortlist Red Rock').click()
    const compare = page.locator('.shortlist-open')
    await compare.press('Enter')
    await modal('Weekend shortlist', '.short-column', compare)
    await page.locator('.area').filter({ hasText: 'Joshua Tree' }).first().click()
    if (phone) await page.locator('.guide-toggle').click()
    await scan('Area', '.grade-plot')
    const checks = page.locator('.area-guide .departure-button')
    await checks.press('Enter')
    const trip = button('Download details')
    await trip.press('Enter')
    await modal('Trip', '.trip-place', trip)
    await modal('Departure', '.departure-heading', checks)
    await button('Start session').click()
    await scan('Session', '.session-list')
    const topo = button('Pocket topo')
    await topo.press('Enter')
    await modal('Pocket topo', '.topo-stop', topo)
    await page.keyboard.press('Escape')
    await page.locator('dialog.session').waitFor({ state: 'detached' })
    await page.locator('.session-pill:focus').waitFor()
    // Hold the lazy chunk so even a fast local server exercises the loading state.
    const planner = Promise.withResolvers()
    await page.route('**/assets/CircuitPanel-*.js', async (route) => {
      await planner.promise
      await route.continue()
    })
    try {
      await page.goto(base + '?channel=jaredsartini&area=Joshua+Tree&circuit=V1~V3,V4~V6', {
        waitUntil: 'domcontentloaded',
      })
      await scan('Opening group circuit', 'aside h1')
    } finally {
      planner.resolve()
    }
    await scan('Group circuit', '.circuit li')
    await button('Edit group').click()
    await scan('Group setup', '.party-member')
    const cruxes = { rFzC2cHpHGo: [{ id: 'foot', start: 30, end: 34, cue: 'High foot' }] }
    await page.goto(
      base +
        '?channel=jaredsartini&page=saved&list=rFzC2cHpHGo~2.rFzC2cHpHGo~3#cruxes=' +
        encodeURIComponent(JSON.stringify(cruxes)),
    )
    await page.getByText('Review incoming cruxes').click()
    await scan('Import preview', '.incoming-cruxes h2')
    if (phone) {
      // Check the card independently of slow 3D terrain rendering on software WebGL.
      await page.route('https://s3.amazonaws.com/elevation-tiles-prod/**', (route) => route.abort())
      for (const viewport of [
        { width: 360, height: 740 },
        { width: 390, height: 844 },
      ]) {
        await page.setViewportSize(viewport)
        await page.goto(base + '?channel=jaredsartini&area=Tramway')
        if (viewport.width === 390) await button('Shortlist Tramway').tap()
        await button('Map options').tap()
        await button('Tour').tap()
        await button('Pause tour').tap()
        await page.waitForFunction(() => {
          const canvas = document.querySelector('.maplibregl-canvas')
          return canvas.clientHeight === document.querySelector('.map').clientHeight
        })
        const sheet = await page.locator('aside').boundingBox()
        assert.equal(sheet.height, 44)
        assert.equal((await page.locator('.grip').boundingBox()).height, sheet.height)
        const map = await page.locator('.map').boundingBox()
        const heading = await page.locator('.tour-heading').boundingBox()
        assert.ok(heading.y >= map.y && heading.y + heading.height <= sheet.y)
        const h1 = page.getByRole('heading', { level: 1 })
        assert.equal(await h1.innerText(), 'Area tour')
        await page.getByRole('heading', { level: 2, name: 'Tramway' }).waitFor()
        await scan('Tramway tour at ' + viewport.width, '.tour')
        await button('Exit tour').tap()
        await page.locator('.summary h1').waitFor()
        assert.match(await h1.innerText(), /climbs/)
      }
    }
    await page.close()
    console.log('Accessibility checked at', width, 'px')
  }
  assert.deepEqual(failures, [])
}
