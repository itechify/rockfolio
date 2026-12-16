import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { createServer } from 'vite'
import { climbs, portfolios, otherBeta } from '../src/catalog.ts'
import { blank, filterClimbs, sorts } from '../src/view.ts'

const app = await createServer({ server: { host: '127.0.0.1', port: 0 }, logLevel: 'error' })
await app.listen()
let browser
try {
  browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
    args: ['--enable-unsafe-swiftshader'],
  })
  for (const [width, height] of [
    [1366, 768],
    [390, 844],
  ]) {
    const page = await browser.newPage({
      viewport: { width, height },
      hasTouch: width < 500,
      geolocation: { longitude: -118.4, latitude: 37.36 },
      permissions: ['geolocation', 'clipboard-read', 'clipboard-write'],
      acceptDownloads: true,
    })
    const errors = []
    // Fixed weather: Saturday and Sunday rain everywhere except the first area requested.
    await page.route('https://api.open-meteo.com/**', (route) => {
      const places = new URL(route.request().url()).searchParams.get('latitude').split(',')
      const time = Array.from({ length: 8 }, (_, i) =>
        new Date(Date.now() + i * 864e5).toISOString().slice(0, 10),
      )
      const all = (value) => time.map(() => value)
      const reply = places.map((_, i) => ({
        daily: {
          time,
          weather_code: all(i ? 61 : 0),
          temperature_2m_max: all(55),
          temperature_2m_min: all(40),
          precipitation_probability_max: all(i ? 80 : 0),
          wind_speed_10m_max: all(4),
        },
      }))
      return route.fulfill({ json: reply, headers: { 'access-control-allow-origin': '*' } })
    })
    page.on('pageerror', (e) => errors.push(e.message))
    page.setDefaultTimeout(6000)
    const btn = (name) => page.getByRole('button', { name, exact: true })
    const loc = (s) => page.locator(s)
    const expectCount = async (n) => {
      // The list can trail the search box by a frame.
      await page
        .waitForFunction((n) => document.querySelectorAll('.row').length === n, n, { timeout: 2000 })
        .catch(() => {})
      assert.equal(await loc('.row').count(), n)
    }
    await page.goto(app.resolvedUrls.local[0])
    await loc('.pin').first().waitFor({ state: 'attached' })
    assert.ok((await loc('.canvas').boundingBox()).height > 200, 'Map must have a visible canvas')
    await expectCount(climbs.length)
    await loc('article .save').first().click()
    await page.reload()
    await page.locator('nav button').last().click()
    await expectCount(1)
    await loc('.row').first().click()
    await loc('dialog iframe').waitFor()
    assert.match(await loc('iframe').first().getAttribute('src'), /youtube-nocookie.com\/embed/)
    const link = page.url()
    await btn('Close video').click()
    await loc('dialog').waitFor({ state: 'detached' })
    await btn('Explore').click()
    await loc('.rating-filter .toggle').click()
    await btn('Classic').click()
    await expectCount(climbs.filter((c) => c.rating === 4).length)
    const bar = (grade) => page.getByRole('button', { name: new RegExp('^' + grade + ', \\d+ climb') })
    await loc('.grade-filter .toggle').click()
    await bar('V5').click()
    await bar('V3').click()
    assert.equal(await loc('.grade-filter .toggle').innerText(), 'V3–V5')
    await page.keyboard.press('Escape')
    await loc('.grade-filter .popover').waitFor({ state: 'detached' })
    const classics = filterClimbs(climbs, { ...blank, rating: 4, grade: 'V3-V5' }).length
    await expectCount(classics)
    // The view is in the address: reload keeps it and Back leaves it.
    assert.match(page.url(), /grade=V3-V5&rating=4$/)
    await page.reload()
    await expectCount(classics)
    await loc('.row').first().click()
    await loc('dialog').waitFor()
    await btn('Copy link').click()
    const copied = await page.evaluate(() => navigator.clipboard.readText())
    assert.match(copied, /\/\?channel=betabyj#climb\/[\w-]{11}$/)
    await page.goBack()
    await loc('dialog').waitFor({ state: 'detached' })
    await expectCount(classics)
    await btn('Areas').click()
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
    await btn('Clear filters').click()
    if (width < 500) await btn('Show map').click()
    await loc('.type-filter .toggle').click()
    await btn('Route').click()
    await expectCount(climbs.filter((c) => c.type === 'Route').length)
    await btn('Clear filters').click()
    await page.getByRole('searchbox').fill('albarracin')
    await expectCount(climbs.filter((c) => c.area === 'Albarracín').length)
    if (width < 500) await btn('Show map').click()
    await page.waitForTimeout(900)
    const locs = await loc('.pin').evaluateAll((nodes) => nodes.map((n) => n.getBoundingClientRect().x))
    assert.ok(
      locs.some((x) => x > 0 && x < width),
      'Map did not frame search matches',
    )
    await btn('Clear filters').click()
    await btn('Compare').click()
    await expectCount(climbs.filter(otherBeta).length)
    assert.equal(await loc('.split').first().locator('img').count(), 2)
    await loc('.row').first().click()
    await loc('dialog iframe').nth(1).waitFor()
    assert.match(page.url(), /#compare\//)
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
    await btn('Explore').click()
    await btn('Zoom in').click()
    await page.waitForTimeout(500)
    await btn('Search this area').click()
    assert.ok((await loc('.row').count()) < climbs.length)
    await btn('Clear filters').click()
    await btn('Areas').click()
    await loc('.weekend').filter({ hasText: '80%' }).first().waitFor()
    await loc('.sort .toggle').click()
    await btn('Driest weekend').click()
    assert.doesNotMatch(await loc('.area').first().innerText(), /%/)
    if (width > 500) {
      await loc('.area').filter({ hasText: 'Joshua Tree' }).hover()
      assert.equal(await loc('.highlight .pin-label').innerText(), 'Joshua Tree')
    }
    await loc('.area').filter({ hasText: 'Joshua Tree' }).click()
    assert.equal(await loc('.week li').count(), 7)
    await expectCount(climbs.filter((c) => c.area === 'Joshua Tree').length)
    await btn('Clear filters').click()
    await btn('Expand map').click()
    await btn('3D terrain').click()
    assert.equal(await btn('3D terrain').getAttribute('aria-pressed'), 'true')
    await btn('Rotate right').click()
    await btn('3D terrain').click()
    assert.equal(await btn('3D terrain').getAttribute('aria-pressed'), 'false')
    await btn('Satellite').click()
    await btn('Terrain').click()
    await btn('Show list').click()
    await loc('.region-btn').click()
    await btn('Europe').click()
    await page.waitForTimeout(850)
    await loc('.pin').filter({ hasText: 'Sintra' }).click()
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
    assert.match(await page.title(), /^Huntsman Graffiti · Beta by J/)
    await loc('.neighbors button').first().click()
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
    await page
      .getByRole('button', { name: /^Saved/ })
      .first()
      .click()
    await expectCount(2)
    await page.getByRole('button', { name: /^To do/ }).click()
    await expectCount(1)
    assert.equal(await loc('.summary h1').innerText(), '1 climb to do')
    await page.getByRole('button', { name: 'Sent ' + climbs[1].name }).click()
    await page.getByText('Every saved climb is sent').waitFor()
    await btn('Show all saved climbs').click()
    await expectCount(2)
    await btn('Unsave ' + climbs[1].name).click()
    await expectCount(1)
    await btn('Undo').click()
    await expectCount(2)
    await page.getByRole('button', { name: /^Sent 2/ }).click()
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
    await btn('Save all').or(btn('Save 3 more')).or(btn('Save 2 more')).click()
    await btn('My saved climbs').click()
    const kept = await loc('.row').count()
    assert.ok(kept >= 3)
    await btn('Share list').click()
    await loc('.toast')
      .filter({ hasText: kept + ' climbs copied' })
      .waitFor()
    await page.goto(await page.evaluate(() => navigator.clipboard.readText()))
    await expectCount(kept)
    await page.goBack()
    // The link for another device brings sent marks as well.
    await page.getByRole('button', { name: 'Sent ' + climbs[0].name }).click()
    await btn('Other device').click()
    await loc('.toast').filter({ hasText: 'Link copied' }).waitFor()
    const own = await page.evaluate(() => navigator.clipboard.readText())
    await page.evaluate(() => localStorage.clear())
    await page.goto(own)
    await page.reload()
    await btn('Save all').click()
    await loc('.toast')
      .filter({ hasText: kept + ' saved, 1 marked sent' })
      .waitFor()
    await btn('My saved climbs').click()
    await page.getByRole('button', { name: /^Sent 1/ }).waitFor()
    await expectCount(kept)
    while (await loc('article .save').count()) await loc('article .save').first().click()
    await btn('Explore').first().click()
    await loc('article .save').first().click()
    await loc('.profile .toggle').click()
    await loc('.channels a').filter({ hasText: 'Jared Sartini' }).click()
    await loc('.pin').first().waitFor({ state: 'attached' })
    const jared = portfolios.jaredsartini
    assert.ok(page.url().includes('channel=jaredsartini'))
    assert.equal(await loc('.summary h1').innerText(), jared.length.toLocaleString('en-US') + ' climbs')
    await loc('nav button').last().click()
    await expectCount(0)
    await btn('Explore').click()
    await loc('.rating-filter .toggle').click()
    await btn('Classic').click()
    await expectCount(jared.filter((c) => c.rating === 4).length)
    await btn('Clear filters').click()
    await loc('.rating-filter .toggle').click()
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
    // A climb inside a session starts at its own moment and leads to the others.
    await page.getByRole('searchbox').fill('power windows')
    await loc('.row').filter({ hasText: 'Power Windows' }).click()
    assert.match(await loc('dialog iframe').getAttribute('src'), /embed\/tqgVdnYOeO4\?.*&start=113$/)
    await loc('.chapters button').filter({ hasText: 'Propane' }).click()
    await loc('dialog h1').filter({ hasText: 'Propane' }).waitFor()
    assert.match(await loc('dialog iframe').getAttribute('src'), /&start=170$/)
    await btn('Close video').click()
    await page.getByRole('searchbox').fill('yabba dabba')
    await loc('.row').filter({ hasText: 'Yabba Dabba' }).click()
    await loc('.other-beta').click()
    await loc('dialog').waitFor()
    assert.ok(page.url().includes('channel=betabyj'))
    await btn('Close video').click()
    await loc('nav button').last().click()
    await expectCount(1)
    assert.deepEqual(errors, [])
    console.log(width + 'px passed')
    await page.close()
  }
} finally {
  await browser?.close()
  await app.close()
}
